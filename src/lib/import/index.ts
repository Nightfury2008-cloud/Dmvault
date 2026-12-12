import type {
  Attachment,
  Conversation,
  ImportWarning,
  Message,
  Participant,
} from '../domain/models';
import { sortMessagesByTimestamp } from '../domain/order';
import type { ImportFile, ImportResult } from './types';
import { ImportParseError } from './errors';
import { parseJsonText } from './json';
import { parseHtmlText } from './html';
import { parseZipContent } from './zip';
import {
  MAX_ATTACHMENTS,
  MAX_IMPORT_FILES,
  MAX_TEXT_FILE_BYTES,
  MAX_TOTAL_IMPORT_BYTES,
  MAX_ZIP_ARCHIVE_BYTES,
} from './limits';
import { decodeUtf8, utf8ByteLength } from './text';

export { parseJsonText } from './json';
export { parseHtmlText } from './html';
export {
  parseZipContent,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_CENTRAL_DIRECTORY_BYTES,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_ENTRY_SIZE,
  MAX_ZIP_NAME_BYTES,
  MAX_ZIP_TOTAL_SIZE,
} from './zip';
export {
  MAX_ATTACHMENT_ID_CHARS,
  MAX_ATTACHMENT_NAME_CHARS,
  MAX_ATTACHMENTS,
  MAX_HTML_MESSAGES,
  MAX_HTML_TAG_TOKENS,
  MAX_IMPORT_FILES,
  MAX_JSON_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_PARTICIPANTS,
  MAX_TEXT_FILE_BYTES,
  MAX_TOTAL_IMPORT_BYTES,
} from './limits';
export { ImportParseError } from './errors';

const SUPPORTED_EXTENSIONS = new Set(['.json', '.html']);

function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  if (index === -1) {
    return '';
  }
  return name.slice(index).toLowerCase();
}

function mergeParticipantMetadata(
  existing: string | undefined,
  incoming: string | undefined,
  field: 'name' | 'username',
  participantId: string
): string | undefined {
  const existingValue = existing && existing.length > 0 ? existing : undefined;
  const incomingValue = incoming && incoming.length > 0 ? incoming : undefined;

  if (
    existingValue !== undefined &&
    incomingValue !== undefined &&
    existingValue !== incomingValue
  ) {
    throw new ImportParseError(
      `Invalid import: participant id "${participantId}" has conflicting ${field}s across files.`
    );
  }

  return existingValue ?? incomingValue;
}

function mergeParticipant(existing: Participant, incoming: Participant): Participant {
  const name = mergeParticipantMetadata(existing.name, incoming.name, 'name', existing.id);
  const username = mergeParticipantMetadata(
    existing.username,
    incoming.username,
    'username',
    existing.id
  );

  const merged: Participant = { id: existing.id };
  if (name !== undefined) merged.name = name;
  if (username !== undefined) merged.username = username;
  return merged;
}

function mergeAttachment(existing: Attachment, incoming: Attachment): Attachment {
  const existingName = existing.name.length > 0 ? existing.name : undefined;
  const incomingName = incoming.name.length > 0 ? incoming.name : undefined;
  if (existingName !== undefined && incomingName !== undefined && existingName !== incomingName) {
    throw new ImportParseError(
      `Invalid import: attachment id "${existing.id}" has conflicting names across files.`
    );
  }
  if (existing.kind !== incoming.kind) {
    throw new ImportParseError(
      `Invalid import: attachment id "${existing.id}" has conflicting kinds across files.`
    );
  }
  return {
    id: existing.id,
    name: existingName ?? incomingName ?? existing.name,
    kind: existing.kind,
  };
}

function mergeConversations(results: Conversation[]): {
  conversation: Conversation;
  warnings: ImportWarning[];
} {
  const warnings: ImportWarning[] = [];
  const seenMessageIds = new Set<string>();
  const messages: Message[] = [];
  const participants = new Map<string, Participant>();
  const attachments = new Map<string, Attachment>();

  for (const result of results) {
    for (const warning of result.importWarnings) {
      warnings.push(warning);
    }
    for (const participant of result.participants) {
      const existing = participants.get(participant.id);
      participants.set(
        participant.id,
        existing === undefined ? participant : mergeParticipant(existing, participant)
      );
    }
    for (const attachment of result.attachments) {
      const existing = attachments.get(attachment.id);
      attachments.set(
        attachment.id,
        existing === undefined ? attachment : mergeAttachment(existing, attachment)
      );
    }
    for (const message of result.messages) {
      if (seenMessageIds.has(message.id)) {
        warnings.push({
          code: 'DUPLICATE_MESSAGE_ID',
          message: `Duplicate message id "${message.id}" was ignored.`,
        });
        continue;
      }
      seenMessageIds.add(message.id);
      messages.push(message);
    }
  }

  if (attachments.size > MAX_ATTACHMENTS) {
    throw new ImportParseError(`Invalid import: too many attachments (> ${MAX_ATTACHMENTS}).`);
  }

  for (const message of messages) {
    if (!participants.has(message.senderId)) {
      // Do not invent a participant name: keep the sender id only.
      participants.set(message.senderId, { id: message.senderId });
    }
  }

  // A message may reference an attachment whose metadata is missing. Warn
  // safely (ids only, never message content) and omit the dangling reference.
  for (const message of messages) {
    if (message.attachmentIds === undefined) {
      continue;
    }
    const missing = new Set<string>();
    const kept = message.attachmentIds.filter((id) => {
      if (attachments.has(id)) {
        return true;
      }
      missing.add(id);
      return false;
    });
    if (missing.size > 0) {
      for (const id of missing) {
        warnings.push({
          code: 'MISSING_ATTACHMENT_METADATA',
          message: `Message "${message.id}" references attachment "${id}" with no metadata; the reference was omitted.`,
        });
      }
      if (kept.length === 0) {
        delete message.attachmentIds;
      } else {
        message.attachmentIds = kept;
      }
    }
  }

  const sortedMessages = sortMessagesByTimestamp(messages);

  return {
    conversation: {
      id: results[0]?.id ?? 'conv-imported',
      messages: sortedMessages,
      participants: Array.from(participants.values()),
      attachments: Array.from(attachments.values()),
      importWarnings: warnings,
    },
    warnings,
  };
}

