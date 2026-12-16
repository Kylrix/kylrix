import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  formatEnvNamesLines,
  namesOnlyVariables,
  parseEnvContent,
  readSecretsIdFromFile,
  resolveProjectName,
  resolveSecretsId,
  rewriteEnvNamesOnly,
} from './envs';

describe('rewriteEnvNamesOnly', () => {
  it('strips every value while preserving comments, blank lines, and key order', () => {
    const raw = [
      '# app config',
      'DATABASE_URL=postgres://user:pass@host/db',
      'NEXT_PUBLIC_APP_URL="https://example.com"',
      '',
      "SECRET='quoted value'",
      'EMPTY=',
    ].join('\n');

    expect(rewriteEnvNamesOnly(raw, 'sec_123')).toBe(
      [
        '# app config',
        'DATABASE_URL=',
        'NEXT_PUBLIC_APP_URL=',
        '',
        'SECRET=',
        'EMPTY=',
        '',
        'SECRETS_ID=sec_123',
      ].join('\n') + '\n'
    );
  });

  it('replaces an existing SECRETS_ID without duplicating and strips export prefixes', () => {
    const raw = ['export API_KEY=abc', 'SECRETS_ID=sec_old', 'export SECRETS_ID=sec_old2'].join('\n');
    const out = rewriteEnvNamesOnly(raw, 'sec_new');
    expect(out).toBe(['API_KEY=', 'SECRETS_ID=sec_new'].join('\n') + '\n');
  });

  it('appends only SECRETS_ID for an empty file', () => {
    expect(rewriteEnvNamesOnly('', 'sec_x')).toBe('SECRETS_ID=sec_x\n');
  });
});


describe('names-only formatting', () => {
  it('renders keys as empty dotenv placeholders in order', () => {
    expect(formatEnvNamesLines(['DATABASE_URL', 'API_KEY', 'EMPTY'])).toBe(
      ['DATABASE_URL=', 'API_KEY=', 'EMPTY='].join('\n')
    );
  });

  it('strips values while keeping the exact key set', () => {
    const parsed = parseEnvContent(
      ['# comment', 'FOO=bar', 'BAZ="quoted secret"', 'EMPTY='].join('\n')
    );
    const namesOnly = namesOnlyVariables(parsed);
    expect(Object.keys(namesOnly)).toEqual(['FOO', 'BAZ', 'EMPTY']);
    expect(Object.values(namesOnly)).toEqual(['', '', '']);
  });

  it('does not leak value fragments into rendered names lines', () => {
    const text = formatEnvNamesLines(Object.keys(namesOnlyVariables({ TOKEN: 'super-secret' })));
    expect(text).toBe('TOKEN=');
    expect(text).not.toContain('super-secret');
  });
});

describe('readSecretsIdFromFile / resolveSecretsId', () => {
  let dir: string;
  const originalSecretsId = process.env.SECRETS_ID;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kylrix-env-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (originalSecretsId === undefined) delete process.env.SECRETS_ID;
    else process.env.SECRETS_ID = originalSecretsId;
  });

  it('reads quoted and unquoted SECRETS_ID values', () => {
    const file = path.join(dir, '.env.local');
    fs.writeFileSync(file, 'FOO=\nSECRETS_ID="sec_abc"\n');
    expect(readSecretsIdFromFile(file)).toBe('sec_abc');
    fs.writeFileSync(file, 'export SECRETS_ID=sec_def\n');
    expect(readSecretsIdFromFile(file)).toBe('sec_def');
    expect(readSecretsIdFromFile(path.join(dir, 'missing.env'))).toBeNull();
  });

  it('prefers process env, then .env.local, then .env', () => {
    fs.writeFileSync(path.join(dir, '.env.local'), 'SECRETS_ID=sec_local\n');
    fs.writeFileSync(path.join(dir, '.env'), 'SECRETS_ID=sec_plain\n');

    delete process.env.SECRETS_ID;
    expect(resolveSecretsId(dir)).toBe('sec_local');

    process.env.SECRETS_ID = 'sec_proc';
    expect(resolveSecretsId(dir)).toBe('sec_proc');

    process.env.SECRETS_ID = '   ';
    fs.rmSync(path.join(dir, '.env.local'));
    expect(resolveSecretsId(dir)).toBe('sec_plain');

    fs.rmSync(path.join(dir, '.env'));
    expect(resolveSecretsId(dir)).toBeNull();
  });
});

describe('resolveProjectName', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kylrix-name-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('uses the nearest package.json name without the npm scope', () => {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: '@acme/rocket' }));
    const nested = path.join(dir, 'src', 'mail');
    fs.mkdirSync(nested, { recursive: true });
    expect(resolveProjectName(nested)).toBe('rocket');
  });

  it('falls back to the directory basename when no package.json exists', () => {
    expect(resolveProjectName(dir)).toBe(path.basename(dir));
  });
});
