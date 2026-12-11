import { Inflate } from 'fflate';
import { ImportParseError } from '../errors';
import { MAX_ZIP_ENTRY_SIZE } from '../limits';
import { CRC32_INITIAL, crc32, crc32Final, crc32Update } from './crc32';
import type { ZipEntryMeta } from './types';

const INFLATE_CHUNK_BYTES = 4 * 1024;

export interface ZipEntryData {
  name: string;
  data: Uint8Array;
}

function sizeError(name: string, actual: number, expected: number): ImportParseError {
  return new ImportParseError(
    `Invalid ZIP archive: entry "${name}" has size ${actual}, expected ${expected}.`
  );
}

function concatenate(chunks: Uint8Array[], size: number): Uint8Array {
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function readStoredEntry(content: Uint8Array, meta: ZipEntryMeta): Uint8Array {
  const compressed = content.subarray(meta.dataOffset, meta.dataOffset + meta.compressedSize);
  if (compressed.length !== meta.uncompressedSize) {
    throw sizeError(meta.name, compressed.length, meta.uncompressedSize);
  }
  if (compressed.length > MAX_ZIP_ENTRY_SIZE) {
    throw new ImportParseError(
      `Invalid ZIP archive: entry "${meta.name}" exceeds the ${MAX_ZIP_ENTRY_SIZE} byte decompressed size limit.`
    );
  }
  if (crc32(compressed) !== meta.crc32) {
    throw new ImportParseError(`Invalid ZIP archive: entry "${meta.name}" failed its CRC check.`);
  }
  return compressed.slice();
}

function readDeflatedEntry(content: Uint8Array, meta: ZipEntryMeta): Uint8Array {
  const compressed = content.subarray(meta.dataOffset, meta.dataOffset + meta.compressedSize);
  const chunks: Uint8Array[] = [];
  let size = 0;
  let crc = CRC32_INITIAL;
  let finalSeen = false;
  let failure: ImportParseError | null = null;

  const inflator = new Inflate((chunk, final) => {
    if (failure) {
      return;
    }
    size += chunk.length;
    if (size > MAX_ZIP_ENTRY_SIZE) {
      failure = new ImportParseError(
        `Invalid ZIP archive: entry "${meta.name}" exceeds the ${MAX_ZIP_ENTRY_SIZE} byte decompressed size limit.`
      );
      return;
    }
    if (size > meta.uncompressedSize) {
      failure = sizeError(meta.name, size, meta.uncompressedSize);
      return;
    }
    crc = crc32Update(crc, chunk);
    chunks.push(chunk);
    if (final) {
      finalSeen = true;
    }
  });

  try {
    if (compressed.length === 0) {
      inflator.push(compressed, true);
    } else {
      for (let offset = 0; offset < compressed.length; offset += INFLATE_CHUNK_BYTES) {
        const end = Math.min(compressed.length, offset + INFLATE_CHUNK_BYTES);
        inflator.push(compressed.subarray(offset, end), end === compressed.length);
        if (failure) {
          throw failure;
        }
      }
    }
  } catch (error) {
    if (error instanceof ImportParseError) {
      throw error;
    }
    throw new ImportParseError(
      `Invalid ZIP archive: entry "${meta.name}" could not be decompressed.`
    );
  }

  if (failure) {
    throw failure;
  }
  if (!finalSeen) {
    throw new ImportParseError(
      `Invalid ZIP archive: entry "${meta.name}" has a truncated DEFLATE stream.`
    );
  }
  if (size !== meta.uncompressedSize) {
    throw sizeError(meta.name, size, meta.uncompressedSize);
  }
  if (crc32Final(crc) !== meta.crc32) {
    throw new ImportParseError(`Invalid ZIP archive: entry "${meta.name}" failed its CRC check.`);
  }

  return concatenate(chunks, size);
}

export function readZipEntryData(content: Uint8Array, meta: ZipEntryMeta): ZipEntryData {
  if (meta.compressionMethod === 0) {
    return { name: meta.name, data: readStoredEntry(content, meta) };
  }
  if (meta.compressionMethod === 8) {
    return { name: meta.name, data: readDeflatedEntry(content, meta) };
  }
  throw new ImportParseError(
    `Invalid ZIP archive: entry "${meta.name}" uses an unsupported compression method.`
  );
}
