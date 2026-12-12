import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildConversationId,
  conversationStoreReducer,
  createInitialConversationStoreState,
  type ConversationStoreAction,
} from '../../src/lib/store/conversation-store';
import {
  ConversationStoreProvider,
  useConversationStore,
} from '../../src/components/conversation-store-provider';
import type { Conversation } from '../../src/lib/domain/models';
import type { ImportResult } from '../../src/lib/import/types';

function sampleConversation(id: string, content: string): Conversation {
  return {
    id,
    title: 'Sample title',
    messages: [{ id: 'm1', timestamp: 1000, senderId: 'p1', content }],
    participants: [{ id: 'p1', name: 'Pat' }],
    attachments: [],
    importWarnings: [{ code: 'UNCLOSED_MESSAGE_BLOCK', message: 'A parser note.' }],
  };
}

function commit(
  sequence: number,
  conversations: Conversation[],
  warnings: ImportResult['warnings'] = []
): ConversationStoreAction {
  return { type: 'import/commit', sequence, conversations, warnings };
}

describe('conversation store initialization', () => {
  it('starts empty', () => {
    const state = createInitialConversationStoreState('session-a');
    expect(state.conversations).toEqual([]);
    expect(state.imports).toEqual([]);
    expect(state.acceptedThrough).toBe(0);
    expect(state.sessionToken).toBe('session-a');
  });
});

describe('successful imports populate the store', () => {
  it('appends conversations, rewrites ids and preserves metadata', () => {
    const initial = createInitialConversationStoreState('session-a');
    const state = conversationStoreReducer(
      initial,
      commit(
        1,
        [sampleConversation('conv-1', 'Hello')],
        [{ code: 'UNSUPPORTED_ENTRY', message: 'Entry "x" skipped.' }]
      )
    );
    expect(state.conversations).toHaveLength(1);
    expect(state.conversations[0].id).toBe(buildConversationId('session-a', 1, 0));
    expect(state.conversations[0].id).not.toBe('conv-1');
    expect(state.conversations[0].title).toBe('Sample title');
    expect(state.conversations[0].messages).toEqual([
      { id: 'm1', timestamp: 1000, senderId: 'p1', content: 'Hello' },
    ]);
    expect(state.conversations[0].participants).toEqual([{ id: 'p1', name: 'Pat' }]);
    expect(state.conversations[0].importWarnings).toEqual([
      { code: 'UNCLOSED_MESSAGE_BLOCK', message: 'A parser note.' },
    ]);
    expect(state.imports).toHaveLength(1);
    expect(state.imports[0].warnings).toEqual([
      { code: 'UNSUPPORTED_ENTRY', message: 'Entry "x" skipped.' },
    ]);
    expect(state.imports[0].conversationIds).toEqual([state.conversations[0].id]);
    expect(state.acceptedThrough).toBe(1);
  });

  it('keeps multiple conversations from one import distinct', () => {
    const initial = createInitialConversationStoreState('session-a');
    const state = conversationStoreReducer(
      initial,
      commit(1, [sampleConversation('conv-1', 'One'), sampleConversation('conv-2', 'Two')])
    );
    expect(state.conversations).toHaveLength(2);
    const ids = state.conversations.map((conversation) => conversation.id);
    expect(new Set(ids).size).toBe(2);
    expect(state.conversations[0].messages[0].content).toBe('One');
    expect(state.conversations[1].messages[0].content).toBe('Two');
    expect(state.imports[0].conversationIds).toEqual(ids);
  });
});

