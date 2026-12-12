import { ImportParseError } from '../errors';
import {
  MAX_IMPORT_FILES,
  MAX_TEXT_FILE_BYTES,
  MAX_TOTAL_IMPORT_BYTES,
  MAX_ZIP_ARCHIVE_BYTES,
} from '../limits';
import { parseImportFiles } from '../index';
import { decodeUtf8 } from '../text';
import type { ImportFile } from '../types';
import type {
  WorkerImportProgressStage,
  WorkerImportRequest,
  WorkerImportResult,
} from './protocol';

type ProgressHandler = (stage: WorkerImportProgressStage) => void;

export async function handleImportRequest(
  request: WorkerImportRequest,
  onProgress?: ProgressHandler
): Promise<WorkerImportResult> {
  try {
    if (request.type !== 'parse') {
      throw new ImportParseError('Invalid import request.');
    }
    if (request.files.length === 0) {
      throw new ImportParseError('Please select at least one supported export file.');
    }
    if (request.files.length > MAX_IMPORT_FILES) {
      throw new ImportParseError(`Invalid import: too many files (> ${MAX_IMPORT_FILES}).`);
    }

    let totalBytes = 0;
    for (const file of request.files) {
      const limit = file.kind === 'zip' ? MAX_ZIP_ARCHIVE_BYTES : MAX_TEXT_FILE_BYTES;
      if (file.blob.size > limit) {
        const label = file.kind === 'zip' ? 'ZIP archive' : `${file.kind.toUpperCase()} export`;
        throw new ImportParseError(
          `Invalid ${label}: the file is too large (${file.blob.size} bytes > ${limit} bytes).`
        );
      }
      totalBytes += file.blob.size;
      if (totalBytes > MAX_TOTAL_IMPORT_BYTES) {
        throw new ImportParseError(
          `Invalid import: total file size exceeds ${MAX_TOTAL_IMPORT_BYTES} bytes.`
        );
      }
    }

    onProgress?.('reading');
    const importFiles: ImportFile[] = [];
    for (const file of request.files) {
      const buffer = await file.blob.arrayBuffer();
      if (file.kind === 'zip') {
        importFiles.push({
          name: file.name,
          kind: 'zip',
          content: new Uint8Array(buffer),
        });
      } else {
        if (buffer.byteLength > MAX_TEXT_FILE_BYTES) {
          throw new ImportParseError(
            `Invalid ${file.kind.toUpperCase()} export: the file is too large (${buffer.byteLength} bytes > ${MAX_TEXT_FILE_BYTES}).`
          );
        }
        importFiles.push({
          name: file.name,
          kind: file.kind,
          content: decodeUtf8(new Uint8Array(buffer)),
        });
      }
    }

    onProgress?.('parsing');
    const result = await parseImportFiles(importFiles);
    return {
      id: request.id,
      type: 'result',
      ok: true,
      result,
    };
  } catch (error) {
    const failure =
      error instanceof ImportParseError
        ? { name: error.name, message: error.message }
        : { name: 'ImportError', message: 'Import failed.' };
    return {
      id: request.id,
      type: 'result',
      ok: false,
      error: failure,
    };
  }
}
