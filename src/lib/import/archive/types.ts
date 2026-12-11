export interface ZipEntryMeta {
  name: string;
  nameBytes: Uint8Array;
  compressionMethod: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  dataOffset: number;
}
