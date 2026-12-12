import type {
  Attachment,
  Conversation,
  ImportWarning,
  Message,
  Participant,
} from '../domain/models';
import { sortMessagesByTimestamp } from '../domain/order';
import type { ImportFile, ImportResult, ParsedImportSource } from './types';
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
  MAX_CONVERSATION_ID_CHARS,
  MAX_CONVERSATION_TITLE_CHARS,
  MAX_HTML_MESSAGES,
  MAX_HTML_TAG_TOKENS,
  MAX_IMPORT_FILES,
  MAX_JSON_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGE_ID_CHARS,
  MAX_PARTICIPANT_ID_CHARS,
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

/**
 * Exact comparison of the identity-bearing fields of two records that share a
 * message id. Any difference (including an absent vs. present timestamp or
 * attachment reference list) is meaningful and must not be normalized away,
 * so a conflicting duplicate can never silently replace or merge with the
 * record that was imported first.
 */
function identicalDuplicateRecord(a: Message, b: Message): boolean {
  if (a.content !== b.content || a.senderId !== b.senderId || a.timestamp !== b.timestamp) {
    return false;
  }
  const aAttachmentIds = a.attachmentIds;
  const bAttachmentIds = b.attachmentIds;
  if (aAttachmentIds === undefined || bAttachmentIds === undefined) {
    return aAttachmentIds === bAttachmentIds;
  }
  if (aAttachmentIds.length !== bAttachmentIds.length) {
    return false;
  }
  return aAttachmentIds.every((id, index) => id === bAttachmentIds[index]);
}

function mergeConversations(
  results: Conversation[],
  id: string
): {
  conversation: Conversation;
  warnings: ImportWarning[];
} {
  const warnings: ImportWarning[] = [];
  const seenMessages = new Map<string, { message: Message; sourceIndex: number }>();
  const messages: Message[] = [];
  const participants = new Map<string, Participant>();
  const attachments = new Map<string, Attachment>();

  for (let sourceIndex = 0; sourceIndex < results.length; sourceIndex++) {
    const result = results[sourceIndex];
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
    for (let messageIndex = 0; messageIndex < result.messages.length; messageIndex++) {
      const message = result.messages[messageIndex];
      const kept = seenMessages.get(message.id);
      if (kept !== undefined) {
        if (!identicalDuplicateRecord(kept.message, message)) {
          // Fail the whole import closed. The error carries only loop-assigned
          // numeric indices: never the message id, content, sender or any
          // other value that came from the imported files.
          throw new ImportParseError(
            `Invalid import: message record at source ${sourceIndex}, position ${messageIndex} conflicts with an earlier record from source ${kept.sourceIndex}.`
          );
        }
        warnings.push({
          code: 'DUPLICATE_MESSAGE_ID',
          message: `Duplicate message id "${message.id}" was ignored.`,
        });
        continue;
      }
      seenMessages.set(message.id, { message, sourceIndex });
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

  // The first non-empty title in group order wins. Titles are display-only
  // metadata: a disagreement never blocks the merge and never re-identifies
  // the conversation.
  const title = results.map((result) => result.title).find((value) => value !== undefined);

  return {
    conversation: {
      id,
      ...(title !== undefined ? { title } : {}),
      messages: sortedMessages,
      participants: Array.from(participants.values()),
      attachments: Array.from(attachments.values()),
      importWarnings: warnings,
    },
    warnings,
  };
}

function parseSource(file: ImportFile, idNamespace?: string): ParsedImportSource {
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
      return {
        conversation: parseHtmlText(text, idNamespace !== undefined ? { idNamespace } : {}),
      };
    }
    case 'zip': {
      throw new ImportParseError('Invalid import file: a ZIP must be parsed via parseImportFiles.');
    }
  }
}

/**
 * Parses a single JSON or HTML file into one conversation. Direct callers get
 * unnamespaced synthetic HTML ids; parseImportFiles always namespaces them.
 */
export function parseImportFile(file: ImportFile): Conversation {
  return parseSource(file).conversation;
}

