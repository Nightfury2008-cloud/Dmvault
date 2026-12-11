import { ImportParseError } from '../errors';
import { MAX_ZIP_ARCHIVE_BYTES, MAX_ZIP_TOTAL_SIZE } from '../limits';
import { readCentralDirectory } from './central-directory';
import { readZipEntryData, type ZipEntryData } from './inflate-entry';

export type { ZipEntryData } from './inflate-entry';

export async function readZip(content: Uint8Array): Promise<ZipEntryData[]> {
  if (!(content instanceof Uint8Array)) {
    throw new ImportParseError('Invalid ZIP archive: content must be a Uint8Array.');
  }
  if (content.byteLength > MAX_ZIP_ARCHIVE_BYTES) {
    throw new ImportParseError(
      `Invalid ZIP archive: the compressed archive is too large (${content.byteLength} bytes > ${MAX_ZIP_ARCHIVE_BYTES} bytes).`
    );
  }

  let entries;
  try {
    entries = readCentralDirectory(content);
  } catch (error) {
    if (error instanceof ImportParseError) {
      throw error;
    }
    throw new ImportParseError('Invalid ZIP archive: the file could not be read as a ZIP.');
  }

  const result: ZipEntryData[] = [];
  let actualTotalSize = 0;

  for (const meta of entries) {
    if (meta.name.endsWith('/')) {
      continue;
    }
    const entry = readZipEntryData(content, meta);
    actualTotalSize += entry.data.length;
    if (actualTotalSize > MAX_ZIP_TOTAL_SIZE) {
      throw new ImportParseError(
        `Invalid ZIP archive: total decompressed size exceeds ${MAX_ZIP_TOTAL_SIZE} bytes.`
      );
    }
    result.push(entry);
  }

  return result;
}
