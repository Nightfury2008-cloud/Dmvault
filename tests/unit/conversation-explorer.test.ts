import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  conversationDateRange,
  filterConversations,
  formatConversationDates,
  formatParticipantLabel,
  formatUtcDate,
  matchesSearch,
  normalizeSearchQuery,
  participantLabels,
} from '../../src/lib/explorer/explorer';
import {
  ConversationExplorer,
  ConversationExplorerContent,
} from '../../src/components/conversation-explorer';
import { ConversationStoreProvider } from '../../src/components/conversation-store-provider';
import {
  createInitialConversationStoreState,
  type ConversationStoreState,
} from '../../src/lib/store/conversation-store';
import type { Conversation, ImportWarning } from '../../src/lib/domain/models';

const titledConversation: Conversation = {
  id: 'conv-test-1-0',
  title: 'Weekend plans',
  messages: [
    {
      id: 'm1',
      timestamp: 1700000000000,
      senderId: 'p1',
      content: 'The vault combination is 8675309',
    },
    { id: 'm2', timestamp: 1700000060000, senderId: 'p2', content: 'See you Saturday' },
  ],
  participants: [
    { id: 'p1', name: 'Alice', username: 'alice' },
    { id: 'p2', name: 'Bob', username: 'bob' },
  ],
  attachments: [],
  importWarnings: [],
};

const bareConversation: Conversation = {
  id: 'conv-test-2-0',
  messages: [{ id: 'n1', senderId: 'x1', content: 'No title, no timestamps, no participants' }],
  participants: [],
  attachments: [],
  importWarnings: [],
};

function stateWith(
  conversations: Conversation[],
  options?: { warnings?: ImportWarning[]; conversationWarnings?: ImportWarning[] }
): ConversationStoreState {
  const base = createInitialConversationStoreState('session-test');
  const withConversationWarnings =
    options?.conversationWarnings !== undefined
      ? conversations.map((conversation) => ({
          ...conversation,
          importWarnings: options.conversationWarnings ?? [],
        }))
      : conversations;
  return {
    ...base,
    acceptedThrough: 1,
    conversations: withConversationWarnings,
    imports: [
      {
        importId: 'imp-session-test-1',
        sequence: 1,
        warnings: options?.warnings ?? [],
        conversationIds: withConversationWarnings.map((conversation) => conversation.id),
      },
    ],
  };
}

function renderContent(state: ConversationStoreState, query = ''): string {
  return renderToStaticMarkup(
    createElement(ConversationExplorerContent, {
      state,
      query,
      onQueryChange: () => {},
    })
  );
}

describe('participant labels', () => {
  it('prefers the name, then the username, then an honest fallback', () => {
    expect(formatParticipantLabel({ id: 'p1', name: 'Alice', username: 'alice' })).toBe('Alice');
    expect(formatParticipantLabel({ id: 'p2', username: 'bob' })).toBe('bob');
    expect(formatParticipantLabel({ id: 'p3' })).toBe('Unknown participant');
    expect(formatParticipantLabel({ id: 'p4', name: '   ', username: 'carol' })).toBe('carol');
  });

  it('lists labels in stored order', () => {
    expect(participantLabels(titledConversation.participants)).toEqual(['Alice', 'Bob']);
    expect(participantLabels([])).toEqual([]);
  });
});

describe('date information', () => {
  it('reports no range when no message carries a timestamp', () => {
    expect(conversationDateRange(bareConversation)).toBeNull();
    expect(formatConversationDates(bareConversation)).toBeNull();
  });

  it('uses only timestamps that actually exist', () => {
    const mixed: Conversation = {
      ...bareConversation,
      messages: [
        { id: 'a', senderId: 'x', content: 'one' },
        { id: 'b', timestamp: Date.UTC(2023, 10, 16), senderId: 'x', content: 'two' },
        { id: 'c', senderId: 'x', content: 'three' },
        { id: 'd', timestamp: Date.UTC(2023, 10, 14), senderId: 'x', content: 'four' },
      ],
    };
    expect(conversationDateRange(mixed)).toEqual({
      earliest: Date.UTC(2023, 10, 14),
      latest: Date.UTC(2023, 10, 16),
    });
    expect(formatConversationDates(mixed)).toBe('14 Nov 2023 – 16 Nov 2023');
  });

  it('formats dates deterministically in UTC', () => {
    expect(formatUtcDate(1700000000000)).toBe('14 Nov 2023');
    expect(formatConversationDates(titledConversation)).toBe('14 Nov 2023');
  });
});

