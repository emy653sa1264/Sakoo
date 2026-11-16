import { MessagesView } from '@/features/messages/MessagesView';

/** /parent/messages — threads with the coaches of linked children. */
export default function ParentMessagesPage() {
  return <MessagesView side="parent" />;
}
