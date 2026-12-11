# DMVault — Permanent Development Instructions

## 1. Product identity

DMVault is a privacy-first selective digital conversation sharing platform and a cybersecurity/privacy-engineering project.

Tagline: "Your conversations. Your control. Your privacy."

The central innovation is selective disclosure: a sender chooses precisely which parts of a conversation another person can access.

This is not merely a chat export viewer.

## 2. Essential user experience

Build a feature-rich application with a simple interface.

The main workflow must remain:

1. Import a conversation.
2. Select what to share.
3. Protect and configure the selection.
4. Preview exactly what the recipient will see.
5. Publish a secure read-only share.

Use progressive disclosure. Show essential controls first and place advanced options in expandable sections.

Keep the conversation viewer central. Avoid clutter, excessive dashboards, unexplained technical terms and unnecessary navigation.

Explain cybersecurity concepts in plain language.

The design direction is premium, modern and polished: midnight charcoal, deep purple, lavender accents, subtle cosmic details, elegant typography, generous spacing and restrained animations.

The application must be responsive and accessible.

## 3. Import sources

Support both:

A. User-selected Instagram data exports:
- ZIP archives.
- JSON files.
- HTML files where practical.
- Multiple files and split conversations.
- Message text, sender, timestamps and supported metadata.
- Attachments where safely supported.

B. User-selected screenshots:
- PNG, JPG, JPEG and WEBP.
- Multiple screenshots per conversation.
- OCR extraction.
- Sender and timestamp recognition when visible.
- Duplicate and overlap detection.
- Chronological ordering assistance.
- Manual correction of OCR results.
- Clear uncertainty indicators.

Never invent missing messages, timestamps, participants or conversation details.

Distinguish extracted information from verified information.

Screenshot imports must never be represented as proof of authenticity.

## 4. Selective conversation sharing

Users must be able to:
- Select individual messages.
- Select ranges and multiple sections.
- Select by date range.
- Configure surrounding context.
- Hide participant names and usernames.
- Redact sensitive text.
- Exclude or explicitly include attachments.
- Preview the exact recipient experience.
- Choose between an excerpt, summary or both.

Create a new minimal share snapshot containing only approved content.

Never expose the original export, original screenshot or unselected messages through a shared link.

The recipient must not be able to request arbitrary access to the sender's original conversation.

## 5. Context Integrity Engine

Provide useful warnings for:
- Missing surrounding context.
- Selections beginning or ending abruptly.
- Missing replies.
- Timestamp gaps.
- Out-of-order screenshots.
- Possible duplicate messages.

Do not claim to establish the truthfulness or authenticity of a conversation.

Warnings must be understandable and must not automatically accuse any participant of misleading behaviour.

## 6. Privacy and disclosure features

Implement:
- Sensitive information detection.
- Manual redaction.
- Disclosure Diff comparing original and shared selections.
- Screenshot consistency checks.
- Recipient Context Requests requiring sender approval.
- Metadata minimization.
- Clear privacy review before publishing.

Automated detection is imperfect. Never promise that all sensitive information will be found.

## 7. Sentinel Security Centre

Sentinel is a core product feature, not decorative branding.

Include:
- Privacy and security status based on actual implemented checks.
- Security Passport for every published share.
- Access-control information.
- Snapshot integrity verification.
- Expiry and revocation status.
- Attachment protection status.
- AI privacy and consent information.
- Security Lab with automated tests against synthetic data.

Never display fabricated security scores or hardcoded green security indicators.

Distinguish snapshot integrity from original-source authenticity.

## 8. Secure sharing

Implement:
- User authentication.
- Ownership and recipient authorization.
- Cryptographically secure random share tokens.
- Store token hashes rather than raw share tokens where practical.
- Optional password protection.
- Expiration.
- Revocation.
- Rate limiting.
- Private attachment access.
- Secure transport and storage.
- Minimal logs that never contain message contents.

A revoked, expired or unauthorized share must not expose protected content.

