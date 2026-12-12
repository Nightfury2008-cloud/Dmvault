import { describe, expect, it } from 'vitest';
import { deflateSync, zipSync } from 'fflate';
import { parseImportFiles, parseZipContent } from '../../src/lib/import';
import { crc32 } from '../../src/lib/import/archive/crc32';
import {
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_NAME_BYTES,
} from '../../src/lib/import/limits';

const encoder = new TextEncoder();

interface RawZipEntry {
  name: string | Uint8Array;
  data?: Uint8Array;
  method?: 0 | 8;
  flags?: number;
  crc?: number;
  declaredUncompressed?: number;
  declaredCompressed?: number;
  localUncompressed?: number;
  localCompressed?: number;
  localName?: Uint8Array;
  localHeaderOffset?: number;
  dataDescriptor?: boolean;
}

interface RawZipOptions {
  diskNumber?: number;
  centralDirectoryDisk?: number;
  entriesOnDisk?: number;
  entryCount?: number;
  comment?: Uint8Array;
}

function buildZip(entries: RawZipEntry[], options: RawZipOptions = {}): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  const localOffsets: number[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBytes = typeof entry.name === 'string' ? encoder.encode(entry.name) : entry.name;
    const data = entry.data ?? new Uint8Array();
    const method = entry.method ?? 0;
    const compressed = method === 8 ? deflateSync(data) : data;
    const checksum = entry.crc ?? crc32(data);
    const descriptor = entry.dataDescriptor ?? false;
    const flags = entry.flags ?? (descriptor ? 0x0008 : 0);
    const declaredUncompressed = entry.declaredUncompressed ?? data.length;
    const declaredCompressed = entry.declaredCompressed ?? compressed.length;
    const localUncompressed = entry.localUncompressed ?? declaredUncompressed;
    const localCompressed = entry.localCompressed ?? declaredCompressed;
    const localName = entry.localName ?? nameBytes;

    const local = new Uint8Array(30 + localName.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, flags, true);
    localView.setUint16(8, method, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0, true);
    localView.setUint32(14, descriptor ? 0 : checksum, true);
    localView.setUint32(18, descriptor ? 0 : localCompressed, true);
    localView.setUint32(22, descriptor ? 0 : localUncompressed, true);
    localView.setUint16(26, localName.length, true);
    localView.setUint16(28, 0, true);
    local.set(localName, 30);

    localOffsets.push(localOffset);
    localParts.push(local, compressed);
    localOffset += local.length + compressed.length;

    if (descriptor) {
      const descriptorBytes = new Uint8Array(16);
      const descriptorView = new DataView(descriptorBytes.buffer);
      descriptorView.setUint32(0, 0x08074b50, true);
      descriptorView.setUint32(4, checksum, true);
      descriptorView.setUint32(8, compressed.length, true);
      descriptorView.setUint32(12, data.length, true);
      localParts.push(descriptorBytes);
      localOffset += descriptorBytes.length;
    }

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, flags, true);
    centralView.setUint16(10, method, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, declaredCompressed, true);
    centralView.setUint32(24, declaredUncompressed, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(
      42,
      entry.localHeaderOffset ?? localOffsets[localOffsets.length - 1],
      true
    );
    central.set(nameBytes, 46);
    centralParts.push(central);
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const centralOffset = localOffset;
  const comment = options.comment ?? new Uint8Array();
  const end = new Uint8Array(22 + comment.length);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, options.diskNumber ?? 0, true);
  endView.setUint16(6, options.centralDirectoryDisk ?? 0, true);
  endView.setUint16(8, options.entriesOnDisk ?? entries.length, true);
  endView.setUint16(10, options.entryCount ?? entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, centralOffset, true);
  endView.setUint16(20, comment.length, true);
  end.set(comment, 22);

  const all = [...localParts, ...centralParts, end];
  const total = all.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let position = 0;
  for (const part of all) {
    result.set(part, position);
    position += part.length;
  }
  return result;
}

