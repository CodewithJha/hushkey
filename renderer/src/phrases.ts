/** The person's quick phrases, kept on this computer. A caregiver edits them. */
import { DEFAULT_PHRASES, type Phrase } from './content';

const KEY = 'hushkey.phrases';
export const MAX_PHRASES = 40;

/** Trims, bounds and drops empty rows; an empty list falls back to the defaults. */
export function cleanPhrases(value: unknown): Phrase[] {
  const rows = Array.isArray(value) ? value : [];
  const out: Phrase[] = [];
  for (const row of rows.slice(0, MAX_PHRASES)) {
    const { id, text, group, hint } = (row ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || typeof text !== 'string' || !text.trim()) continue;
    out.push({
      id,
      text: text.trim().slice(0, 80),
      group: (typeof group === 'string' && group.trim().slice(0, 24)) || 'My phrases',
      ...(typeof hint === 'string' ? { hint } : {}),
    });
  }
  return out.length ? out : DEFAULT_PHRASES;
}

export function loadPhrases(): Phrase[] {
  try {
    return cleanPhrases(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_PHRASES;
  }
}

/** Returns false when this system refuses to store them. */
export function savePhrases(phrases: Phrase[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(phrases));
    return true;
  } catch {
    return false;
  }
}
