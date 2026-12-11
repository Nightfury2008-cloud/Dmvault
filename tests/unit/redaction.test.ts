import { describe, expect, it } from 'vitest';
import type { Message } from '../../src/lib/domain/models';
import {
  redactMessage,
  redactNames,
  redactText,
  redactUsernames,
} from '../../src/lib/redaction/redaction';

describe('redaction', () => {
  it('replaces a string find with the replacement', () => {
    expect(redactText('call me 555-1234', [{ find: '555-1234', replaceWith: '[redacted]' }])).toBe(
      'call me [redacted]'
    );
  });

  it('replaces a regex match', () => {
    expect(redactText('secret-42 here', [{ find: /secret-\d+/, replaceWith: '[redacted]' }])).toBe(
      '[redacted] here'
    );
  });

  it('does not mutate the original message', () => {
    const message: Message = { id: 'm1', senderId: 'p1', content: 'call me 555-1234' };
    const rules = [{ find: '555-1234', replaceWith: '[redacted]' }];
    const redacted = redactMessage(message, rules);
    expect(redacted.content).toBe('call me [redacted]');
    expect(message.content).toBe('call me 555-1234');
  });

  it('replaces every match of a non-global regex', () => {
    expect(redactText('111 and 222 and 333', [{ find: /\d{3}/, replaceWith: '#' }])).toBe(
      '# and # and #'
    );
  });

  it('does not leak regex lastIndex state between calls', () => {
    const rule = { find: /secret/g, replaceWith: '[redacted]' };
    expect(redactText('secret secret', [rule])).toBe('[redacted] [redacted]');
    expect(redactText('secret secret', [rule])).toBe('[redacted] [redacted]');
  });
});

describe('username redaction', () => {
  it('replaces each occurrence of a username', () => {
    expect(redactUsernames('ask alice, then alice again', ['alice'])).toBe(
      'ask [redacted], then [redacted] again'
    );
  });

  it('does not redact a username that is part of a larger word', () => {
    expect(redactUsernames('announcement about ann', ['ann'])).toBe(
      'announcement about [redacted]'
    );
  });

  it('handles usernames that start with punctuation such as @', () => {
    expect(redactUsernames('ping @alice now', ['@alice'])).toBe('ping [redacted] now');
  });

  it('escapes regex metacharacters in usernames', () => {
    expect(redactUsernames('user a.b and axb', ['a.b'])).toBe('user [redacted] and axb');
  });

  it('matches usernames case-insensitively', () => {
    expect(redactUsernames('Alice alice ALICE', ['alice'])).toBe(
      '[redacted] [redacted] [redacted]'
    );
  });
});

describe('name redaction', () => {
  it('replaces whole participant names only', () => {
    expect(redactNames('Alice met Alice again', ['Alice'])).toBe('[redacted] met [redacted] again');
  });

  it('does not redact a name inside a larger word', () => {
    expect(redactNames('Al is not Alice or Malice', ['Al'])).toBe(
      '[redacted] is not Alice or Malice'
    );
  });

  it('matches name case variants privacy-first', () => {
    expect(redactNames('Alice and alice', ['Alice'])).toBe('[redacted] and [redacted]');
  });
});
