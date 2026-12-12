'use client';

import { useMemo, useState } from 'react';
import type { Conversation, MessageSelection, RedactionRule } from '../lib/domain/models';
import { isValidRange, resolveSelectedMessageIds } from '../lib/selection/selection';
import { buildSnapshot, serializeSnapshot } from '../lib/snapshot/snapshot';
import { assessContext } from '../lib/context/context';

interface ConversationViewerProps {
  conversation: Conversation;
  initialIncludeAttachments?: boolean;
}

export function ConversationViewer({
  conversation,
  initialIncludeAttachments = false,
}: ConversationViewerProps) {
  const [selection, setSelection] = useState<MessageSelection>({ items: [] });
  const [redactionRules, setRedactionRules] = useState<RedactionRule[]>([]);
  const [hideNames, setHideNames] = useState(false);
  const [hideUsernames, setHideUsernames] = useState(false);
  const [includeAttachments, setIncludeAttachments] = useState(initialIncludeAttachments);
  const [rangeStart, setRangeStart] = useState('0');
  const [rangeEnd, setRangeEnd] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [redactionFind, setRedactionFind] = useState('');

  const selectedIds = resolveSelectedMessageIds(conversation, selection);
  const selectedCount = selectedIds.length;

  const options = useMemo(
    () => ({
      redactionRules,
      hideParticipantNames: hideNames,
      hideParticipantUsernames: hideUsernames,
      includeAttachments,
      excludedAttachmentIds: [],
    }),
    [redactionRules, hideNames, hideUsernames, includeAttachments]
  );

  const snapshot = useMemo(
    () => buildSnapshot(conversation, selection, options),
    [conversation, selection, options]
  );
  const snapshotJson = useMemo(() => serializeSnapshot(snapshot), [snapshot]);
  const warnings = useMemo(() => assessContext(conversation, selection), [conversation, selection]);

  const toggleMessage = (messageId: string) => {
    setSelection((prev) => {
      const exists = prev.items.some(
        (item) => item.type === 'message' && item.messageId === messageId
      );
      let nextItems: MessageSelection['items'];
      if (exists) {
        nextItems = prev.items.filter(
          (item) => !(item.type === 'message' && item.messageId === messageId)
        );
      } else {
        nextItems = [...prev.items, { type: 'message', messageId }];
      }
      return { items: nextItems };
    });
  };

  const applyRange = () => {
    const startIndex = Number(rangeStart);
    const endIndex = Number(rangeEnd);
    if (
      !Number.isInteger(startIndex) ||
      !Number.isInteger(endIndex) ||
      !isValidRange({ startIndex, endIndex }, conversation.messages.length)
    ) {
      setRangeError(
        'Please enter a valid 0-based range (start <= end, both within the message count).'
      );
      return;
    }
    setRangeError(null);
    setSelection((prev) => ({
      items: [...prev.items, { type: 'range', startIndex, endIndex }],
    }));
  };

  const addRedactionRule = () => {
    if (!redactionFind.trim()) {
      return;
    }
    setRedactionRules((prev) => [...prev, { find: redactionFind, replaceWith: '[redacted]' }]);
    setRedactionFind('');
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Conversation</h1>
      <p className="mt-2 text-muted-foreground">
        Select messages to include in the snapshot. {selectedCount} of{' '}
        {conversation.messages.length} messages selected.
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section
          aria-labelledby="messages-heading"
          className="rounded-2xl border border-card-border bg-card p-6"
        >
          <h2 id="messages-heading" className="text-lg font-semibold">
            Messages
          </h2>
          <ol className="mt-4 space-y-2">
            {conversation.messages.map((message) => {
              const isSelected = selectedIds.includes(message.id);
              const sender = conversation.participants.find((p) => p.id === message.senderId);
              return (
                <li key={message.id}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 transition-colors hover:bg-elevated">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleMessage(message.id)}
                      aria-label={`Select message ${message.id}`}
                    />
                    <span className="text-sm">
                      <span className="font-medium">{sender?.name ?? 'Unknown'}</span>
                      {message.timestamp !== undefined && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {new Date(message.timestamp).toLocaleTimeString()}
                        </span>
                      )}
                      <span className="block text-foreground">{message.content}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>

          <div className="mt-8">
            <h2 className="text-lg font-semibold">Range selection</h2>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-sm text-muted-foreground">
                Start index
                <input
                  type="number"
                  min={0}
                  value={rangeStart}
                  onChange={(event) => setRangeStart(event.target.value)}
                  className="ml-1 w-20 rounded-md border border-card-border bg-page px-2 py-1 text-foreground"
                />
              </label>
              <label className="text-sm text-muted-foreground">
                End index
                <input
                  type="number"
                  min={0}
                  value={rangeEnd}
                  onChange={(event) => setRangeEnd(event.target.value)}
                  className="ml-1 w-20 rounded-md border border-card-border bg-page px-2 py-1 text-foreground"
                />
              </label>
              <button
                type="button"
                onClick={applyRange}
                className="rounded-full bg-accent px-4 py-1 text-sm font-medium text-white"
              >
                Apply range
              </button>
            </div>
            {rangeError && <p className="mt-2 text-sm text-red-400">{rangeError}</p>}
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setSelection({ items: [] })}
                className="rounded-full border border-card-border px-4 py-1 text-sm"
              >
                Clear
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-card-border bg-card p-6">
          <h2 className="text-lg font-semibold">Privacy and redaction</h2>
          <div className="mt-4 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={hideNames}
                onChange={(event) => setHideNames(event.target.checked)}
              />
              Hide participant names
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={hideUsernames}
                onChange={(event) => setHideUsernames(event.target.checked)}
              />
              Hide participant usernames
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeAttachments}
                onChange={(event) => setIncludeAttachments(event.target.checked)}
              />
              Include attachments in the snapshot
            </label>
            <p className="text-xs text-muted-foreground">
              Attachment sharing is metadata only: recipients see each file name and type. Actual
              attachment contents are never included in the snapshot or uploaded.
            </p>
          </div>
          <div className="mt-4">
            <label htmlFor="redaction-find" className="text-sm text-muted-foreground">
              Redact text
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="redaction-find"
                type="text"
                value={redactionFind}
                onChange={(event) => setRedactionFind(event.target.value)}
                placeholder="e.g. 555-1234"
                className="flex-1 rounded-md border border-card-border bg-page px-2 py-1 text-foreground"
              />
              <button
                type="button"
                onClick={addRedactionRule}
                className="rounded-full bg-accent px-4 py-1 text-sm font-medium text-white"
              >
                Add
              </button>
            </div>
            {redactionRules.length > 0 && (
              <ul className="mt-2 space-y-1">
                {redactionRules.map((rule, index) => (
                  <li key={index} className="flex items-center justify-between gap-2 text-sm">
                    <span>Redact &quot;{String(rule.find)}&quot;</span>
                    <button
                      type="button"
                      onClick={() =>
                        setRedactionRules((prev) => prev.filter((_, i) => i !== index))
                      }
                      className="text-red-400"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section className="mt-8 rounded-2xl border border-card-border bg-card p-6">
        <h2 className="text-lg font-semibold">Snapshot preview (exact shared content)</h2>
        {includeAttachments && (
          <p className="mt-2 text-sm text-amber-400" role="note">
            Warning: when attachments are included, their file names are visible to recipients.
            Attachment sharing is metadata only — actual attachment contents are never included.
          </p>
        )}
        <pre className="mt-4 max-h-96 overflow-auto rounded-xl bg-page p-4 text-xs text-foreground">
          {snapshotJson}
        </pre>
      </section>

      <section className="mt-8 rounded-2xl border border-card-border bg-card p-6">
        <h2 className="text-lg font-semibold">Context Integrity warnings</h2>
        {warnings.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No warnings.</p>
        ) : (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {warnings.map((warning, index) => (
              <li key={index}>{warning.message}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
