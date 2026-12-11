import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { parseImportFiles, ImportParseError } from '../../src/lib/import';
import { crc32, MAX_ZIP_ENTRY_SIZE } from '../../src/lib/import/zip';
import type { ImportFile } from '../../src/lib/import/types';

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
    expect(result.conversation.messages).toHaveLength(2);
    expect(result.conversation.messages[0].id).toBe('m1');
  });

  it('parses a JSON object with a single "messages" key', async () => {
    const content = JSON.stringify({
      messages: [{ id: 'm1', sender: 'p1', content: 'Hello' }],
      participants: [{ id: 'p1', name: 'Alice' }],
    });
    const result = await parseImportFiles([asImportFile('a.json', 'json', content)]);
    expect(result.conversation.messages).toHaveLength(1);
    expect(result.conversation.participants[0].name).toBe('Alice');
  });

  it('rejects malformed JSON', async () => {
    await expect(parseImportFiles([asImportFile('a.json', 'json', '{ not json')])).rejects.toThrow(
      ImportParseError
    );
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

describe('HTML import', () => {
  it('parses message blocks', async () => {
    const result = await parseImportFiles([asImportFile('a.html', 'html', htmlContent)]);
    expect(result.conversation.messages).toHaveLength(2);
    expect(result.conversation.messages[0].content).toBe('Hello there');
  });

  it('treats only the outermost message element as a message', async () => {
    const html = '<div class="message">outer <div class="message">inner</div> end</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(result.conversation.messages).toHaveLength(1);
    expect(result.conversation.messages[0].content).toBe('outer inner end');
  });

  it('parses sibling message blocks as separate messages', async () => {
    const html = '<div class="message">first</div><div class="message">second</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(result.conversation.messages.map((message) => message.content)).toEqual([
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
    expect(result.conversation.messages[0].content).toBe(`Tom & Jerry 'said' "hi"`);
  });

  it('excludes script and style content from message text', async () => {
    const html =
      '<div class="message">Hello<script>alert("xss")</script><style>.a{color:red}</style> world</div>';
    const result = await parseImportFiles([asImportFile('a.html', 'html', html)]);
    expect(result.conversation.messages[0].content).toBe('Hello world');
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
    expect(result.conversation.messages[0].timestamp).toBe(Date.parse('2020-01-01T00:00:00.000Z'));
    expect(result.conversation.messages[0].content).toBe('Hi');
  });

  it('warns but still parses an unclosed message block', async () => {
    const result = await parseImportFiles([
      asImportFile('a.html', 'html', '<div class="message">Hello'),
    ]);
    expect(result.conversation.messages).toHaveLength(1);
    expect(
      result.conversation.importWarnings.some((w) => w.code === 'UNCLOSED_MESSAGE_BLOCK')
    ).toBe(true);
  });
});

describe('ZIP import', () => {
  it('parses a ZIP containing a JSON file', async () => {
    const zip = zipSync({ 'a.json': encoder().encode(jsonContent) });
    const result = await parseImportFiles([asImportFile('a.zip', 'zip', zip)]);
    expect(result.conversation.messages).toHaveLength(2);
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
    expect(result.conversation.messages).toHaveLength(0);
    expect(result.warnings[0].code).toBe('UNSUPPORTED_ENTRY');
  });

  it('warns about duplicate message ids across files', async () => {
    const result = await parseImportFiles([
      asImportFile('a.json', 'json', jsonContent),
      asImportFile('b.json', 'json', jsonContent),
    ]);
    expect(result.conversation.messages).toHaveLength(2);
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
    expect(result.conversation.messages.map((m) => m.id)).toEqual(['early', 'late']);
  });
});
