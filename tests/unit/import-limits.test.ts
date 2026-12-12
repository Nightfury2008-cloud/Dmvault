import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import {
  parseImportFiles,
  MAX_ATTACHMENTS,
  MAX_HTML_MESSAGES,
  MAX_HTML_TAG_TOKENS,
  MAX_IMPORT_FILES,
  MAX_JSON_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_PARTICIPANTS,
  MAX_TEXT_FILE_BYTES,
  MAX_TOTAL_IMPORT_BYTES,
} from '../../src/lib/import';
import type { ImportFile } from '../../src/lib/import/types';

function file(
  name: string,
  kind: 'json' | 'html' | 'zip',
  content: string | Uint8Array
): ImportFile {
  return { name, kind, content };
}

describe('JSON import limits', () => {
  it('rejects a JSON file over the text size limit before parsing', async () => {
    await expect(
      parseImportFiles([file('big.json', 'json', ' '.repeat(MAX_TEXT_FILE_BYTES + 1))])
    ).rejects.toThrow(/too large/i);
  });

  it('rejects too many JSON messages', async () => {
    const messages = Array.from({ length: MAX_JSON_MESSAGES + 1 }, () => ({
      id: 'm',
      sender: 'p',
      content: 'x',
    }));
    await expect(
      parseImportFiles([file('many.json', 'json', JSON.stringify(messages))])
    ).rejects.toThrow(/too many messages/i);
  });

  it('rejects too many participants', async () => {
    const participants = Array.from({ length: MAX_PARTICIPANTS + 1 }, (_, index) => ({
      id: `p${index}`,
    }));
    await expect(
      parseImportFiles([file('many.json', 'json', JSON.stringify({ messages: [], participants }))])
    ).rejects.toThrow(/too many participants/i);
  });

  it('rejects too many attachments', async () => {
    const attachments = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, index) => ({
      id: `a${index}`,
      name: `file-${index}.png`,
      kind: 'image',
    }));
    await expect(
      parseImportFiles([file('many.json', 'json', JSON.stringify({ messages: [], attachments }))])
    ).rejects.toThrow(/too many attachments/i);
  });

  it('rejects an oversized message body', async () => {
    const content = JSON.stringify([
      { id: 'm1', sender: 'p1', content: 'a'.repeat(MAX_MESSAGE_CHARS + 1) },
    ]);
    await expect(parseImportFiles([file('big.json', 'json', content)])).rejects.toThrow(
      /character content limit/i
    );
  });

  it('rejects invalid UTF-8 bytes', async () => {
    await expect(
      parseImportFiles([file('bad.json', 'json', new Uint8Array([0xc3, 0x28]))])
    ).rejects.toThrow(/not valid UTF-8/i);
  });
});

describe('HTML import limits', () => {
  it('rejects an HTML file over the text size limit before parsing', async () => {
    await expect(
      parseImportFiles([
        file('big.html', 'html', `<div class="message">${'a'.repeat(MAX_TEXT_FILE_BYTES)}`),
      ])
    ).rejects.toThrow(/too large/i);
  });

  it('rejects excessive tag tokens before parsing', async () => {
    const html = '<b></b>'.repeat(MAX_HTML_TAG_TOKENS);
    await expect(parseImportFiles([file('tags.html', 'html', html)])).rejects.toThrow(
      /too many tags/i
    );
  });

  it('rejects too many message blocks', async () => {
    const html = '<div class="message">x</div>'.repeat(MAX_HTML_MESSAGES + 1);
    await expect(parseImportFiles([file('many.html', 'html', html)])).rejects.toThrow(
      /too many message blocks/i
    );
  });

  it('rejects an oversized message block', async () => {
    const html = `<div class="message">${'a'.repeat(MAX_MESSAGE_CHARS + 1)}</div>`;
    await expect(parseImportFiles([file('big.html', 'html', html)])).rejects.toThrow(
      /character content limit/i
    );
  });
});

describe('import batch limits', () => {
  it('rejects too many files', async () => {
    const files = Array.from({ length: MAX_IMPORT_FILES + 1 }, (_, index) =>
      file(`f${index}.json`, 'json', '[]')
    );
    await expect(parseImportFiles(files)).rejects.toThrow(/too many files/i);
  });

  it('rejects a batch over the total input-size limit', async () => {
    const chunk = new Uint8Array(Math.floor(MAX_TOTAL_IMPORT_BYTES / 2) + 1);
    await expect(
      parseImportFiles([file('a.zip', 'zip', chunk), file('b.zip', 'zip', chunk)])
    ).rejects.toThrow(/total file size/i);
  });

  it('rejects an invalid UTF-8 text entry inside a ZIP', async () => {
    const zip = zipSync({ 'a.json': new Uint8Array([0xc3, 0x28]) });
    await expect(parseImportFiles([file('a.zip', 'zip', zip)])).rejects.toThrow(/not valid UTF-8/i);
  });
});
