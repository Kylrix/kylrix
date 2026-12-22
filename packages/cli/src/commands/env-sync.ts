import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildChildEnv } from '../lib/security/child-env';

export interface RepoIdentity {
  /** Normalized host/owner/repo (no scheme, no .git). */
  repoUri: string | null;
  /** Path from the repository root to the current directory ('' at root). */
  repoPath: string;
  aliases: string[];
  root: string | null;
}

export interface RepoSyncMeta {
  repoUri: string | null;
  repoPath: string;
  aliases: string[];
}

export interface EnvDiff {
  added: string[];
  updated: string[];
  unchanged: string[];
  remoteOnly: string[];
}

export interface EnvMatch {
  item: any;
  reason: 'id' | 'repo-path' | 'repo' | 'repo-alias' | 'name';
  ambiguous?: number;
}

const META_LINE = /^\s*#\s*kylrix:(repo|repo-path|repo-alias)\s*=\s*(.*)$/i;

/**
 * Collapse git remote spellings to one comparable key:
 * git@github.com:Owner/Repo.git, https://github.com/owner/repo, ssh://...
 */
export function normalizeRepoUri(raw?: string | null): string | null {
  let value = String(raw || '').trim();
  if (!value) return null;
  value = value.replace(/^git\+/i, '');

  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(.+)$/.exec(value);
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    value = `https://${scp[1]}/${scp[2]}`;
  }
  value = value.replace(/^(ssh|git):\/\//i, 'https://');

  try {
    const url = new URL(value);
    const pathname = url.pathname
      .replace(/\/+$/, '')
      .replace(/\.git$/i, '');
    if (!pathname) return null;
    return `${url.hostname.toLowerCase()}${pathname.toLowerCase()}`;
  } catch {
    const cleaned = value
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
      .replace(/\/+$/, '')
      .replace(/\.git$/i, '')
      .replace(/^[^@/]+@/, '');
    return cleaned ? cleaned.toLowerCase() : null;
  }
}

function readGit(cwd: string, args: string[]): string | null {
  try {
    return (
      execFileSync('git', args, {
        cwd,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
        env: buildChildEnv(process.env),
      }).trim() || null
    );
  } catch {
    return null;
  }
}

export function resolveRepoIdentity(cwd: string = process.cwd()): RepoIdentity {
  const root = readGit(cwd, ['rev-parse', '--show-toplevel']);
  const aliases: string[] = [];
  let repoUri: string | null = null;

  if (root) {
    repoUri = normalizeRepoUri(readGit(cwd, ['config', '--get', 'remote.origin.url']));

    for (const remote of ['upstream', 'origin']) {
      const normalized = normalizeRepoUri(readGit(cwd, ['config', '--get', `remote.${remote}.url`]));
      if (normalized && normalized !== repoUri && !aliases.includes(normalized)) {
        aliases.push(normalized);
      }
    }

    try {
      const pkgPath = path.join(root, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        const repository = typeof pkg?.repository === 'string' ? pkg.repository : pkg?.repository?.url;
        const normalized = normalizeRepoUri(repository);
        if (normalized && normalized !== repoUri && !aliases.includes(normalized)) {
          aliases.push(normalized);
        }
      }
    } catch {}

    if (!repoUri && aliases.length > 0) repoUri = aliases.shift() || null;
  }

  let repoPath = '';
  if (root) {
    const relative = path.relative(root, path.resolve(cwd)).split(path.sep).join('/');
    repoPath = relative === '.' ? '' : relative.replace(/\/+$/, '');
  }

  return { repoUri, repoPath, aliases, root };
}

export function parseRepoSyncMeta(raw: unknown): RepoSyncMeta {
  const meta: RepoSyncMeta = { repoUri: null, repoPath: '', aliases: [] };
  if (typeof raw !== 'string' || !raw) return meta;
  for (const line of raw.split(/\r?\n/)) {
    const match = META_LINE.exec(line);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === 'repo') {
      meta.repoUri = normalizeRepoUri(value) || value || null;
    } else if (key === 'repo-path') {
      meta.repoPath = value.replace(/^\/+|\/+$/g, '');
    } else if (key === 'repo-alias' && value) {
      const normalized = normalizeRepoUri(value) || value;
      if (normalized && normalized !== meta.repoUri && !meta.aliases.includes(normalized)) {
        meta.aliases.push(normalized);
      }
    }
  }
  return meta;
}

export function stripRepoSyncMeta(raw: string): string {
  return raw
    .split(/\r?\n/)
    .filter((line) => !META_LINE.test(line))
    .join('\n');
}