function appendBytes(base: Uint8Array, extra: Uint8Array): Uint8Array {
  const result = new Uint8Array(base.length + extra.length);
  result.set(base);
  result.set(extra, base.length);
  return result;
}

function makeEndOfCentralDirectory(
  entryCount: number,
  centralDirectorySize: number,
  centralDirectoryOffset: number
): Uint8Array {
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, entryCount, true);
  view.setUint16(10, entryCount, true);
  view.setUint32(12, centralDirectorySize, true);
  view.setUint32(16, centralDirectoryOffset, true);
  return end;
}

function readEndOfCentralDirectory(zip: Uint8Array): {
  centralDirectorySize: number;
  centralDirectoryOffset: number;
} {
  const offset = zip.length - 22;
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  return {
    centralDirectorySize: view.getUint32(offset + 12, true),
    centralDirectoryOffset: view.getUint32(offset + 16, true),
  };
}

const jsonData = encoder.encode(JSON.stringify([{ id: 'm1', sender: 'p1', content: 'Hello' }]));

describe('browser-safe ZIP parsing', () => {
  it('parses a deflated entry', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData, method: 8 }]);
    const entries = await parseZipContent(zip);
    expect(entries).toHaveLength(1);
    expect(new TextDecoder().decode(entries[0].data)).toContain('Hello');
  });

  it('parses an empty deflated entry', async () => {
    const zip = zipSync({ 'empty.json': new Uint8Array() });
    const entries = await parseZipContent(zip);
    expect(entries[0].data).toHaveLength(0);
  });

  it('parses a valid data-descriptor entry', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData, dataDescriptor: true }]);
    const entries = await parseZipContent(zip);
    expect(entries[0].name).toBe('a.json');
  });

  it('rejects an appended empty end-of-central-directory record', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData }]);
    const spoofed = appendBytes(zip, makeEndOfCentralDirectory(0, 0, 0));
    await expect(parseZipContent(spoofed)).rejects.toThrow(/end-of-central-directory/i);
  });

  it('rejects an appended end record pointing to only part of the central directory', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData }]);
    const { centralDirectorySize, centralDirectoryOffset } = readEndOfCentralDirectory(zip);
    const spoofed = appendBytes(
      zip,
      makeEndOfCentralDirectory(1, centralDirectorySize - 1, centralDirectoryOffset)
    );
    await expect(parseZipContent(spoofed)).rejects.toThrow(/end-of-central-directory/i);
  });

  it('rejects trailing bytes after the end-of-central-directory record', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData }]);
    await expect(parseZipContent(appendBytes(zip, new Uint8Array([1, 2, 3])))).rejects.toThrow(
      /end-of-central-directory/i
    );
  });

  it('ignores an end-of-central-directory signature inside a ZIP comment', async () => {
    const comment = new Uint8Array(40);
    comment.set([0x50, 0x4b, 0x05, 0x06]);
    const zip = buildZip([{ name: 'a.json', data: jsonData }], { comment });
    const entries = await parseZipContent(zip);
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe('a.json');
  });

  it('rejects a compressed archive over the input-size limit', async () => {
    await expect(parseZipContent(new Uint8Array(MAX_ZIP_ARCHIVE_BYTES + 1))).rejects.toThrow(
      /compressed archive is too large/i
    );
  });

  it('counts directory entries toward the entry limit', async () => {
    const directories = Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, index) => ({
      name: `dir-${index}/`,
    }));
    await expect(parseZipContent(buildZip(directories))).rejects.toThrow(/too many entries/i);
  });

  it('rejects ZIP64 sentinel metadata', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData }], { entryCount: 0xffff });
    await expect(parseZipContent(zip)).rejects.toThrow(/ZIP64/i);
  });

  it('rejects multi-disk archives', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData }], { diskNumber: 1 });
    await expect(parseZipContent(zip)).rejects.toThrow(/multi-disk/i);
  });

  it('rejects encrypted entries', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData, flags: 0x0001 }]);
    await expect(parseZipContent(zip)).rejects.toThrow(/encryption/i);
  });

  it('rejects unsupported compression methods', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData, method: 12 as 8 }]);
    await expect(parseZipContent(zip)).rejects.toThrow(/unsupported compression/i);
  });

  it('rejects a deflated entry whose actual output exceeds its declared size', async () => {
    const data = encoder.encode('hello world');
    const compressed = deflateSync(data);
    const zip = buildZip([
      {
        name: 'a.json',
        data,
        method: 8,
        declaredUncompressed: 5,
        localUncompressed: 5,
        declaredCompressed: compressed.length,
      },
    ]);
    await expect(parseZipContent(zip)).rejects.toThrow(/has size|size 5|expected 5/i);
  });

  it('rejects a stored entry whose actual size does not match the declaration', async () => {
    const zip = buildZip([
      {
        name: 'a.json',
        data: encoder.encode('hello'),
        declaredUncompressed: 3,
        localUncompressed: 3,
      },
    ]);
    await expect(parseZipContent(zip)).rejects.toThrow(/has size/i);
  });

  it('rejects a CRC mismatch', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData, crc: 0 }]);
    await expect(parseZipContent(zip)).rejects.toThrow(/CRC check/i);
  });

  it('rejects an inconsistent local-header name', async () => {
    const zip = buildZip([
      {
        name: 'a.json',
        data: jsonData,
        localName: encoder.encode('b.json'),
      },
    ]);
    await expect(parseZipContent(zip)).rejects.toThrow(/inconsistent local-header name/i);
  });

  it('rejects inconsistent local-header metadata without a data descriptor', async () => {
    const zip = buildZip([
      {
        name: 'a.json',
        data: jsonData,
        localUncompressed: jsonData.length + 1,
      },
    ]);
    await expect(parseZipContent(zip)).rejects.toThrow(/inconsistent local-header metadata/i);
  });

  it.each(['../evil.json', '..\\evil.json', '/absolute.json', 'C:\\evil.json', 'nul\0byte.json'])(
    'rejects unsafe entry name: %s',
    async (name) => {
      await expect(parseZipContent(buildZip([{ name, data: jsonData }]))).rejects.toThrow(
        /Unsafe ZIP entry name/i
      );
    }
  );

  it('rejects an overlong entry name', async () => {
    const name = `${'a'.repeat(MAX_ZIP_NAME_BYTES)}.json`;
    await expect(parseZipContent(buildZip([{ name, data: jsonData }]))).rejects.toThrow(
      /name is too long/i
    );
  });

  it('rejects invalid UTF-8 in a UTF-8-flagged name', async () => {
    const zip = buildZip([
      {
        name: new Uint8Array([0xc3, 0x28]),
        data: jsonData,
        flags: 0x0800,
      },
    ]);
    await expect(parseZipContent(zip)).rejects.toThrow(/not valid UTF-8/i);
  });

  it('decodes a CP437 entry name when the UTF-8 flag is absent', async () => {
    const zip = buildZip([
      {
        name: new Uint8Array([0x84, 0x2e, 0x6a, 0x73, 0x6f, 0x6e]),
        data: jsonData,
      },
    ]);
    const entries = await parseZipContent(zip);
    expect(entries[0].name).toBe('ä.json');
  });

  it('rejects a directory entry that contains data', async () => {
    const zip = buildZip([{ name: 'dir/', data: encoder.encode('x') }]);
    await expect(parseZipContent(zip)).rejects.toThrow(/directory entry.*contains data/i);
  });
});

describe('ZIP import integration', () => {
  it('returns parsed conversations from a deflated ZIP', async () => {
    const zip = buildZip([{ name: 'a.json', data: jsonData, method: 8 }]);
    const result = await parseImportFiles([{ name: 'a.zip', kind: 'zip', content: zip }]);
    expect(result.conversations[0].messages).toHaveLength(1);
  });
});