describe('search matches titles and participants only', () => {
  it('normalizes queries by trimming and lowercasing', () => {
    expect(normalizeSearchQuery('  WEEKEND  ')).toBe('weekend');
    expect(normalizeSearchQuery('   ')).toBe('');
  });

  it('matches conversation titles case-insensitively', () => {
    expect(matchesSearch(titledConversation, 'weekend')).toBe(true);
    expect(matchesSearch(titledConversation, 'WEEKEND')).toBe(true);
    expect(matchesSearch(titledConversation, 'weekday')).toBe(false);
  });

  it('matches participant names and usernames', () => {
    expect(filterConversations([titledConversation], 'bob')).toHaveLength(1);
    expect(filterConversations([titledConversation], 'alice')).toHaveLength(1);
    expect(filterConversations([titledConversation], 'ALICE')).toHaveLength(1);
  });

  it('never matches message contents', () => {
    expect(filterConversations([titledConversation], '8675309')).toHaveLength(0);
    expect(filterConversations([titledConversation], 'vault')).toHaveLength(0);
    expect(filterConversations([titledConversation], 'saturday')).toHaveLength(0);
    expect(filterConversations([titledConversation], 'combination')).toHaveLength(0);
  });

  it('never matches opaque conversation ids', () => {
    expect(filterConversations([titledConversation], 'conv-test')).toHaveLength(0);
  });

  it('treats empty and whitespace-only queries as match-all', () => {
    const all = [titledConversation, bareConversation];
    expect(filterConversations(all, '')).toHaveLength(2);
    expect(filterConversations(all, '   ')).toHaveLength(2);
  });

  it('returns only the matching conversation', () => {
    const all = [titledConversation, bareConversation];
    expect(filterConversations(all, 'weekend')).toEqual([titledConversation]);
  });
});

describe('explorer empty states', () => {
  it('guides the user to import when nothing was imported yet', () => {
    const html = renderContent(createInitialConversationStoreState('session-test'));
    expect(html).toContain('No conversations yet');
    expect(html).toContain('Go to import');
    expect(html).toContain('href="/import"');
  });

  it('explains when an import produced no conversations', () => {
    const state: ConversationStoreState = {
      ...createInitialConversationStoreState('session-test'),
      acceptedThrough: 1,
      imports: [{ importId: 'imp-1', sequence: 1, warnings: [], conversationIds: [] }],
    };
    const html = renderContent(state);
    expect(html).toContain('No conversations found in the import');
    expect(html).toContain('Back to import');
  });

  it('shows a no-results state with a clear action', () => {
    const html = renderContent(stateWith([titledConversation]), 'nomatch-xyz');
    expect(html).toContain('No conversations match your search');
    expect(html).toContain('Clear search');
    expect(html).not.toContain('Weekend plans');
    expect(html).toContain('Showing 0 of 1 conversation');
  });
});

describe('explorer list rendering', () => {
  it('renders titles, participants, message counts and dates from the store', () => {
    const html = renderContent(stateWith([titledConversation, bareConversation]));
    expect(html).toContain('Weekend plans');
    expect(html).toContain('Alice, Bob');
    expect(html).toContain('2 messages');
    expect(html).toContain('14 Nov 2023');
    expect(html).toContain('1 message');
    expect(html).toContain('Showing 2 of 2 conversations');
  });

  it('never renders message content in the list', () => {
    const html = renderContent(stateWith([titledConversation, bareConversation]));
    expect(html).not.toContain('8675309');
    expect(html).not.toContain('vault combination');
    expect(html).not.toContain('See you Saturday');
    expect(html).not.toContain('No title, no timestamps, no participants');
  });

  it('states honestly when title, participants or timestamps are unavailable', () => {
    const html = renderContent(stateWith([bareConversation]));
    expect(html).toContain('Untitled conversation');
    expect(html).toContain('Participants unavailable');
    expect(html).toContain('No timestamps available');
  });

  it('narrows the visible list as the search query changes', () => {
    const html = renderContent(stateWith([titledConversation, bareConversation]), 'weekend');
    expect(html).toContain('Weekend plans');
    expect(html).not.toContain('Untitled conversation');
    expect(html).toContain('Showing 1 of 2 conversations');
  });

  it('makes import warnings accessible without message content', () => {
    const html = renderContent(
      stateWith([titledConversation], {
        warnings: [{ code: 'UNSUPPORTED_ENTRY', message: 'Entry "photo.jpg" was skipped.' }],
        conversationWarnings: [
          { code: 'UNCLOSED_MESSAGE_BLOCK', message: 'A parser note about this conversation.' },
        ],
      })
    );
    expect(html).toContain('Import warnings (1)');
    expect(html).toContain('Entry &quot;photo.jpg&quot; was skipped.');
    expect(html).toContain('A parser note about this conversation.');
    expect(html).not.toContain('8675309');
  });
});

describe('explorer provider wiring', () => {
  it('renders the empty state from the real store provider', () => {
    const html = renderToStaticMarkup(
      createElement(ConversationStoreProvider, null, createElement(ConversationExplorer))
    );
    expect(html).toContain('No conversations yet');
    expect(html).toContain('href="/import"');
  });
});
