import type { Attachment, Conversation, Message, Participant } from '../domain/models';

export const syntheticParticipants: Participant[] = [
  { id: 'p1', name: 'Alice', username: 'alice' },
  { id: 'p2', name: 'Bob', username: 'bob' },
];

export const syntheticAttachments: Attachment[] = [
  { id: 'a1', name: 'notes.png', kind: 'image' },
  { id: 'a2', name: 'file.pdf', kind: 'file' },
];

export const syntheticMessages: Message[] = [
  {
    id: 'm1',
    timestamp: 1700000000000,
    senderId: 'p1',
    content: 'Hello there',
    attachmentIds: ['a1'],
  },
  {
    id: 'm2',
    timestamp: 1700000060000,
    senderId: 'p2',
    content: 'Hi Alice, my phone is 555-1234',
  },
  {
    id: 'm3',
    timestamp: 1700000120000,
    senderId: 'p1',
    content: 'Doing great, thanks!',
  },
  {
    id: 'm4',
    timestamp: 1700000180000,
    senderId: 'p2',
    content: 'See you later',
    attachmentIds: ['a2'],
  },
  {
    id: 'm5',
    timestamp: 1700000240000,
    senderId: 'p1',
    content: 'Goodbye',
  },
];

export const syntheticConversation: Conversation = {
  id: 'conv-synthetic',
  messages: syntheticMessages,
  participants: syntheticParticipants,
  attachments: syntheticAttachments,
  importWarnings: [],
};
