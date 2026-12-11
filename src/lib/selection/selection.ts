import type { Conversation, Message, MessageSelection } from '../domain/models';

export function isValidRange(
  range: { startIndex: number; endIndex: number },
  messageCount: number
): boolean {
  return (
    Number.isInteger(range.startIndex) &&
    Number.isInteger(range.endIndex) &&
    range.startIndex >= 0 &&
    range.endIndex >= range.startIndex &&
    range.endIndex < messageCount
  );
}

export function resolveSelectedMessageIds(
  conversation: Conversation,
  selection: MessageSelection
): string[] {
  const idSet = new Set<string>();
  for (const item of selection.items) {
    if (item.type === 'message') {
      if (conversation.messages.some((message) => message.id === item.messageId)) {
        idSet.add(item.messageId);
      }
    } else {
      if (!isValidRange(item, conversation.messages.length)) {
        continue;
      }
      for (let index = item.startIndex; index <= item.endIndex; index++) {
        idSet.add(conversation.messages[index].id);
      }
    }
  }
  // Return ids in conversation order.
  return conversation.messages
    .filter((message) => idSet.has(message.id))
    .map((message) => message.id);
}

export function countSelected(conversation: Conversation, selection: MessageSelection): number {
  return resolveSelectedMessageIds(conversation, selection).length;
}

export function getSelectedMessages(
  conversation: Conversation,
  selection: MessageSelection
): Message[] {
  const selectedIds = new Set(resolveSelectedMessageIds(conversation, selection));
  return conversation.messages.filter((message) => selectedIds.has(message.id));
}

export function isMessageSelected(
  messageId: string,
  conversation: Conversation,
  selection: MessageSelection
): boolean {
  return resolveSelectedMessageIds(conversation, selection).includes(messageId);
}
