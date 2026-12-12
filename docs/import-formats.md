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
- Multiple selected files are grouped into conversations (see below).

ZIP entries with other extensions are skipped with an `UNSUPPORTED_ENTRY`
warning. Duplicate message ids _within the same conversation_ whose records
are identical (same content, sender, timestamp and attachment references)
produce a `DUPLICATE_MESSAGE_ID` warning and the later record is dropped. A
duplicate message id whose records differ in any of those fields fails the
entire import instead of silently choosing one record. A message that
references an attachment with
no metadata produces a `MISSING_ATTACHMENT_METADATA` warning, and the dangling
reference is omitted from the conversation and from any snapshot.

## Conversation grouping

One import can produce several conversations. Grouping is deterministic and
never guesses:

- **ZIP entries** group by their directory path _within the same archive_.
  Entries in the same folder become one conversation; root-level entries and
  identical paths in different archives stay separate.
- **JSON files** group only when they declare the same explicit
  `"conversationId"`. A `"title"` is display metadata only and never merges
  anything.
- **Loose selected files** (not inside a ZIP) become one conversation each
  unless they share an explicit `conversationId`.
- Participant names are never used to decide grouping.

Conversation ids assigned by the importer are opaque (`conv-1`, `conv-2`, …)
in order of first appearance. They contain no file names, paths or content.
The first non-empty title in a group wins; a title disagreement never blocks
an import. When a file's explicit `conversationId` and its ZIP directory
disagree, the explicit identity wins and the directory-mates stay separate.

The import-wide attachment limit (see below) is enforced over the _union of
unique attachment ids across the complete import_, so splitting files across
conversations cannot evade it.

## JSON

Supported schema:

- An array of message objects:
  `[{ "id": "m1", "sender": "p1", "content": "Hello", "timestamp": 1700000000000, "attachmentIds": ["a1"] }, ...]`
- Or an object with a `"messages"` array plus an optional `"participants"`
  array of `{ id, name?, username? }`, an optional `"attachments"` array of
  `{ id, name, kind }` where `kind` is `"image"` or `"file"`, an optional
  `"conversationId"` string (explicit conversation identity used for
  grouping) and an optional `"title"` string (display name only).

`conversationId` and `title` rules:

- `conversationId` must be a non-empty string of at most 256 characters
  after trimming; invalid values are rejected and the value itself is never
  echoed in error messages,
- `title` must be a string of at most 512 characters; a blank title is
  treated as absent, and oversized titles are rejected without echoing the
  value,
- titles never cause files to be grouped together,
- unknown object keys are still rejected.

Message, sender and participant id rules (identity disjointness):

- message ids, `sender` values and participant ids must not contain `":"`;
  the colon is reserved for generated HTML ids (`f0:msg-1`, `f0:sender-1`),
  so JSON-supplied ids and HTML-generated ids live in separate identity
  spaces that can never collide, merge, drop or misattribute each other,
- each of these ids is limited to 256 characters,
- invalid ids are rejected before any grouping or merging, and the rejected
  value is never echoed in the error message,
- `conversationId` may contain `":"` (it is only ever a grouping key, never
  a message or participant identity).

Attachment records are metadata only (id, file name and type). Import never
reads, stores or shares attachment file contents.

Attachment id and name rules:

- attachment ids and attachment names are each limited to 256 characters,
- empty attachment ids and empty attachment names are rejected,
- message `attachmentIds` entries must be non-empty strings of at most 256
  characters; oversized or empty references are rejected and never echoed in
  error messages,
- the 500-attachment limit applies to the union of unique merged attachment
  ids across the complete import, not independently to each file or each
  grouped conversation.

Rejected with an `ImportParseError` (nothing is guessed):

- malformed JSON,
- an object without a `"messages"` key or with unexpected keys,
- a message missing a string `id`, `sender` or `content`,
- a message id, `sender` or participant id containing `":"`, or longer than
  256 characters (values are never echoed in the error),
- a non-numeric `timestamp`,
- a non-string, empty or oversized `conversationId`, or a non-string or
  oversized `title` (values are never echoed in the error),
- an attachment missing a string `id` or `name`, an empty attachment id or
  name, an id or name longer than 256 characters, or with a `kind` other than
  `"image"` or `"file"`,
- a message attachment reference that is not a non-empty string of at most 256
  characters,
- duplicate attachment ids within one file,
- a duplicate message id whose records differ in content, sender, timestamp
  or attachment references (the error cites only numeric source and record
  positions, never ids, content or names),
- conflicting non-empty attachment names or kinds for the same id across
  files of the same conversation,
- invalid UTF-8 bytes,
- oversized files or too many messages, participants, attachments or content
  characters.

When the same attachment id appears in multiple files with compatible
metadata, the records are merged into one conversation. The global attachment
limit counts the union of unique ids across the complete import.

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
- Sender and message ids are synthetic (HTML exports carry no sender
  identity) and are namespaced per source file, so several HTML files in one
  conversation can never collide, drop messages as duplicates or silently
  merge unrelated senders. No sender names are ever invented. Because JSON
  ids may not contain `":"`, a JSON file can never reproduce or claim a
  generated HTML id either.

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
- at most 500 unique JSON attachment ids measured as a union across the
  complete import (all files and all grouped conversations), with at most 256
  characters per attachment id and 256 characters per attachment name,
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
- Synthetic HTML ids are namespaced per source file. A hand-crafted JSON file
  could deliberately choose an id matching another file's synthetic id; real
  platform exports use their own id formats and do not collide.
