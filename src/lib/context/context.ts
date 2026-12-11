import type { Conversation, MessageSelection } from '../domain/models';
import { resolveSelectedMessageIds } from '../selection/selection';

export interface ContextWarning {
  code:
    | 'SELECTION_BEGINS_INSIDE'
    | 'SELECTION_ENDS_INSIDE'
    | 'MISSING_SURROUNDING_CONTEXT'
    | 'CHRONOLOGY_GAP'
    | 'CHRONOLOGY_OUT_OF_ORDER'
    | 'MISSING_TIMESTAMP'
    | 'IMPORT_LIMITATION';
  message: string;
}

const MAX_GAP_MS = 60 * 60 * 1000; // 1 hour

function warn(code: ContextWarning['code'], message: string): ContextWarning {
  return { code, message };
}

export function assessContext(
  conversation: Conversation,
  selection: MessageSelection
): ContextWarning[] {
  const warnings: ContextWarning[] = [];

  for (const conversationWarning of conversation.importWarnings) {
    warnings.push({
      code: 'IMPORT_LIMITATION',
      message: conversationWarning.message,
    });
  }

  // Chronology checks over the full conversation (order must be verifiable).
  for (let index = 0; index < conversation.messages.length - 1; index++) {
    const current = conversation.messages[index];
    const next = conversation.messages[index + 1];
    if (current.timestamp === undefined || next.timestamp === undefined) {
      warnings.push(
        warn(
          'MISSING_TIMESTAMP',
          'A message in the conversation has no timestamp, so its position cannot be verified.'
        )
      );
      break;
    }
    if (next.timestamp < current.timestamp) {
      warnings.push(warn('CHRONOLOGY_OUT_OF_ORDER', 'Messages appear out of timestamp order.'));
    } else if (next.timestamp - current.timestamp > MAX_GAP_MS) {
      warnings.push(
        warn('CHRONOLOGY_GAP', 'There is a gap of more than one hour between consecutive messages.')
      );
    }
  }

  const selectedIds = resolveSelectedMessageIds(conversation, selection);
  if (selectedIds.length === 0) {
    return warnings;
  }

  // Positions of the selected messages in conversation order.
  const positions: number[] = [];
  conversation.messages.forEach((message, index) => {
    if (selectedIds.includes(message.id)) {
      positions.push(index);
    }
  });
  const firstIndex = positions[0];
  const lastIndex = positions[positions.length - 1];
  const count = conversation.messages.length;

  if (firstIndex > 0) {
    warnings.push(
      warn(
        'SELECTION_BEGINS_INSIDE',
        `Selection begins inside the conversation; ${firstIndex} message(s) before the selection are omitted.`
      )
    );
  }
  if (lastIndex < count - 1) {
    warnings.push(
      warn(
        'SELECTION_ENDS_INSIDE',
        `Selection ends inside the conversation; ${count - 1 - lastIndex} message(s) after the selection are omitted.`
      )
    );
  }
  if (selectedIds.length === 1 && count > 1) {
    warnings.push(
      warn(
        'MISSING_SURROUNDING_CONTEXT',
        'The selection contains a single message; surrounding context is omitted.'
      )
    );
  }

  return warnings;
}
