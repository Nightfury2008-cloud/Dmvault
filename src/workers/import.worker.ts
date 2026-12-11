import { handleImportRequest } from '../lib/import/worker/handle-request';
import type { WorkerImportRequest, WorkerImportResponse } from '../lib/import/worker/protocol';

self.onmessage = async (event: MessageEvent<WorkerImportRequest>) => {
  const request = event.data;
  if (!request || request.type !== 'parse') {
    return;
  }

  const response = await handleImportRequest(request, (stage) => {
    const progress: WorkerImportResponse = {
      id: request.id,
      type: 'progress',
      stage,
    };
    self.postMessage(progress);
  });
  self.postMessage(response);
};
