import yauzl from 'yauzl';
import type { Readable } from 'node:stream';
import { ImportParseError } from './errors';

export const MAX_ZIP_ENTRIES = 100;
export const MAX_ZIP_ENTRY_SIZE = 2 * 1024 * 1024; // 2 MB per entry
export const MAX_ZIP_TOTAL_SIZE = 20 * 1024 * 1024; // 20 MB in total

export interface ZipEntryData {
  name: string;
  data: Uint8Array;
}

interface ZipEntryMeta {
  name: string;
  uncompressedSize: number;
  crc32: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function isSafeZipEntryName(name: string): boolean {
  if (name.includes('\0')) {
    return false;
  }
  if (name.startsWith('/') || name.startsWith('\\')) {
    return false;
  }
  if (/^[a-zA-Z]:/.test(name)) {
    return false;
  }
  if (name.includes('\\')) {
    return false;
  }
  const segments = name.split('/');
  if (segments.includes('..')) {
    return false;
  }
  return true;
}

async function openZip(content: Uint8Array) {
  try {
    // lazyEntries keeps memory usage linear in the number of entries rather
    // than reading the whole archive at once. validateEntrySizes makes yauzl
    // reject entries whose actual decompressed size differs from the declared
    // size, which defends against zip-bomb headers that understate their size.
    return await yauzl.fromBufferPromise(Buffer.from(content), {
      lazyEntries: true,
      validateEntrySizes: true,
      strictFileNames: true,
    });
  } catch {
    throw new ImportParseError('Invalid ZIP archive: the file could not be read as a ZIP.');
  }
}

/**
 * Reads only the archive metadata (the central directory). No entry data is
 * decompressed, so size limits can be enforced before any decompression.
 */
async function collectZipEntryMetas(content: Uint8Array): Promise<ZipEntryMeta[]> {
  const zip = await openZip(content);
  const metas: ZipEntryMeta[] = [];
  const seenNames = new Set<string>();
  let declaredTotalSize = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      // Directory entries end with '/' and carry no data.
      if (entry.fileName.endsWith('/')) {
        continue;
      }
      if (metas.length >= MAX_ZIP_ENTRIES) {
        throw new ImportParseError(`Invalid ZIP archive: too many entries (> ${MAX_ZIP_ENTRIES}).`);
      }
      if (seenNames.has(entry.fileName)) {
        throw new ImportParseError(
          `Invalid ZIP archive: duplicate entry name "${entry.fileName}".`
        );
      }
      seenNames.add(entry.fileName);
      if (!isSafeZipEntryName(entry.fileName)) {
        throw new ImportParseError(`Unsafe ZIP entry name: ${JSON.stringify(entry.fileName)}.`);
      }
      if (entry.uncompressedSize > MAX_ZIP_ENTRY_SIZE) {
        throw new ImportParseError(
          `Invalid ZIP archive: entry "${entry.fileName}" is too large (${entry.uncompressedSize} bytes > ${MAX_ZIP_ENTRY_SIZE} bytes).`
        );
      }
      declaredTotalSize += entry.uncompressedSize;
      if (declaredTotalSize > MAX_ZIP_TOTAL_SIZE) {
        throw new ImportParseError(
          `Invalid ZIP archive: total decompressed size exceeds ${MAX_ZIP_TOTAL_SIZE} bytes.`
        );
      }
      metas.push({
        name: entry.fileName,
        uncompressedSize: entry.uncompressedSize,
        crc32: entry.crc32,
      });
    }
  } catch (error) {
    if (error instanceof ImportParseError) {
      throw error;
    }
    throw new ImportParseError('Invalid ZIP archive: the file could not be read as a ZIP.');
  } finally {
    try {
      zip.close();
    } catch {
      // Ignore close errors; the archive is being rejected.
    }
  }
  return metas;
}

function readStreamWithLimit(stream: Readable, limit: number, name: string): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let settled = false;

    const fail = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      stream.destroy();
      reject(error);
    };

    stream.on('data', (chunk: Buffer | Uint8Array) => {
      if (settled) {
        return;
      }
      size += chunk.length;
      if (size > limit) {
        fail(
          new ImportParseError(
            `Invalid ZIP archive: entry "${name}" exceeds the ${limit} byte decompressed size limit.`
          )
        );
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', (error: Error) => {
      fail(error);
    });
    stream.on('end', () => {
      if (settled) {
        return;
      }
      settled = true;
      const total = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        total.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(total);
    });
  });
}

export async function parseZipContent(content: Uint8Array): Promise<ZipEntryData[]> {
  if (!(content instanceof Uint8Array)) {
    throw new ImportParseError('Invalid ZIP archive: content must be a Uint8Array.');
  }

  // Pass 1: validate everything that can be validated from metadata, before
  // any entry is decompressed.
  const metas = await collectZipEntryMetas(content);

  // Pass 2: decompress entries, enforcing the same limits again on the actual
  // bytes. This catches archives whose metadata understates their real size.
  const zip = await openZip(content);
  const entries: ZipEntryData[] = [];
  let actualTotalSize = 0;
  try {
    const expected = new Map(metas.map((meta) => [meta.name, meta]));
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName.endsWith('/')) {
        continue;
      }
      const meta = expected.get(entry.fileName);
      if (meta === undefined) {
        throw new ImportParseError(
          `Invalid ZIP archive: entry "${entry.fileName}" was not present in the archive directory.`
        );
      }
      expected.delete(entry.fileName);

      if (entry.isEncrypted() || !entry.canDecodeFileData()) {
        throw new ImportParseError(
          `Invalid ZIP archive: entry "${entry.fileName}" uses an unsupported compression or encryption method.`
        );
      }

      const stream = await zip.openReadStreamPromise(entry);
      const data = await readStreamWithLimit(stream, MAX_ZIP_ENTRY_SIZE, entry.fileName);

      actualTotalSize += data.length;
      if (actualTotalSize > MAX_ZIP_TOTAL_SIZE) {
        throw new ImportParseError(
          `Invalid ZIP archive: total decompressed size exceeds ${MAX_ZIP_TOTAL_SIZE} bytes.`
        );
      }
      if (data.length !== meta.uncompressedSize) {
        throw new ImportParseError(
          `Invalid ZIP archive: entry "${entry.fileName}" has size ${data.length}, expected ${meta.uncompressedSize}.`
        );
      }
      if (crc32(data) !== meta.crc32) {
        throw new ImportParseError(
          `Invalid ZIP archive: entry "${entry.fileName}" failed its CRC check.`
        );
      }

      entries.push({ name: entry.fileName, data });
    }
    if (expected.size > 0) {
      throw new ImportParseError('Invalid ZIP archive: one or more entries are missing.');
    }
  } catch (error) {
    if (error instanceof ImportParseError) {
      throw error;
    }
    throw new ImportParseError('Invalid ZIP archive: the file could not be read as a ZIP.');
  } finally {
    try {
      zip.close();
    } catch {
      // Ignore close errors; the archive is being rejected.
    }
  }

  return entries;
}
