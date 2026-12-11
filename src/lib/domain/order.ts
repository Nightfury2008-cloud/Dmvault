import type { Message } from './models';

/**
 * Returns a new array of messages sorted by timestamp.
 * Messages without a timestamp keep their relative order and sort last.
 * The input array is not modified.
 */
export function sortMessagesByTimestamp(messages: Message[]): Message[] {
  return [...messages].sort((a, b) => {
    if (a.timestamp === undefined && b.timestamp === undefined) {
      return 0;
    }
    if (a.timestamp === undefined) {
      return 1;
    }
    if (b.timestamp === undefined) {
      return -1;
    }
    return a.timestamp - b.timestamp;
  });
}
