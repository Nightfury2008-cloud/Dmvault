/**
 * DMVault domain models.
 *
 * These types are framework-agnostic (no React/Next imports) so they can be
 * reused by the web app, tests, and a future mobile app.
 */

export interface Participant {
  id: string;
  name?: string;
  username?: string;
}

export interface Attachment {
  id: string;
  name: string;
  kind: 'image' | 'file';
}

export interface Message {
  id: string;
  timestamp?: number;
  senderId: string;
  content: string;
  attachmentIds?: string[];
}

export interface ImportWarning {
  code: string;
  message: string;
}

export interface Conversation {
  id: string;
  /**
   * Optional display name taken verbatim from an explicit source field.
   * It is never used to decide which files belong to the same conversation
   * and it is never included in a share snapshot.
   */
  title?: string;
  messages: Message[];
  participants: Participant[];
  attachments: Attachment[];
  importWarnings: ImportWarning[];
}

export type SelectionItem =
  { type: 'message'; messageId: string } | { type: 'range'; startIndex: number; endIndex: number };

export interface MessageSelection {
  items: SelectionItem[];
}

export interface RedactionRule {
  find: string | RegExp;
  replaceWith: string;
}

export interface SnapshotMessage {
  id: string;
  timestamp?: number;
  senderId: string;
  content: string;
  attachmentIds?: string[];
}

export interface SnapshotParticipant {
  id: string;
  name?: string;
  username?: string;
}

export interface SnapshotAttachment {
  id: string;
  name: string;
  kind: 'image' | 'file';
}

export interface ShareSnapshot {
  version: 3;
  participants: SnapshotParticipant[];
  messages: SnapshotMessage[];
  attachments: SnapshotAttachment[];
}

export interface SnapshotOptions {
  redactionRules: RedactionRule[];
  hideParticipantNames: boolean;
  hideParticipantUsernames: boolean;
  includeAttachments: boolean;
  excludedAttachmentIds: string[];
}
