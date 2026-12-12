import { ImportParseError } from './errors';
import {
  MAX_ATTACHMENT_ID_CHARS,
  MAX_ATTACHMENT_NAME_CHARS,
  MAX_ATTACHMENTS,
  MAX_CONVERSATION_ID_CHARS,
  MAX_CONVERSATION_TITLE_CHARS,
  MAX_JSON_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGE_ID_CHARS,
  MAX_PARTICIPANT_ID_CHARS,
  MAX_PARTICIPANTS,
  MAX_TEXT_FILE_BYTES,
} from './limits';
import type { ParsedImportSource } from './types';
import type { Attachment, Conversation, Message, Participant } from '../domain/models';

/**
 * Supported JSON export format (minimal, documented schema):
 *
 * - Either an array of message objects:
 *   [{ id: string, sender: string, content: string, timestamp?: number, attachmentIds?: string[] }, ...]
 * - Or an object with a "messages" array (same message objects) plus an
 *   optional "participants" array of { id: string, name?: string, username?: string },
 *   an optional "attachments" array of
 *   { id: string, name: string, kind: 'image' | 'file' },
 *   an optional "conversationId" string that explicitly declares which
 *   conversation this file belongs to (the only reliable merge identity), and
 *   an optional "title" string used purely as a display name.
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
  // Structural disjointness with generated HTML ids: HTML synthetic ids always
  // contain ":", so rejecting ":" here makes JSON ids and generated ids two
  // separate identity spaces that can never collide, regardless of the id
  // values an untrusted file chooses. Never echo the rejected value.
  if (item.id.includes(':')) {
    throw new ImportParseError(
      `Invalid JSON export: message at index ${index} has an id containing ":".`
    );
  }
  if (item.id.length > MAX_MESSAGE_ID_CHARS) {
    throw new ImportParseError(
      `Invalid JSON export: message at index ${index} has an id longer than ${MAX_MESSAGE_ID_CHARS} characters.`
    );
  }
  if (typeof item.sender !== 'string') {
    throw new ImportParseError(
      `Invalid JSON export: message "${item.id}" is missing a string "sender".`
    );
  }
  if (item.sender.includes(':')) {
    throw new ImportParseError(
      `Invalid JSON export: message at index ${index} has a sender containing ":".`
    );
  }
  if (item.sender.length > MAX_PARTICIPANT_ID_CHARS) {
    throw new ImportParseError(
      `Invalid JSON export: message at index ${index} has a sender longer than ${MAX_PARTICIPANT_ID_CHARS} characters.`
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
    if (!Array.isArray(item.attachmentIds)) {
      throw new ImportParseError(
        `Invalid JSON export: message "${item.id}" has an "attachmentIds" field that must be an array of strings.`
      );
    }
    for (const id of item.attachmentIds) {
      if (typeof id !== 'string') {
        throw new ImportParseError(
          `Invalid JSON export: message "${item.id}" has an "attachmentIds" field that must be an array of strings.`
        );
      }
      if (id.length === 0) {
        throw new ImportParseError(
          `Invalid JSON export: message "${item.id}" has an empty attachment reference.`
        );
      }
      if (id.length > MAX_ATTACHMENT_ID_CHARS) {
        throw new ImportParseError(
          `Invalid JSON export: message "${item.id}" has an attachment reference longer than ${MAX_ATTACHMENT_ID_CHARS} characters.`
        );
      }
    }
    message.attachmentIds = item.attachmentIds as string[];
  }
  return message;
}

export function parseJsonText(text: string): ParsedImportSource {
  if (text.length > MAX_TEXT_FILE_BYTES) {
    throw new ImportParseError(
      `Invalid JSON export: the file is too large (${text.length} characters > ${MAX_TEXT_FILE_BYTES}).`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ImportParseError('Invalid JSON: the file could not be parsed.');
  }

  let messageItems: unknown[];
  let participantItems: unknown[] | undefined;
  let attachmentItems: unknown[] | undefined;
  let conversationId: string | undefined;
  let title: string | undefined;

  if (Array.isArray(parsed)) {
    messageItems = parsed;
    if (messageItems.length > MAX_JSON_MESSAGES) {
      throw new ImportParseError(
        `Invalid JSON export: too many messages (> ${MAX_JSON_MESSAGES}).`
      );
    }
  } else if (isRecord(parsed)) {
    const keys = Object.keys(parsed);
    const allowedKeys = new Set([
      'messages',
      'participants',
      'attachments',
      'conversationId',
      'title',
    ]);
    const unexpectedKeys = keys.filter((key) => !allowedKeys.has(key));
    if (!keys.includes('messages') || unexpectedKeys.length > 0) {
      throw new ImportParseError(
        'Invalid JSON export: expected an array of messages or an object with a "messages" key.'
      );
    }

    if (parsed.conversationId !== undefined) {
      if (typeof parsed.conversationId !== 'string') {
        throw new ImportParseError('Invalid JSON export: "conversationId" must be a string.');
      }
      const trimmedId = parsed.conversationId.trim();
      if (trimmedId.length === 0) {
        throw new ImportParseError('Invalid JSON export: "conversationId" must not be empty.');
      }
      if (trimmedId.length > MAX_CONVERSATION_ID_CHARS) {
        // Never echo the value: it may carry information the user did not
        // intend to surface in an error message.
        throw new ImportParseError(
          `Invalid JSON export: "conversationId" exceeds the ${MAX_CONVERSATION_ID_CHARS} character limit.`
        );
      }
      conversationId = trimmedId;
    }

    if (parsed.title !== undefined) {
      if (typeof parsed.title !== 'string') {
        throw new ImportParseError('Invalid JSON export: "title" must be a string.');
      }
      if (parsed.title.length > MAX_CONVERSATION_TITLE_CHARS) {
        throw new ImportParseError(
          `Invalid JSON export: "title" exceeds the ${MAX_CONVERSATION_TITLE_CHARS} character limit.`
        );
      }
      const trimmedTitle = parsed.title.trim();
      if (trimmedTitle.length > 0) {
        title = trimmedTitle;
      }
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
    if (parsed.attachments !== undefined) {
      if (!Array.isArray(parsed.attachments)) {
        throw new ImportParseError('Invalid JSON export: "attachments" must be an array.');
      }
      attachmentItems = parsed.attachments as unknown[];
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
    const participantIds = new Set<string>();
    for (let index = 0; index < participantItems.length; index++) {
      const item = participantItems[index];
      if (!isRecord(item) || typeof item.id !== 'string') {
        throw new ImportParseError(
          'Invalid JSON export: each participant must be an object with a string "id".'
        );
      }
      // Same disjointness rule as message ids: participant ids join messages to
      // senders, so a ":" would let a JSON file claim a generated HTML sender.
      // Never echo the rejected value.
      if (item.id.includes(':')) {
        throw new ImportParseError(
          `Invalid JSON export: participant at index ${index} has an id containing ":".`
        );
      }
      if (item.id.length > MAX_PARTICIPANT_ID_CHARS) {
        throw new ImportParseError(
          `Invalid JSON export: participant at index ${index} has an id longer than ${MAX_PARTICIPANT_ID_CHARS} characters.`
        );
      }
      if (participantIds.has(item.id)) {
        throw new ImportParseError(`Invalid JSON export: duplicate participant id "${item.id}".`);
      }
      participantIds.add(item.id);

      const participant: Participant = { id: item.id };
      if (typeof item.name === 'string') participant.name = item.name;
      if (typeof item.username === 'string') participant.username = item.username;
      participants.push(participant);
    }
  }

  const attachments: Attachment[] = [];
  if (attachmentItems && attachmentItems.length > MAX_ATTACHMENTS) {
    throw new ImportParseError(`Invalid JSON export: too many attachments (> ${MAX_ATTACHMENTS}).`);
  }
  if (attachmentItems) {
    const attachmentIds = new Set<string>();
    for (const item of attachmentItems) {
      if (!isRecord(item) || typeof item.id !== 'string') {
        throw new ImportParseError(
          'Invalid JSON export: each attachment must be an object with a string "id".'
        );
      }
      if (item.id.length === 0) {
        throw new ImportParseError('Invalid JSON export: attachment id must not be empty.');
      }
      if (item.id.length > MAX_ATTACHMENT_ID_CHARS) {
        throw new ImportParseError(
          `Invalid JSON export: attachment id exceeds the ${MAX_ATTACHMENT_ID_CHARS} character limit.`
        );
      }
      if (attachmentIds.has(item.id)) {
        throw new ImportParseError(`Invalid JSON export: duplicate attachment id "${item.id}".`);
      }
      attachmentIds.add(item.id);

      if (typeof item.name !== 'string') {
        throw new ImportParseError(
          `Invalid JSON export: attachment "${item.id}" is missing a string "name".`
        );
      }
      if (item.name.length === 0) {
        throw new ImportParseError(
          `Invalid JSON export: attachment "${item.id}" must not have an empty "name".`
        );
      }
      if (item.name.length > MAX_ATTACHMENT_NAME_CHARS) {
        throw new ImportParseError(
          `Invalid JSON export: attachment "${item.id}" has a name longer than ${MAX_ATTACHMENT_NAME_CHARS} characters.`
        );
      }
      const kind = item.kind;
      if (kind !== 'image' && kind !== 'file') {
        throw new ImportParseError(
          `Invalid JSON export: attachment "${item.id}" has a "kind" that must be "image" or "file".`
        );
      }
      attachments.push({ id: item.id, name: item.name, kind });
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

  const conversation: Conversation = {
    id: 'conv-imported',
    messages,
    participants,
    attachments,
    importWarnings: [],
  };
  if (title !== undefined) {
    conversation.title = title;
  }
  return conversationId !== undefined ? { conversation, conversationId } : { conversation };
}