export function withRepoSyncMeta(content: string, meta: RepoSyncMeta): string {
  const body = stripRepoSyncMeta(content).replace(/\s+$/, '');
  if (!meta.repoUri) return body ? `${body}\n` : '';
  const lines = [`# kylrix:repo=${meta.repoUri}`];
  if (meta.repoPath) lines.push(`# kylrix:repo-path=${meta.repoPath}`);
  for (const alias of meta.aliases) {
    if (alias && alias !== meta.repoUri) lines.push(`# kylrix:repo-alias=${alias}`);
  }
  return [lines.join('\n'), body].filter(Boolean).join('\n') + '\n';
}

export function normalizeSecretName(value: unknown): string {
  return String(value || '')
    .trim()
    .replace(/^@[^/]+\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isEnvItem(item: any): boolean {
  return Boolean(item?.isEnv || item?.itemType === 'env');
}

export function diffEnvMaps(
  local: Record<string, string>,
  remote: Record<string, string>,
): EnvDiff {
  const added = Object.keys(local).filter((key) => !(key in remote));
  const updated = Object.keys(local).filter(
    (key) => key in remote && remote[key] !== local[key],
  );
  const unchanged = Object.keys(local).filter(
    (key) => key in remote && remote[key] === local[key],
  );
  const remoteOnly = Object.keys(remote).filter((key) => !(key in local));
  return { added, updated, unchanged, remoteOnly };
}

/**
 * Match order is strict on purpose: SECRETS_ID beats repository identity,
 * repository identity beats aliases, and a title match is the last resort.
 */
export function itemRepoSyncMeta(item: any): RepoSyncMeta {
  const meta = parseRepoSyncMeta(envTextOf(item));
  if (!meta.repoUri) {
    const fromUrl = normalizeRepoUri(item?.url);
    if (fromUrl) meta.repoUri = fromUrl;
  }
  return meta;
}

export function formatEnvCustomFields(vars: Record<string, string>): string {
  return JSON.stringify(
    Object.entries(vars).map(([label, value]) => ({ label, value })),
  );
}

export function matchEnvSyncTarget(
  items: any[],
  identity: Pick<RepoIdentity, 'repoUri' | 'repoPath' | 'aliases'>,
  secretName?: string | null,
): EnvMatch | null {
  const candidates = (items || []).filter(isEnvItem);
  const wanted = identity.repoUri;

  if (wanted) {
    const annotated = candidates.map((item) => ({
      item,
      meta: itemRepoSyncMeta(item),
    }));

    const exact = annotated.filter(
      ({ meta }) => meta.repoUri === wanted && meta.repoPath === identity.repoPath,
    );
    if (exact.length > 0) {
      return { item: exact[0].item, reason: 'repo-path', ...(exact.length > 1 ? { ambiguous: exact.length } : {}) };
    }

    const sameRepo = annotated.filter(({ meta }) => meta.repoUri === wanted);
    if (sameRepo.length > 0) {
      const rootMatch = sameRepo.find(({ meta }) => !meta.repoPath);
      return {
        item: (rootMatch || sameRepo[0]).item,
        reason: 'repo',
        ...(sameRepo.length > 1 ? { ambiguous: sameRepo.length } : {}),
      };
    }

    const aliased = annotated.filter(
      ({ meta }) =>
        meta.aliases.includes(wanted) ||
        (meta.repoUri && identity.aliases.includes(meta.repoUri)),
    );
    if (aliased.length > 0) {
      return {
        item: aliased[0].item,
        reason: 'repo-alias',
        ...(aliased.length > 1 ? { ambiguous: aliased.length } : {}),
      };
    }
  }

  const wantedName = normalizeSecretName(secretName);
  if (!wantedName) return null;
  const named = candidates.filter((item) => normalizeSecretName(item?.name || item?.title) === wantedName);
  if (named.length > 0) {
    return { item: named[0], reason: 'name', ...(named.length > 1 ? { ambiguous: named.length } : {}) };
  }
  return null;
}

export function envTextOf(item: any): string {
  const custom = item?.customFields;
  if (typeof custom === 'string') return custom;
  if (custom && typeof custom === 'object') return JSON.stringify(custom);
  return String(item?.envText || item?.password || '');
}

/**
 * Ciphertext (sealed under another user's key) has no dots or newlines and is
 * long base64. Real env text almost always contains '=' or a newline.
 */
export function looksLikeCiphertext(raw: string): boolean {
  const value = String(raw || '').trim();
  return value.length >= 40 && !/[\s.]/.test(value) && /^[A-Za-z0-9+/=_-]+$/.test(value);
}
