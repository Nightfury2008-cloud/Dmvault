import { describe, expect, it } from 'vitest';
import { syntheticConversation } from '../../src/lib/fixtures/synthetic';
import { assessContext } from '../../src/lib/context/context';
import type { Conversation, MessageSelection } from '../../src/lib/domain/models';

describe('context integrity', () => {
  it('warns when a single message in the middle is selected', () => {
    const selection: MessageSelection = { items: [{ type: 'message', messageId: 'm3' }] };
    const warnings = assessContext(syntheticConversation, selection);
    const codes = warnings.map((w) => w.code);
    expect(codes).toContain('SELECTION_BEGINS_INSIDE');
    expect(codes).toContain('SELECTION_ENDS_INSIDE');
    expect(codes).toContain('MISSING_SURROUNDING_CONTEXT');
  });

  it('does not warn when all messages are selected', () => {
    const selection: MessageSelection = {
      items: [
        { type: 'range', startIndex: 0, endIndex: syntheticConversation.messages.length - 1 },
      ],
    };
    const warnings = assessContext(syntheticConversation, selection);
    expect(warnings).toEqual([]);
  });

  it('warns about a timestamp gap', () => {
    const conversation: Conversation = {
      id: 'conv-gap',
      messages: [
        { id: 'a', timestamp: 1000, senderId: 'p1', content: 'one' },
        { id: 'b', timestamp: 1000 + 2 * 60 * 60 * 1000, senderId: 'p1', content: 'two' },
      ],
      participants: [{ id: 'p1' }],
      attachments: [],
      importWarnings: [],
    };
    const warnings = assessContext(conversation, { items: [] });
    expect(warnings.some((w) => w.code === 'CHRONOLOGY_GAP')).toBe(true);
  });

  it('warns about out-of-order timestamps', () => {
    const conversation: Conversation = {
      id: 'conv-order',
      messages: [
        { id: 'a', timestamp: 2000, senderId: 'p1', content: 'one' },
        { id: 'b', timestamp: 1000, senderId: 'p1', content: 'two' },
      ],
      participants: [{ id: 'p1' }],
      attachments: [],
      importWarnings: [],
    };
    const warnings = assessContext(conversation, { items: [] });
    expect(warnings.some((w) => w.code === 'CHRONOLOGY_OUT_OF_ORDER')).toBe(true);
  });

  it('surfaces import warnings as import limitations', () => {
    const conversation: Conversation = {
      id: 'conv-warn',
      messages: [],
      participants: [],
      attachments: [],
      importWarnings: [{ code: 'UNSUPPORTED_ENTRY', message: 'Entry "x" skipped.' }],
    };
    const warnings = assessContext(conversation, { items: [] });
    expect(warnings).toEqual([{ code: 'IMPORT_LIMITATION', message: 'Entry "x" skipped.' }]);
  });
});
