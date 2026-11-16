import { ROLE_LABEL, STATUS_LONG } from './labels';
import { toAsciiDigits } from '@seko/shared';
import type { RegistrationRow } from './types';
import type { PlatformReport } from './platform-api';

/** A leading ' stops Excel/Sheets from evaluating user text (e.g. a name starting with "=") as a formula. */
const defuse = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const cell = (v: string) => quote(defuse(v));

/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Persian text correctly. */
export function toCsv(rows: string[][]): string {
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Queue rows → CSV (ASCII digits so Excel can sort numeric columns). */
export function registrationsCsv(items: RegistrationRow[]): string {
  return toCsv([
    ['نام', 'کد پیگیری', 'نقش', 'شهر', 'مدارک', 'ساعت انتظار', 'وضعیت'],
    ...items.map((r) => [
      r.name,
      r.trackingCode,
      ROLE_LABEL[r.role],
      r.city,
      r.docsRequired ? `${r.docsProvided} از ${r.docsRequired}` : '—',
      String(r.waitingHours),
      STATUS_LONG[r.status],
    ]),
  ]);
}

/** Monthly platform report → CSV: one row per Jalali month plus a totals row (Toman amounts, ASCII digits). */
export function reportCsv(r: PlatformReport): string {
  const t = r.totals;
  return toCsv([
    ['ماه', 'ثبت‌نام', 'کاربر جدید', 'شهریهٔ پرداخت‌شده', 'فروش فروشگاه', 'شارژ کیف پول', 'برداشت واریزشده', 'عضویت کلوب ۱۸۰', 'گواهی صادرشده'],
    ...r.series.map((p) => [
      toAsciiDigits(p.label),
      ...[p.registrations, p.newUsers, p.tuition, p.shop, p.topups, p.withdrawalsPaid, p.memberships, p.certificates].map(String),
    ]),
    ['جمع', ...[t.registrations.total, t.newUsers, t.tuition.amount, t.shop.amount, t.topups.amount, t.withdrawalsPaid.amount, t.memberships, t.certificates].map(String)],
  ]);
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
