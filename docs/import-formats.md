# Import formats and limitations (Milestone 2)

DMVault's import layer accepts user-selected files only. Nothing is uploaded to
Supabase or any external service; imports are processed locally in the app.

`parseImportFiles` is asynchronous because ZIP archives are read with an
asynchronous, streaming parser (see below). JSON and HTML parsing are
synchronous but are awaited through the same entry point.

## JSON

Supported (minimal, documented schema):

- An array of message objects:
  `[{ "id": "m1", "sender": "p1", "content": "Hello", "timestamp": 1700000000000, "attachmentIds": ["a1"] }, ...]`
- Or an object with a `"messages"` array (same message objects) plus an optional
  `"participants"` array of `{ id, name?, username? }`.

Rejected with an `ImportParseError` (the import fails, nothing is guessed):

- malformed JSON,
- an object without a `"messages"` key,
- a message missing a string `id`, `sender` or `content`,
- a non-numeric `timestamp`.

## HTML

Supported (best-effort, structure-aware): one or more elements (typically
`<div>`s) whose `class` attribute contains the standalone token `message`
(for example `class="message"` or `class="message outgoing"`). The element's
text is used as the message content. A message timestamp may be provided
through a `datetime="..."` attribute or through a descendant element whose
`class` contains the token `timestamp`.

HTML is parsed with a real HTML parser (parse5), not regular expressions:

- HTML entities in text and attributes are decoded (`&amp;` becomes `&`,
  `&#39;` becomes `'`, and so on).
- The contents of `<script>` and `<style>` elements are excluded from message
  text.
- An unclosed message block is still parsed, but the import adds an
  `UNCLOSED_MESSAGE_BLOCK` warning because the content may be incomplete.

Rejected with an `ImportParseError`: HTML with no element whose class contains
the standalone `message` token.

## ZIP

A ZIP archive may contain `.json` and/or `.html` files. Other entries are
skipped with an `UNSUPPORTED_ENTRY` warning. Multiple files are merged into a
single conversation; duplicate message ids produce a `DUPLICATE_MESSAGE_ID`
warning.

Archives are read with yauzl in two passes:

1. **Metadata pass (no decompression).** The central directory is inspected and
   the safety limits below are enforced before any entry is decompressed.
2. **Data pass (streaming).** Each entry is decompressed one at a time and the
   limits are re-checked against the actual bytes, so an archive whose metadata
   understates its real size is still rejected.

Safety limits (the import is rejected if exceeded):

- at most 100 entries,
- at most 2 MB per entry,
- at most 20 MB total decompressed.

Additional checks:

- Duplicate entry names are rejected.
- Entry names are checked for path traversal (`..`, absolute paths, drive
  letters, backslashes) and NUL bytes. Nothing is ever extracted to disk.
- Every entry's CRC-32 and actual decompressed size must match the values
  recorded in the archive; a mismatch rejects the import.
- Encrypted entries and unsupported compression methods are rejected.
- Invalid ZIP files and unsafe entry names are rejected with an
  `ImportParseError`.

## Runtime environment (important)

The current ZIP parser uses **yauzl**, which is a Node.js library. It relies on
Node `Buffer`, Node streams and Node's `zlib`. It therefore runs only in a Node
runtime (for example a Next.js server runtime, a server action, or a test
process). It **cannot** be bundled into browser JavaScript.

This is compatible with local-first processing only if the import runs in a
local Node-based process. It is not compatible with a browser-only import
screen. It does **not** mean exports are uploaded to a remote server: nothing in
this layer sends files anywhere. The constraint is about which runtime executes
the parser, not about network transfer.

If the import UI is later moved fully into the browser, a safe alternative is to
keep parsing local and swap the ZIP reader for a browser-compatible one such as
`fflate`'s streaming `Unzip` API (already a project dependency), driven from a
Web Worker. The same two-pass idea can be preserved: read entry metadata first,
reject archives that exceed the limits, then decompress while enforcing the
limits on the actual bytes. That keeps the original export on the user's device.

## Limitations (honest)

- HTML support is structure-aware but best-effort; it recognises message blocks
  by class token and makes no attempt to reconstruct a full chat platform
  layout. The outermost element with the `message` class is treated as the
  message; nested message elements are not emitted as separate messages.
- JSON support covers only the documented minimal schema; other structures are
  rejected rather than guessed at.
- OCR and screenshot import are not part of Milestone 2.
- There is no authentication, sharing, database persistence or AI in Milestone 2.
- A successful CRC check proves the archive is internally consistent; it does
  not prove that the conversation is authentic.
