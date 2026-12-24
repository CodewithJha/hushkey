/**
 * Loads PRESAGE_API_KEY (and other settings) from a local .env file at startup.
 *
 * Looked up, in order: the app's data folder (a key typed into the app), the
 * current working directory, the app root (the folder holding package.json, two
 * levels above dist/electron) and the folder containing the executable, until
 * one provides the key. Existing environment variables always win, and when PRESAGE_API_KEY is already set no
 * file is read at all.
 * The key is never logged.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export interface LoadEnvOptions {
  cwd?: string;
  appRoot?: string;
  execDir?: string;
  /** The app's data folder, where a key entered in the app is saved. */
  userDir?: string;
  env?: NodeJS.ProcessEnv;
}

export interface LoadEnvResult {
  /** The .env file that provided the key, else the first one read, else null. */
  file: string | null;
  /** Names of variables that were set from the file (never their values). */
  loaded: string[];
}

/** Parses KEY=VALUE lines. Supports comments, blank lines, "export " and quoted values. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!;
    let value = m[2]!.trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, '\n').replace(/\\"/g, '"');
    } else {
      const hash = value.search(/\s#/);
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

export function loadDotEnv(options: LoadEnvOptions = {}): LoadEnvResult {
  const env = options.env ?? process.env;
  if (env.PRESAGE_API_KEY) return { file: null, loaded: [] };

  const dirs = [options.cwd ?? process.cwd(), options.appRoot ?? path.resolve(__dirname, '..', '..')];
  if (options.execDir) dirs.push(options.execDir);
  // The key typed into the app is the newest choice, so an old .env must not replace it.
  if (options.userDir) dirs.unshift(options.userDir);
  const seen = new Set<string>();
  const loaded: string[] = [];
  let first: string | null = null;
  for (const dir of dirs) {
    const file = path.resolve(dir, '.env');
    if (seen.has(file)) continue;
    seen.add(file);
    if (!isFile(file)) continue;
    let parsed: Record<string, string>;
    try {
      parsed = parseEnv(readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    first ??= file;
    for (const [key, value] of Object.entries(parsed)) {
      // An unedited copy of .env.example is not a key.
      if (env[key] !== undefined || !value || value.startsWith('your_')) continue;
      env[key] = value;
      loaded.push(key);
    }
    // A .env without the key, such as another project's, must not hide the saved one.
    if (env.PRESAGE_API_KEY) return { file, loaded };
  }
  return { file: first, loaded };
}