describe('repeated imports cannot collide or overwrite', () => {
  it('never reuses per-import conv ids across imports', () => {
    let state = createInitialConversationStoreState('session-a');
    state = conversationStoreReducer(state, commit(1, [sampleConversation('conv-1', 'First')]));
    state = conversationStoreReducer(state, commit(2, [sampleConversation('conv-1', 'Second')]));
    expect(state.conversations).toHaveLength(2);
    const ids = state.conversations.map((conversation) => conversation.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids).not.toContain('conv-1');
    expect(state.conversations.map((conversation) => conversation.messages[0].content)).toEqual([
      'First',
      'Second',
    ]);
    expect(state.imports.map((storedImport) => storedImport.sequence)).toEqual([1, 2]);
  });

  it('ignores a stale commit from an older import', () => {
    const initial = createInitialConversationStoreState('session-a');
    const newer = conversationStoreReducer(
      initial,
      commit(2, [sampleConversation('conv-1', 'New')])
    );
    const afterStale = conversationStoreReducer(
      newer,
      commit(1, [sampleConversation('conv-1', 'Old')])
    );
    expect(afterStale).toBe(newer);
    expect(afterStale.conversations).toHaveLength(1);
    expect(afterStale.conversations[0].messages[0].content).toBe('New');
    expect(afterStale.imports).toHaveLength(1);
    expect(afterStale.acceptedThrough).toBe(2);
  });
});

describe('clear/reset', () => {
  it('removes all imported conversations and import metadata', () => {
    let state = createInitialConversationStoreState('session-a');
    state = conversationStoreReducer(
      state,
      commit(1, [sampleConversation('conv-1', 'One'), sampleConversation('conv-2', 'Two')])
    );
    state = conversationStoreReducer(state, { type: 'store/clear', throughSequence: 1 });
    expect(state.conversations).toEqual([]);
    expect(state.imports).toEqual([]);
  });

  it('voids in-flight imports claimed before the clear', () => {
    let state = createInitialConversationStoreState('session-a');
    state = conversationStoreReducer(state, commit(1, [sampleConversation('conv-1', 'Kept')]));
    state = conversationStoreReducer(state, { type: 'store/clear', throughSequence: 2 });
    expect(state.conversations).toEqual([]);
    const afterStaleCommit = conversationStoreReducer(
      state,
      commit(2, [sampleConversation('conv-1', 'In-flight')])
    );
    expect(afterStaleCommit).toBe(state);
    expect(afterStaleCommit.conversations).toEqual([]);
  });

  it('accepts a new import after a clear', () => {
    let state = createInitialConversationStoreState('session-a');
    state = conversationStoreReducer(state, commit(1, [sampleConversation('conv-1', 'Old')]));
    state = conversationStoreReducer(state, { type: 'store/clear', throughSequence: 1 });
    state = conversationStoreReducer(state, commit(2, [sampleConversation('conv-1', 'New')]));
    expect(state.conversations).toHaveLength(1);
    expect(state.conversations[0].messages[0].content).toBe('New');
  });
});

describe('empty and failed imports', () => {
  it('keeps existing data when an import contributes no conversations', () => {
    let state = createInitialConversationStoreState('session-a');
    state = conversationStoreReducer(state, commit(1, [sampleConversation('conv-1', 'Kept')]));
    state = conversationStoreReducer(state, commit(2, []));
    expect(state.conversations).toHaveLength(1);
    expect(state.conversations[0].messages[0].content).toBe('Kept');
    expect(state.imports).toHaveLength(2);
    expect(state.imports[1].conversationIds).toEqual([]);
    expect(state.acceptedThrough).toBe(2);
  });

  it('leaves the state reference untouched for rejected actions', () => {
    const initial = createInitialConversationStoreState('session-a');
    const cleared = conversationStoreReducer(initial, {
      type: 'store/clear',
      throughSequence: 0,
    });
    const stale = commit(0, [sampleConversation('conv-1', 'Nothing')]);
    expect(conversationStoreReducer(cleared, stale)).toBe(cleared);
  });
});

describe('provider wiring', () => {
  function Probe() {
    const { state } = useConversationStore();
    return createElement('div', null, `${state.conversations.length}:${state.imports.length}`);
  }

  it('renders an empty store to consumers', () => {
    const html = renderToStaticMarkup(
      createElement(ConversationStoreProvider, null, createElement(Probe))
    );
    expect(html).toContain('0:0');
  });

  it('throws when the hook is used without a provider', () => {
    expect(() => renderToStaticMarkup(createElement(Probe))).toThrow(/ConversationStoreProvider/);
  });
});
