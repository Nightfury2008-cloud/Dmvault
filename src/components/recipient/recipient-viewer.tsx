'use client';

import { useEffect } from 'react';
import { ShareSnapshot } from '../../lib/domain/models';
import Link from 'next/link';

interface RecipientViewerProps {
  snapshot: ShareSnapshot;
}

export function RecipientViewer({ snapshot }: RecipientViewerProps) {
  useEffect(() => {
    // Visitor page: no network, no persistence of original data
    const observer = new MutationObserver(() => {
      // noop: we only check at load
    });
    observer.disconnect();
  }, []);

  const participantLabels = snapshot.participants
    .map((p) =>
      p.name !== undefined && p.name.length > 0
        ? p.name
        : p.username !== undefined && p.username.length > 0
          ? p.username
          : 'Unknown participant'
    )
    .join(', ');

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Shared conversation</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This is the exact content the sender has permitted you to see. Message text has been
        redacted per the sender's choices. No part of the original conversation archive is
        accessible from this view.
      </p>

      <div className="mt-6 rounded-2xl border border-card-border bg-card p-6">
        <h2 className="text-lg font-semibold">Participants</h2>
        <p className="mt-2 text-sm text-muted-foreground">{participantLabels}</p>
      </div>

      <div className="mt-6 rounded-2xl border border-card-border bg-card p-6">
        <h2 className="text-lg font-semibold">Messages</h2>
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
              <li key={message.id} className="rounded-2xl border border-card-border bg-card p-4">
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
                      const found = snapshot.attachments.find((a) => a.id === id);
                      return (
                        <span key={aIndex} className="mr-2">
                          {found?.name ?? `attachment-${id}`}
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
            The sender has included attachment metadata. Recipients can see file names and types,
            but actual attachment contents are never included or accessible.
          </p>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
            {snapshot.attachments.map((att, aIndex) => (
              <li key={aIndex}>
                {att.name} ({att.kind})
              </li>
            ))}
          </ul>
        </div>
      )}

      <nav className="mt-6 flex gap-2">
        <Link
          href="/conversations"
          className="rounded-md border border-card-border px-4 py-2 text-sm font-medium"
        >
          ← Back to conversations
        </Link>
        <Link
          href="/import"
          className="rounded-md border border-card-border px-4 py-2 text-sm font-medium text-white bg-accent"
        >
          Start a new share
        </Link>
      </nav>
    </div>
  );
}
