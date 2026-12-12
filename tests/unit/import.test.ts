import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { parseImportFiles, ImportParseError, MAX_ATTACHMENTS } from '../../src/lib/import';
import { crc32, MAX_ZIP_ENTRY_SIZE } from '../../src/lib/import/zip';
import type { ImportFile, ImportResult } from '../../src/lib/import/types';
import type { Conversation } from '../../src/lib/domain/models';

const jsonContent = JSON.stringify([
  { id: 'm1', timestamp: 1000, sender: 'p1', content: 'Hello' },
  { id: 'm2', sender: 'p2', content: 'Hi' },
]);

const htmlContent = '<div class="message">Hello there</div><div class="message">Hi Alice</div>';

function asImportFile(
  name: string,
  kind: 'json' | 'html' | 'zip',
  content: string | Uint8Array
): ImportFile {
  return { name, kind, content };
}

function encoder(): TextEncoder {
  return new TextEncoder();
}

function onlyConversation(result: ImportResult): Conversation {
  expect(result.conversations).toHaveLength(1);
  return result.conversations[0];
}

interface RawZipEntry {
  name: string;
  data: Uint8Array;
  crc?: number;
}

/**
 * Builds a minimal stored (uncompressed) ZIP archive. Unlike fflate's
 * zipSync it allows duplicate entry names and an intentionally wrong CRC,
 * which is needed to exercise the parser's security checks.
 */
function buildZip(entries: RawZipEntry[]): Uint8Array {
  const nameEncoder = encoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBytes = nameEncoder.encode(entry.name);
    const checksum = entry.crc ?? crc32(entry.data);

    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, entry.data.length, true);
    localView.setUint32(22, entry.data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, entry.data.length, true);
    centralView.setUint32(24, entry.data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    localOffset += local.length + entry.data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const endOfCentral = new Uint8Array(22);
  const endView = new DataView(endOfCentral.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  const all = [...localParts, ...centralParts, endOfCentral];
  const total = all.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let position = 0;
  for (const part of all) {
    result.set(part, position);
    position += part.length;
  }
  return result;
}

describe('JSON import', () => {
  it('parses a valid JSON array of messages', async () => {
    const result = await parseImportFiles([asImportFile('a.json', 'json', jsonContent)]);
    expect(onlyConversation(result).messages).toHaveLength(2);
    expect(onlyConversation(result).messages[0].id).toBe('m1');
  });

  it('parses a JSON object with a single "messages" key', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      participants: [{ id: 'p1', name: 'Alice' }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).messages).toHaveLength(1);
    expect(onlyConversation(result).participants[0].name).toBe('Alice');
  });

  it('rejects duplicate participant ids within one JSON file without echoing content', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'TOP SECRET' }],
      participants: [
        { id: 'p1', name: 'Alice' },
        { id: 'p1', name: 'Alice' },
      ],
    });

    try {
      await parseImportFiles([asImportFile('a.json', 'json', content)]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/duplicate participant id/i);
      expect((error as Error).message).not.toContain('TOP SECRET');
    }
  });

  it('merges matching participant identities across multiple files', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      participants: [{ id: 'p1', name: 'Alice', username: 'alice' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      participants: [{ id: 'p1', name: 'Alice', username: 'alice' }],
    });

    const result = await parseImportFiles([
      asImportFile('a.json', 'json', first),
      asImportFile('b.json', 'json', second),
    ]);

    expect(onlyConversation(result).messages).toHaveLength(2);
    expect(onlyConversation(result).participants).toEqual([
      { id: 'p1', name: 'Alice', username: 'alice' },
    ]);
  });

  it('uses available metadata when one participant record is missing fields', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      participants: [{ id: 'p1', name: 'Alice' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      participants: [{ id: 'p1', username: 'alice' }],
    });

    const result = await parseImportFiles([
      asImportFile('a.json', 'json', first),
      asImportFile('b.json', 'json', second),
    ]);

    expect(onlyConversation(result).participants).toEqual([
      { id: 'p1', name: 'Alice', username: 'alice' },
    ]);
  });

  it('rejects conflicting participant names across files', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      participants: [{ id: 'p1', name: 'Alice' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      participants: [{ id: 'p1', name: 'Bob' }],
    });

    await expect(
      parseImportFiles([
        asImportFile('a.json', 'json', first),
        asImportFile('b.json', 'json', second),
      ])
    ).rejects.toThrow(/conflicting names/i);
  });

  it('rejects conflicting participant usernames across files', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      participants: [{ id: 'p1', name: 'Alice', username: 'alice' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      participants: [{ id: 'p1', name: 'Alice', username: 'alice_other' }],
    });

    await expect(
      parseImportFiles([
        asImportFile('a.json', 'json', first),
        asImportFile('b.json', 'json', second),
      ])
    ).rejects.toThrow(/conflicting usernames/i);
  });

  it('rejects malformed JSON with a fixed safe error', async () => {
    const secretMarker = 'SECRET_MARKER_DO_NOT_ECHO';

    try {
      await parseImportFiles([asImportFile('a.json', 'json', `{ ${secretMarker}`)]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toBe('Invalid JSON: the file could not be parsed.');
      expect((error as Error).message).not.toContain(secretMarker);
    }
  });

  it('rejects an ambiguous JSON shape', async () => {
    await expect(
      parseImportFiles([asImportFile('a.json', 'json', '{"a":1,"b":2}')])
    ).rejects.toThrow(ImportParseError);
  });

  it('rejects a message without a content field', async () => {
    const content = JSON.stringify([{ id: 'm1', sender: 'p1' }]);
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      ImportParseError
    );
  });
});

