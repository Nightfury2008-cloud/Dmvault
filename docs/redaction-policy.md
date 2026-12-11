# Name and username redaction policy (Milestone 2.2)

DMVault treats redaction as a privacy aid, not as guaranteed anonymisation.
Redaction can miss references, and it can remove harmless text. The sender must
review the exact final snapshot before sharing anything.

## What is redacted

- Full participant names, when "Hide participant names" is enabled.
- Participant usernames, when "Hide participant usernames" is enabled.
- Manual redaction rules added by the user.

Only configured full names and usernames are treated as identity terms.
Individual first-name or last-name fragments are **not** inferred automatically,
because doing so would cause excessive false positives and could still miss many
references anyway. Add a fragment as an explicit redaction rule if needed.

## Matching policy

- Matching is case-insensitive and Unicode-aware.
- Text and terms are normalized to Unicode NFC so composed and decomposed
  spellings match.
- Multi-word names match across one or more whitespace characters.
- Terms are matched as whole terms using Unicode letter/number boundaries, not
  ASCII-only word boundaries.
- Terms are sorted longest-first so overlapping names are handled predictably.
- Duplicate terms that differ only by case, or by an optional leading `@`, are
  collapsed.
- Usernames may be written with or without a leading `@`; a matching `@` is
  removed as part of the replacement.
- All user-provided terms are escaped before being used in a pattern.
- A captured boundary prefix is used instead of regex lookbehind, for broader
  future mobile JavaScript compatibility.

## Known over-redaction

Because names are matched case-insensitively, common words can be redacted when
they are also a participant's name. For example, if a participant is named
"Will", the word "will" in ordinary text may become `[redacted]`.

This is deliberate: leaking a case variant of a name is a privacy risk. The
sender should review the snapshot and adjust the selection or add context when
over-redaction makes a conversation confusing.

## Known limitations

- Redaction does not detect nicknames, initials, pronouns, descriptions,
  homoglyphs, transliterations or all indirect references.
- Accent-insensitive matching is not performed. NFC normalization handles
  spelling composition, not different accented spellings.
- Redaction cannot guarantee anonymity, especially for distinctive content.
- A successful redaction check does not prove a conversation is authentic or
  safe to publish.
