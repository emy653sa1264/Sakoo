import type { GameActivityKind, OrderPartStatus, OrderStatus, WithdrawalStatus } from '@seko/shared';

/** Cross-module events that become in-app notifications (club membership events live in pro-clubs/membership.schema.ts). */
export const DomainEvents = {
  WithdrawalDecided: 'wallet.withdrawal_decided',
  OrderStatusChanged: 'shop.order_status_changed',
  SellerOrderPaid: 'shop.seller_order_paid',
  OrderPartChanged: 'shop.order_part_changed',
  CoachInvited: 'sportclub.coach_invited',
  CoachLinkChanged: 'training.coach_link_changed',
  GameActivity: 'game.activity',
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
  /** The buyer already gets per-shipment notices; other listeners still act. */
  quiet?: boolean;
}

/** An order containing this seller's items was paid. */
export interface SellerOrderPaidEvent {
  orderId: string;
  number: string;
  sellerId: string;
  subtotal: number;
}

/** A seller shipped or cancelled their part of the buyer's order. */
export interface OrderPartChangedEvent {
  orderId: string;
  number: string;
  userId: string;
  storeName: string;
  status: OrderPartStatus;
  trackingCode?: string;
  reason?: string;
}

export interface CoachInvitedEvent {
  clubId: string;
  clubName: string;
  coachId: string;
}

/** A coach ↔ student link change the other side should hear about (names resolved by the emitter). */
export interface CoachLinkChangedEvent {
  kind: 'student_added_coach' | 'coach_invited_student' | 'coach_invite_accepted';
  studentId: string;
  studentName: string;
  coachId: string;
  coachName: string;
}

/** Something healthy a user did (or, with `undo`, turned out not to have done); the gamification engine turns it into points. */
export interface GameActivityEvent {
  userId: string;
  kind: GameActivityKind;
  /** Unique per user and kind, so a repeated event counts once. */
  ref: string;
  /** Tehran date; today when absent. */
  day?: string;
  undo?: boolean;
}