describe('attachment metadata import', () => {
  it('parses valid attachment metadata records', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: ['a1'] }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).attachments).toEqual([
      { id: 'a1', name: 'notes.png', kind: 'image' },
    ]);
    expect(onlyConversation(result).messages[0].attachmentIds).toEqual(['a1']);
    expect(result.warnings).toHaveLength(0);
  });

  it('merges compatible attachment metadata across files', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: ['a1'] }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const result = await parseImportFiles([
      asImportFile('a.json', 'json', first),
      asImportFile('b.json', 'json', second),
    ]);
    expect(onlyConversation(result).attachments).toEqual([
      { id: 'a1', name: 'notes.png', kind: 'image' },
    ]);
    expect(onlyConversation(result).messages).toHaveLength(2);
  });

  it('keeps an attachment reference whose metadata arrives in another file', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: ['a1'] }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const result = await parseImportFiles([
      asImportFile('a.json', 'json', first),
      asImportFile('b.json', 'json', second),
    ]);
    expect(onlyConversation(result).messages[0].attachmentIds).toEqual(['a1']);
    expect(result.warnings.some((w) => w.code === 'MISSING_ATTACHMENT_METADATA')).toBe(false);
  });

  it('rejects conflicting attachment names across files', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      attachments: [{ id: 'a1', name: 'other.png', kind: 'image' }],
    });
    await expect(
      parseImportFiles([
        asImportFile('a.json', 'json', first),
        asImportFile('b.json', 'json', second),
      ])
    ).rejects.toThrow(/conflicting names/i);
  });

  it('rejects conflicting attachment kinds across files', async () => {
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [{ id: 'm2', sender: 'p1', content: 'Hi again' }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'file' }],
    });
    await expect(
      parseImportFiles([
        asImportFile('a.json', 'json', first),
        asImportFile('b.json', 'json', second),
      ])
    ).rejects.toThrow(/conflicting kinds/i);
  });

  it('rejects duplicate attachment ids within one file without echoing content', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'TOP SECRET' }],
      attachments: [
        { id: 'a1', name: 'notes.png', kind: 'image' },
        { id: 'a1', name: 'notes.png', kind: 'image' },
      ],
    });
    try {
      await parseImportFiles([asImportFile('a.json', 'json', content)]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/duplicate attachment id/i);
      expect((error as Error).message).not.toContain('TOP SECRET');
    }
  });

  it('rejects an attachment with an invalid kind', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'video' }],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /kind/i
    );
  });

  it('warns and omits a reference whose attachment metadata is missing', async () => {
    const content = JSON.stringify({
      messages: [
        { id: 'm1', sender: 'p1', content: 'TOP SECRET BODY', attachmentIds: ['a1', 'a9'] },
      ],
      attachments: [{ id: 'a1', name: 'notes.png', kind: 'image' }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).messages[0].attachmentIds).toEqual(['a1']);
    const warning = result.warnings.find((w) => w.code === 'MISSING_ATTACHMENT_METADATA');
    expect(warning).toBeDefined();
    expect(warning?.message).toMatch(/a9/);
    expect(warning?.message).not.toContain('TOP SECRET BODY');
    expect(JSON.stringify(result.warnings)).not.toContain('TOP SECRET BODY');
  });

  it('drops the attachmentIds field entirely when every reference is dangling', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: ['a9'] }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).messages[0].attachmentIds).toBeUndefined();
    expect(result.warnings.some((w) => w.code === 'MISSING_ATTACHMENT_METADATA')).toBe(true);
  });

  it('rejects when combined attachments across files exceed the global limit', async () => {
    const makeAttachments = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${prefix}${index}`,
        name: `file-${index}.png`,
        kind: 'image' as const,
      }));
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: makeAttachments('a', MAX_ATTACHMENTS),
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: makeAttachments('b', 1),
    });

    try {
      await parseImportFiles([
        asImportFile('a.json', 'json', first),
        asImportFile('b.json', 'json', second),
      ]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/too many attachments/i);
      expect((error as Error).message).not.toContain('TOP SECRET');
    }
  });

  it('rejects an empty attachment id without echoing imported content', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'TOP SECRET' }],
      attachments: [{ id: '', name: 'notes.png', kind: 'image' }],
    });
    try {
      await parseImportFiles([asImportFile('a.json', 'json', content)]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/empty/i);
      expect((error as Error).message).not.toContain('TOP SECRET');
    }
  });

  it('rejects a missing attachment id', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ name: 'notes.png', kind: 'image' }],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /string "id"/i
    );
  });

  it('rejects an oversized attachment id without echoing the id', async () => {
    const oversizedId = 'x'.repeat(257);
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: oversizedId, name: 'notes.png', kind: 'image' }],
    });
    try {
      await parseImportFiles([asImportFile('a.json', 'json', content)]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/character limit/i);
      expect((error as Error).message).not.toContain(oversizedId);
    }
  });

  it('rejects an empty attachment name', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', name: '', kind: 'image' }],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /empty "name"/i
    );
  });

  it('rejects a missing attachment name', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', kind: 'image' }],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /missing a string "name"/i
    );
  });

  it('rejects an oversized attachment name', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', name: 'x'.repeat(257), kind: 'image' }],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /name longer than/i
    );
  });

  it('rejects an empty message attachment reference', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: [''] }],
      attachments: [],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /empty attachment reference/i
    );
  });

  it('rejects a non-string message attachment reference', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: [42] }],
      attachments: [],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /array of strings/i
    );
  });

  it('rejects a missing message attachment reference field type', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: 'a1' }],
      attachments: [],
    });
    await expect(parseImportFiles([asImportFile('a.json', 'json', content)])).rejects.toThrow(
      /array of strings/i
    );
  });

  it('rejects an oversized message attachment reference without echoing it', async () => {
    const oversizedRef = 'y'.repeat(257);
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'TOP SECRET', attachmentIds: [oversizedRef] }],
      attachments: [],
    });
    try {
      await parseImportFiles([asImportFile('a.json', 'json', content)]);
      throw new Error('Expected the import to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(ImportParseError);
      expect((error as Error).message).toMatch(/attachment reference longer than/i);
      expect((error as Error).message).not.toContain(oversizedRef);
      expect((error as Error).message).not.toContain('TOP SECRET');
    }
  });

  it('never echoes oversized attachment ids in errors or warnings', async () => {
    const oversizedId = 'z'.repeat(257);
    const oversizedRef = 'w'.repeat(257);

    const invalidMetadata = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: oversizedId, name: 'notes.png', kind: 'image' }],
    });
    try {
      await parseImportFiles([asImportFile('a.json', 'json', invalidMetadata)]);
      throw new Error('Expected metadata import to be rejected.');
    } catch (error) {
      expect((error as Error).message).not.toContain(oversizedId);
    }

    const invalidReference = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: [oversizedRef] }],
      attachments: [],
    });
    try {
      await parseImportFiles([asImportFile('a.json', 'json', invalidReference)]);
      throw new Error('Expected reference import to be rejected.');
    } catch (error) {
      expect((error as Error).message).not.toContain(oversizedRef);
      expect(JSON.stringify(error)).not.toContain(oversizedRef);
    }
  });

  it('accepts exactly 500 unique attachments across multiple files', async () => {
    const makeAttachments = (prefix: string, start: number, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${prefix}${start + index}`,
        name: `file-${start + index}.png`,
        kind: 'image' as const,
      }));
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: makeAttachments('a', 0, 250),
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: makeAttachments('b', 250, 250),
    });
    const result = await parseImportFiles([
      asImportFile('a.json', 'json', first),
      asImportFile('b.json', 'json', second),
    ]);
    expect(onlyConversation(result).attachments).toHaveLength(MAX_ATTACHMENTS);
  });

  it('rejects 501 unique attachments across multiple files', async () => {
    const makeAttachments = (prefix: string, start: number, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${prefix}${start + index}`,
        name: `file-${start + index}.png`,
        kind: 'image' as const,
      }));
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: makeAttachments('a', 0, 250),
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: makeAttachments('b', 250, 251),
    });
    await expect(
      parseImportFiles([
        asImportFile('a.json', 'json', first),
        asImportFile('b.json', 'json', second),
      ])
    ).rejects.toThrow(/too many attachments/i);
  });

  it('does not inflate the global count for compatible duplicate ids across files', async () => {
    const shared = Array.from({ length: 400 }, (_, index) => ({
      id: `shared${index}`,
      name: `file-${index}.png`,
      kind: 'image' as const,
    }));
    const first = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: shared,
    });
    const second = JSON.stringify({
      conversationId: 'shared-conv',
      messages: [],
      attachments: shared,
    });
    const result = await parseImportFiles([
      asImportFile('a.json', 'json', first),
      asImportFile('b.json', 'json', second),
    ]);
    expect(onlyConversation(result).attachments).toHaveLength(400);
  });

  it('accepts an attachment id of exactly 256 characters', async () => {
    const exactId = 'i'.repeat(256);
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello', attachmentIds: [exactId] }],
      attachments: [{ id: exactId, name: 'notes.png', kind: 'image' }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).attachments).toHaveLength(1);
    expect(onlyConversation(result).attachments[0].id).toBe(exactId);
    expect(onlyConversation(result).messages[0].attachmentIds).toEqual([exactId]);
  });

  it('accepts an attachment name of exactly 256 characters', async () => {
    const exactName = 'n'.repeat(256);
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      attachments: [{ id: 'a1', name: exactName, kind: 'file' }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).attachments).toHaveLength(1);
    expect(onlyConversation(result).attachments[0].name).toBe(exactName);
  });
});

describe('HTML import', () => {
  it('parses message blocks', async () => {
    const result = await parseImportFiles([asImportFile('a.html', 'html', htmlContent)]);
    expect(onlyConversation(result).messages).toHaveLength(2);
    expect(onlyConversation(result).messages[0].content).toBe('Hello there');
  });

  it('treats only the outermost message element as a message', async () => {
    const html = '<div class="message">outer <div class="message">inner</div> end</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(onlyConversation(result).messages).toHaveLength(1);
    expect(onlyConversation(result).messages[0].content).toBe('outer inner end');
  });

  it('parses sibling message blocks as separate messages', async () => {
    const html = '<div class="message">first</div><div class="message">second</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(onlyConversation(result).messages.map((message) => message.content)).toEqual([
      'first',
      'second',
    ]);
  });

  it('rejects HTML without message blocks', async () => {
    await expect(
      parseImportFiles([asImportFile('a.html', 'html', '<p>no messages here</p>')])
    ).rejects.toThrow(ImportParseError);
  });

  it('decodes HTML entities in message content', async () => {
    const html = '<div class="message">Tom &amp; Jerry &#39;said&#39; &quot;hi&quot;</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(onlyConversation(result).messages[0].content).toBe(`Tom & Jerry 'said' "hi"`);
  });

  it('excludes script and style content from message text', async () => {
    const html =
      '<div class="message">Hello<script>alert("xss")</script><style>.a{color:red}</style> world</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(onlyConversation(result).messages[0].content).toBe('Hello world');
  });

  it('does not treat a partial class token like "message-body" as a message', async () => {
    await expect(
      parseImportFiles([
        asImportFile('a.html', 'html', '<div class="message-body">not a message</div>'),
      ])
    ).rejects.toThrow(ImportParseError);
  });

  it('extracts a timestamp from a timestamp sub-element', async () => {
    const html =
      '<div class="message"><span class="timestamp">2020-01-01T00:00:00.000Z</span>Hi</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(onlyConversation(result).messages[0].timestamp).toBe(
      Date.parse('2020-01-01T00:00:00.000Z')
    );
    expect(onlyConversation(result).messages[0].content).toBe('Hi');
  });

  it('warns but still parses an unclosed message block', async () => {
    const result = await parseImportFiles([
      asImportFile('a.html', 'html', '<div class="message">Hello'),
    ]);
    expect(onlyConversation(result).messages).toHaveLength(1);
    expect(
      onlyConversation(result).importWarnings.some((w) => w.code === 'UNCLOSED_MESSAGE_BLOCK')
    ).toBe(true);
  });
});

describe('ZIP import', () => {
  it('parses a ZIP containing a JSON file', async () => {
    const zip = zipSync({ 'a.json': encoder().encode(jsonContent) });
    const result = await parseImportFiles([asImportFile('a.zip', 'zip', zip)]);
    expect(onlyConversation(result).messages).toHaveLength(2);
  });

  it('rejects an invalid ZIP', async () => {
    await expect(
      parseImportFiles([asImportFile('a.zip', 'zip', new Uint8Array([1, 2, 3, 4, 5]))])
    ).rejects.toThrow(ImportParseError);
  });

  it('rejects a ZIP entry with a path traversal name', async () => {
    const zip = zipSync({ '../evil.txt': encoder().encode('x') });
    await expect(parseImportFiles([asImportFile('a.zip', 'zip', zip)])).rejects.toThrow(
      ImportParseError
    );
  });

  it('rejects a ZIP with too many entries', async () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 101; i++) {
      files[`f${i}.txt`] = encoder().encode('x');
    }
    const zip = zipSync(files);
    await expect(parseImportFiles([asImportFile('a.zip', 'zip', zip)])).rejects.toThrow(
      ImportParseError
    );
  });

  it('rejects duplicate entry names', async () => {
    const zip = buildZip([
      { name: 'dup.json', data: encoder().encode('{"a":1}') },
      { name: 'dup.json', data: encoder().encode('{"b":2}') },
    ]);
    await expect(parseImportFiles([asImportFile('a.zip', 'zip', zip)])).rejects.toThrow(
      /duplicate entry name/i
    );
  });

  it('rejects a ZIP entry whose CRC does not match its data', async () => {
    const zip = buildZip([{ name: 'bad.json', data: encoder().encode('hello'), crc: 0 }]);
    await expect(parseImportFiles([asImportFile('a.zip', 'zip', zip)])).rejects.toThrow(
      /CRC check/i
    );
  });

  it('rejects an entry whose declared size exceeds the per-entry limit', async () => {
    const oversized = new Uint8Array(MAX_ZIP_ENTRY_SIZE + 1);
    const zip = zipSync({ 'big.json': oversized });
    await expect(parseImportFiles([asImportFile('a.zip', 'zip', zip)])).rejects.toThrow(
      /too large/i
    );
  });

  it('rejects a ZIP whose declared total size exceeds the limit', async () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 11; i++) {
      files[`f${i}.json`] = new Uint8Array(MAX_ZIP_ENTRY_SIZE);
    }
    const zip = zipSync(files);
    await expect(parseImportFiles([asImportFile('a.zip', 'zip', zip)])).rejects.toThrow(
      /total decompressed size/i
    );
  });

  it('skips unsupported ZIP entries with a warning', async () => {
    const zip = zipSync({ 'notes.txt': encoder().encode('x') });
    const result = await parseImportFiles([asImportFile('a.zip', 'zip', zip)]);
    expect(result.conversations).toHaveLength(0);
    expect(result.warnings[0].code).toBe('UNSUPPORTED_ENTRY');
  });

  it('warns about duplicate message ids across files', async () => {
    const shared = JSON.stringify({
      conversationId: 'dup-conv',
      messages: [
        { id: 'm1', timestamp: 1000, sender: 'p1', content: 'Hello' },
        { id: 'm2', sender: 'p2', content: 'Hi' },
      ],
    });
    const result = await parseImportFiles([
      asImportFile('a.json', 'json', shared),
      asImportFile('b.json', 'json', shared),
    ]);
    expect(onlyConversation(result).messages).toHaveLength(2);
    expect(result.warnings.some((w) => w.code === 'DUPLICATE_MESSAGE_ID')).toBe(true);
  });
});

describe('message ordering', () => {
  it('sorts messages by timestamp (stable)', async () => {
    const content = JSON.stringify([
      { id: 'late', timestamp: 2000, sender: 'p1', content: 'later' },
      { id: 'early', timestamp: 1000, sender: 'p1', content: 'earlier' },
    ]);
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(onlyConversation(result).messages.map((m) => m.id)).toEqual(['early', 'late']);
  });
});
