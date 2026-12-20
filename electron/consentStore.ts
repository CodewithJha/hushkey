/** Persists the explicit camera-consent decision in the app's userData folder. */
import { app } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ConsentRecord } from '../src/shared/ipc';

export const CONSENT_TEXT_VERSION = 1;

const empty = (): ConsentRecord => ({ granted: false, decidedAt: null, textVersion: CONSENT_TEXT_VERSION });

const file = (): string => path.join(app.getPath('userData'), 'consent.json');

export async function readConsent(): Promise<ConsentRecord> {
  try {
    const raw = JSON.parse(await readFile(file(), 'utf8')) as Partial<ConsentRecord>;
    // A newer consent text asks again.
    if (raw.textVersion !== CONSENT_TEXT_VERSION) return empty();
    return { granted: raw.granted === true, decidedAt: raw.decidedAt ?? null, textVersion: CONSENT_TEXT_VERSION };
  } catch {
    return empty();
  }
}

export async function writeConsent(granted: boolean): Promise<ConsentRecord> {
  const record: ConsentRecord = { granted, decidedAt: new Date().toISOString(), textVersion: CONSENT_TEXT_VERSION };
  await writeFile(file(), JSON.stringify(record, null, 2), 'utf8');
  return record;
}
