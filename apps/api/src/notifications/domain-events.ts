import type { OrderStatus, WithdrawalStatus } from '@seko/shared';

/** Cross-module events that become in-app notifications (club membership events live in pro-clubs/membership.schema.ts). */
export const DomainEvents = {
  WithdrawalDecided: 'wallet.withdrawal_decided',
  OrderStatusChanged: 'shop.order_status_changed',
  CoachInvited: 'sportclub.coach_invited',
} as const;

export interface WithdrawalDecidedEvent {
  withdrawalId: string;
  userId: string;
  status: WithdrawalStatus;
  amount: number;
  note?: string;
}

export interface OrderStatusChangedEvent {
  orderId: string;
  number: string;
  userId: string;
  status: OrderStatus;
}

export interface CoachInvitedEvent {
  clubId: string;
  clubName: string;
  coachId: string;
}
