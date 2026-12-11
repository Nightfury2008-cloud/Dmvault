import { ImportParseError } from '../errors';

const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐' +
  '└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩' +
  '≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

export function isSafeZipEntryName(name: string): boolean {
  if (name.length === 0) {
    return false;
  }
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

export function normalizeZipEntryName(name: string): string {
  return name.normalize('NFC');
}

function decodeCp437(bytes: Uint8Array): string {
  let result = '';
  for (const byte of bytes) {
    result += byte < 0x80 ? String.fromCharCode(byte) : CP437_HIGH[byte - 0x80];
  }
  return result;
}

export function decodeZipEntryName(bytes: Uint8Array, isUtf8: boolean): string {
  if (isUtf8) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new ImportParseError(
        'Unsupported ZIP archive: an entry name is not valid UTF-8 even though it is marked as UTF-8.'
      );
    }
  }
  return decodeCp437(bytes);
}

export function assertSafeZipEntryName(name: string): void {
  if (!isSafeZipEntryName(name)) {
    throw new ImportParseError(`Unsafe ZIP entry name: ${JSON.stringify(name)}.`);
  }
}
