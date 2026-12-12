'use client';

import { useEffect, useState } from 'react';
import { useConversationStore } from '../../../components/conversation-store-provider';
import { ConversationExplorer } from '../../../components/conversation-explorer';
import Link from 'next/link';

export default function ConvoIdPage() {
  const { state } = useConversationStore();
  const [rawIndex, setRawIndex] = useState('1');

  useEffect(() => {
    const id = Number(rawIndex);
    if (isNaN(id) || id < 1) {
      setRawIndex('1');
    }
  }, [rawIndex]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const idFromUrl = urlParams.get('id');
    if (idFromUrl !== null) {
      setRawIndex(idFromUrl);
    }
  }, []);

  if (state.conversations.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Conversations</h1>
        <section
          aria-labelledby="explorer-empty-heading"
          className="mt-8 max-w-2xl rounded-2xl border border-card-border bg-card p-6"
        >
          <h2 id="explorer-empty-heading" className="text-lg font-semibold">
            No conversations yet
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Nothing has been imported in this browser tab. Import an Instagram export or a set of
            screenshots locally, and your conversations will appear here.
          </p>
          <Link
            href="/import"
            className="mt-5 inline-block rounded-full bg-accent px-6 py-2 text-sm font-medium text-white"
          >
            Go to import
          </Link>
        </section>
      </div>
    );
  }

  const idx = Math.min(Number(rawIndex) - 1, state.conversations.length - 1);
  const conversation = state.conversations[idx];

  if (!conversation) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Conversations</h1>
        <section
          aria-labelledby="explorer-none-heading"
          className="mt-8 max-w-2xl rounded-2xl border border-card-border bg-card p-6"
        >
          <h2 id="explorer-none-heading" className="text-lg font-semibold">
            No conversations found in the import
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Your import finished, but none of the selected files contained a supported conversation.
            The import page shows any warnings about skipped or unsupported files.
          </p>
          <Link
            href="/import"
            className="mt-5 inline-block rounded-full border border-card-border px-6 py-2 text-sm font-medium"
          >
            Back to import
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <ConversationExplorer />
      <nav className="mt-6 flex gap-2">
        <Link
          href="/conversations"
          className="rounded-md border border-card-border px-4 py-2 text-sm font-medium"
        >
          ← Conversations list
        </Link>
        <Link
          href="/import"
          className="rounded-md border border-card-border px-4 py-2 text-sm font-medium text-white bg-accent"
        >
          Re-import
        </Link>
      </nav>
    </div>
  );
}