export function parseImportFile(file: ImportFile): Conversation {
  switch (file.kind) {
    case 'json': {
      if (typeof file.content !== 'string' && file.content.byteLength > MAX_TEXT_FILE_BYTES) {
        throw new ImportParseError(
          `Invalid JSON export: the file is too large (${file.content.byteLength} bytes > ${MAX_TEXT_FILE_BYTES}).`
        );
      }
      const text = typeof file.content === 'string' ? file.content : decodeUtf8(file.content);
      return parseJsonText(text);
    }
    case 'html': {
      if (typeof file.content !== 'string' && file.content.byteLength > MAX_TEXT_FILE_BYTES) {
        throw new ImportParseError(
          `Invalid HTML export: the file is too large (${file.content.byteLength} bytes > ${MAX_TEXT_FILE_BYTES}).`
        );
      }
      const text = typeof file.content === 'string' ? file.content : decodeUtf8(file.content);
      return parseHtmlText(text);
    }
    case 'zip': {
      throw new ImportParseError('Invalid import file: a ZIP must be parsed via parseImportFiles.');
    }
  }
}

export async function parseImportFiles(files: ImportFile[]): Promise<ImportResult> {
  if (files.length > MAX_IMPORT_FILES) {
    throw new ImportParseError(`Invalid import: too many files (> ${MAX_IMPORT_FILES}).`);
  }

  let totalInputBytes = 0;
  for (const file of files) {
    const size =
      typeof file.content === 'string' ? utf8ByteLength(file.content) : file.content.byteLength;
    if (file.kind === 'zip') {
      if (size > MAX_ZIP_ARCHIVE_BYTES) {
        throw new ImportParseError(
          `Invalid ZIP archive: the compressed archive is too large (${size} bytes > ${MAX_ZIP_ARCHIVE_BYTES} bytes).`
        );
      }
    } else if (size > MAX_TEXT_FILE_BYTES) {
      throw new ImportParseError(
        `Invalid ${file.kind.toUpperCase()} export: the file is too large (${size} bytes > ${MAX_TEXT_FILE_BYTES}).`
      );
    }
    totalInputBytes += size;
    if (totalInputBytes > MAX_TOTAL_IMPORT_BYTES) {
      throw new ImportParseError(
        `Invalid import: total file size exceeds ${MAX_TOTAL_IMPORT_BYTES} bytes.`
      );
    }
  }

  const warnings: ImportWarning[] = [];
  const results: Conversation[] = [];

  for (const file of files) {
    if (file.kind === 'zip') {
      let entries;
      try {
        entries = await parseZipContent(file.content as Uint8Array);
      } catch (error) {
        if (error instanceof ImportParseError) {
          throw error;
        }
        throw new ImportParseError(
          `Invalid ZIP archive "${file.name}": ${(error as Error).message}`
        );
      }
      for (const entry of entries) {
        const ext = extensionOf(entry.name);
        if (!SUPPORTED_EXTENSIONS.has(ext)) {
          warnings.push({
            code: 'UNSUPPORTED_ENTRY',
            message: `Entry "${entry.name}" is not a .json or .html file and was skipped.`,
          });
          continue;
        }
        const text = decodeUtf8(entry.data);
        const kind = ext === '.json' ? 'json' : 'html';
        const conversation = parseImportFile({ name: entry.name, kind, content: text });
        results.push(conversation);
      }
    } else {
      results.push(parseImportFile(file));
    }
  }

  if (results.length === 0) {
    return {
      conversation: {
        id: 'conv-imported',
        messages: [],
        participants: [],
        attachments: [],
        importWarnings: [],
      },
      warnings,
    };
  }

  const merged = mergeConversations(results);
  return { conversation: merged.conversation, warnings: [...merged.warnings, ...warnings] };
}
