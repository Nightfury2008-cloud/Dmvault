import type {
  Conversation,
  MessageSelection,
  ShareSnapshot,
  SnapshotMessage,
  SnapshotOptions,
  SnapshotParticipant,
} from '../domain/models';
import { getSelectedMessages } from '../selection/selection';
import { redactMessage, redactNames, redactUsernames } from '../redaction/redaction';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      out[key] = canonicalize(record[key]);
    }
    return out;
  }
  return value;
}

export function serializeSnapshot(snapshot: ShareSnapshot): string {
  return JSON.stringify(canonicalize(snapshot));
}

export function buildSnapshot(
  conversation: Conversation,
  selection: MessageSelection,
  options: SnapshotOptions
): ShareSnapshot {
  const selectedMessages = getSelectedMessages(conversation, selection);

  const namesToHide = options.hideParticipantNames
    ? conversation.participants
        .map((participant) => participant.name)
        .filter((name): name is string => name !== undefined && name.length > 0)
    : [];

  const usernamesToHide = options.hideParticipantUsernames
    ? conversation.participants
        .map((participant) => participant.username)
        .filter((username): username is string => username !== undefined && username.length > 0)
    : [];

  const redactedMessages: SnapshotMessage[] = selectedMessages.map((message) => {
    const redacted = redactMessage(message, options.redactionRules);
    let content = redacted.content;
    if (namesToHide.length > 0) {
      content = redactNames(content, namesToHide);
    }
    if (usernamesToHide.length > 0) {
      content = redactUsernames(content, usernamesToHide);
    }
    let attachmentIds = redacted.attachmentIds ?? [];
    if (!options.includeAttachments) {
      attachmentIds = [];
    } else {
      const validIds = new Set(conversation.attachments.map((attachment) => attachment.id));
      attachmentIds = attachmentIds.filter(
        (id) => validIds.has(id) && !options.excludedAttachmentIds.includes(id)
      );
    }
    return {
      id: redacted.id,
      ...(redacted.timestamp !== undefined ? { timestamp: redacted.timestamp } : {}),
      senderId: redacted.senderId,
      content,
      ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
    };
  });

  const participantIds = Array.from(new Set(redactedMessages.map((message) => message.senderId)));
  const participants: SnapshotParticipant[] = participantIds
    .map((id) => conversation.participants.find((participant) => participant.id === id))
    .filter(
      (participant): participant is NonNullable<typeof participant> => participant !== undefined
    )
    .map((participant) => {
      const snapshotParticipant: SnapshotParticipant = { id: participant.id };
      if (!options.hideParticipantNames && participant.name !== undefined) {
        snapshotParticipant.name = participant.name;
      }
      if (!options.hideParticipantUsernames && participant.username !== undefined) {
        snapshotParticipant.username = participant.username;
      }
      return snapshotParticipant;
    });

  return {
    version: 1,
    conversationId: conversation.id,
    participants,
    messages: redactedMessages,
  };
}
