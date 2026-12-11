import { describe, expect, it } from 'vitest';
import { syntheticConversation } from '../../src/lib/fixtures/synthetic';
import { buildSnapshot, serializeSnapshot } from '../../src/lib/snapshot/snapshot';
import type { MessageSelection, SnapshotOptions } from '../../src/lib/domain/models';

const selection: MessageSelection = {
  items: [
    { type: 'message', messageId: 'm1' },
    { type: 'message', messageId: 'm2' },
  ],
};

const baseOptions: SnapshotOptions = {
  redactionRules: [{ find: '555-1234', replaceWith: '[redacted]' }],
  hideParticipantNames: false,
  hideParticipantUsernames: false,
  includeAttachments: false,
  excludedAttachmentIds: [],
};

describe('snapshot generation', () => {
  it('contains only selected messages, with redaction applied', () => {
    const snapshot = buildSnapshot(syntheticConversation, selection, baseOptions);
    expect(snapshot.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    const m2 = snapshot.messages.find((m) => m.id === 'm2');
    expect(m2?.content).toBe('Hi Alice, my phone is [redacted]');
    expect(serializeSnapshot(snapshot)).not.toContain('555-1234');
    // m1 has attachment a1, but attachments are excluded here.
    expect(snapshot.messages.find((m) => m.id === 'm1')?.attachmentIds).toBeUndefined();
  });

  it('never includes unselected message content in the serialized snapshot', () => {
    const snapshot = buildSnapshot(syntheticConversation, selection, baseOptions);
    const json = serializeSnapshot(snapshot);
    expect(json).not.toContain('Doing great');
    expect(json).not.toContain('See you later');
    expect(json).not.toContain('Goodbye');
  });

  it('omits redacted hidden participant names and usernames when requested', () => {
    const hideOptions: SnapshotOptions = {
      ...baseOptions,
      hideParticipantNames: true,
      hideParticipantUsernames: true,
    };
    const snapshot = buildSnapshot(
      syntheticConversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      hideOptions
    );
    expect(snapshot.participants[0].name).toBeUndefined();
    expect(snapshot.participants[0].username).toBeUndefined();
  });

  it('redacts hidden usernames from message text', () => {
    const conversation = {
      ...syntheticConversation,
      participants: [{ id: 'p1', name: 'Alice', username: 'alice' }],
      messages: [{ id: 'm1', senderId: 'p1', content: 'The username is alice, not a trap.' }],
    };
    const snapshot = buildSnapshot(
      conversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, hideParticipantUsernames: true }
    );
    expect(snapshot.messages[0].content).toBe('The username is [redacted], not a trap.');
    expect(serializeSnapshot(snapshot)).not.toContain('alice');
  });

  it('redacts hidden participant names from message text', () => {
    const conversation = {
      ...syntheticConversation,
      participants: [{ id: 'p1', name: 'Alice', username: 'alice' }],
      messages: [{ id: 'm1', senderId: 'p1', content: 'Alice said hello to Alice.' }],
    };
    const snapshot = buildSnapshot(
      conversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, hideParticipantNames: true }
    );
    expect(snapshot.messages[0].content).toBe('[redacted] said hello to [redacted].');
    expect(serializeSnapshot(snapshot)).not.toContain('Alice');
  });

  it('respects excluded attachment ids', () => {
    const options: SnapshotOptions = {
      ...baseOptions,
      includeAttachments: true,
      excludedAttachmentIds: ['a1'],
    };
    const selection: MessageSelection = {
      items: [
        { type: 'message', messageId: 'm1' },
        { type: 'message', messageId: 'm4' },
      ],
    };
    const snapshot = buildSnapshot(syntheticConversation, selection, options);
    expect(snapshot.messages.find((m) => m.id === 'm1')?.attachmentIds).toBeUndefined();
    expect(snapshot.messages.find((m) => m.id === 'm4')?.attachmentIds).toEqual(['a2']);
  });

  it('is deterministic (same input produces the same serialization)', () => {
    const first = serializeSnapshot(buildSnapshot(syntheticConversation, selection, baseOptions));
    const second = serializeSnapshot(buildSnapshot(syntheticConversation, selection, baseOptions));
    expect(first).toBe(second);
  });
});
