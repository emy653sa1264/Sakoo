import { Injectable } from '@nestjs/common';

/** Outbound user notifications (SMS hook). Task 16 binds a real implementation; Phase 1 default is a no-op. v1.1 events only. */
export interface UserNotifier {
  registrationApproved(userId: string): Promise<void>;
  registrationRejected(userId: string, reason: string): Promise<void>;
}
export const USER_NOTIFIER = Symbol('USER_NOTIFIER');

@Injectable()
export class NoopUserNotifier implements UserNotifier {
  async registrationApproved(): Promise<void> {}
  async registrationRejected(): Promise<void> {}
}

export interface UserDocumentSummary {
  id: string;
  type: string;
  status: string;
  rejectReason?: string;
}
/** Lists the documents of a user for the admin detail page. The documents module (Task 12) binds the real one. */
export interface UserDocumentsLister {
  listForUser(userId: string): Promise<UserDocumentSummary[]>;
}
export const USER_DOCUMENTS = Symbol('USER_DOCUMENTS');

@Injectable()
export class EmptyUserDocumentsLister implements UserDocumentsLister {
  async listForUser(): Promise<UserDocumentSummary[]> {
    return [];
  }
}
