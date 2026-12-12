# Import formats, limits and privacy (Milestone 2.2)

DMVault's import layer accepts user-selected files only. Original ZIP, JSON and
HTML exports are read and parsed locally in the browser inside a dedicated Web
Worker. They are not uploaded to Supabase, Vercel server code, server actions,
API routes, AI services or any other remote service.

There is no remote parsing fallback. If the browser cannot create a Web Worker,
the import screen shows an error instead of sending the file anywhere.

## Supported import flows

- Instagram export ZIP archives containing `.json` and/or `.html` files.
- Supported JSON exports.
- Supported HTML exports.
- Multiple selected files are merged into one conversation.

ZIP entries with other extensions are skipped with an `UNSUPPORTED_ENTRY`
warning. Duplicate message ids across files produce a
`DUPLICATE_MESSAGE_ID` warning. A message that references an attachment with
no metadata produces a `MISSING_ATTACHMENT_METADATA` warning, and the dangling
reference is omitted from the conversation and from any snapshot.

## JSON

Supported schema:

- An array of message objects:
  `[{ "id": "m1", "sender": "p1", "content": "Hello", "timestamp": 1700000000000, "attachmentIds": ["a1"] }, ...]`
- Or an object with a `"messages"` array plus an optional `"participants"`
  array of `{ id, name?, username? }` and an optional `"attachments"` array of
  `{ id, name, kind }`, where `kind` is `"image"` or `"file"`.

Attachment records are metadata only (id, file name and type). Import never
reads, stores or shares attachment file contents.

Attachment id and name rules:

- attachment ids and attachment names are each limited to 256 characters,
- empty attachment ids and empty attachment names are rejected,
- message `attachmentIds` entries must be non-empty strings of at most 256
  characters; oversized or empty references are rejected and never echoed in
  error messages,
- the 500-attachment limit applies to unique merged attachment ids across the
  complete import, not independently to each file.

Rejected with an `ImportParseError` (nothing is guessed):

- malformed JSON,
- an object without a `"messages"` key or with unexpected keys,
- a message missing a string `id`, `sender` or `content`,
- a non-numeric `timestamp`,
- an attachment missing a string `id` or `name`, an empty attachment id or
  name, an id or name longer than 256 characters, or with a `kind` other than
  `"image"` or `"file"`,
- a message attachment reference that is not a non-empty string of at most 256
  characters,
- duplicate attachment ids within one file,
- conflicting non-empty attachment names or kinds for the same id across
  files,
- invalid UTF-8 bytes,
- oversized files or too many messages, participants, attachments or content
  characters.

When the same attachment id appears in multiple files with compatible
metadata, the records are merged into one. The global attachment limit counts
those unique merged ids.

## HTML

Supported, best-effort and structure-aware: elements (typically `<div>`s) whose
`class` attribute contains the standalone token `message`. A message timestamp
may use a `datetime` attribute or a descendant element whose class contains the
standalone token `timestamp`.

Parsing uses parse5, not regular expressions:

- HTML entities are decoded.
- `<script>` and `<style>` contents are excluded.
- Nested message elements are treated as one outermost message.
- An unclosed message block is still parsed, but adds an
  `UNCLOSED_MESSAGE_BLOCK` warning.
- HTML without a message block is rejected.

## ZIP: browser-safe two-pass validation

The ZIP reader is implemented in `src/lib/import/archive/`. It does **not** use
fflate's `Unzip` convenience API, because that API does not validate the ZIP
footer/central directory or expose CRC-32. fflate is used only for raw DEFLATE
streaming (`Inflate`) behind our independently validated metadata parser.

Archives are processed in two passes:

1. **Metadata pass (no decompression).** The end-of-central-directory record,
   central directory and local headers are validated. Entry counts and declared
   sizes are checked before any entry data is decompressed.
2. **Data pass (streaming).** Entries are decompressed one at a time. Output is
   capped while it is produced, CRC-32 is computed incrementally, and actual
   sizes are compared with the central-directory declarations.

Safety limits (the import is rejected if exceeded):

- at most 25 MiB compressed input,
- at most 100 entries, including directory entries,
- at most 2 MiB per decompressed entry,
- at most 20 MiB total decompressed output,
- at most 1 MiB central directory,
- at most 1,024 bytes per entry name.

Additional checks:

- Duplicate entry names are rejected after NFC normalization.
- Entry names are checked for path traversal (`..`), absolute paths, drive
  letters, backslashes, NUL bytes, empty names and overlong names. Nothing is
  extracted to disk.
- Every entry's CRC-32 and decompressed size must match the central directory.
- Declared sizes are checked before decompression; actual output is checked
  while streaming, so an archive that understates its size is rejected.
- Encrypted entries, patched-data entries and compression methods other than
  stored (0) or deflate (8) are rejected.
- Central-directory/local-header signatures, names, flags, methods, offsets and
  sizes must be consistent.
- Overlapping entry data ranges are rejected.
- Truncated or malformed archives are rejected with a clear error.
- The end-of-central-directory record must end exactly at the end of the file.
  Trailing bytes after it are rejected, including a second or appended EOCD
  record.
- The declared central directory must end exactly at the start of the
  end-of-central-directory record. Gaps or a central directory that ends early
  are rejected.
- A ZIP comment is supported, but an EOCD-like byte sequence inside the comment
  is not accepted as the authoritative end record.
- ZIP64 archives and multi-disk archives are explicitly rejected in this
  milestone. They are not silently skipped. Existing limits make ZIP64
  unnecessary for the supported import sizes, and rejecting it reduces parser
  complexity and attack surface.
- Central-directory trailing records that are not part of the declared entries
  are rejected.

Entry names marked UTF-8 must be valid UTF-8. Otherwise names are decoded as
CP437, the ZIP default, and normalized to NFC.

## Resource limits for text parsing

- 5 MiB per direct JSON/HTML file,
- 25 MiB total input per import,
- at most 50 selected files,
- at most 10,000 JSON messages and 10,000 HTML message blocks,
- at most 100 JSON participants,
- at most 500 unique JSON attachment ids after merging the complete import,
  with at most 256 characters per attachment id and 256 characters per
  attachment name,
- at most 100,000 characters per message,
- at most 200,000 HTML tag tokens before parsing.

These limits reduce excessive parsing work. They are enforced before expensive
parsing where possible and again while validating parsed results.

## Privacy properties

- Original file bytes stay in the browser.
- Parsed conversations stay in browser memory for the current session.
- The import path contains no network APIs and no server fallback.
- Errors may name the problematic file or ZIP entry but do not log message
  contents.
- Shared snapshots may include attachment file names and types when the sender
  includes attachments. Recipients can see those names. Attachment file
  contents are never part of a snapshot.
- A successful CRC check proves only that the archive is internally
  consistent. It does not prove that a conversation is authentic.

## Limitations (honest)

- ZIP64 and multi-disk archives are not supported in Milestone 2.2.
- HTML support is best-effort and makes no attempt to reconstruct a full chat
  platform layout.
- JSON support covers only the documented minimal schema.
- OCR and screenshot import are not part of this milestone.
- There is no authentication, public sharing, database persistence or AI in
  this milestone.
- Redaction is best-effort and is not guaranteed anonymisation. See
  `docs/redaction-policy.md`.