interface ImportUnit {
  /** Deterministic parse order within one import; used for id namespacing and as a unique group key. */
  ordinal: number;
  conversation: Conversation;
  /** Explicit identity declared by the source itself, when present. */
  conversationId?: string;
  /** Ordinal of the selected ZIP this entry came from (ZIP entries only). */
  zipFileOrdinal?: number;
  /** Parent directory of the ZIP entry, when it has one (ZIP entries only). */
  directory?: string;
}

function directoryOf(entryName: string): string | undefined {
  const separator = entryName.lastIndexOf('/');
  return separator === -1 ? undefined : entryName.slice(0, separator);
}

/**
 * Grouping precedence:
 * 1. explicit conversationId declared by the source (the only identity that
 *    may merge files across locations or archives),
 * 2. ZIP entry directory, scoped to its archive (two archives with the same
 *    path never merge implicitly),
 * 3. a unique key, so every remaining file becomes its own conversation.
 * A display title is never part of any key.
 */
function groupKeyFor(unit: ImportUnit): string {
  if (unit.conversationId !== undefined) {
    return `id:${unit.conversationId}`;
  }
  if (unit.zipFileOrdinal !== undefined && unit.directory !== undefined) {
    return `zip:${unit.zipFileOrdinal}:${unit.directory}`;
  }
  return `unit:${unit.ordinal}`;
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

  const fileWarnings: ImportWarning[] = [];
  const units: ImportUnit[] = [];
  let nextOrdinal = 0;
  let nextZipFileOrdinal = 0;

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
      const zipFileOrdinal = nextZipFileOrdinal++;
      for (const entry of entries) {
        const ext = extensionOf(entry.name);
        if (!SUPPORTED_EXTENSIONS.has(ext)) {
          fileWarnings.push({
            code: 'UNSUPPORTED_ENTRY',
            message: `Entry "${entry.name}" is not a .json or .html file and was skipped.`,
          });
          continue;
        }
        const text = decodeUtf8(entry.data);
        const kind = ext === '.json' ? 'json' : 'html';
        const parsed = parseSource({ name: entry.name, kind, content: text }, `f${nextOrdinal}`);
        const directory = directoryOf(entry.name);
        units.push({
          ordinal: nextOrdinal,
          conversation: parsed.conversation,
          ...(parsed.conversationId !== undefined ? { conversationId: parsed.conversationId } : {}),
          zipFileOrdinal,
          ...(directory !== undefined ? { directory } : {}),
        });
        nextOrdinal++;
      }
    } else {
      const parsed = parseSource(file, `f${nextOrdinal}`);
      units.push({
        ordinal: nextOrdinal,
        conversation: parsed.conversation,
        ...(parsed.conversationId !== undefined ? { conversationId: parsed.conversationId } : {}),
      });
      nextOrdinal++;
    }
  }

  // Import-wide attachment limit: the union of unique attachment ids across
  // every parsed source must stay within the documented cap, so splitting a
  // large import across several conversations cannot evade the limit.
  const attachmentIdUnion = new Set<string>();
  for (const unit of units) {
    for (const attachment of unit.conversation.attachments) {
      attachmentIdUnion.add(attachment.id);
    }
  }
  if (attachmentIdUnion.size > MAX_ATTACHMENTS) {
    throw new ImportParseError(`Invalid import: too many attachments (> ${MAX_ATTACHMENTS}).`);
  }

  const groups = new Map<string, ImportUnit[]>();
  for (const unit of units) {
    const key = groupKeyFor(unit);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [unit]);
    } else {
      group.push(unit);
    }
  }

  const conversations: Conversation[] = [];
  const groupWarnings: ImportWarning[] = [];
  let conversationNumber = 0;
  for (const group of groups.values()) {
    conversationNumber++;
    const merged = mergeConversations(
      group.map((unit) => unit.conversation),
      `conv-${conversationNumber}`
    );
    conversations.push(merged.conversation);
    groupWarnings.push(...merged.warnings);
  }

  return {
    conversations,
    warnings: [...groupWarnings, ...fileWarnings],
  };
}
