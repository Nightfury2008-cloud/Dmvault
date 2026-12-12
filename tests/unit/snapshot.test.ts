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
    expect(snapshot.version).toBe(3);
    expect(snapshot.messages.map((m) => m.id)).toEqual(['message-1', 'message-2']);
    const m2 = snapshot.messages.find((m) => m.id === 'message-2');
    expect(m2?.content).toBe('Hi Alice, my phone is [redacted]');
    expect(serializeSnapshot(snapshot)).not.toContain('555-1234');
    // m1 has attachment a1, but attachments are excluded here.
    expect(snapshot.messages.find((m) => m.id === 'message-1')?.attachmentIds).toBeUndefined();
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

  it('refuses to build a snapshot when duplicate participant ids are present', () => {
    const conversation = {
      ...syntheticConversation,
      participants: [
        { id: 'p1', name: 'Alice', username: 'alice' },
        { id: 'p1', name: 'Bob', username: 'bob' },
      ],
      messages: [{ id: 'm1', senderId: 'p1', content: 'Alice and Bob' }],
    };

    try {
      buildSnapshot(
        conversation,
        { items: [{ type: 'message', messageId: 'm1' }] },
        { ...baseOptions, hideParticipantNames: true, hideParticipantUsernames: true }
      );
      throw new Error('Expected the snapshot build to be rejected.');
    } catch (error) {
      expect((error as Error).message).toMatch(/duplicate participant id/i);
      expect((error as Error).message).not.toContain('Alice');
      expect((error as Error).message).not.toContain('Bob');
    }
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
    expect(snapshot.messages.find((m) => m.id === 'message-1')?.attachmentIds).toBeUndefined();
    expect(snapshot.messages.find((m) => m.id === 'message-2')?.attachmentIds).toEqual([
      'attachment-1',
    ]);
    expect(snapshot.attachments.map((attachment) => attachment.id)).toEqual(['attachment-1']);
  });

  it('includes attachment metadata only for attachments referenced by selected messages', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, includeAttachments: true }
    );
    expect(snapshot.attachments).toEqual([
      { id: 'attachment-1', name: 'notes.png', kind: 'image' },
    ]);
    expect(snapshot.messages[0].attachmentIds).toEqual(['attachment-1']);
  });

  it('excludes attachments of unselected messages from the snapshot', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, includeAttachments: true }
    );
    const json = serializeSnapshot(snapshot);
    expect(json).not.toContain('file.pdf');
    expect(snapshot.attachments).toHaveLength(1);
  });

  it('omits all attachment metadata when attachments are not included', () => {
    const snapshot = buildSnapshot(syntheticConversation, selection, baseOptions);
    expect(snapshot.attachments).toEqual([]);
  });

  it('produces an empty attachments array and no message attachment references when includeAttachments is false', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      {
        items: [
          { type: 'message', messageId: 'm1' },
          { type: 'message', messageId: 'm4' },
        ],
      },
      { ...baseOptions, includeAttachments: false }
    );
    expect(snapshot.attachments).toEqual([]);
    for (const message of snapshot.messages) {
      expect(message.attachmentIds).toBeUndefined();
    }
    expect(serializeSnapshot(snapshot)).not.toContain('attachmentIds');
    expect(serializeSnapshot(snapshot)).not.toContain('notes.png');
    expect(serializeSnapshot(snapshot)).not.toContain('file.pdf');
  });

  it('remaps an original attachment id that already matches the synthetic pattern', () => {
    const conversation = {
      ...syntheticConversation,
      attachments: [{ id: 'attachment-1', name: 'notes.png', kind: 'image' as const }],
      messages: [
        {
          id: 'm1',
          senderId: 'p1',
          content: 'Hello',
          attachmentIds: ['attachment-1'],
        },
      ],
    };
    const snapshot = buildSnapshot(
      conversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, includeAttachments: true }
    );
    expect(snapshot.attachments).toHaveLength(1);
    expect(snapshot.attachments[0].id).not.toBe('attachment-1');
    expect(snapshot.messages[0].attachmentIds).toEqual([snapshot.attachments[0].id]);
    const json = serializeSnapshot(snapshot);
    expect(json).not.toContain('"attachment-1"');
    expect(json).toContain('"attachment-2"');
  });

  it('keeps generated attachment ids unique when several originals match the synthetic pattern', () => {
    const conversation = {
      ...syntheticConversation,
      attachments: [
        { id: 'attachment-1', name: 'one.png', kind: 'image' as const },
        { id: 'attachment-2', name: 'two.png', kind: 'file' as const },
        { id: 'attachment-3', name: 'three.png', kind: 'image' as const },
        { id: 'a-real', name: 'real.png', kind: 'image' as const },
      ],
      messages: [
        {
          id: 'm1',
          senderId: 'p1',
          content: 'Hello',
          attachmentIds: ['attachment-1', 'attachment-2', 'attachment-3', 'a-real'],
        },
      ],
    };
    const snapshot = buildSnapshot(
      conversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, includeAttachments: true }
    );
    const ids = snapshot.attachments.map((attachment) => attachment.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    for (const original of ['attachment-1', 'attachment-2', 'attachment-3', 'a-real']) {
      expect(ids).not.toContain(original);
    }
    const json = serializeSnapshot(snapshot);
    for (const original of ['attachment-1', 'attachment-2', 'attachment-3', 'a-real']) {
      expect(json).not.toContain(`"${original}"`);
    }
  });

  it('never exposes original attachment ids in snapshot attachment records', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      {
        items: [
          { type: 'message', messageId: 'm1' },
          { type: 'message', messageId: 'm4' },
        ],
      },
      { ...baseOptions, includeAttachments: true }
    );
    const json = serializeSnapshot(snapshot);
    for (const originalId of ['a1', 'a2']) {
      expect(json).not.toContain(`"${originalId}"`);
      expect(snapshot.attachments.map((attachment) => attachment.id)).not.toContain(originalId);
    }
    expect(snapshot.attachments.map((attachment) => attachment.id)).toEqual([
      'attachment-1',
      'attachment-2',
    ]);
  });

  it('includes only metadata fields for attachments, never contents', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      { items: [{ type: 'message', messageId: 'm1' }] },
      { ...baseOptions, includeAttachments: true }
    );
    expect(snapshot.attachments).toHaveLength(1);
    expect(Object.keys(snapshot.attachments[0]).sort()).toEqual(['id', 'kind', 'name']);
    const json = serializeSnapshot(snapshot);
    expect(json).not.toContain('contents');
    expect(json).not.toContain('data:');
  });

  it('is deterministic (same input produces the same serialization)', () => {
    const first = serializeSnapshot(buildSnapshot(syntheticConversation, selection, baseOptions));
    const second = serializeSnapshot(buildSnapshot(syntheticConversation, selection, baseOptions));
    expect(first).toBe(second);
  });
});

