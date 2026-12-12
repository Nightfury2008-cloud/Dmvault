'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  filterConversations,
  formatConversationDates,
  participantLabels,
} from '../lib/explorer/explorer';
import type { ConversationStoreState } from '../lib/store/conversation-store';
import { useConversationStore } from './conversation-store-provider';

interface ConversationExplorerContentProps {
  state: ConversationStoreState;
  query: string;
  onQueryChange: (query: string) => void;
}

/**
 * Presentation for the Conversation Explorer. Pure with respect to the store:
 * it only reads state and reports search edits through `onQueryChange`, which
 * keeps search terms in local component state — never in the URL and never
 * transmitted anywhere.
 *
 * The list deliberately shows no message content: only titles, participants,
 * message counts, timestamp-derived dates and import warnings.
 */
export function ConversationExplorerContent({
  state,
  query,
  onQueryChange,
}: ConversationExplorerContentProps) {
  const conversations = state.conversations;

  if (conversations.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Conversations</h1>
        {state.imports.length === 0 ? (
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
        ) : (
          <section
            aria-labelledby="explorer-none-heading"
            className="mt-8 max-w-2xl rounded-2xl border border-card-border bg-card p-6"
          >
            <h2 id="explorer-none-heading" className="text-lg font-semibold">
              No conversations found in the import
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Your import finished, but none of the selected files contained a supported
              conversation. The import page shows any warnings about skipped or unsupported files.
            </p>
            <Link
              href="/import"
              className="mt-5 inline-block rounded-full border border-card-border px-6 py-2 text-sm font-medium"
            >
              Back to import
            </Link>
          </section>
        )}
      </div>
    );
  }

  const filtered = filterConversations(conversations, query);
  const importWarningCount = state.imports.reduce(
    (count, storedImport) => count + storedImport.warnings.length,
    0
  );

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Conversations</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Conversations imported in this browser tab. The list is memory only — nothing is saved or
        uploaded, and a page refresh starts empty.
      </p>

      {importWarningCount > 0 && (
        <details className="mt-4 max-w-2xl rounded-2xl border border-card-border bg-elevated p-4">
          <summary className="cursor-pointer text-sm font-medium text-lavender">
            Import warnings ({importWarningCount})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {state.imports.flatMap((storedImport) =>
              storedImport.warnings.map((warning, index) => (
                <li key={`${storedImport.sequence}-${index}`}>{warning.message}</li>
              ))
            )}
          </ul>
        </details>
      )}

      <section className="mt-6 max-w-2xl">
        <label htmlFor="conversation-search" className="text-sm font-medium">
          Search conversations
        </label>
        <input
          id="conversation-search"
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Title or participant name"
          className="mt-2 block w-full rounded-xl border border-card-border bg-page px-4 py-2 text-sm text-foreground"
        />
        <p aria-live="polite" className="mt-2 text-sm text-muted-foreground">
          Showing {filtered.length} of {conversations.length} conversation
          {conversations.length === 1 ? '' : 's'}. Search matches titles and participant names only
          — message text is never searched.
        </p>
      </section>

      {filtered.length === 0 ? (
        <section
          aria-labelledby="explorer-no-results-heading"
          className="mt-6 max-w-2xl rounded-2xl border border-card-border bg-card p-6"
        >
          <h2 id="explorer-no-results-heading" className="text-lg font-semibold">
            No conversations match your search
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Try a different title or participant name. Message text is never searched, so message
            contents will not appear as results.
          </p>
          <button
            type="button"
            onClick={() => onQueryChange('')}
            className="mt-5 rounded-full border border-card-border px-6 py-2 text-sm font-medium"
          >
            Clear search
          </button>
        </section>
      ) : (
        <ul className="mt-6 space-y-4">
          {filtered.map((conversation) => {
            const dates = formatConversationDates(conversation);
            const labels =
              conversation.participants.length > 0
                ? participantLabels(conversation.participants).join(', ')
                : 'Participants unavailable';
            return (
              <li
                key={conversation.id}
                className="rounded-2xl border border-card-border bg-card p-4"
              >
                <h2 className="text-base font-semibold">
                  {conversation.title ?? (
                    <span className="font-normal text-muted-foreground">Untitled conversation</span>
                  )}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{labels}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {conversation.messages.length} message
                  {conversation.messages.length === 1 ? '' : 's'} ·{' '}
                  {dates ?? 'No timestamps available'}
                </p>
                {conversation.importWarnings.length > 0 && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-lavender">
                      Import warnings ({conversation.importWarnings.length})
                    </summary>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                      {conversation.importWarnings.map((warning, index) => (
                        <li key={`${warning.code}-${index}`}>{warning.message}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ConversationExplorer() {
  const { state } = useConversationStore();
  const [query, setQuery] = useState('');
  return <ConversationExplorerContent state={state} query={query} onQueryChange={setQuery} />;
}
