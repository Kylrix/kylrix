import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CLI_PACKAGE,
  findExecutableOnPath,
  managedCliCommand,
  parseCliArgs,
  parseCliJson,
  resolveCliBinary,
} from './cli';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kylrix-vscode-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('parseCliArgs', () => {
  it('splits plain arguments', () => {
    expect(parseCliArgs('ideas list --limit 10')).toEqual(['ideas', 'list', '--limit', '10']);
  });

  it('supports single and double quotes', () => {
    expect(parseCliArgs(`ideas create "Hello world" --tags 'a,b'`)).toEqual([
      'ideas',
      'create',
      'Hello world',
      '--tags',
      'a,b',
    ]);
  });

  it('supports escapes and empty quoted values', () => {
    expect(parseCliArgs(`mcp call search --args "{\\"query\\":\\"x\\"}"`)).toEqual([
      'mcp',
      'call',
      'search',
      '--args',
      '{"query":"x"}',
    ]);
    expect(parseCliArgs(`echo ""`)).toEqual(['echo', '']);
  });

  it('throws on unterminated quotes', () => {
    expect(() => parseCliArgs(`ideas create "oops`)).toThrow(/Unterminated quote/);
  });
});

describe('parseCliJson', () => {
  it('parses JSON and tolerates empty or non-JSON output', () => {
    expect(parseCliJson('{"ok":true}')).toEqual({ ok: true });
    expect(parseCliJson('')).toBeNull();
    expect(parseCliJson('not json')).toBeNull();
  });
});

describe('findExecutableOnPath', () => {
  it('finds an executable in a PATH directory', () => {
    const dir = makeTempDir();
    const binName = process.platform === 'win32' ? 'kylrix.cmd' : 'kylrix';
    const binPath = path.join(dir, binName);
    fs.writeFileSync(binPath, '#!/bin/sh\nexit 0\n');
    expect(findExecutableOnPath('kylrix', dir, process.platform)).toBe(binPath);
  });

  it('returns null when not found', () => {
    const dir = makeTempDir();
    expect(findExecutableOnPath('definitely-not-here', dir, process.platform)).toBeNull();
  });
});

describe('resolveCliBinary', () => {
  it('prefers PATH binary', async () => {
    const dir = makeTempDir();
    const storage = makeTempDir();
    const binName = process.platform === 'win32' ? 'kylrix.cmd' : 'kylrix';
    const binPath = path.join(dir, binName);
    fs.writeFileSync(binPath, '#!/bin/sh\n');

    const resolved = await resolveCliBinary({
      storageDir: storage,
      envPath: dir,
      autoInstall: false,
    });
    expect(resolved).toEqual({ command: binPath, source: 'path' });
  });

  it('uses managed binary when present', async () => {
    const storage = makeTempDir();
    const managed = managedCliCommand(storage, process.platform);
    fs.mkdirSync(path.dirname(managed), { recursive: true });
    fs.writeFileSync(managed, '#!/bin/sh\n');

    const resolved = await resolveCliBinary({
      storageDir: storage,
      envPath: makeTempDir(),
      autoInstall: false,
    });
    expect(resolved).toEqual({ command: managed, source: 'managed' });
  });

  it('auto-installs when missing and uses configured path when valid', async () => {
    const storage = makeTempDir();
    let installCalls = 0;
    const resolved = await resolveCliBinary({
      storageDir: storage,
      envPath: makeTempDir(),
      autoInstall: true,
      install: async (dir) => {
        installCalls++;
        const command = managedCliCommand(dir, process.platform);
        fs.mkdirSync(path.dirname(command), { recursive: true });
        fs.writeFileSync(command, '#!/bin/sh\n');
        return { command, packageManager: 'npm', output: '' };
      },
    });
    expect(installCalls).toBe(1);
    expect(resolved?.source).toBe('managed');

    const configured = path.join(makeTempDir(), 'my-kylrix');
    fs.writeFileSync(configured, '#!/bin/sh\n');
    const fromConfig = await resolveCliBinary({
      configuredPath: configured,
      storageDir: storage,
      envPath: makeTempDir(),
      autoInstall: false,
    });
    expect(fromConfig).toEqual({ command: configured, source: 'config' });
  });

  it('returns null when auto-install is disabled', async () => {
    const storage = makeTempDir();
    const resolved = await resolveCliBinary({
      storageDir: storage,
      envPath: makeTempDir(),
      autoInstall: false,
    });
    expect(resolved).toBeNull();
  });
});
