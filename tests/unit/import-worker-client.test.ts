import { afterEach, describe, expect, it } from 'vitest';
import { parseFilesInWorker } from '../../src/lib/import/worker/client';
import type {
  WorkerImportRequest,
  WorkerImportResponse,
} from '../../src/lib/import/worker/protocol';

function message(data: WorkerImportResponse): MessageEvent<WorkerImportResponse> {
  return { data } as unknown as MessageEvent<WorkerImportResponse>;
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static throwOnPost = false;
  onmessage: ((event: MessageEvent<WorkerImportResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  request: WorkerImportRequest | null = null;

  constructor(
    public url: URL,
    public options: WorkerOptions
  ) {
    FakeWorker.instances.push(this);
  }

  postMessage(request: WorkerImportRequest) {
    if (FakeWorker.throwOnPost) {
      throw new Error('structured clone failed');
    }
    this.request = request;
    queueMicrotask(() => {
      this.onmessage?.(message({ id: request.id, type: 'progress', stage: 'reading' }));
      this.onmessage?.(
        message({
          id: request.id,
          type: 'result',
          ok: true,
          result: {
            conversations: [
              {
                id: 'conv-1',
                messages: [],
                participants: [],
                attachments: [],
                importWarnings: [],
              },
            ],
            warnings: [],
          },
        })
      );
    });
  }

  terminate() {
    this.terminated = true;
  }
}

const originalWorker = globalThis.Worker;

function fakeFile(name: string): File {
  return { name, size: 1 } as File;
}

afterEach(() => {
  globalThis.Worker = originalWorker;
  FakeWorker.instances = [];
  FakeWorker.throwOnPost = false;
});

describe('browser worker client', () => {
  it('creates a dedicated worker and forwards progress/results', async () => {
    globalThis.Worker = FakeWorker as unknown as typeof Worker;
    const stages: string[] = [];
    const result = await parseFilesInWorker([fakeFile('a.json')], {
      onProgress: (stage) => stages.push(stage),
    });

    expect(stages).toEqual(['reading']);
    expect(result.conversations[0].id).toBe('conv-1');
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0];
    expect(String(worker.url)).toContain('import.worker');
    expect(worker.options.type).toBe('module');
    expect(worker.terminated).toBe(true);
    expect(worker.request?.files[0].kind).toBe('json');
  });

  it('rejects unsupported file extensions before creating a worker', async () => {
    globalThis.Worker = FakeWorker as unknown as typeof Worker;
    await expect(parseFilesInWorker([fakeFile('a.txt')])).rejects.toThrow(/Unsupported file type/i);
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('rejects when Web Workers are unavailable', async () => {
    // @ts-expect-error simulate an environment without Worker
    delete globalThis.Worker;
    await expect(parseFilesInWorker([fakeFile('a.json')])).rejects.toThrow(/Web Workers/i);
  });

  it('settles and terminates when posting to the worker fails', async () => {
    globalThis.Worker = FakeWorker as unknown as typeof Worker;
    FakeWorker.throwOnPost = true;
    await expect(parseFilesInWorker([fakeFile('a.json')])).rejects.toThrow(/could not be started/i);
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it('terminates the worker when aborted', async () => {
    globalThis.Worker = FakeWorker as unknown as typeof Worker;
    const controller = new AbortController();
    const promise = parseFilesInWorker([fakeFile('a.json')], {
      signal: controller.signal,
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });
});
