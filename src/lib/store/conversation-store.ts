import type { Conversation, ImportWarning } from '../domain/models';

/**
 * Client-only, in-memory conversation store logic.
 *
 * This module is deliberately framework-agnostic (no React, no browser APIs)
 * so the state machine can be unit-tested in isolation. It must never be
 * paired with browser persistence APIs or any network transmission: imported
 * conversation data lives only in the React state created per page load and
 * is gone after a refresh or close.
 */

export interface StoredImport {
  /** Opaque identity of one accepted import within this store session. */
  importId: string;
  /** Monotonic sequence claimed when the import started. */
  sequence: number;
  /** Import-level warnings exactly as produced by the import pipeline. */
  warnings: ImportWarning[];
  /** Store ids of the conversations this import contributed. */
  conversationIds: string[];
}

export interface ConversationStoreState {
  /** Random per-session token; makes ids unique across sessions too. */
  sessionToken: string;
  /** Highest sequence accepted so far (by a commit or a clear). */
  acceptedThrough: number;
  /** All conversations from accepted imports, with store-unique ids. */
  conversations: Conversation[];
  /** Metadata for every accepted import, in acceptance order. */
  imports: StoredImport[];
}

export type ConversationStoreAction =
  | {
      type: 'import/commit';
      sequence: number;
      conversations: Conversation[];
      warnings: ImportWarning[];
    }
  | {
      type: 'store/clear';
      /** Sequences at or below this value are voided (in-flight imports). */
      throughSequence: number;
    };

export function createSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Store-unique conversation id. The per-import `conv-1…conv-N` ids from the
 * import pipeline are never reused across imports; the session token and the
 * import sequence guarantee global uniqueness within this store.
 */
export function buildConversationId(sessionToken: string, sequence: number, index: number): string {
  return `conv-${sessionToken}-${sequence}-${index}`;
}

export function createInitialConversationStoreState(
  sessionToken: string = createSessionToken()
): ConversationStoreState {
  return {
    sessionToken,
    acceptedThrough: 0,
    conversations: [],
    imports: [],
  };
}

export function conversationStoreReducer(
  state: ConversationStoreState,
  action: ConversationStoreAction
): ConversationStoreState {
  switch (action.type) {
    case 'import/commit': {
      if (action.sequence <= state.acceptedThrough) {
        // Stale: a newer import was already accepted, or a clear voided
        // this sequence. Never overwrite newer data with older imports.
        return state;
      }
      const conversations = action.conversations.map((conversation, index) => ({
        ...conversation,
        id: buildConversationId(state.sessionToken, action.sequence, index),
      }));
      const storedImport: StoredImport = {
        importId: `imp-${state.sessionToken}-${action.sequence}`,
        sequence: action.sequence,
        warnings: action.warnings,
        conversationIds: conversations.map((conversation) => conversation.id),
      };
      return {
        ...state,
        acceptedThrough: action.sequence,
        conversations: [...state.conversations, ...conversations],
        imports: [...state.imports, storedImport],
      };
    }
    case 'store/clear': {
      return {
        ...state,
        acceptedThrough: Math.max(state.acceptedThrough, action.throughSequence),
        conversations: [],
        imports: [],
      };
    }
  }
}
