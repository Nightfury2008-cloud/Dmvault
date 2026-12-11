declare module 'yauzl' {
  import type { Readable } from 'node:stream';

  interface Entry {
    fileName: string;
    uncompressedSize: number;
    compressedSize: number;
    crc32: number;
    compressionMethod: number;
    isEncrypted(): boolean;
    canDecodeFileData(): boolean;
  }

  interface ZipFile {
    eachEntry(): AsyncIterable<Entry>;
    openReadStreamPromise(entry: Entry, options?: unknown): Promise<Readable>;
    close(): void;
  }

  interface Yauzl {
    fromBufferPromise(
      buffer: Uint8Array | Buffer,
      options?: Record<string, unknown>
    ): Promise<ZipFile>;
  }

  const yauzl: Yauzl;
  export default yauzl;
}
