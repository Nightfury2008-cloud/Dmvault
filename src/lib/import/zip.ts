import { readZip, type ZipEntryData } from './archive/read-zip';

export {
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_CENTRAL_DIRECTORY_BYTES,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_ENTRY_SIZE,
  MAX_ZIP_NAME_BYTES,
  MAX_ZIP_TOTAL_SIZE,
} from './limits';
export { crc32, crc32Final, crc32Update } from './archive/crc32';
export type { ZipEntryData } from './archive/read-zip';

export async function parseZipContent(content: Uint8Array): Promise<ZipEntryData[]> {
  return readZip(content);
}
