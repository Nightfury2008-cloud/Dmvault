import type { Conversation, Participant } from '../domain/models';

/**
 * Conversation Explorer logic.
 *
 * Pure functions only (no React, no browser APIs) so they can be unit-tested
 * in isolation and reused by a future mobile app.
 *
 * Privacy invariants enforced here:
 * - Search matches conversation titles and participant names/usernames ONLY.
 *   Message contents are never read, indexed or matched.
 * - Nothing in this module produces URLs, logs or network requests.
 */

const UTC_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Preferred display label for one participant: name, then username. */
export function formatParticipantLabel(participant: Participant): string {
  if (participant.name !== undefined && participant.name.trim().length > 0) {
    return participant.name;
  }
  if (participant.username !== undefined && participant.username.trim().length > 0) {
    return participant.username;
  }
  return 'Unknown participant';
}

/** Display labels for every participant, in stored order. */
export function participantLabels(participants: Participant[]): string[] {
  return participants.map(formatParticipantLabel);
}

/**
 * Earliest and latest message timestamps that actually exist.
 * Returns null when no message carries a timestamp — the UI must then say
 * that dates are unavailable instead of inventing one.
 */
export function conversationDateRange(
  conversation: Conversation
): { earliest: number; latest: number } | null {
  let earliest: number | undefined;
  let latest: number | undefined;
  for (const message of conversation.messages) {
    if (message.timestamp === undefined) {
      continue;
    }
    if (earliest === undefined || message.timestamp < earliest) {
      earliest = message.timestamp;
    }
    if (latest === undefined || message.timestamp > latest) {
      latest = message.timestamp;
    }
  }
  if (earliest === undefined || latest === undefined) {
    return null;
  }
  return { earliest, latest };
}

/**
 * Formats a timestamp as a UTC calendar date ("14 Nov 2023").
 * UTC is used deliberately: it is deterministic across machines, locales
 * and timezones, so a date can never silently shift by a day.
 */
export function formatUtcDate(timestamp: number): string {
  const date = new Date(timestamp);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = UTC_MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Human date information for a conversation, or null when no timestamps
 * exist. Returns a single date or an earliest – latest range.
 */
export function formatConversationDates(conversation: Conversation): string | null {
  const range = conversationDateRange(conversation);
  if (range === null) {
    return null;
  }
  const earliest = formatUtcDate(range.earliest);
  const latest = formatUtcDate(range.latest);
  return earliest === latest ? earliest : `${earliest} – ${latest}`;
}

/** Trims and lowercases a search query. */
export function normalizeSearchQuery(query: string): string {
  return query.trim().toLowerCase();
}

/**
 * Whether one conversation matches a query. The query is normalized
 * (trimmed, lowercased) internally, so the function is safe to call with raw
 * user input. Matches titles and participant names/usernames only — never
 * message contents, message ids or any other message metadata. An empty
 * query matches everything.
 */
export function matchesSearch(conversation: Conversation, query: string): boolean {
  const normalizedQuery = normalizeSearchQuery(query);
  if (normalizedQuery.length === 0) {
    return true;
  }
  if (
    conversation.title !== undefined &&
    conversation.title.toLowerCase().includes(normalizedQuery)
  ) {
    return true;
  }
  return conversation.participants.some((participant) => {
    const name = participant.name?.toLowerCase() ?? '';
    if (name.includes(normalizedQuery)) {
      return true;
    }
    const username = participant.username?.toLowerCase() ?? '';
    return username.includes(normalizedQuery);
  });
}

/** Filters conversations by title and participant name/username only. */
export function filterConversations(conversations: Conversation[], query: string): Conversation[] {
  const normalizedQuery = normalizeSearchQuery(query);
  if (normalizedQuery.length === 0) {
    return conversations;
  }
  return conversations.filter((conversation) => matchesSearch(conversation, normalizedQuery));
}
