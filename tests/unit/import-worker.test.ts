import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { handleImportRequest } from '../../src/lib/import/worker/handle-request';
import { kindForFileName } from '../../src/lib/import/worker/protocol';
import { MAX_IMPORT_FILES, MAX_TEXT_FILE_BYTES } from '../../src/lib/import/limits';

const json = JSON.stringify([{ id: 'm1', sender: 'p1', content: 'Hello locally' }]);

describe('worker import request handler', () => {
  it('parses a JSON blob locally', async () => {
    const response = await handleImportRequest({
      id: 1,
      type: 'parse',
      files: [
        {
          name: 'a.json',
          kind: 'json',
          blob: new Blob([json], { type: 'application/json' }),
        },
      ],
    });
    expect(response.ok).toBe(true);
    if (response.ok) {
      expect(response.result.conversations[0].messages).toHaveLength(1);
    }
  });

  it('parses a ZIP blob locally', async () => {
    const zip = zipSync({ 'a.json': new TextEncoder().encode(json) });
    const response = await handleImportRequest({
      id: 2,
      type: 'parse',
      files: [
        {
          name: 'a.zip',
          kind: 'zip',
          blob: new Blob([zip], { type: 'application/zip' }),
        },
      ],
    });
    expect(response.ok).toBe(true);
    if (response.ok) {
      expect(response.result.conversations[0].messages[0].content).toBe('Hello locally');
    }
  });

  it('reports reading and parsing progress', async () => {
    const stages: string[] = [];
    await handleImportRequest(
      {
        id: 3,
        type: 'parse',
        files: [
          {
            name: 'a.json',
            kind: 'json',
            blob: new Blob([json], { type: 'application/json' }),
          },
        ],
      },
      (stage) => stages.push(stage)
    );
    expect(stages).toEqual(['reading', 'parsing']);
  });

  it('returns a safe controlled parse error', async () => {
    const response = await handleImportRequest({
      id: 4,
      type: 'parse',
      files: [
        {
          name: 'bad.json',
          kind: 'json',
          blob: new Blob(['{ not json']),
        },
      ],
    });
    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error.name).toBe('ImportParseError');
      expect(response.error.message).toBe('Invalid JSON: the file could not be parsed.');
    }
  });

  it('does not expose malformed JSON content in worker errors', async () => {
    const secretMarker = 'SECRET_MARKER_DO_NOT_ECHO';
    const response = await handleImportRequest({
      id: 7,
      type: 'parse',
      files: [
        {
          name: 'bad.json',
          kind: 'json',
          blob: new Blob([`{ ${secretMarker}`]),
        },
      ],
    });

    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error.name).toBe('ImportParseError');
      expect(response.error.message).toBe('Invalid JSON: the file could not be parsed.');
      expect(JSON.stringify(response)).not.toContain(secretMarker);
    }
  });

  it('returns a generic failure for unexpected errors', async () => {
    const secretMarker = 'SECRET_MARKER_UNEXPECTED_FAILURE';
    const blob = {
      size: 1,
      arrayBuffer: () => Promise.reject(new Error(`Unexpected failure ${secretMarker}`)),
    } as unknown as Blob;

    const response = await handleImportRequest({
      id: 8,
      type: 'parse',
      files: [{ name: 'unexpected.json', kind: 'json', blob }],
    });

    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error).toEqual({ name: 'ImportError', message: 'Import failed.' });
      expect(JSON.stringify(response)).not.toContain(secretMarker);
    }
  });

  it('rejects an oversized blob before reading it', async () => {
    const blob = {
      size: MAX_TEXT_FILE_BYTES + 1,
      arrayBuffer: () => {
        throw new Error('arrayBuffer should not be called');
      },
    } as unknown as Blob;

    const response = await handleImportRequest({
      id: 5,
      type: 'parse',
      files: [{ name: 'big.json', kind: 'json', blob }],
    });
    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error.message).toMatch(/too large/i);
    }
  });

  it('rejects too many files before reading any blob', async () => {
    const blob = {
      size: 1,
      arrayBuffer: () => {
        throw new Error('arrayBuffer should not be called');
      },
    } as unknown as Blob;
    const files = Array.from({ length: MAX_IMPORT_FILES + 1 }, (_, index) => ({
      name: `f${index}.json`,
      kind: 'json' as const,
      blob,
    }));

    const response = await handleImportRequest({
      id: 6,
      type: 'parse',
      files,
    });
    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error.message).toMatch(/too many files/i);
    }
  });
});

describe('worker file kind detection', () => {
  it.each([
    ['a.zip', 'zip'],
    ['a.JSON', 'json'],
    ['a.html', 'html'],
  ] as const)('maps %s to %s', (name, kind) => {
    expect(kindForFileName(name)).toBe(kind);
  });

  it('rejects unsupported extensions', () => {
    expect(kindForFileName('a.txt')).toBeNull();
    expect(kindForFileName('no-extension')).toBeNull();
  });
});
