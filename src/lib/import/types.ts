import type { Conversation, ImportWarning } from '../domain/models';

export type ImportFileKind = 'json' | 'html' | 'zip';

export interface ImportFile {
  name: string;
  kind: ImportFileKind;
  content: string | Uint8Array;
}

export interface ImportResult {
  conversation: Conversation;
  warnings: ImportWarning[];
}
