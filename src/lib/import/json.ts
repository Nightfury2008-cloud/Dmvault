import { ImportParseError } from './errors';
import {
  MAX_JSON_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_PARTICIPANTS,
  MAX_TEXT_FILE_BYTES,
} from './limits';
import type { Conversation, Message, Participant } from '../domain/models';

/**
 * Supported JSON export format (minimal, documented schema):
 *
 * - Either an array of message objects:
 *   [{ id: string, sender: string, content: string, timestamp?: number, attachmentIds?: string[] }, ...]
 * - Or an object with a "messages" array (same message objects) plus an
 *   optional "participants" array of { id: string, name?: string, username?: string }.
 *
 * Anything else is rejected with an ImportParseError instead of being guessed at.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMessageItem(item: unknown, index: number): Message {
  if (!isRecord(item)) {
    throw new ImportParseError(`Invalid JSON export: message at index ${index} must be an object.`);
  }
  if (typeof item.id !== 'string') {
    throw new ImportParseError(
      `Invalid JSON export: message at index ${index} is missing a string "id".`
    );
  }
  if (typeof item.sender !== 'string') {
    throw new ImportParseError(
      `Invalid JSON export: message "${item.id}" is missing a string "sender".`
    );
  }
  if (typeof item.content !== 'string') {
    throw new ImportParseError(
      `Invalid JSON export: message "${item.id}" is missing a string "content".`
    );
  }
  const message: Message = {
    id: item.id,
    senderId: item.sender,
    content: item.content,
  };
  if (item.timestamp !== undefined) {
    if (typeof item.timestamp !== 'number') {
      throw new ImportParseError(
        `Invalid JSON export: message "${item.id}" has a non-numeric "timestamp".`
      );
    }
    message.timestamp = item.timestamp;
  }
  if (item.attachmentIds !== undefined) {
    if (
      !Array.isArray(item.attachmentIds) ||
      item.attachmentIds.some((id) => typeof id !== 'string')
    ) {
      throw new ImportParseError(
        `Invalid JSON export: message "${item.id}" has an "attachmentIds" field that must be an array of strings.`
      );
    }
    message.attachmentIds = item.attachmentIds as string[];
  }
  return message;
}

export function parseJsonText(text: string): Conversation {
  if (text.length > MAX_TEXT_FILE_BYTES) {
    throw new ImportParseError(
      `Invalid JSON export: the file is too large (${text.length} characters > ${MAX_TEXT_FILE_BYTES}).`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ImportParseError(
      `Invalid JSON: could not parse the file as JSON (${(error as Error).message}).`
    );
  }

  let messageItems: unknown[];
  let participantItems: unknown[] | undefined;

  if (Array.isArray(parsed)) {
    messageItems = parsed;
    if (messageItems.length > MAX_JSON_MESSAGES) {
      throw new ImportParseError(
        `Invalid JSON export: too many messages (> ${MAX_JSON_MESSAGES}).`
      );
    }
  } else if (isRecord(parsed)) {
    const keys = Object.keys(parsed);
    const unexpectedKeys = keys.filter((key) => key !== 'messages' && key !== 'participants');
    if (!keys.includes('messages') || unexpectedKeys.length > 0) {
      throw new ImportParseError(
        'Invalid JSON export: expected an array of messages or an object with a "messages" key.'
      );
    }
    if (!Array.isArray(parsed.messages)) {
      throw new ImportParseError('Invalid JSON export: "messages" must be an array.');
    }
    messageItems = parsed.messages as unknown[];
    if (messageItems.length > MAX_JSON_MESSAGES) {
      throw new ImportParseError(
        `Invalid JSON export: too many messages (> ${MAX_JSON_MESSAGES}).`
      );
    }
    if (parsed.participants !== undefined) {
      if (!Array.isArray(parsed.participants)) {
        throw new ImportParseError('Invalid JSON export: "participants" must be an array.');
      }
      participantItems = parsed.participants as unknown[];
    }
  } else {
    throw new ImportParseError(
      'Invalid JSON export: top-level value must be an array or an object.'
    );
  }

  const participants: Participant[] = [];
  if (participantItems && participantItems.length > MAX_PARTICIPANTS) {
    throw new ImportParseError(
      `Invalid JSON export: too many participants (> ${MAX_PARTICIPANTS}).`
    );
  }
  if (participantItems) {
    for (const item of participantItems) {
      if (!isRecord(item) || typeof item.id !== 'string') {
        throw new ImportParseError(
          'Invalid JSON export: each participant must be an object with a string "id".'
        );
      }
      const participant: Participant = { id: item.id };
      if (typeof item.name === 'string') participant.name = item.name;
      if (typeof item.username === 'string') participant.username = item.username;
      participants.push(participant);
    }
  }

  const messages: Message[] = messageItems.map((item, index) => {
    const message = parseMessageItem(item, index);
    if (message.content.length > MAX_MESSAGE_CHARS) {
      throw new ImportParseError(
        `Invalid JSON export: message "${message.id}" exceeds the ${MAX_MESSAGE_CHARS} character content limit.`
      );
    }
    return message;
  });

  return {
    id: 'conv-imported',
    messages,
    participants,
    attachments: [],
    importWarnings: [],
  };
}
