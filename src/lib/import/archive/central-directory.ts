import { ImportParseError } from '../errors';
import {
  MAX_ZIP_CENTRAL_DIRECTORY_BYTES,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_ENTRY_SIZE,
  MAX_ZIP_NAME_BYTES,
  MAX_ZIP_TOTAL_SIZE,
} from '../limits';
import { assertSafeZipEntryName, decodeZipEntryName, normalizeZipEntryName } from './filename';
import type { ZipEntryMeta } from './types';

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_LOCATOR_SIGNATURE = 0x07064b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const MAX_EOCD_COMMENT = 0xffff;

const FLAG_ENCRYPTED = 0x0001;
const FLAG_DATA_DESCRIPTOR = 0x0008;
const FLAG_PATCHED_DATA = 0x0020;
const FLAG_STRONG_ENCRYPTION = 0x0040;
const FLAG_UTF8 = 0x0800;
const FLAG_MASKED_HEADERS = 0x2000;

function invalid(message: string): ImportParseError {
  return new ImportParseError(`Invalid ZIP archive: ${message}`);
}

function unsupported(message: string): ImportParseError {
  return new ImportParseError(`Unsupported ZIP archive: ${message}`);
}

interface EndOfCentralDirectory {
  offset: number;
  entryCount: number;
  centralDirectoryOffset: number;
  centralDirectorySize: number;
}

interface CentralReader {
  bytes: Uint8Array;
  view: DataView;
}

function makeReader(bytes: Uint8Array): CentralReader {
  return {
    bytes,
    view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
  };
}

function readU16(reader: CentralReader, offset: number): number {
  if (offset < 0 || offset + 2 > reader.bytes.length) {
    throw invalid('a numeric field is out of bounds.');
  }
  return reader.view.getUint16(offset, true);
}

function readU32(reader: CentralReader, offset: number): number {
  if (offset < 0 || offset + 4 > reader.bytes.length) {
    throw invalid('a numeric field is out of bounds.');
  }
  return reader.view.getUint32(offset, true);
}

function findEndOfCentralDirectory(content: Uint8Array): EndOfCentralDirectory {
  if (content.length < 22) {
    throw invalid('the file is too small to be a ZIP archive.');
  }
  const reader = makeReader(content);
  const minimumOffset = Math.max(0, content.length - 22 - MAX_EOCD_COMMENT);
  const candidates: EndOfCentralDirectory[] = [];

  for (let offset = content.length - 22; offset >= minimumOffset; offset--) {
    if (readU32(reader, offset) !== EOCD_SIGNATURE) {
      continue;
    }

    const commentLength = readU16(reader, offset + 20);
    if (offset + 22 + commentLength !== content.length) {
      continue;
    }

    if (offset >= 20 && readU32(reader, offset - 20) === ZIP64_EOCD_LOCATOR_SIGNATURE) {
      throw unsupported('ZIP64 archives are not supported in this version.');
    }

    const diskNumber = readU16(reader, offset + 4);
    const centralDirectoryDisk = readU16(reader, offset + 6);
    const entriesOnDisk = readU16(reader, offset + 8);
    const entryCount = readU16(reader, offset + 10);
    const centralDirectorySize = readU32(reader, offset + 12);
    const centralDirectoryOffset = readU32(reader, offset + 16);

    if (
      diskNumber === 0xffff ||
      centralDirectoryDisk === 0xffff ||
      entriesOnDisk === 0xffff ||
      entryCount === 0xffff ||
      centralDirectorySize === 0xffffffff ||
      centralDirectoryOffset === 0xffffffff
    ) {
      throw unsupported('ZIP64 archives are not supported in this version.');
    }

    if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount) {
      throw unsupported('multi-disk ZIP archives are not supported.');
    }

    if (entryCount > MAX_ZIP_ENTRIES) {
      throw invalid(`too many entries (> ${MAX_ZIP_ENTRIES}).`);
    }

    if (centralDirectorySize > MAX_ZIP_CENTRAL_DIRECTORY_BYTES) {
      throw invalid('the central directory is too large.');
    }

    if (centralDirectoryOffset + centralDirectorySize !== offset) {
      continue;
    }

    candidates.push({
      offset,
      entryCount,
      centralDirectoryOffset,
      centralDirectorySize,
    });
  }

  if (candidates.length === 0) {
    throw invalid('the end-of-central-directory record was not found or is structurally invalid.');
  }
  if (candidates.length > 1) {
    throw invalid('multiple end-of-central-directory records were found.');
  }

  return candidates[0];
}

