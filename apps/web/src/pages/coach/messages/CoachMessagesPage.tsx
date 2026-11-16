import { MessagesView } from '@/features/messages/MessagesView';

/** /coach/messages — threads with the parents of the coach's students. */
export default function CoachMessagesPage() {
  return <MessagesView side="coach" />;
}
