import { ImportParseError } from './errors';

export function decodeUtf8(data: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw new ImportParseError('Invalid import file: content is not valid UTF-8.');
  }
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}
