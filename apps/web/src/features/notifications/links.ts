/**
 * The API writes role-neutral notification links (p13). Map them onto the web routes of the
 * role area the user is in (`base`, e.g. `/coach`). Returns null for anything off-site.
 */
export function resolveNotificationLink(link: string | undefined, base: string): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//')) return null;
  const club = /^\/clubs\/([^/?#]+)$/.exec(link);
  if (club) return `/professional-clubs/${club[1]}`;
  if (link === '/wallet') return `${base}/wallet`;
  if (link === '/coach/club-invites') return '/coach/invites';
  // Tuition lands in the coach wallet; /coach/finance is still a placeholder.
  if (link === '/coach/finance') return '/coach/wallet';
  const review = /^\/admin\/clubs\?membership=([^&#]+)$/.exec(link);
  if (review) return `/admin/clubs/${review[1]}`;
  return link;
}
