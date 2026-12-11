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

/**
 * Replaces occurrences of whole terms in text. A term is only replaced when it
 * is not part of a larger word, using word-character lookarounds. This keeps
 * unrelated words intact and still matches terms that begin or end with
 * punctuation (for example "@alice").
 *
 * Terms are escaped before being used in a regular expression, so regex
 * metacharacters are treated literally.
 */
function redactWholeTerms(text: string, terms: string[], flags: string): string {
  let result = text;
  for (const term of terms) {
    if (!term) {
      continue;
    }
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<!\\w)${escaped}(?!\\w)`, flags);
    result = result.replace(regex, '[redacted]');
  }
  return result;
}

/**
 * Removes occurrences of the given usernames from text. Matching is
 * case-insensitive because usernames are not case-sensitive on most platforms.
 */
export function redactUsernames(text: string, usernames: string[]): string {
  return redactWholeTerms(text, usernames, 'gi');
}

/**
 * Removes occurrences of the given participant names from text. Matching is
 * case-sensitive to avoid redacting common lowercase words that happen to
 * share letters with a name.
 */
export function redactNames(text: string, names: string[]): string {
  return redactWholeTerms(text, names, 'g');
}
