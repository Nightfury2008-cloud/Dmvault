# DMVault

**Your conversations. Your control. Your privacy.**

DMVault is a privacy-first, cybersecurity-focused platform for selectively sharing digital conversations.

Users can import their own conversation exports or screenshots, choose exactly what they want to disclose, review privacy risks and share a controlled, read-only version.

## Core capabilities

- Instagram conversation export import (supported ZIP, JSON and HTML formats).
- Screenshot import with OCR and conversation reconstruction.
- Selective message and date-range sharing.
- Context Integrity Engine.
- Sensitive information detection and redaction.
- Disclosure Diff and recipient Context Requests.
- AI summaries, timelines and read-aloud.
- Sentinel Security Centre and Security Passports.
- Secure sharing with access controls, expiry and revocation.
- Security Lab using synthetic test data.
- Local Privacy Mode wherever technically practical.

## Technology direction

- Next.js, TypeScript and Tailwind CSS.
- Supabase PostgreSQL, Authentication and private Storage.
- Vitest and Playwright for testing.
- Vercel for web deployment.
- Shared architecture suitable for a future mobile application.

## Privacy and security

DMVault must never request Instagram passwords, extract session cookies, scrape Instagram accounts or bypass platform controls.

Only files explicitly selected by the user may be imported.

Original exports, screenshots and unselected messages must never be exposed through shared links.

Security claims must reflect implemented and tested controls. A successful integrity check does not prove that an imported conversation is authentic.

## Development status

Milestone 2.2 implements browser-local ZIP/JSON/HTML import in a dedicated
Web Worker, ZIP validation and decompression limits, sanitized share snapshots,
and privacy-first name/username redaction. Screenshot OCR, public sharing,
authentication, cloud storage and AI are not implemented yet.

Features must not be described as implemented until they work and have been
tested. Redaction is best-effort and is not guaranteed anonymisation.

## License

Not yet selected.
