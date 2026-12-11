import { describe, expect, it } from 'vitest';
import { redactNames, redactUsernames } from '../../src/lib/redaction/redaction';

describe('privacy-first name redaction policy', () => {
  it('matches upper, lower and mixed case variants', () => {
    expect(redactNames('Alice alice ALICE', ['Alice'])).toBe('[redacted] [redacted] [redacted]');
  });

  it('normalizes composed and decomposed Unicode spellings', () => {
    expect(redactNames('José met Jose\u0301 again', ['José'])).toBe(
      '[redacted] met [redacted] again'
    );
  });

  it('matches multi-word names across flexible whitespace', () => {
    expect(redactNames('Mary   Jane and Mary Jane', ['Mary Jane'])).toBe(
      '[redacted] and [redacted]'
    );
  });

  it('handles overlapping names longest-first', () => {
    expect(redactNames('Anna and Ann', ['Ann', 'Anna'])).toBe('[redacted] and [redacted]');
  });

  it('deduplicates terms that differ only by case or @ prefix', () => {
    expect(redactUsernames('alice @Alice ALICE', ['alice', 'Alice', '@alice'])).toBe(
      '[redacted] [redacted] [redacted]'
    );
  });

  it('matches usernames with and without an @ prefix', () => {
    expect(redactUsernames('ping @Alice and alice', ['alice'])).toBe(
      'ping [redacted] and [redacted]'
    );
  });

  it('allows a leading @ in the configured username', () => {
    expect(redactUsernames('ask @alice now', ['@alice'])).toBe('ask [redacted] now');
  });

  it('does not match a name inside a larger word', () => {
    expect(redactNames('Al, Alice and Malice', ['Al'])).toBe('[redacted], Alice and Malice');
  });

  it('uses Unicode-aware boundaries', () => {
    expect(redactNames('Élise and préÉlise', ['Élise'])).toBe('[redacted] and préÉlise');
  });

  it('documents over-redaction of common words such as Will', () => {
    expect(redactNames('I will go', ['Will'])).toBe('I [redacted] go');
  });

  it('escapes regex metacharacters in names', () => {
    expect(redactNames('A.B and AxB', ['A.B'])).toBe('[redacted] and AxB');
  });
});
