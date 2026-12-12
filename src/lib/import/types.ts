import type { Conversation, ImportWarning } from '../domain/models';

export type ImportFileKind = 'json' | 'html' | 'zip';

export interface ImportFile {
  name: string;
  kind: ImportFileKind;
  content: string | Uint8Array;
}

/**
 * The result of parsing one source file (or one ZIP entry) before grouping.
 * `conversationId` is only ever set when the source declares an explicit,
 * reliable conversation identity; a display title never qualifies.
 */
export interface ParsedImportSource {
  conversation: Conversation;
  conversationId?: string;
}

export interface ImportResult {
  conversations: Conversation[];
  warnings: ImportWarning[];
}
