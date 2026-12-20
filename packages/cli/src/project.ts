import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveRepoIdentity } from './commands/env-sync';

export const PROJECT_MANIFEST_FILENAME = 'kylrix.json';
export const DEFAULT_PROJECT_ENV = 'development';
export const DEFAULT_PROJECT_ENVS = ['development', 'prod'] as const;

export interface ProjectEnvironment {
  secretIds: string[];
  extra?: Record<string, unknown>;
}

export interface ProjectMemory {
  enabled: boolean;
  repo?: string;
  repoPath?: string;
  tags: string[];
  categories: string[];
  sessionId?: string;
  extra?: Record<string, unknown>;
}

export interface ProjectManifest {
  workspaceId: string;
  workspaceName: string;
  env: Record<string, ProjectEnvironment>;
  memory?: ProjectMemory;
  extra?: Record<string, unknown>;
}

export interface LoadedProjectManifest {
  path: string;
  dir: string;
  manifest: ProjectManifest;
  raw: Record<string, unknown>;
}

export interface ResolvedManifestEnvironment {
  env: string;
  secretIds: string[];
  manifestPath: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function splitSecretString(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function normalizeSecretEntry(entry: unknown, context: string): string[] {
  if (typeof entry === 'string') return splitSecretString(entry);
  if (isPlainObject(entry)) {
    const candidate = entry.id ?? entry.secretId ?? entry.secret;
    if (typeof candidate === 'string') return splitSecretString(candidate);
  }
  throw new Error(`${context} must contain secret ID strings.`);
}

function normalizeSecretIds(value: unknown, context: string): string[] {
  if (typeof value === 'string') return splitSecretString(value);
  if (Array.isArray(value)) {
    return value.flatMap((entry) => normalizeSecretEntry(entry, context));
  }
  if (isPlainObject(value)) {
    return Object.values(value).flatMap((entry) => normalizeSecretEntry(entry, context));
  }
  throw new Error(`${context} must be a secret ID string or an array of secret IDs.`);
}

function uniqueIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function normalizeSecretIdInputs(...inputs: unknown[]): string[] {
  const ids: string[] = [];
  for (const input of inputs) {
    if (input == null) continue;
    if (typeof input === 'string') {
      ids.push(...splitSecretString(input));
    } else if (Array.isArray(input)) {
      for (const entry of input) {
        if (typeof entry === 'string') ids.push(...splitSecretString(entry));
      }
    }
  }
  return uniqueIds(ids);
}

function parseEnvironment(value: unknown, envName: string): ProjectEnvironment {
  const context = `kylrix.json env.${envName}`;
  if (value == null) return { secretIds: [] };
  if (typeof value === 'string' || Array.isArray(value)) {
    return { secretIds: uniqueIds(normalizeSecretIds(value, context)) };
  }
  if (!isPlainObject(value)) {
    throw new Error(`${context} must be an object with secretId, secretIds, or secrets.`);
  }

  const extra = { ...value };
  const ids: string[] = [];
  for (const key of ['secretId', 'secretIds', 'secret', 'secrets']) {
    if (!(key in value)) continue;
    ids.push(...normalizeSecretIds(value[key], `${context}.${key}`));
    delete extra[key];
  }

  return {
    secretIds: uniqueIds(ids),
    ...(Object.keys(extra).length > 0 ? { extra } : {}),
  };
}

function parseStringList(value: unknown, context: string): string[] {
  if (value == null) return [];
  if (typeof value === 'string') return uniqueIds(splitSecretString(value));
  if (Array.isArray(value)) {
    const result: string[] = [];
    for (const entry of value) {
      if (typeof entry !== 'string') {
        throw new Error(`${context} must contain strings.`);
      }
      result.push(...splitSecretString(entry));
    }
    return uniqueIds(result);
  }
  throw new Error(`${context} must be a string or an array of strings.`);
}

function parseMemory(value: unknown): ProjectMemory | undefined {
  if (value == null) return undefined;
  if (typeof value === 'boolean') {
    return { enabled: value, tags: [], categories: [] };
  }
  if (!isPlainObject(value)) {
    throw new Error('kylrix.json memory must be an object.');
  }

  const extra = { ...value };
  const enabled = typeof value.enabled === 'boolean' ? value.enabled : true;
  delete extra.enabled;

  const readOptionalString = (key: string): string | undefined => {
    if (!(key in value)) return undefined;
    const raw = value[key];
    if (raw == null) return undefined;
    if (typeof raw !== 'string') {
      throw new Error(`kylrix.json memory.${key} must be a string.`);
    }
    return raw.trim() || undefined;
  };

  const repo = readOptionalString('repo');
  const repoPath = readOptionalString('repoPath');
  const sessionId =
    readOptionalString('sessionId') ??
    readOptionalString('agentSessionId') ??
    readOptionalString('session');
  const tags = parseStringList(value.tags, 'kylrix.json memory.tags');
  const categories = parseStringList(value.categories, 'kylrix.json memory.categories');
  for (const key of ['repo', 'repoPath', 'tags', 'categories', 'sessionId', 'agentSessionId', 'session']) {
    delete extra[key];
  }

  return {
    enabled,
    ...(repo ? { repo } : {}),
    ...(repoPath ? { repoPath } : {}),
    tags,
    categories,
    ...(sessionId ? { sessionId } : {}),
    ...(Object.keys(extra).length > 0 ? { extra } : {}),
  };
}

export function parseProjectManifest(raw: unknown): ProjectManifest {
  if (!isPlainObject(raw)) {
    throw new Error('kylrix.json must contain a JSON object.');
  }

  const legacyWorkspace = raw.workspace;
  const legacyWorkspaceObject = isPlainObject(legacyWorkspace) ? legacyWorkspace : null;
  const rawWorkspaceId =
    raw.workspaceId ??
    (typeof legacyWorkspace === 'string' ? legacyWorkspace : legacyWorkspaceObject?.id);
  if (typeof rawWorkspaceId !== 'string' || !rawWorkspaceId.trim()) {
    throw new Error('kylrix.json must define a non-empty workspaceId.');
  }

  const rawWorkspaceName = raw.workspaceName ?? legacyWorkspaceObject?.name ?? '';
  if (rawWorkspaceName != null && typeof rawWorkspaceName !== 'string') {
    throw new Error('kylrix.json workspaceName must be a string.');
  }

  const memory = parseMemory(raw.memory);

  const rawEnv = raw.env ?? raw.environments ?? {};
  if (!isPlainObject(rawEnv)) {
    throw new Error('kylrix.json env must be an object keyed by environment name.');
  }

  const env: Record<string, ProjectEnvironment> = {};
  for (const [envName, value] of Object.entries(rawEnv)) {
    const name = envName.trim();
    if (!name) {
      throw new Error('kylrix.json environment names must be non-empty.');
    }
    env[name] = parseEnvironment(value, name);
  }

  const extra = { ...raw };
  for (const key of [
    'workspaceId',
    'workspace',
    'workspaceName',
    'memory',
    'env',
    'environments',
  ]) {
    delete extra[key];
  }

  return {
    workspaceId: rawWorkspaceId.trim(),
    workspaceName: typeof rawWorkspaceName === 'string' ? rawWorkspaceName.trim() : '',
    env,
    ...(memory ? { memory } : {}),
    ...(Object.keys(extra).length > 0 ? { extra } : {}),
  };
}

export function serializeProjectManifest(manifest: ProjectManifest): string {
  const output: Record<string, unknown> = {};
  const extra = { ...(manifest.extra || {}) };
  if ('$schema' in extra) {
    output.$schema = extra.$schema;
    delete extra.$schema;
  }

  output.workspaceId = manifest.workspaceId;
  output.workspaceName = manifest.workspaceName;

  for (const [key, value] of Object.entries(extra)) {
    if (['workspaceId', 'workspace', 'workspaceName', 'memory', 'env', 'environments'].includes(key)) continue;
    output[key] = value;
  }

  if (manifest.memory) {
    const memory = manifest.memory;
    const serializedMemory: Record<string, unknown> = { enabled: memory.enabled };
    for (const [key, value] of Object.entries(memory.extra || {})) {
      if (['enabled', 'repo', 'repoPath', 'tags', 'categories', 'sessionId', 'agentSessionId', 'session'].includes(key)) continue;
      serializedMemory[key] = value;
    }
    if (memory.repo) serializedMemory.repo = memory.repo;
    if (memory.repoPath) serializedMemory.repoPath = memory.repoPath;
    if (memory.tags.length > 0) serializedMemory.tags = memory.tags;
    if (memory.categories.length > 0) serializedMemory.categories = memory.categories;
    if (memory.sessionId) serializedMemory.sessionId = memory.sessionId;
    output.memory = serializedMemory;
  }

  const env: Record<string, unknown> = {};
  for (const [envName, config] of Object.entries(manifest.env)) {
    const entry: Record<string, unknown> = { ...(config.extra || {}) };
    for (const key of ['secretId', 'secretIds', 'secret', 'secrets']) {
      delete entry[key];
    }
    if (config.secretIds.length === 1) {
      entry.secretId = config.secretIds[0];
    } else if (config.secretIds.length > 1) {
      entry.secretIds = config.secretIds;
    }
    env[envName] = entry;
  }
  output.env = env;

  return JSON.stringify(output, null, 2) + '\n';
}

export function resolveProjectRoot(cwd: string = process.cwd()): string {
  const existing = findProjectManifestPath(cwd);
  if (existing) return path.dirname(existing);
  const identity = resolveRepoIdentity(cwd);
  return identity.root || path.resolve(cwd);
}

export function findProjectManifestPath(cwd: string = process.cwd()): string | null {
  const resolvedCwd = path.resolve(cwd);
  const gitRoot = resolveRepoIdentity(resolvedCwd).root;
  let dir = resolvedCwd;

  for (;;) {
    const candidate = path.join(dir, PROJECT_MANIFEST_FILENAME);
    if (fs.existsSync(candidate)) return candidate;
    if (gitRoot && path.resolve(dir) === path.resolve(gitRoot)) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function readProjectManifestFile(filePath: string): LoadedProjectManifest {
  const resolvedPath = path.resolve(filePath);
  const text = fs.readFileSync(resolvedPath, 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err: any) {
    throw new Error(`Invalid JSON in ${resolvedPath}: ${err?.message || String(err)}`);
  }
  const manifest = parseProjectManifest(parsed);
  return {
    path: resolvedPath,
    dir: path.dirname(resolvedPath),
    manifest,
    raw: parsed as Record<string, unknown>,
  };
}

export function readProjectManifest(cwd: string = process.cwd()): LoadedProjectManifest | null {
  const file = findProjectManifestPath(cwd);
  if (!file) return null;
  return readProjectManifestFile(file);
}

export function writeProjectManifest(filePath: string, manifest: ProjectManifest): void {
  const resolvedPath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  fs.writeFileSync(resolvedPath, serializeProjectManifest(manifest), 'utf-8');
}

export function resolveManifestEnvironment(
  manifest: ProjectManifest,
  requestedEnv?: string,
  manifestPath = PROJECT_MANIFEST_FILENAME,
): ResolvedManifestEnvironment {
  const envNames = Object.keys(manifest.env);
  let env = (requestedEnv || '').trim();
  if (!env) {
    env = (process.env.KYLRIX_ENV || '').trim();
  }
  if (!env) {
    if (Object.prototype.hasOwnProperty.call(manifest.env, DEFAULT_PROJECT_ENV)) {
      env = DEFAULT_PROJECT_ENV;
    } else if (envNames.length === 1) {
      env = envNames[0];
    } else if (envNames.length > 1) {
      throw new Error(
        `kylrix.json defines multiple environments (${envNames.join(', ')}). Pass --env <name> or set KYLRIX_ENV.`,
      );
    } else {
      return { env: DEFAULT_PROJECT_ENV, secretIds: [], manifestPath };
    }
  }

  if (!Object.prototype.hasOwnProperty.call(manifest.env, env)) {
    throw new Error(
      `Environment "${env}" not found in kylrix.json. Available: ${envNames.join(', ') || 'none'}.`,
    );
  }
  return {
    env,
    secretIds: manifest.env[env]?.secretIds ?? [],
    manifestPath,
  };
}

export function resolveManifestEnvironmentTargets(
  cwd: string = process.cwd(),
  requestedEnv?: string,
): ResolvedManifestEnvironment | null {
  const loaded = readProjectManifest(cwd);
  if (!loaded) return null;
  return resolveManifestEnvironment(loaded.manifest, requestedEnv, loaded.path);
}
