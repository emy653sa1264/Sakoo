import { api } from '@/lib/api';

/** One monthly class fee from `GET /tuition` (p13): previous and current Jalali month per active class. */
export interface TuitionRow {
  classId: string;
  classTitle: string;
  coachId: string;
  coachName: string;
  studentId: string;
  period: string;
  periodName: string;
  current: boolean;
  amount: number;
  status: 'paid' | 'unpaid';
  method?: 'wallet' | 'gateway';
  paidAt?: string;
  /** Day of the Jalali month the fee is due (admin setting); older APIs omit it. */
  dueDay?: number;
}

export type TuitionPayResult =
  | { tuition: TuitionRow; balance: number }
  | { tuition: TuitionRow; paymentId: string; redirectUrl: string }
  | { alreadyPaid: true; tuition: TuitionRow };

export const tuitionKeys = {
  all: ['tuition'] as const,
  list: (studentId?: string) => ['tuition', studentId ?? 'me'] as const,
};

export const fetchTuition = (studentId?: string) => api<TuitionRow[]>('/tuition', { query: studentId ? { studentId } : undefined });

export const payTuition = (body: { classId: string; studentId?: string; period: string; payWith: 'wallet' | 'gateway' }) =>
  api<TuitionPayResult>('/tuition/pay', { method: 'POST', body });
