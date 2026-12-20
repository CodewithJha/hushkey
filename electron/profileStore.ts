/** Stores the personal calibration profile locally (derived thresholds only, no signal data). */
import { app } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CalibrationProfile } from '../src/engine/calibration';

const file = (): string => path.join(app.getPath('userData'), 'calibration.json');

export async function readProfile(): Promise<CalibrationProfile | null> {
  try {
    const p = JSON.parse(await readFile(file(), 'utf8')) as CalibrationProfile;
    return p.version === 1 ? p : null;
  } catch {
    return null;
  }
}

export async function writeProfile(profile: CalibrationProfile): Promise<void> {
  await writeFile(file(), JSON.stringify(profile, null, 2), 'utf8');
}
