import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadDotEnv, parseEnv } from '../electron/env';

describe('parseEnv', () => {
  it('parses keys, comments, export prefixes and quotes', () => {
    const parsed = parseEnv(
      [
        '# comment',
        '',
        'PRESAGE_API_KEY=abc123',
        'export OTHER=two',
        'QUOTED="hello world"',
        "SINGLE='a b'",
        'INLINE=value # trailing comment',
        'EMPTY=',
        'not a pair',
      ].join('\n'),
    );
    expect(parsed).toEqual({
      PRESAGE_API_KEY: 'abc123',
      OTHER: 'two',
      QUOTED: 'hello world',
      SINGLE: 'a b',
      INLINE: 'value',
      EMPTY: '',
    });
  });

  it('handles CRLF line endings and a BOM', () => {
    expect(parseEnv('\uFEFFA=1\r\nB=2\r\n')).toEqual({ A: '1', B: '2' });
  });
});

describe('loadDotEnv', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'hushkey-env-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads PRESAGE_API_KEY from .env in the working directory', () => {
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=from-cwd\n');
    const env: NodeJS.ProcessEnv = {};
    const result = loadDotEnv({ cwd: dir, appRoot: path.join(dir, 'nope'), env });
    expect(env.PRESAGE_API_KEY).toBe('from-cwd');
    expect(result.loaded).toEqual(['PRESAGE_API_KEY']);
  });

  it('falls back to the app root when the working directory has no .env', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'hushkey-root-'));
    writeFileSync(path.join(root, '.env'), 'PRESAGE_API_KEY=from-root\n');
    const env: NodeJS.ProcessEnv = {};
    loadDotEnv({ cwd: dir, appRoot: root, env });
    expect(env.PRESAGE_API_KEY).toBe('from-root');
    rmSync(root, { recursive: true, force: true });
  });

  it('does not read any file when PRESAGE_API_KEY is already set', () => {
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=file\nEXTRA=x\n');
    const env: NodeJS.ProcessEnv = { PRESAGE_API_KEY: 'existing' };
    const result = loadDotEnv({ cwd: dir, appRoot: dir, env });
    expect(env).toEqual({ PRESAGE_API_KEY: 'existing' });
    expect(result.file).toBeNull();
  });

  it('never overrides variables that already exist', () => {
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=file\nKEEP=file\n');
    const env: NodeJS.ProcessEnv = { KEEP: 'shell' };
    const result = loadDotEnv({ cwd: dir, appRoot: dir, env });
    expect(env.KEEP).toBe('shell');
    expect(env.PRESAGE_API_KEY).toBe('file');
    expect(result.loaded).toEqual(['PRESAGE_API_KEY']);
  });

  it('returns nothing when no .env exists', () => {
    const env: NodeJS.ProcessEnv = {};
    expect(loadDotEnv({ cwd: dir, appRoot: dir, env })).toEqual({ file: null, loaded: [] });
    expect(env).toEqual({});
  });

  it('looks further when an earlier .env has no key', () => {
    const user = mkdtempSync(path.join(tmpdir(), 'hushkey-user-'));
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=\nOTHER=x\n');
    writeFileSync(path.join(user, '.env'), 'PRESAGE_API_KEY=saved\n');
    const env: NodeJS.ProcessEnv = {};
    loadDotEnv({ cwd: dir, appRoot: dir, userDir: user, env });
    expect(env.PRESAGE_API_KEY).toBe('saved');
    rmSync(user, { recursive: true, force: true });
  });

  it('reads the executable folder when earlier locations have no .env', () => {
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=from-exec\n');
    const env: NodeJS.ProcessEnv = {};
    loadDotEnv({ cwd: path.join(dir, 'missing-cwd'), appRoot: path.join(dir, 'missing-root'), execDir: dir, env });
    expect(env.PRESAGE_API_KEY).toBe('from-exec');
  });

  it('lets the key saved in the app win over an older .env file, and skips the placeholder', () => {
    const user = mkdtempSync(path.join(tmpdir(), 'hushkey-user-'));
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=old\n');
    writeFileSync(path.join(user, '.env'), 'PRESAGE_API_KEY=typed\n');
    const env: NodeJS.ProcessEnv = {};
    loadDotEnv({ cwd: dir, appRoot: dir, userDir: user, env });
    expect(env.PRESAGE_API_KEY).toBe('typed');
    writeFileSync(path.join(user, '.env'), '');
    writeFileSync(path.join(dir, '.env'), 'PRESAGE_API_KEY=your_presage_smartspectra_api_key_here\n');
    const empty: NodeJS.ProcessEnv = {};
    loadDotEnv({ cwd: dir, appRoot: dir, userDir: user, env: empty });
    expect(empty.PRESAGE_API_KEY).toBeUndefined();
    rmSync(user, { recursive: true, force: true });
  });
});
