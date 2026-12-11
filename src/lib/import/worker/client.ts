import type { ImportResult } from '../types';
import {
  kindForFileName,
  type WorkerImportFileInput,
  type WorkerImportProgressStage,
  type WorkerImportRequest,
  type WorkerImportResponse,
} from './protocol';

export interface ParseFilesInWorkerOptions {
  signal?: AbortSignal;
  onProgress?: (stage: WorkerImportProgressStage) => void;
}

function workerUnavailableError(): Error {
  return new Error(
    'Local import is unavailable because this browser does not support Web Workers. Your files were not uploaded.'
  );
}

export function parseFilesInWorker(
  files: File[],
  options: ParseFilesInWorkerOptions = {}
): Promise<ImportResult> {
  if (typeof Worker === 'undefined') {
    return Promise.reject(workerUnavailableError());
  }
  if (files.length === 0) {
    return Promise.reject(new Error('Please select at least one supported export file.'));
  }

  const inputs: WorkerImportFileInput[] = [];
  for (const file of files) {
    const kind = kindForFileName(file.name);
    if (kind === null) {
      return Promise.reject(
        new Error(`Unsupported file type for "${file.name}". Use a ZIP, JSON or HTML export.`)
      );
    }
    inputs.push({ name: file.name, kind, blob: file });
  }

  if (options.signal?.aborted) {
    return Promise.reject(new DOMException('Import cancelled.', 'AbortError'));
  }

  return new Promise<ImportResult>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('../../../workers/import.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      reject(workerUnavailableError());
      return;
    }

    const id = Date.now() + Math.floor(Math.random() * 1_000_000);
    let settled = false;

    const cleanup = () => {
      options.signal?.removeEventListener('abort', abort);
      worker.terminate();
    };

    const finish = (action: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      action();
    };

    const abort = () => {
      finish(() => reject(new DOMException('Import cancelled.', 'AbortError')));
    };

    worker.onmessage = (event: MessageEvent<WorkerImportResponse>) => {
      const response = event.data;
      if (!response || response.id !== id) {
        return;
      }
      if (response.type === 'progress') {
        options.onProgress?.(response.stage);
        return;
      }
      if (response.ok) {
        finish(() => resolve(response.result));
      } else {
        const error = new Error(response.error.message);
        error.name = response.error.name;
        finish(() => reject(error));
      }
    };

    worker.onerror = () => {
      finish(() => reject(new Error('Local import worker failed. Your files were not uploaded.')));
    };

    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) {
      abort();
      return;
    }

    const request: WorkerImportRequest = { id, type: 'parse', files: inputs };
    try {
      worker.postMessage(request);
    } catch {
      finish(() =>
        reject(new Error('Local import worker could not be started. Your files were not uploaded.'))
      );
    }
  });
}