Do not promise screenshot prevention. Recipients may still copy or photograph content they can view.

Use Supabase Row Level Security and test ownership isolation.

## 9. AI Assistant

Optional, user-initiated capabilities:
- Short summaries.
- Detailed summaries.
- Timelines.
- Key points.
- Neutral summaries.
- Read-aloud.

Only send the minimum necessary text to external AI providers.

Disclose whether processing is local or external.

Never claim cloud AI is local.

Do not invent events, change chronology or assign blame. Preserve uncertainty and warn that summaries may omit context or misunderstand sarcasm.

Keep API keys server-side. Never expose credentials in frontend code.

## 10. Local Privacy Mode

Process files locally wherever practical.

Prioritize:
- Local import parsing.
- Local OCR where feasible.
- Local redaction.
- Explicit consent before external AI processing.
- No automatic upload of original exports.
- Clear retention and deletion controls.

Never silently upload private conversations or screenshots.

## 11. Technology architecture

Preferred stack:
- Next.js and TypeScript.
- Tailwind CSS.
- shadcn/ui and Lucide icons.
- Supabase PostgreSQL, Authentication and private Storage.
- Vitest and Playwright.
- Vercel deployment.
- pnpm where appropriate.

Keep parsing, validation, data models and business logic modular.

Prepare a reusable shared architecture for a future Expo/React Native application, but do not let mobile development delay the functional web MVP.

Do not use Streamlit.

Inspect the existing environment and repository before choosing or changing dependencies.

## 12. Security and privacy restrictions

Never:
- Request Instagram passwords.
- Extract Instagram session cookies.
- Automate Instagram login.
- Scrape Instagram accounts.
- Bypass platform controls.
- Commit real conversation exports or screenshots.
- Commit secrets, tokens or private environment files.
- Log private message contents unnecessarily.
- Expose unselected messages.
- Claim unimplemented security features work.

Use synthetic fixtures for development and security tests.

Do not assume a file is safe to publish merely because it is in the project directory.

## 13. Testing requirements

Test:
- Export parsing.
- Screenshot OCR and correction workflows.
- Duplicate detection.
- Message selection and snapshot generation.
- Redaction.
- Context warnings.
- Unauthorized access denial.
- Ownership isolation.
- Expired and revoked share denial.
- Attachment authorization.
- Token validation.
- Database Row Level Security.
- AI consent and minimum-text handling.

A feature is not complete merely because its interface exists.

Do not fabricate test results.

## 14. GitHub workflow — mandatory

GitHub remote is configured as:

https://github.com/Nightfury2008-cloud/Dmvault.git

Use the main branch unless explicitly instructed otherwise.

After every meaningful, logically complete milestone:

1. Inspect Git status and diffs.
2. Run relevant tests, linting, type checks and build checks.
3. Review changed files for secrets and private information.
4. Confirm .gitignore protections.
5. Create a descriptive commit.
6. Push to origin/main.
7. Confirm the push and report the commit hash.

Never:
- Use git push --force.
- Overwrite or discard existing user changes.
- Rewrite existing commits without permission.
- Commit .env files, credentials, real conversations or screenshots.
- Claim a push succeeded without confirmation.

Do not commit every tiny edit. Commit tested milestones.

If Git authentication fails, explain how the user can authenticate securely. Never ask the user to paste credentials into chat.

## 15. Development discipline

The developer is a beginner. Explain significant technical decisions in accessible language.

Before implementation:
- Inspect the repository and environment.
- Present a phased implementation plan.
- Identify architectural risks.
- Explain any required setup.
- Wait for approval before large-scale implementation.

Do not overwrite existing files without inspecting them.

Do not create fake features, placeholder security controls or nonfunctional buttons.

Prefer small, testable milestones.

Maintain useful documentation, setup instructions, architecture notes and testing instructions.

A fresh clone must eventually be reproducible by another developer on Windows/WSL2 and macOS.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
