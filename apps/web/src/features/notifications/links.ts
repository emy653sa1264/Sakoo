/**
 * The API writes role-neutral notification links (p13). Map them onto the web routes of the
 * role area the user is in (`base`, e.g. `/coach`). Returns null for anything off-site.
 */
export function resolveNotificationLink(link: string | undefined, base: string, data?: Record<string, unknown>): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//')) return null;
  if (link === '/student/program') link = '/student/training';
  // Progress/badge notifications are fanned out to linked parents with the student's link: open that child.
  if (base === '/parent' && /^\/student(\/|$)/.test(link)) {
    const sub = /^\/student\/(progress|attendance)$/.exec(link)?.[1];
    const path = sub ? `/parent/${sub}` : '/parent';
    return typeof data?.studentId === 'string' ? `${path}?child=${encodeURIComponent(data.studentId)}` : path;
  }
  const club = /^\/clubs\/([^/?#]+)$/.exec(link);
  if (club) return `/professional-clubs/${club[1]}`;
  if (link === '/wallet') return `${base}/wallet`;
  if (link === '/coach/club-invites') return '/coach/invites';
  // Tuition reminders (p14): the payer's payments page; parents open the child the fee belongs to.
  if (link === '/payments') {
    if (base === '/parent' && typeof data?.studentId === 'string') return `/parent/payments?child=${encodeURIComponent(data.studentId)}`;
    return `${base}/payments`;
  }
  const review = /^\/admin\/clubs\?membership=([^&#]+)$/.exec(link);
  if (review) return `/admin/clubs/${review[1]}`;
  return link;
}
