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

  const participantIds = new Map<string, string>();
  const participants: SnapshotParticipant[] = [];
  const attachmentIds = new Map<string, string>();
  let nextAttachmentId = 1;

  const snapshotMessages: SnapshotMessage[] = selectedMessages.map((message, index) => {
    const redacted = redactMessage(message, options.redactionRules);
    let content = redacted.content;
    if (namesToHide.length > 0) {
      content = redactNames(content, namesToHide);
    }
    if (usernamesToHide.length > 0) {
      content = redactUsernames(content, usernamesToHide);
    }

    let participantId = participantIds.get(redacted.senderId);
    if (participantId === undefined) {
      participantId = `participant-${participantIds.size + 1}`;
      participantIds.set(redacted.senderId, participantId);

      const original = conversation.participants.find(
        (participant) => participant.id === redacted.senderId
      );
      const snapshotParticipant: SnapshotParticipant = { id: participantId };
      if (!options.hideParticipantNames && original?.name !== undefined) {
        snapshotParticipant.name = original.name;
      }
      if (!options.hideParticipantUsernames && original?.username !== undefined) {
        snapshotParticipant.username = original.username;
      }
      participants.push(snapshotParticipant);
    }

    let messageAttachmentIds = redacted.attachmentIds ?? [];
    if (!options.includeAttachments) {
      messageAttachmentIds = [];
    } else {
      const validIds = new Set(conversation.attachments.map((attachment) => attachment.id));
      messageAttachmentIds = messageAttachmentIds.filter(
        (id) => validIds.has(id) && !options.excludedAttachmentIds.includes(id)
      );
    }

    const snapshotAttachmentIds = Array.from(
      new Set(
        messageAttachmentIds.map((id) => {
          let snapshotId = attachmentIds.get(id);
          if (snapshotId === undefined) {
            snapshotId = `attachment-${nextAttachmentId++}`;
            attachmentIds.set(id, snapshotId);
          }
          return snapshotId;
        })
      )
    );

    return {
      id: `message-${index + 1}`,
      ...(redacted.timestamp !== undefined ? { timestamp: redacted.timestamp } : {}),
      senderId: participantId,
      content,
      ...(snapshotAttachmentIds.length > 0 ? { attachmentIds: snapshotAttachmentIds } : {}),
    };
  });

  return {
    version: 2,
    participants,
    messages: snapshotMessages,
  };
}
