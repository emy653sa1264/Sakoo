/** No server-driven countdown may run longer than a day, whatever Retry-After says. */
export const MAX_COUNTDOWN_SECONDS = 86_400;

/** Whole seconds for a countdown: 0 for NaN/non-numbers/zero/negative, capped at 24 h (Infinity included). */
export function clampCountdownSeconds(value: unknown): number {
  if (typeof value !== 'number' || Number.isNaN(value) || value <= 0) return 0;
  return Math.min(Math.ceil(value), MAX_COUNTDOWN_SECONDS);
}
