import { describe, expect, it } from 'vitest';
import {
  diffEnvMaps,
  envTextOf,
  looksLikeCiphertext,
  matchEnvSyncTarget,
  normalizeRepoUri,
  normalizeSecretName,
  parseRepoSyncMeta,
  stripRepoSyncMeta,
  withRepoSyncMeta,
} from './commands/env-sync';

describe('normalizeRepoUri', () => {
  it('collapses ssh, https, scp and .git spellings', () => {
    const expected = 'github.com/kylrix/kylrix';
    expect(normalizeRepoUri('https://github.com/Kylrix/Kylrix.git')).toBe(expected);
    expect(normalizeRepoUri('git@github.com:Kylrix/kylrix.git')).toBe(expected);
    expect(normalizeRepoUri('ssh://git@github.com/kylrix/kylrix')).toBe(expected);
    expect(normalizeRepoUri('git+https://github.com/kylrix/kylrix')).toBe(expected);
  });

  it('rejects empty values', () => {
    expect(normalizeRepoUri('')).toBeNull();
    expect(normalizeRepoUri(null)).toBeNull();
  });
});

describe('repo metadata comments', () => {
  const content = '# kylrix:repo=github.com/kylrix/kylrix\n# kylrix:repo-path=apps/web\nA=1\nB=2\n';

  it('parses repo, path and aliases', () => {
    const meta = parseRepoSyncMeta(`${content}# kylrix:repo-alias=github.com/nathfavour/kylrix\n`);
    expect(meta.repoUri).toBe('github.com/kylrix/kylrix');
    expect(meta.repoPath).toBe('apps/web');
    expect(meta.aliases).toEqual(['github.com/nathfavour/kylrix']);
  });

  it('strips metadata without touching real keys', () => {
    expect(stripRepoSyncMeta(content)).toBe('A=1\nB=2\n');
  });

  it('round-trips a written header', () => {
    const written = withRepoSyncMeta(stripRepoSyncMeta(content), parseRepoSyncMeta(content));
    const meta = parseRepoSyncMeta(written);
    expect(meta.repoUri).toBe('github.com/kylrix/kylrix');
    expect(meta.repoPath).toBe('apps/web');
  });
});

describe('diffEnvMaps', () => {
  it('separates added, updated, unchanged and remote-only keys', () => {
    const diff = diffEnvMaps(
      { NEW: '1', CHANGED: 'b', SAME: 'x' },
      { CHANGED: 'a', SAME: 'x', GONE: 'old' },
    );
    expect(diff.added).toEqual(['NEW']);
    expect(diff.updated).toEqual(['CHANGED']);
    expect(diff.unchanged).toEqual(['SAME']);
    expect(diff.remoteOnly).toEqual(['GONE']);
  });
});

describe('matchEnvSyncTarget', () => {
  const identity = {
    repoUri: 'github.com/kylrix/kylrix',
    repoPath: 'apps/web',
    aliases: ['github.com/nathfavour/kylrix'],
  };

  const envItem = (id: string, name: string, meta?: Record<string, string>) => ({
    id,
    name,
    isEnv: true,
    customFields: meta ? withRepoSyncMeta('', { repoUri: meta.repo || null, repoPath: meta.path || '', aliases: [] }) : '',
  });

  it('prefers an exact repo + path match', () => {
    const items = [
      envItem('root', 'kylrix', { repo: 'github.com/kylrix/kylrix' }),
      envItem('web', 'web', { repo: 'github.com/kylrix/kylrix', path: 'apps/web' }),
    ];
    expect(matchEnvSyncTarget(items, identity)?.item.id).toBe('web');
  });

  it('falls back to the repo root bundle', () => {
    const items = [envItem('root', 'kylrix', { repo: 'github.com/kylrix/kylrix' })];
    expect(matchEnvSyncTarget(items, identity)?.reason).toBe('repo');
  });

  it('matches repository aliases (forks)', () => {
    const items = [envItem('fork', 'fork', { repo: 'github.com/nathfavour/kylrix' })];
    const match = matchEnvSyncTarget(items, { ...identity, repoPath: '' });
    expect(match?.item.id).toBe('fork');
    expect(match?.reason).toBe('repo-alias');
  });

  it('uses the name as a last resort', () => {
    const items = [envItem('named', 'Cowrywise')];
    const match = matchEnvSyncTarget(items, { repoUri: null, repoPath: '', aliases: [] }, 'cowrywise');
    expect(match?.item.id).toBe('named');
    expect(match?.reason).toBe('name');
  });

  it('returns null when nothing matches', () => {
    expect(matchEnvSyncTarget([], identity, 'anything')).toBeNull();
  });
});

describe('helpers', () => {
  it('normalizes secret names', () => {
    expect(normalizeSecretName('@scope/My App')).toBe('my-app');
  });

  it('reads env text from strings and objects', () => {
    expect(envTextOf({ customFields: 'A=1' })).toBe('A=1');
    expect(envTextOf({ customFields: { A: '1' } })).toBe('{"A":"1"}');
  });

  it('detects sealed ciphertext but not env text', () => {
    expect(looksLikeCiphertext('A'.repeat(64))).toBe(true);
    expect(looksLikeCiphertext('API_KEY=abc123\nDB_URL=postgres://x')).toBe(false);
    expect(looksLikeCiphertext('short')).toBe(false);
  });
});