function parseCentralDirectoryEntries(
  content: Uint8Array,
  eocd: EndOfCentralDirectory
): ZipEntryMeta[] {
  const reader = makeReader(content);
  const entries: ZipEntryMeta[] = [];
  const seenNames = new Set<string>();
  let declaredTotalSize = 0;
  let cursor = eocd.centralDirectoryOffset;
  const centralDirectoryEnd = eocd.centralDirectoryOffset + eocd.centralDirectorySize;

  for (let index = 0; index < eocd.entryCount; index++) {
    if (cursor + 46 > centralDirectoryEnd) {
      throw invalid('a central-directory entry is truncated.');
    }
    if (readU32(reader, cursor) !== CENTRAL_DIRECTORY_SIGNATURE) {
      throw invalid('a central-directory entry has an invalid signature.');
    }

    const flags = readU16(reader, cursor + 8);
    const compressionMethod = readU16(reader, cursor + 10);
    const crc = readU32(reader, cursor + 16);
    const compressedSize = readU32(reader, cursor + 20);
    const uncompressedSize = readU32(reader, cursor + 24);
    const nameLength = readU16(reader, cursor + 28);
    const extraLength = readU16(reader, cursor + 30);
    const commentLength = readU16(reader, cursor + 32);
    const diskStart = readU16(reader, cursor + 34);
    const localHeaderOffset = readU32(reader, cursor + 42);

    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff ||
      diskStart === 0xffff
    ) {
      throw unsupported('ZIP64 archives are not supported in this version.');
    }

    if (diskStart !== 0) {
      throw unsupported('multi-disk ZIP archives are not supported.');
    }

    if (
      (flags & FLAG_ENCRYPTED) !== 0 ||
      (flags & FLAG_STRONG_ENCRYPTION) !== 0 ||
      (flags & FLAG_MASKED_HEADERS) !== 0 ||
      (flags & FLAG_PATCHED_DATA) !== 0
    ) {
      throw invalid('an entry uses an unsupported encryption or patched-data method.');
    }

    if (compressionMethod !== 0 && compressionMethod !== 8) {
      throw invalid('an entry uses an unsupported compression method.');
    }

    if (nameLength > MAX_ZIP_NAME_BYTES) {
      throw invalid(`an entry name is too long (> ${MAX_ZIP_NAME_BYTES} bytes).`);
    }

    const entryEnd = cursor + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > centralDirectoryEnd) {
      throw invalid('a central-directory entry extends beyond the central directory.');
    }

    const nameStart = cursor + 46;
    const nameBytes = content.subarray(nameStart, nameStart + nameLength);
    const decodedName = normalizeZipEntryName(
      decodeZipEntryName(nameBytes, (flags & FLAG_UTF8) !== 0)
    );

    assertSafeZipEntryName(decodedName);

    if (seenNames.has(decodedName)) {
      throw invalid(`duplicate entry name "${decodedName}".`);
    }
    seenNames.add(decodedName);

    if (decodedName.endsWith('/') && (compressedSize !== 0 || uncompressedSize !== 0)) {
      throw invalid(`directory entry "${decodedName}" contains data.`);
    }

    if (uncompressedSize > MAX_ZIP_ENTRY_SIZE) {
      throw invalid(
        `entry "${decodedName}" is too large (${uncompressedSize} bytes > ${MAX_ZIP_ENTRY_SIZE} bytes).`
      );
    }

    declaredTotalSize += uncompressedSize;
    if (declaredTotalSize > MAX_ZIP_TOTAL_SIZE) {
      throw invalid(`total decompressed size exceeds ${MAX_ZIP_TOTAL_SIZE} bytes.`);
    }

    if (localHeaderOffset >= eocd.centralDirectoryOffset) {
      throw invalid(`entry "${decodedName}" has an invalid local-header offset.`);
    }

    entries.push({
      name: decodedName,
      nameBytes,
      compressionMethod,
      flags,
      crc32: crc,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      dataOffset: -1,
    });

    cursor = entryEnd;
  }

  if (cursor !== centralDirectoryEnd) {
    throw invalid('the central directory contains unexpected trailing data.');
  }

  return entries;
}

