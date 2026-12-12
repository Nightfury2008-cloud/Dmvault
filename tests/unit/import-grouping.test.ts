import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import {
  ImportParseError,
  MAX_CONVERSATION_ID_CHARS,
  MAX_CONVERSATION_TITLE_CHARS,
  MAX_MESSAGE_ID_CHARS,
  MAX_PARTICIPANT_ID_CHARS,
  parseHtmlText,
  parseImportFiles,
} from '../../src/lib/import';
import type { ImportFile } from '../../src/lib/import/types';

const encoder = new TextEncoder();

function jsonFile(name: string, data: unknown): ImportFile {
  return { name, kind: 'json', content: JSON.stringify(data) };
}

function zipFile(entries: Record<string, string>): ImportFile {
  const encoded: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(entries)) {
    encoded[path] = encoder.encode(text);
  }
  return { name: 'export.zip', kind: 'zip', content: zipSync(encoded) };
}

async function expectConflictRejects(
  run: () => Promise<unknown>,
  forbiddenValues: string[]
): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ImportParseError);
  const message = (caught as Error).message;
  expect(message).toMatch(/conflicts with an earlier record/);
  for (const value of forbiddenValues) {
    expect(message).not.toContain(value);
  }
}

describe('conversation grouping', () => {
  it('keeps separate loose files in separate conversations', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', [{ id: 'm1', sender: 'p1', content: 'One' }]),
      jsonFile('b.json', [{ id: 'm2', sender: 'p2', content: 'Two' }]),
    ]);
    expect(result.conversations).toHaveLength(2);
    expect(result.conversations[0].messages).toHaveLength(1);
    expect(result.conversations[1].messages).toHaveLength(1);
  });

  it('merges loose files that share an explicit conversationId', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', {
        conversationId: 'team-chat',
        messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
      }),
      jsonFile('b.json', {
        conversationId: 'team-chat',
        messages: [{ id: 'm2', sender: 'p1', content: 'Two' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages.map((message) => message.id)).toEqual(['m1', 'm2']);
  });

  it('never merges files that share only a title', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', {
        title: 'Weekend plans',
        messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
      }),
      jsonFile('b.json', {
        title: 'Weekend plans',
        messages: [{ id: 'm2', sender: 'p2', content: 'Two' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
    expect(result.conversations[0].title).toBe('Weekend plans');
    expect(result.conversations[1].title).toBe('Weekend plans');
  });

  it('groups ZIP entries by conversation directory', async () => {
    const result = await parseImportFiles([
      zipFile({
        'inbox/thread-a/one.json': JSON.stringify([{ id: 'm1', sender: 'p1', content: 'One' }]),
        'inbox/thread-a/two.json': JSON.stringify([{ id: 'm2', sender: 'p1', content: 'Two' }]),
        'inbox/thread-b/three.json': JSON.stringify([{ id: 'm3', sender: 'p2', content: 'Three' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
    expect(result.conversations[0].messages).toHaveLength(2);
    expect(result.conversations[1].messages).toHaveLength(1);
  });

  it('keeps root-level ZIP entries in separate conversations', async () => {
    const result = await parseImportFiles([
      zipFile({
        'one.json': JSON.stringify([{ id: 'm1', sender: 'p1', content: 'One' }]),
        'two.json': JSON.stringify([{ id: 'm2', sender: 'p2', content: 'Two' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
  });

  it('does not group the same directory path across different archives', async () => {
    const result = await parseImportFiles([
      zipFile({
        'inbox/thread/x.json': JSON.stringify([{ id: 'm1', sender: 'p1', content: 'One' }]),
      }),
      zipFile({
        'inbox/thread/y.json': JSON.stringify([{ id: 'm2', sender: 'p2', content: 'Two' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
  });

  it('does not merge a loose file with a ZIP entry by location alone', async () => {
    const result = await parseImportFiles([
      jsonFile('loose.json', [{ id: 'm1', sender: 'p1', content: 'One' }]),
      zipFile({
        'inbox/thread/x.json': JSON.stringify([{ id: 'm2', sender: 'p2', content: 'Two' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
  });

  it('merges a loose file with a ZIP entry through explicit conversationId', async () => {
    const result = await parseImportFiles([
      jsonFile('loose.json', {
        conversationId: 'shared-thread',
        messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
      }),
      zipFile({
        'elsewhere/x.json': JSON.stringify({
          conversationId: 'shared-thread',
          messages: [{ id: 'm2', sender: 'p1', content: 'Two' }],
        }),
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages).toHaveLength(2);
  });

  it('gives explicit conversationId precedence over the ZIP directory', async () => {
    const result = await parseImportFiles([
      zipFile({
        'dir-a/one.json': JSON.stringify({
          conversationId: 'declared',
          messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
        }),
        'dir-a/two.json': JSON.stringify([{ id: 'm2', sender: 'p1', content: 'Two' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
    expect(result.conversations[0].messages).toHaveLength(1);
    expect(result.conversations[1].messages).toHaveLength(1);
  });

  it('assigns deterministic opaque conversation ids in first-appearance order', async () => {
    const result = await parseImportFiles([
      jsonFile('first.json', [{ id: 'm1', sender: 'p1', content: 'One' }]),
      jsonFile('second.json', [{ id: 'm2', sender: 'p2', content: 'Two' }]),
    ]);
    expect(result.conversations.map((conversation) => conversation.id)).toEqual([
      'conv-1',
      'conv-2',
    ]);
    for (const conversation of result.conversations) {
      expect(conversation.id).not.toContain('.json');
      expect(conversation.id).not.toContain('first');
      expect(conversation.id).not.toContain('second');
    }
  });

  it('keeps per-conversation import warnings with their conversation', async () => {
    const result = await parseImportFiles([
      zipFile({
        'thread-a/broken.html': '<div class="message">Unclosed block',
        'thread-b/valid.json': JSON.stringify([{ id: 'm1', sender: 'p1', content: 'Fine' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(2);
    expect(
      result.conversations[0].importWarnings.some(
        (warning) => warning.code === 'UNCLOSED_MESSAGE_BLOCK'
      )
    ).toBe(true);
    expect(result.conversations[1].importWarnings).toHaveLength(0);
    expect(
      result.warnings.filter((warning) => warning.code === 'UNCLOSED_MESSAGE_BLOCK')
    ).toHaveLength(1);
  });

  it('keeps the first non-empty title when a group has several', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', {
        conversationId: 'titled',
        title: 'First title',
        messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
      }),
      jsonFile('b.json', {
        conversationId: 'titled',
        title: 'Second title',
        messages: [{ id: 'm2', sender: 'p1', content: 'Two' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].title).toBe('First title');
  });

  it('treats a whitespace-only title as absent', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', {
        title: '   ',
        messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].title).toBeUndefined();
  });
});

describe('explicit conversation identity validation', () => {
  it('rejects a non-string conversationId', async () => {
    await expect(
      parseImportFiles([jsonFile('a.json', { conversationId: 42, messages: [] })])
    ).rejects.toThrow(/conversationId" must be a string/i);
  });

  it('rejects an empty conversationId', async () => {
    await expect(
      parseImportFiles([jsonFile('a.json', { conversationId: '   ', messages: [] })])
    ).rejects.toThrow(/conversationId" must not be empty/i);
  });

  it('rejects an oversized conversationId without echoing it', async () => {
    const marker = 'SECRET_CONV_ID_';
    const oversized = marker + 'x'.repeat(MAX_CONVERSATION_ID_CHARS);
    try {
      await parseImportFiles([jsonFile('a.json', { conversationId: oversized, messages: [] })]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/character limit/i);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('rejects a non-string title', async () => {
    await expect(
      parseImportFiles([jsonFile('a.json', { title: 7, messages: [] })])
    ).rejects.toThrow(/title" must be a string/i);
  });

  it('rejects an oversized title without echoing it', async () => {
    const marker = 'SECRET_TITLE_';
    const oversized = marker + 'y'.repeat(MAX_CONVERSATION_TITLE_CHARS);
    try {
      await parseImportFiles([jsonFile('a.json', { title: oversized, messages: [] })]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/character limit/i);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('still rejects an object without a messages key when conversationId is present', async () => {
    await expect(
      parseImportFiles([jsonFile('a.json', { conversationId: 'x', participants: [] })])
    ).rejects.toThrow(ImportParseError);
  });
});

describe('HTML synthetic id namespacing', () => {
  it('gives unique message and sender ids across HTML files in one conversation', async () => {
    const html = '<div class="message">Hello</div><div class="message">World</div>';
    const result = await parseImportFiles([
      zipFile({ 'thread/one.html': html, 'thread/two.html': html }),
    ]);
    expect(result.conversations).toHaveLength(1);
    const messages = result.conversations[0].messages;
    expect(messages).toHaveLength(4);
    expect(new Set(messages.map((message) => message.id)).size).toBe(4);
    expect(new Set(messages.map((message) => message.senderId)).size).toBe(4);
    expect(result.warnings.some((warning) => warning.code === 'DUPLICATE_MESSAGE_ID')).toBe(false);
  });

  it('keeps JSON and HTML ids distinct in the same conversation', async () => {
    const result = await parseImportFiles([
      zipFile({
        'thread/a.json': JSON.stringify([{ id: 'msg-1', sender: 'p1', content: 'From JSON' }]),
        'thread/b.html': '<div class="message">From HTML</div>',
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages).toHaveLength(2);
    expect(result.warnings.some((warning) => warning.code === 'DUPLICATE_MESSAGE_ID')).toBe(false);
  });

  it('uses legacy ids when no namespace is provided', () => {
    const conversation = parseHtmlText(
      '<div class="message">One</div><div class="message">Two</div>'
    );
    expect(conversation.messages[0].id).toBe('msg-1');
    expect(conversation.messages[0].senderId).toBe('sender-1');
    expect(conversation.messages[1].id).toBe('msg-2');
  });

  it('prefixes synthetic ids with the provided namespace', () => {
    const conversation = parseHtmlText('<div class="message">One</div>', {
      idNamespace: 'f7',
    });
    expect(conversation.messages[0].id).toBe('f7:msg-1');
    expect(conversation.messages[0].senderId).toBe('f7:sender-1');
  });
});

describe('HTML to JSON identity collision prevention', () => {
  it('rejects a crafted JSON message id targeting a generated HTML id', async () => {
    try {
      await parseImportFiles([
        zipFile({
          'c/crafted.json': JSON.stringify({
            messages: [{ id: 'f1:msg-1', sender: 'evil', content: 'FORGED REPLACEMENT' }],
          }),
          'c/real.html': '<div class="message">REAL MESSAGE</div>',
        }),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/id containing ":"/);
      expect((error as Error).message).not.toContain('f1:msg-1');
      expect((error as Error).message).not.toContain('FORGED REPLACEMENT');
    }
  });

  it('rejects a namespace-spray JSON targeting several generated HTML ids', async () => {
    const spray = Array.from({ length: 6 }, (_, index) => ({
      id: `f${index}:msg-1`,
      sender: 'evil',
      content: `FORGED ${index}`,
    }));
    try {
      await parseImportFiles([
        zipFile({
          'c/crafted.json': JSON.stringify({ messages: spray }),
          'c/real.html': '<div class="message">REAL MESSAGE</div>',
        }),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/id containing ":"/);
      expect((error as Error).message).not.toContain('FORGED');
    }
  });

  it('rejects a crafted participant id targeting a generated HTML sender', async () => {
    try {
      await parseImportFiles([
        zipFile({
          'c/real.html': '<div class="message">REAL MESSAGE</div>',
          'c/meta.json': JSON.stringify({
            messages: [],
            participants: [{ id: 'f0:sender-1', name: 'Alice (spoofed)', username: 'alice' }],
          }),
        }),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/participant at index 0 has an id containing ":"/);
      expect((error as Error).message).not.toContain('spoofed');
    }
  });

  it('rejects a message sender targeting a generated HTML sender id', async () => {
    await expect(
      parseImportFiles([jsonFile('a.json', [{ id: 'm1', sender: 'f0:sender-1', content: 'x' }])])
    ).rejects.toThrow(/sender containing ":"/);
  });

  it('keeps a genuine HTML import working when no JSON id impersonates it', async () => {
    const result = await parseImportFiles([
      zipFile({
        'c/real.html': '<div class="message">REAL MESSAGE</div>',
        'c/notes.json': JSON.stringify([{ id: 'note-1', sender: 'p1', content: 'Side note' }]),
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages).toHaveLength(2);
    expect(result.warnings).toHaveLength(0);
  });
});

describe('JSON message and participant id validation', () => {
  it('accepts a message id, sender and participant id of exactly 256 characters', async () => {
    const messageId = 'm'.repeat(MAX_MESSAGE_ID_CHARS);
    const sender = 's'.repeat(MAX_PARTICIPANT_ID_CHARS);
    const participantId = 'p'.repeat(MAX_PARTICIPANT_ID_CHARS);
    const result = await parseImportFiles([
      jsonFile('a.json', {
        messages: [{ id: messageId, sender, content: 'Hello' }],
        participants: [{ id: participantId, name: 'Pat' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages[0].id).toBe(messageId);
    expect(result.conversations[0].messages[0].senderId).toBe(sender);
    expect(result.conversations[0].participants[0].id).toBe(participantId);
  });

  it('rejects a message id longer than 256 characters without echoing it', async () => {
    const marker = 'SECRET_MSG_ID_';
    const oversized = marker + 'x'.repeat(MAX_MESSAGE_ID_CHARS);
    try {
      await parseImportFiles([jsonFile('a.json', [{ id: oversized, sender: 'p1', content: 'x' }])]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/id longer than 256 characters/);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('rejects a sender longer than 256 characters without echoing it', async () => {
    const marker = 'SECRET_SENDER_';
    const oversized = marker + 'x'.repeat(MAX_PARTICIPANT_ID_CHARS);
    try {
      await parseImportFiles([jsonFile('a.json', [{ id: 'm1', sender: oversized, content: 'x' }])]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/sender longer than 256 characters/);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('rejects a participant id longer than 256 characters without echoing it', async () => {
    const marker = 'SECRET_PARTICIPANT_';
    const oversized = marker + 'x'.repeat(MAX_PARTICIPANT_ID_CHARS);
    try {
      await parseImportFiles([
        jsonFile('a.json', { messages: [], participants: [{ id: oversized }] }),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/participant at index 0 has an id longer than/);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('rejects a message id containing ":" without echoing it', async () => {
    const marker = 'SECRET_MSG';
    try {
      await parseImportFiles([
        jsonFile('a.json', [{ id: `${marker}:x`, sender: 'p1', content: 'x' }]),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/id containing ":"/);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('rejects a participant id containing ":" without echoing it', async () => {
    const marker = 'SECRET_PART';
    try {
      await parseImportFiles([
        jsonFile('a.json', { messages: [], participants: [{ id: `${marker}:x` }] }),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/participant at index 0 has an id containing ":"/);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it('still allows ":" inside conversationId', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', {
        conversationId: 'thread:2024',
        messages: [{ id: 'm1', sender: 'p1', content: 'One' }],
      }),
      jsonFile('b.json', {
        conversationId: 'thread:2024',
        messages: [{ id: 'm2', sender: 'p1', content: 'Two' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages).toHaveLength(2);
  });

  it('accepts a well-formed import with messages, participants and attachments', async () => {
    const result = await parseImportFiles([
      jsonFile('a.json', {
        messages: [{ id: 'm1', sender: 'p1', content: 'Hi', attachmentIds: ['a1'] }],
        participants: [{ id: 'p1', name: 'Alice' }],
        attachments: [{ id: 'a1', name: 'pic.png', kind: 'image' }],
      }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages).toHaveLength(1);
    expect(result.conversations[0].participants).toEqual([{ id: 'p1', name: 'Alice' }]);
    expect(result.conversations[0].attachments).toHaveLength(1);
    expect(result.warnings).toHaveLength(0);
  });
});

describe('duplicate message record conflicts', () => {
  it('fails closed when two files under one conversationId carry different content for one id', async () => {
    await expectConflictRejects(
      () =>
        parseImportFiles([
          jsonFile('attack.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'FORGED FIRST' }],
          }),
          jsonFile('victim.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'VICTIM ORIGINAL' }],
          }),
        ]),
      ['m1', 'FORGED FIRST', 'VICTIM ORIGINAL']
    );
  });

  it('fails closed when a ZIP directory holds conflicting records for one id', async () => {
    await expectConflictRejects(
      () =>
        parseImportFiles([
          zipFile({
            'c/attack.json': JSON.stringify([{ id: 'm1', sender: 'p1', content: 'FORGED IN ZIP' }]),
            'c/victim.json': JSON.stringify([
              { id: 'm1', sender: 'p1', content: 'VICTIM ORIGINAL' },
            ]),
          }),
        ]),
      ['m1', 'FORGED IN ZIP', 'VICTIM ORIGINAL']
    );
  });

  it('fails closed when the same id arrives with a different sender', async () => {
    await expectConflictRejects(
      () =>
        parseImportFiles([
          jsonFile('attack.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'attacker-p', content: 'SAME TEXT' }],
          }),
          jsonFile('victim.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'victim-p', content: 'SAME TEXT' }],
          }),
        ]),
      ['m1', 'attacker-p', 'victim-p', 'SAME TEXT']
    );
  });

  it('fails closed when the same id arrives with a different timestamp', async () => {
    await expectConflictRejects(
      () =>
        parseImportFiles([
          jsonFile('a.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same', timestamp: 1000 }],
          }),
          jsonFile('b.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same', timestamp: 2000 }],
          }),
        ]),
      ['m1', 'Same', '1000', '2000']
    );
    await expectConflictRejects(
      () =>
        parseImportFiles([
          jsonFile('a.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same' }],
          }),
          jsonFile('b.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same', timestamp: 1000 }],
          }),
        ]),
      ['m1', 'Same', '1000']
    );
  });

  it('fails closed when the same id arrives with different attachment references', async () => {
    await expectConflictRejects(
      () =>
        parseImportFiles([
          jsonFile('a.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same', attachmentIds: ['a1'] }],
          }),
          jsonFile('b.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same', attachmentIds: ['a2'] }],
          }),
        ]),
      ['m1', 'Same', 'a1', 'a2']
    );
    await expectConflictRejects(
      () =>
        parseImportFiles([
          jsonFile('a.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same' }],
          }),
          jsonFile('b.json', {
            conversationId: 'shared',
            messages: [{ id: 'm1', sender: 'p1', content: 'Same', attachmentIds: ['a1'] }],
          }),
        ]),
      ['m1', 'Same', 'a1']
    );
  });

  it('deduplicates exact duplicate records with the existing warning', async () => {
    const first = { id: 'm1', sender: 'p1', content: 'SAME' };
    const second = { id: 'm2', sender: 'p1', content: 'TWO' };
    const result = await parseImportFiles([
      jsonFile('a.json', { conversationId: 'shared', messages: [first, second] }),
      jsonFile('b.json', { conversationId: 'shared', messages: [first, second] }),
    ]);
    expect(result.conversations).toHaveLength(1);
    expect(result.conversations[0].messages.map((message) => message.id)).toEqual(['m1', 'm2']);
    expect(
      result.warnings.filter((warning) => warning.code === 'DUPLICATE_MESSAGE_ID')
    ).toHaveLength(2);
  });
});

describe('import-wide attachment limit', () => {
  it('rejects more than 500 unique attachment ids split across separate conversations', async () => {
    const makeAttachments = (prefix: string, start: number, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${prefix}${start + index}`,
        name: `file-${start + index}.png`,
        kind: 'image' as const,
      }));
    await expect(
      parseImportFiles([
        jsonFile('a.json', { messages: [], attachments: makeAttachments('a', 0, 250) }),
        jsonFile('b.json', { messages: [], attachments: makeAttachments('b', 250, 251) }),
      ])
    ).rejects.toThrow(/too many attachments/i);
  });
});
