# DMVault

**Your conversations. Your control. Your privacy.**

DMVault is a privacy-first, cybersecurity-focused platform for selectively sharing digital conversations.

Users can import their own conversation exports or screenshots, choose exactly what they want to disclose, review privacy risks and share a controlled, read-only version.

## Core capabilities (MVP)

- **Import** Instagram export ZIP, JSON and HTML files locally in the browser
- **Conversation explorer** search and browse with privacy-preserving UI
- **Message selection** individual messages or ranges, with surrounding context
- **Redaction** of participant names, usernames, and custom text patterns
- **Snapshot generation** minimal JSON containing only selected, approved content
- **Recipient view** clean display of shared snapshot with no archive access
- **Context integrity warnings** for missing context, abrupt boundaries, gaps
- **Conversation timeline** chronological ordering with deterministic tie-breaking
- **Secure sharing** local snapshot files (download and share via any method)

## Import flows

- **Instagram export ZIP** archives containing `.json` and/or `.html` files
- **Supported JSON exports** with messages, participants, attachments, and optional `conversationId`
- **Supported HTML exports** with message blocks
- **Multiple selected files** grouped into conversations (by explicit `conversationId`, ZIP directory, or standalone)
- **ZIP entries** with other extensions skipped with `UNSUPPORTED_ENTRY` warning

## Conversation grouping (deterministic, never guesses)

- **ZIP entries** group by directory path within the same archive
- **JSON files** group only when they declare the same explicit `"conversationId"`
- **`"title"`** is display metadata only and never merges anything
- **Loose selected files** (not inside a ZIP) become one conversation each unless they share an explicit `conversationId`
- **Participant names** are never used to decide grouping
- **Conversation ids** are opaque (`conv-1`, `conv-2`, …) in order of first appearance
- **First non-empty title** in a group wins; a title disagreement never blocks an import

## Security and privacy

- **All imports parsed locally in the browser** — nothing is sent to a server, Supabase, or any remote service
- **No browser persistence**: conversation data vanishes on page refresh. No `localStorage`, `sessionStorage`, or `indexedDB` usage
- **No network transmission** in the import/store/explorer code paths. Architecture-boundary tests verify.
- **Message content never in URLs, server logs, or analytics**
- **Opaque conversation navigation**: `/conversations/[id]` routes resolve from the in-memory store; unknown/expired IDs show import guidance
- **Redaction best-effort**: text redaction (usernames, names, custom regex rules) at snapshot generation. Recipient view uses the same serialization path as the final snapshot.
- **Attachments metadata only**: file names and types visible to recipients; actual contents never included or accessible
- **Import-wide attachment limit**: 500 unique attachment ids across the complete import (not per file, not per conversation)
- **256-character limits** for attachment ids/names, message ids, sender/participant ids, conversation ids, and conversation titles
- **`":"` rejected in JSON message/sender/participant ids** (reserved for generated HTML ids), but allowed in `conversationId`
- **Oversized values never echoed** in error messages
- **Duplicate message records fail closed**: conflicting records reject the entire import

## Message selection

- **Individual message selection** via checkbox
- **Range selection** via start/end index input
- **Clear selection** resets to empty
- **Selection count** displayed prominently
- **Optional surrounding context** included/excluded deliberately
- **Stable selection** on rerender (same selection preserves state)
- **Visual indication** of included/excluded messages

## Context Integrity

Meaningful warnings for:

- Missing preceding or following context
- Abrupt selection boundaries
- Replies without visible parent context where detectable
- Missing messages or import warnings
- Incomplete timestamps or metadata

Warnings are descriptive and non-accusatory. DMVault does not claim to establish the truthfulness, authenticity, or completeness of any conversation.

## Recipient experience

- Only display content present in the snapshot
- Respect configured access restrictions
- Display redaction and context information honestly
- No access to the sender's original archive
- No access to unselected messages
- No editing of shared source content
- Safe handling of invalid or revoked shares

## Snapshot and sharing

- **Generate a minimal snapshot** containing only selected, approved content
- **Snapshot structure**: version 3, participants (with remapped ids), messages (with redacted content and selected attachment references), attachments (metadata only: id, name, kind)
- **Validate snapshot structure and size**
- **Export and re-import snapshots**: download as `.json` file, import via file upload
- **No original archive included** in snapshots
- **No unintended source metadata leakage**
- **Redacted information cannot be recovered** from the exported snapshot
- **Import-wide attachment limit** enforced (500 unique ids across complete import)
- **Snapshots are version-checked** and watermarked with their generation context

## Security Centre

- Import processing: local browser only
- Storage and persistence: in-memory per session, vanishes on refresh
- Network behavior: no fetch, XMLHttpRequest, WebSocket, sendBeacon, or EventSource
- Redaction status: active at snapshot generation
- Snapshot validation: version 3, canonical JSON serialization
- Access-control: per-snapshot, read-only recipient access
- Known limitations: hosted sharing not yet configured; local workflow only
- Security architecture overview: import pipeline, conversation store, snapshot serialization, identity disjointness

## Technology

- **Next.js 16** with App Router, TypeScript, Tailwind CSS
- shadcn/ui components, Lucide icons
- In-memory conversation store (no browser persistence APIs)
- Synthetic HTML id namespacing with `":"` disjointness from JSON ids
- Vitest and Playwright for testing
- Local builds via `pnpm build`; no mandatory deployment dependencies

## Local development

```bash
git clone https://github.com/Nightfury2008-cloud/Dmvault.git
cd Dmvault
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to use the app.

## Testing

```bash
pnpm test        # run 258 unit tests
pnpm typecheck   # TypeScript type checking
pnpm lint        # ESLint
pnpm format:check # Prettier code style check
pnpm build       # production build
```

## MVP feature status

| Feature                                 | Status      |
| --------------------------------------- | ----------- |
| Import (ZIP/JSON/HTML)                  | ✅ Complete |
| Conversation grouping                   | ✅ Complete |
| Conversation explorer (search, list)    | ✅ Complete |
| Message selection (individual + range)  | ✅ Complete |
| Redaction (usernames, names, custom)    | ✅ Complete |
| Snapshot generation (v3, metadata only) | ✅ Complete |
| Recipient view                          | ✅ Complete |
| Context integrity warnings              | ✅ Complete |
| Chronological timeline                  | ✅ Complete |
| Dynamic route `/conversations/[id]`     | ✅ Complete |
| Security Centre                         | ✅ Complete |
| Architecture boundary tests             | ✅ Complete |
| 258 unit tests passing                  | ✅ Complete |
| typecheck / lint / format / build       | ✅ All pass |
