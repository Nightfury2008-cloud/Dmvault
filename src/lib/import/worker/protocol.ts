import type { ImportResult } from '../types';
import type { ImportFileKind } from '../types';

export interface WorkerImportFileInput {
  name: string;
  kind: ImportFileKind;
  blob: Blob;
}

export interface WorkerImportRequest {
  id: number;
  type: 'parse';
  files: WorkerImportFileInput[];
}

export type WorkerImportProgressStage = 'reading' | 'parsing';

export interface WorkerImportProgress {
  id: number;
  type: 'progress';
  stage: WorkerImportProgressStage;
}

export interface WorkerImportSuccess {
  id: number;
  type: 'result';
  ok: true;
  result: ImportResult;
}

export interface WorkerImportFailure {
  id: number;
  type: 'result';
  ok: false;
  error: {
    name: string;
    message: string;
  };
}

export type WorkerImportResult = WorkerImportSuccess | WorkerImportFailure;
export type WorkerImportResponse = WorkerImportProgress | WorkerImportResult;

export function kindForFileName(name: string): ImportFileKind | null {
  const dot = name.lastIndexOf('.');
  if (dot === -1) {
    return null;
  }
  const extension = name.slice(dot).toLowerCase();
  if (extension === '.zip') return 'zip';
  if (extension === '.json') return 'json';
  if (extension === '.html') return 'html';
  return null;
}
