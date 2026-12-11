import type { Message, RedactionRule } from '../domain/models';

export function redactText(text: string, rules: RedactionRule[]): string {
  let result = text;
  for (const rule of rules) {
    if (typeof rule.find === 'string') {
      result = result.split(rule.find).join(rule.replaceWith);
    } else {
      // Ensure all matches are replaced, regardless of the original flags.
      // A new RegExp is created on each call, so no lastIndex state leaks
      // between calls or between messages.
      const flags = rule.find.flags.includes('g') ? rule.find.flags : `${rule.find.flags}g`;
      const regex = new RegExp(rule.find.source, flags);
      result = result.replace(regex, rule.replaceWith);
    }
  }
  return result;
}

export function redactMessage(message: Message, rules: RedactionRule[]): Message {
  return { ...message, content: redactText(message.content, rules) };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface PreparedTerm {
  canonical: string;
  pattern: string;
}

function prepareTerms(terms: string[], username: boolean): PreparedTerm[] {
  const unique = new Map<string, PreparedTerm>();

  for (const term of terms) {
    const normalized = term.normalize('NFC').trim();
    if (!normalized) {
      continue;
    }

    const canonical = username ? normalized.replace(/^@+/, '') : normalized;
    if (!canonical) {
      continue;
    }

    const key = canonical.toLowerCase();
    if (unique.has(key)) {
      continue;
    }

    const parts = canonical.split(/\s+/).map(escapeRegExp);
    const core = parts.join('\\s+');
    unique.set(key, {
      canonical,
      pattern: username ? `@?${core}` : core,
    });
  }

  // Longest-first prevents a shorter overlapping name from consuming part of a
  // longer name before the longer match is considered.
  return Array.from(unique.values()).sort((a, b) => b.canonical.length - a.canonical.length);
}

function redactTerms(text: string, terms: string[], username: boolean): string {
  if (terms.length === 0) {
    return text;
  }

  const prepared = prepareTerms(terms, username);
  if (prepared.length === 0) {
    return text;
  }

  // NFC normalization makes composed and decomposed Unicode spellings match.
  let result = text.normalize('NFC');
  let changed = false;
  for (const term of prepared) {
    // The captured prefix keeps the replacement readable without using a
    // lookbehind, which is not available in every future mobile JavaScript
    // engine. \p{L}/\p{N} give Unicode-aware boundaries instead of ASCII \w.
    const regex = new RegExp(`(^|[^\\p{L}\\p{N}_])(${term.pattern})(?![\\p{L}\\p{N}_])`, 'giu');
    const next = result.replace(regex, (_match, prefix: string) => `${prefix}[redacted]`);
    if (next !== result) {
      changed = true;
      result = next;
    }
  }
  return changed ? result : text;
}

/**
 * Removes occurrences of the given usernames from text. Matching is
 * case-insensitive, Unicode-aware and whole-term. An optional leading "@" is
 * included so "@alice" becomes "[redacted]" rather than "@[redacted]".
 */
export function redactUsernames(text: string, usernames: string[]): string {
  return redactTerms(text, usernames, true);
}

/**
 * Removes occurrences of the given participant names from text. Matching is
 * deliberately case-insensitive to avoid leaking case variants. This is
 * privacy-first: it can over-redact common words such as "Will".
 *
 * Only full participant names are treated as identifiers. Individual name
 * fragments are not inferred automatically, because doing so would cause
 * excessive false positives.
 */
export function redactNames(text: string, names: string[]): string {
  return redactTerms(text, names, false);
}
