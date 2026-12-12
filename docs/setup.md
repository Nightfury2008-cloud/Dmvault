# DMVault setup guide

This guide explains how to set up the DMVault project locally. It covers WSL2, Windows, and macOS. The same commands work everywhere; only the shell and file paths differ slightly.

## Prerequisites

- **Node.js 20 or newer** (LTS recommended). Check with `node --version`.
- **pnpm** (package manager). Check with `pnpm --version`.
  - Easiest: `corepack enable` (if corepack is available) or `npm install -g pnpm`.
- **Git** (for cloning). Check with `git --version`.
- **Playwright browsers** (only for e2e tests). Run `pnpm exec playwright install chromium` once.

## Clone the repository

```bash
git clone https://github.com/Nightfury2008-cloud/Dmvault.git
cd Dmvault
```

## Install dependencies

```bash
pnpm install
```

This creates `node_modules/` and `pnpm-lock.yaml`.

## Environment variables (optional for Milestone 1)

The homepage works without Supabase credentials. To configure Supabase later:

```bash
cp .env.example .env.local
```

Then edit `.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

`.env.local` is gitignored. Never put service-role or other privileged credentials in `.env.example`.

## Common commands

| Command             | What it does                                                          |
| ------------------- | --------------------------------------------------------------------- |
| `pnpm dev`          | Start the Next.js development server at http://localhost:3000         |
| `pnpm build`        | Create a production build in `.next/`                                 |
| `pnpm start`        | Serve the production build                                            |
| `pnpm test`         | Run Vitest unit tests (synthetic data)                                |
| `pnpm test:e2e`     | Run Playwright end-to-end tests (starts the dev server automatically) |
| `pnpm typecheck`    | TypeScript check without emitting files                               |
| `pnpm lint`         | ESLint                                                                |
| `pnpm format`       | Format all files with Prettier                                        |
| `pnpm format:check` | Check formatting without changing files                               |

## Playwright browser setup

If `pnpm test:e2e` fails because no browser is installed, run:

```bash
pnpm exec playwright install chromium
```

## Project structure

```
src/app/                  Next.js App Router pages
|   ├── /import           Import page with ImportPanel
|   ├── /conversations    Conversations listing page
|   ├── /conversations/[id]  Dynamic route: single conversation view
|   ├── /recipient       Recipient-facing snapshot view
|   └── /share           Share snapshot download page
├── /components/           Client components
|   ├── /import-panel           Import flow orchestration
|   ├── /conversation-explorer  Conversation list and search
|   ├── /conversation-viewer   Message selection, redaction, snapshot preview
|   ├── /recipient-viewer     Recipient snapshot display
|   ├── /security-centre     Security and privacy information
|   └── /theme-toggle         Theme switching
├── /lib/                  Framework-agnostic modules
|   ├── /config/           Environment variable access
|   ├── /domain/           Type models and interfaces
|   ├── /import/           Browser-safe import parsing and limits
|   ├── /import/archive/   ZIP metadata, CRC and fflate DEFLATE streaming
|   ├── /import/worker/    Typed worker protocol, handler and browser client
|   ├── /snapshot/         Sanitized share snapshots (v3)
|   ├── /redaction/        Manual and name/username redaction
|   ├── /selection/        Message selection (individual + range)
|   └── /store/            In-memory conversation store
├── /workers/              Dedicated import Web Worker entry point
├── /tests/                Test suite
|   ├── /unit/             Vitest unit tests (synthetic data)
|   └── /e2e/              Playwright end-to-end tests
├── /docs/                 Documentation
|   ├── /import-formats.md   Import formats, limits and privacy
|   ├── /setup.md            Setup guide
|   └── /redaction-policy.md Redaction best-effort policy
└── /next.config.ts        Next.js configuration
```

## Local import

Open `/import` in the browser to select a synthetic or user-owned ZIP, JSON or
HTML export. Parsing happens locally in a Web Worker. Original file bytes are
never sent to the Next.js server or a remote service.

## How to use the MVP

1. **Import**: Open `/import`, select a ZIP/JSON/HTML export. Processing happens
   locally in a Web Worker. Conversations are discovered and grouped
   deterministically.

2. **Browse**: Open `/conversations` to see imported conversations. Use search
   to filter by title or participant name. Message text is never searched.

3. **Open a conversation**: Navigate to `/conversations/[id]` to view a specific
   conversation's chronological timeline. Messages are displayed in order with
   deterministic tie-breaking for equal/missing timestamps.

4. **Select messages**: Use checkboxes for individual selection or the range
   input for a message range. See selection count and toggle selections.

5. **Redact**: Hide participant names/usernames or add custom text redaction
   rules. Preview the redacted output before generating a snapshot.

6. **Generate snapshot**: Create a minimal JSON snapshot containing only the
   selected, redacted messages and their metadata. Attachments are metadata only.

7. **Share**: Download the snapshot JSON file and share it with the recipient
   via any method (email, messaging app, etc.).

8. **Recipient view**: The recipient opens the snapshot in DMVault (or via the
   recipient view page) and can only see the permitted content. No access to the
   original archive is granted.

## Notes

- Local ZIP, JSON and HTML import is implemented. OCR, public sharing, AI,
  authentication and database persistence are not.
- All committed test data is synthetic; no real conversation data is used.
- ZIP64 and multi-disk archives are explicitly unsupported in this milestone.
- Name redaction is best-effort; see `docs/redaction-policy.md`.
- Search never matches message contents — it matches titles and participant
  names/usernames only.
- The dynamic route `/conversations/[id]` resolves from the in-memory store;
  unknown IDs show import guidance with a clear re-import path.
