'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import type { ImportResult } from '../lib/import/types';
import {
  conversationStoreReducer,
  createInitialConversationStoreState,
  type ConversationStoreState,
} from '../lib/store/conversation-store';

export interface ConversationStoreValue {
  state: ConversationStoreState;
  /** Claims the next monotonic import sequence; call before parsing starts. */
  beginImport: () => number;
  /**
   * Commits a parsed import result. Returns false when the sequence is stale
   * (a newer import or a clear was already accepted) and nothing was stored.
   */
  commitImport: (sequence: number, result: ImportResult) => boolean;
  /** Removes every stored conversation and import, and voids in-flight imports. */
  clearImportedData: () => void;
}

const ConversationStoreContext = createContext<ConversationStoreValue | null>(null);

export function ConversationStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(conversationStoreReducer, undefined, () =>
    createInitialConversationStoreState()
  );
  const sequenceRef = useRef(0);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  });

  const beginImport = useCallback(() => {
    sequenceRef.current += 1;
    return sequenceRef.current;
  }, []);

  const commitImport = useCallback((sequence: number, result: ImportResult) => {
    if (sequence <= stateRef.current.acceptedThrough) {
      return false;
    }
    dispatch({
      type: 'import/commit',
      sequence,
      conversations: result.conversations,
      warnings: result.warnings,
    });
    return true;
  }, []);

  const clearImportedData = useCallback(() => {
    dispatch({ type: 'store/clear', throughSequence: sequenceRef.current });
  }, []);

  const value = useMemo(
    () => ({ state, beginImport, commitImport, clearImportedData }),
    [state, beginImport, commitImport, clearImportedData]
  );

  return (
    <ConversationStoreContext.Provider value={value}>{children}</ConversationStoreContext.Provider>
  );
}

export function useConversationStore(): ConversationStoreValue {
  const value = useContext(ConversationStoreContext);
  if (value === null) {
    throw new Error('useConversationStore must be used within a ConversationStoreProvider.');
  }
  return value;
}
