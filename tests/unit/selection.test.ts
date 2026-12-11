import { describe, expect, it } from 'vitest';
import { syntheticConversation } from '../../src/lib/fixtures/synthetic';
import {
  countSelected,
  getSelectedMessages,
  isMessageSelected,
  isValidRange,
} from '../../src/lib/selection/selection';
import type { MessageSelection } from '../../src/lib/domain/models';

describe('selection helpers', () => {
  it('selects individual messages', () => {
    const selection: MessageSelection = {
      items: [
        { type: 'message', messageId: 'm1' },
        { type: 'message', messageId: 'm3' },
      ],
    };
    expect(countSelected(syntheticConversation, selection)).toBe(2);
    expect(getSelectedMessages(syntheticConversation, selection).map((m) => m.id)).toEqual([
      'm1',
      'm3',
    ]);
    expect(isMessageSelected('m1', syntheticConversation, selection)).toBe(true);
    expect(isMessageSelected('m2', syntheticConversation, selection)).toBe(false);
  });

  it('selects a contiguous range (inclusive)', () => {
    const selection: MessageSelection = {
      items: [{ type: 'range', startIndex: 0, endIndex: 1 }],
    };
    expect(countSelected(syntheticConversation, selection)).toBe(2);
    expect(getSelectedMessages(syntheticConversation, selection).map((m) => m.id)).toEqual([
      'm1',
      'm2',
    ]);
  });

  it('ignores invalid ranges', () => {
    expect(
      isValidRange({ startIndex: 0, endIndex: 99 }, syntheticConversation.messages.length)
    ).toBe(false);
    expect(
      isValidRange({ startIndex: 3, endIndex: 1 }, syntheticConversation.messages.length)
    ).toBe(false);
    const selection: MessageSelection = { items: [{ type: 'range', startIndex: 5, endIndex: 99 }] };
    expect(countSelected(syntheticConversation, selection)).toBe(0);
  });
});
