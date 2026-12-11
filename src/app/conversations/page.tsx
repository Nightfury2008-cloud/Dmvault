import { syntheticConversation } from '../../lib/fixtures/synthetic';
import { ConversationViewer } from '../../components/conversation-viewer';

export default function ConversationsPage() {
  return <ConversationViewer conversation={syntheticConversation} />;
}
