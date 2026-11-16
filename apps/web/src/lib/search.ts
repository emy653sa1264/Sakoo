/** Normalizes Persian/Arabic variants for client-side search (ي→ی، ك→ک، ة→ه، strip ZWNJ/diacritics, lower-case). */
export function normalizeSearch(s: string): string {
  return s
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[ً-ْٰ]/g, '')
    .replace(/‌/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
