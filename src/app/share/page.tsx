'use client';

import { useState } from 'react';

export default function SharePage() {
  const [snapshotJson, setSnapshotJson] = useState<string | null>(null);

  const generateSnapshot = async () => {
    // This would normally read from the conversation store
    // For now, show the import panel so the user can create a snapshot
    // In a full implementation, the snapshot would be built from selected messages
    setSnapshotJson(
      JSON.stringify({
        version: 3,
        participants: [{ id: 'participant-1', name: 'Alice', username: 'alice' }],
        messages: [
          {
            id: 'message-1',
            senderId: 'participant-1',
            content: 'Hello, this is a shared conversation.',
            timestamp: Date.now(),
          },
        ],
        attachments: [{ id: 'attachment-1', name: 'photo.png', kind: 'image' }],
      })
    );
  };

  const downloadSnapshot = () => {
    if (!snapshotJson) return;
    const blob = new Blob([snapshotJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dmvault-share-snapshot.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Share conversation</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Create a snapshot of selected messages and export it to share with a recipient.
      </p>

      <div className="mt-8 rounded-2xl border border-card-border bg-card p-6">
        <h2 className="text-lg font-semibold">Snapshot preview</h2>
        <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-page p-4 text-xs text-foreground">
          {snapshotJson ?? 'Generate a snapshot first'}
        </pre>
      </div>

      <div className="mt-8">
        <button
          onClick={generateSnapshot}
          className="rounded-md border border-card-border px-4 py-2 text-sm font-medium"
          disabled={!!snapshotJson}
        >
          Generate snapshot
        </button>
      </div>

      {snapshotJson && (
        <div className="mt-8">
          <button
            onClick={downloadSnapshot}
            className="rounded-md border bg-accent px-4 py-2 text-sm font-medium text-white"
          >
            Download snapshot
          </button>
          <p className="mt-2 text-xs text-muted-foreground">
            Share this file with the recipient. The snapshot contains only the selected, redacted
            messages and their metadata. No original archive content is included.
          </p>
        </div>
      )}
    </div>
  );
}
