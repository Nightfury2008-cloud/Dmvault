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
src/app/                  Next.js App Router pages (home, import, conversations)
src/components/           Client components (theme toggle, import panel, viewer)
src/lib/config/           Environment variable access
src/lib/domain/           Framework-agnostic domain models
src/lib/import/           Browser-safe import parsing and limits
src/lib/import/archive/   ZIP metadata, CRC and fflate DEFLATE streaming
src/lib/import/worker/    Typed worker protocol, handler and browser client
src/workers/              Dedicated import Web Worker entry point
src/lib/snapshot/         Sanitized share snapshots
src/lib/redaction/        Manual and name/username redaction
src/lib/supabase/         Supabase client factory (no tables yet)
tests/unit/               Vitest unit tests (synthetic data)
tests/e2e/                Playwright end-to-end tests
docs/                     Setup, import and redaction documentation
```

## Local import

Open `/import` in the browser to select a synthetic or user-owned ZIP, JSON or
HTML export. Parsing happens locally in a Web Worker. Original file bytes are
never sent to the Next.js server or a remote service.

## Notes

- Local ZIP, JSON and HTML import is implemented. OCR, public sharing, AI,
  authentication and database persistence are not.
- All committed test data is synthetic; no real conversation data is used.
- ZIP64 and multi-disk archives are explicitly unsupported in this milestone.
- Name redaction is best-effort; see `docs/redaction-policy.md`.