function validateLocalHeaders(
  content: Uint8Array,
  entries: ZipEntryMeta[],
  centralDirectoryOffset: number
): void {
  const reader = makeReader(content);

  for (const entry of entries) {
    const localOffset = entry.localHeaderOffset;
    if (localOffset < 0 || localOffset + 30 > content.length) {
      throw invalid(`entry "${entry.name}" has a truncated local header.`);
    }
    if (readU32(reader, localOffset) !== LOCAL_FILE_HEADER_SIGNATURE) {
      throw invalid(`entry "${entry.name}" has an invalid local-header signature.`);
    }

    const localFlags = readU16(reader, localOffset + 6);
    const localMethod = readU16(reader, localOffset + 8);
    const localCrc = readU32(reader, localOffset + 14);
    const localCompressedSize = readU32(reader, localOffset + 18);
    const localUncompressedSize = readU32(reader, localOffset + 22);
    const localNameLength = readU16(reader, localOffset + 26);
    const localExtraLength = readU16(reader, localOffset + 28);

    if (localMethod !== entry.compressionMethod) {
      throw invalid(`entry "${entry.name}" has inconsistent compression methods.`);
    }
    if (
      ((localFlags ^ entry.flags) &
        (FLAG_ENCRYPTED |
          FLAG_DATA_DESCRIPTOR |
          FLAG_STRONG_ENCRYPTION |
          FLAG_UTF8 |
          FLAG_MASKED_HEADERS)) !==
      0
    ) {
      throw invalid(`entry "${entry.name}" has inconsistent local-header flags.`);
    }

    const localNameStart = localOffset + 30;
    const localExtraStart = localNameStart + localNameLength;
    const dataOffset = localExtraStart + localExtraLength;
    if (dataOffset > content.length) {
      throw invalid(`entry "${entry.name}" has a truncated local header.`);
    }

    if (localNameLength !== entry.nameBytes.length) {
      throw invalid(`entry "${entry.name}" has an inconsistent local-header name.`);
    }
    for (let i = 0; i < localNameLength; i++) {
      if (content[localNameStart + i] !== entry.nameBytes[i]) {
        throw invalid(`entry "${entry.name}" has an inconsistent local-header name.`);
      }
    }

    if ((entry.flags & FLAG_DATA_DESCRIPTOR) === 0) {
      if (
        localCrc !== entry.crc32 ||
        localCompressedSize !== entry.compressedSize ||
        localUncompressedSize !== entry.uncompressedSize
      ) {
        throw invalid(`entry "${entry.name}" has inconsistent local-header metadata.`);
      }
    }

    if (dataOffset + entry.compressedSize > centralDirectoryOffset) {
      throw invalid(`entry "${entry.name}" extends beyond the archive data area.`);
    }

    entry.dataOffset = dataOffset;
  }

  const ranges = entries
    .filter((entry) => entry.compressedSize > 0 && !entry.name.endsWith('/'))
    .map((entry) => ({
      name: entry.name,
      start: entry.dataOffset,
      end: entry.dataOffset + entry.compressedSize,
    }))
    .sort((a, b) => a.start - b.start);

  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start < ranges[i - 1].end) {
      throw invalid(`entries "${ranges[i - 1].name}" and "${ranges[i].name}" overlap.`);
    }
  }
}

export function readCentralDirectory(content: Uint8Array): ZipEntryMeta[] {
  const eocd = findEndOfCentralDirectory(content);
  const entries = parseCentralDirectoryEntries(content, eocd);
  validateLocalHeaders(content, entries, eocd.centralDirectoryOffset);
  return entries;
}
