/** Coach finance API (apps/api/src/finance). */
import type { WalletEntryKind } from '@seko/shared';
import { api } from '@/lib/api';

export interface FinanceMonth {
  period: string;
  periodName: string;
  toman: number;
}
export interface FinanceClassRow {
  classId: string;
  title: string;
  feeToman: number;
  enrolled: number;
  paidCount: number;
  unpaidCount: number;
  received: number;
}
export interface UnpaidTuition {
  classId: string;
  classTitle: string;
  studentId: string;
  studentName: string;
  period: string;
  periodName: string;
  amount: number;
  status: 'due' | 'overdue';
  dueDate: string;
  remindedAt?: string;
}
export interface FinanceEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: WalletEntryKind;
  description: string;
  createdAt: string;
}
export interface CoachFinance {
  months: FinanceMonth[];
  summary: {
    period: string;
    periodName: string;
    current: boolean;
    received: number;
    expected: number;
    outstanding: number;
    overdueStudents: number;
    dueDay: number;
  };
  classes: FinanceClassRow[];
  unpaid: UnpaidTuition[];
  recent: FinanceEntry[];
}
export type ReminderBody = { all: true } | { classId: string; studentId: string; period: string };
export interface ReminderResult {
  sent: number;
  skipped: number;
}

export const financeKeys = {
  all: ['coach', 'finance'] as const,
  month: (period?: string) => ['coach', 'finance', period ?? 'current'] as const,
};

export const fetchFinance = (period?: string) => api<CoachFinance>('/coach/finance', { query: { period } });
export const sendReminder = (body: ReminderBody) => api<ReminderResult>('/coach/finance/reminders', { method: 'POST', body });

/** Toast copy for a reminder result. */
export function reminderMessage(r: ReminderResult, faInt: (n: number) => string): string {
  if (r.sent === 0 && r.skipped === 0) return 'شهریهٔ معوقی برای یادآوری نیست.';
  if (r.sent === 0) return 'برای همهٔ موارد در ۲۴ ساعت گذشته یادآور فرستاده شده است.';
  const base = `یادآور پرداخت برای ${faInt(r.sent)} مورد ارسال شد.`;
  return r.skipped ? `${base} ${faInt(r.skipped)} مورد در ۲۴ ساعت گذشته یادآور گرفته بود.` : base;
}
