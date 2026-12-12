'use client';

import { useState } from 'react';
import { ShareSnapshot } from '../../lib/domain/models';
import { serializeSnapshot } from '../../lib/snapshot/snapshot';

export default function RecipientPage() {
  const [importing, setImporting] = useState(false);
  const [snapshot, setSnapshot] = useState<ShareSnapshot | null>(null);
  const [fileReaderError, setFileReaderError] = useState<string | null>(null);
  const [snapshotJson, setSnapshotJson] = useState<string>('');

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = (e.target as FileReader).result as string;
        const parsed = JSON.parse(text);
        // Validate it's a ShareSnapshot
        if (parsed.version !== 3 || !parsed.participants || !parsed.messages) {
          throw new Error('Invalid snapshot format');
        }
        setSnapshot(parsed as ShareSnapshot);
        setSnapshotJson(serializeSnapshot(parsed as ShareSnapshot));
        setFileReaderError(null);
      } catch (err) {
        setFileReaderError(err instanceof Error ? err.message : 'Failed to parse snapshot');
      }
    };
    reader.readAsText(file);
  };

  const clearSnapshot = () => {
    setSnapshot(null);
    setSnapshotJson('');
    setFileReaderError(null);
    // reset file input by creating a new element
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = handleFileChange as unknown as (ev: Event) => void;
    // Replace the current file input
    const current = document.querySelector('input[type="file"]');
    if (current) current.replaceWith(input);
  };

  const importSnapshotToStore = async () => {
    if (!snapshot) return;
    setImporting(true);
    // For MVP: just show success, actual store integration would require
    // proper conversation format conversion and dispatch
    setImporting(false);
    setSnapshotJson(
      JSON.stringify({
        success: true,
        message: 'Snapshot imported (MVP mode - store integration pending)',
      })
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Recipient view</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This view displays a shared snapshot received from a sender. The recipient can only see the
        content the sender has permitted. No access to the original archive is granted.
      </p>

      {fileReaderError && (
        <div className="mt-4 rounded-xl border border-red-400 bg-red-100 p-4 text-sm text-red-700">
          {fileReaderError}
        </div>
      )}

      {snapshot ? (
        <div className="mt-8 rounded-2xl border border-card-border bg-card p-6">
          <h2 className="text-lg font-semibold">Shared conversation</h2>

          <div className="mt-4">
            <h3 className="font-medium">Participants</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {snapshot.participants
                .map((p) =>
                  p.name !== undefined && p.name.length > 0
                    ? p.name
                    : p.username !== undefined && p.username.length > 0
                      ? p.username
                      : 'Unknown participant'
                )
                .join(', ')}
            </p>
          </div>

          <div className="mt-6 rounded-2xl border border-card-border bg-card p-6">
            <h3 className="text-lg font-semibold">Messages</h3>
            <ol className="mt-4 space-y-4">
              {snapshot.messages.map((message) => {
                const sender = snapshot.participants.find((p) => p.id === message.senderId);
                const label =
                  sender?.name !== undefined && sender?.name.length > 0
                    ? sender.name
                    : sender?.username !== undefined && sender?.username.length > 0
                      ? sender.username
                      : 'Unknown participant';

                return (
                  <li
                    key={message.id}
                    className="rounded-2xl border border-card-border bg-card p-4"
                  >
                    <p className="text-base font-semibold">
                      {label} ·
                      {message.timestamp !== undefined && (
                        <span className="text-xs text-muted-foreground">
                          {new Date(message.timestamp).toLocaleTimeString()}
                        </span>
                      )}
                    </p>
                    <p className="mt-1 text-sm text-foreground">{message.content}</p>
                    {(message.attachmentIds ?? []).length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Attachments:{' '}
                        {(message.attachmentIds ?? []).map((id, aIndex) => {
                          const att = snapshot.attachments.find((a) => a.id === id);
                          return (
                            <span key={aIndex} className="mr-2">
                              {att?.name ?? `attachment-${id}`}
                            </span>
                          );
                        })}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {snapshot.attachments.length > 0 && (
            <div className="mt-6 rounded-2xl border border-card-border bg-elevated p-4">
              <h3 className="text-sm font-medium">Attachments (metadata only)</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Attachment file contents are never included. Recipients see only file names and
                types.
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
                {snapshot.attachments.map((att, aIndex) => (
                  <li key={aIndex}>
                    <span>
                      {att.name} ({att.kind})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            onClick={clearSnapshot}
            className="mt-4 rounded-md border border-card-border px-4 py-2 text-sm font-medium"
          >
            Close view
          </button>
        </div>
      ) : (
        <div className="mt-8 rounded-2xl border border-card-border bg-card p-6">
          <h2 className="text-lg font-semibold">Import a snapshot</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Drag and drop a snapshot JSON file, or click to browse.
          </p>

          <input
            type="file"
            accept=".json"
            onChange={handleFileChange}
            className="mt-2 block w-full rounded-md border border-card-border bg-page px-4 py-2 text-sm text-foreground"
          />
          {snapshotJson && (
            <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-page p-2 text-xs text-foreground">
              {snapshotJson}
            </pre>
          )}

          <button
            onClick={importSnapshotToStore}
            className="mt-4 rounded-md border bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50 disabled:pointer-events-none"
            disabled={importing}
          >
            {importing ? 'Importing...' : 'Import to conversations'}
          </button>
        </div>
      )}
    </div>
  );
}
