import { toJalali, userDisplayName, ROLE_LABELS } from '@sakko/web-common';
import type { z } from 'zod';
import type { ProfileSummarySchema } from './panel-model';

export function ProfileSummaryCard({ role, summary }: { role: string; summary: z.infer<typeof ProfileSummarySchema> }) {
  const name = userDisplayName({ role, firstName: summary.firstName ?? '', lastName: summary.lastName ?? '' });
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <h1 className="text-xl font-bold">{name}</h1>
      <p className="text-sm text-foreground-secondary">{ROLE_LABELS[role] ?? role}</p>
      <p className="text-sm text-foreground-secondary">عضویت از {toJalali(new Date(summary.memberSince))}</p>
    </div>
  );
}