describe('snapshot identifier sanitization', () => {
  it('does not include original conversation, participant, message or attachment ids', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      {
        items: [
          { type: 'message', messageId: 'm1' },
          { type: 'message', messageId: 'm4' },
        ],
      },
      { ...baseOptions, includeAttachments: true }
    );
    const json = serializeSnapshot(snapshot);
    for (const originalId of ['conv-synthetic', 'p1', 'p2', 'm1', 'm2', 'a1', 'a2']) {
      expect(json).not.toContain(`"${originalId}"`);
    }
    expect(snapshot.messages.map((message) => message.id)).toEqual(['message-1', 'message-2']);
    expect(snapshot.participants.map((participant) => participant.id)).toEqual([
      'participant-1',
      'participant-2',
    ]);
  });

  it('preserves valid sender and attachment relationships with sanitized ids', () => {
    const snapshot = buildSnapshot(
      syntheticConversation,
      {
        items: [
          { type: 'message', messageId: 'm1' },
          { type: 'message', messageId: 'm4' },
        ],
      },
      { ...baseOptions, includeAttachments: true }
    );
    const participantIds = new Set(snapshot.participants.map((participant) => participant.id));
    for (const message of snapshot.messages) {
      expect(participantIds.has(message.senderId)).toBe(true);
    }
    expect(snapshot.messages[0].attachmentIds).toEqual(['attachment-1']);
    expect(snapshot.messages[1].attachmentIds).toEqual(['attachment-2']);
  });
});
