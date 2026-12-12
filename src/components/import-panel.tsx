'use client';

import { useState } from 'react';
import type { ImportResult } from '../lib/import/types';
import { parseFilesInWorker } from '../lib/import/worker/client';
import { useConversationStore } from './conversation-store-provider';
import { ConversationViewer } from './conversation-viewer';

type ImportStatus = 'idle' | 'reading' | 'parsing' | 'success' | 'error';

export function ImportPanel() {
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [showReview, setShowReview] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const {
    state: storeState,
    beginImport,
    commitImport,
    clearImportedData,
  } = useConversationStore();

  const busy = status === 'reading' || status === 'parsing';

  const startImport = async () => {
    if (files.length === 0) {
      setError('Please select at least one supported export file.');
      setStatus('error');
      return;
    }

    setError(null);
    setResult(null);
    setShowReview(false);
    setReviewIndex(0);
    setStatus('reading');
    const sequence = beginImport();

    try {
      const imported = await parseFilesInWorker(files, {
        onProgress: (stage) => setStatus(stage),
      });
      const applied = commitImport(sequence, imported);
      if (applied) {
        setResult(imported);
        setStatus('success');
      } else {
        setStatus('idle');
      }
    } catch (importError) {
      const message =
        importError instanceof Error ? importError.message : 'The local import failed.';
      setError(message);
      setStatus('error');
    }
  };

  const handleClear = () => {
    clearImportedData();
    setResult(null);
    setError(null);
    setStatus('idle');
    setShowReview(false);
    setReviewIndex(0);
  };

  const conversations = result?.conversations ?? [];
  const warnings = result?.warnings ?? [];
  const totalMessages = conversations.reduce(
    (sum, conversation) => sum + conversation.messages.length,
    0
  );
  const activeConversation = conversations[Math.min(reviewIndex, conversations.length - 1)];

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Import a conversation</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Select an Instagram export ZIP, a supported JSON export or a supported HTML export. The
        original file is parsed locally in a dedicated Web Worker and is never uploaded.
      </p>

      <section className="mt-8 rounded-2xl border border-card-border bg-card p-6">
        <label htmlFor="import-files" className="text-sm font-medium">
          Export files
        </label>
        <input
          id="import-files"
          type="file"
          multiple
          accept=".zip,.json,.html,application/zip,application/json,text/html"
          disabled={busy}
          onChange={(event) => {
            setFiles(Array.from(event.target.files ?? []));
            setResult(null);
            setError(null);
            setShowReview(false);
            setStatus('idle');
          }}
          className="mt-2 block w-full cursor-pointer rounded-xl border border-card-border bg-page p-3 text-sm"
        />

        {files.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
            {files.map((file) => (
              <li key={`${file.name}-${file.size}`}>
                {file.name} — {file.size.toLocaleString()} bytes
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={startImport}
          disabled={busy || files.length === 0}
          className="mt-5 rounded-full bg-accent px-6 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Processing locally…' : 'Parse locally'}
        </button>

        <p aria-live="polite" className="mt-4 min-h-6 text-sm text-muted-foreground">
          {status === 'reading' && 'Reading the selected file(s) inside your browser…'}
          {status === 'parsing' && 'Parsing and validating locally…'}
          {status === 'success' && 'Import complete. Nothing was uploaded.'}
          {status === 'idle' && 'No file is uploaded or sent to a server at any point.'}
        </p>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300"
          >
            {error}
          </p>
        )}
      </section>

      {storeState.imports.length > 0 && (
        <section className="mt-6 rounded-2xl border border-card-border bg-elevated p-4">
          {storeState.conversations.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {storeState.conversations.length} conversation
              {storeState.conversations.length === 1 ? '' : 's'} stored in this browser tab — memory
              only; nothing is saved or uploaded.
            </p>
          )}
          <button
            type="button"
            onClick={handleClear}
            className="mt-3 rounded-full border border-card-border px-6 py-2 text-sm font-medium"
          >
            Clear imported data
          </button>
        </section>
      )}

      {result && (
        <section className="mt-8 rounded-2xl border border-card-border bg-card p-6">
          <h2 className="text-lg font-semibold">
            {conversations.length === 1 ? 'Imported conversation' : 'Imported conversations'}
          </h2>
          {conversations.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No supported conversations were found in the selected file(s).
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {conversations.length} conversation{conversations.length === 1 ? '' : 's'} with{' '}
              {totalMessages} message{totalMessages === 1 ? '' : 's'} in total.
            </p>
          )}

          {conversations.length > 0 && (
            <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
              {conversations.map((conversation, index) => (
                <li key={conversation.id}>
                  {conversation.title ?? `Conversation ${index + 1}`} —{' '}
                  {conversation.messages.length} message
                  {conversation.messages.length === 1 ? '' : 's'},{' '}
                  {conversation.participants.length} participant
                  {conversation.participants.length === 1 ? '' : 's'}
                </li>
              ))}
            </ul>
          )}

          {warnings.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium">Warnings</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {warnings.map((warning, index) => (
                  <li key={`${warning.code}-${index}`}>{warning.message}</li>
                ))}
              </ul>
            </div>
          )}

          {conversations.length > 0 && (
            <button
              type="button"
              onClick={() => setShowReview(true)}
              className="mt-5 rounded-full border border-card-border px-6 py-2 text-sm font-medium"
            >
              Review snapshot before sharing
            </button>
          )}
        </section>
      )}

      {result && showReview && activeConversation !== undefined && (
        <section className="mt-8">
          <p className="mb-4 rounded-xl border border-card-border bg-elevated p-4 text-sm text-muted-foreground">
            The snapshot preview below is the exact content that will be shared. Review it before
            publishing anything. Redaction is best-effort and is not guaranteed anonymisation.
          </p>
          {conversations.length > 1 && (
            <label
              htmlFor="review-conversation"
              className="mb-3 block text-sm text-muted-foreground"
            >
              Conversation to preview
              <select
                id="review-conversation"
                value={Math.min(reviewIndex, conversations.length - 1)}
                onChange={(event) => setReviewIndex(Number(event.target.value))}
                className="ml-2 rounded-md border border-card-border bg-page px-2 py-1 text-foreground"
              >
                {conversations.map((conversation, index) => (
                  <option key={conversation.id} value={index}>
                    {conversation.title ?? `Conversation ${index + 1}`} —{' '}
                    {conversation.messages.length} messages
                  </option>
                ))}
              </select>
            </label>
          )}
          <ConversationViewer conversation={activeConversation} />
        </section>
      )}
    </div>
  );
}
