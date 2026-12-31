import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { isAgentEnclaveToken, toBearerCredential } from '@/lib/security/zero-exposure';
import { readProjectManifest } from './project';

export const DEFAULT_API_URL = 'https://kylrix.tech';

const CANONICAL_HOST_ALIASES = new Set([
  'kylrix.tech',
  'www.kylrix.tech',
  'kylrix.space',
  'www.kylrix.space',
]);

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '0.0.0.0' ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

/**
 * Bearer credentials and vault material must never cross a cleartext network.
 * Plain HTTP is allowed only for loopback development targets.
 */
function assertSecureBaseUrl(url: URL): void {
  if (url.protocol !== 'http:') return;
  if (isLoopbackHost(url.hostname)) return;
  if (process.env.KYLRIX_ALLOW_INSECURE_HTTP === '1') return;
  throw new Error(
    `Refusing to use insecure HTTP base URL "${url.origin}". Use HTTPS for remote hosts, or set KYLRIX_ALLOW_INSECURE_HTTP=1 for a trusted local network.`,
  );
}

export interface CliAccountRecord {
  userId: string;
  email?: string;
  name?: string;
  username?: string;
  token?: string;
  workspaceId?: string;
  tier?: string;
  scopes?: string[];
  profileCachedAt?: string;
  lastUsedAt?: string;
}

export interface CliServerRecord {
  baseUrl: string;
  partitionKey: string;
  activeAccountId?: string;
  accounts: Record<string, CliAccountRecord>;
}

export interface CliMasterConfig {
  currentServer: string;
  servers: Record<string, CliServerRecord>;
  // Flat legacy fields for 100% backward compatibility
  apiUrl?: string;
  token?: string;
  workspaceId?: string;
  userId?: string;
  email?: string;
  name?: string;
  username?: string;
  tier?: string;
  scopes?: string[];
  profileCachedAt?: string;
  defaultSyncSource?: string;
  pendingWarning?: string;
}

export type CliConfig = Partial<CliMasterConfig>;

export const DEFAULT_OFFLINE_ACCOUNT = 'default';

/**
 * Root data directory. Resolved per call so tests can sandbox it via
 * KYLRIX_HOME instead of touching the user's real ~/.kylrix.
 */
export function getConfigDir(): string {
  const override = process.env.KYLRIX_HOME?.trim();
  if (override) return path.resolve(override);
  return path.join(os.homedir(), '.kylrix');
}

export function getConfigFileLocation(): string {
  return path.join(getConfigDir(), 'config.json');
}

/**
 * Normalizes a base URL by trimming whitespace, ensuring protocol,
 * and stripping trailing slashes as well as /api or /api/v1 endpoints.
 */
export function normalizeBaseUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return DEFAULT_API_URL;
  let url = rawUrl.trim();
  if (!url) return DEFAULT_API_URL;
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/api\/v1$/, '').replace(/\/api$/, '');
  try {
    const parsed = new URL(url);
    assertSecureBaseUrl(parsed);
    if (!parsed.port && CANONICAL_HOST_ALIASES.has(parsed.hostname.toLowerCase())) {
      return DEFAULT_API_URL;
    }
  } catch (err: any) {
    if (err instanceof TypeError) return url;
    throw err;
  }
  return url;
}

/**
 * Derives a filesystem-safe partition key for a base URI.
 * Default cloud URL maps to 'default' for clean directory paths.
 */
export function getBaseUriPartitionKey(rawUrl?: string): string {
  const normalized = normalizeBaseUrl(rawUrl);
  if (normalized === DEFAULT_API_URL) {
    return 'default';
  }
  try {
    const u = new URL(normalized);
    const portPart = u.port ? `_${u.port}` : '';
    const safeHost = `${u.protocol.replace(':', '')}_${u.hostname}${portPart}`;
    return safeHost.replace(/[^a-zA-Z0-9_-]/g, '_');
  } catch {
    return normalized.replace(/[^a-zA-Z0-9_-]/g, '_');
  }
}

/**
 * Derives a filesystem-safe account silo slug.
 * Offline anonymous accounts resolve to the configured default sync source (or 'default').
 */
export function getAccountSlug(userId?: string): string {
  if (!userId || typeof userId !== 'string') {
    try {
      if (fs.existsSync(getConfigFileLocation())) {
        const raw = fs.readFileSync(getConfigFileLocation(), 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed?.defaultSyncSource) return String(parsed.defaultSyncSource).replace(/[^a-zA-Z0-9_-]/g, '_');
      }
    } catch {}
    return DEFAULT_OFFLINE_ACCOUNT;
  }
  return userId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Resolves the directory path for a specific server partition and account silo.
 */
export function getSiloDir(baseUrl?: string, userId?: string): string {
  const partition = getBaseUriPartitionKey(baseUrl);
  const accountSlug = getAccountSlug(userId);
  const dir = path.join(getConfigDir(), 'silos', partition, accountSlug);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    /* best effort on platforms without POSIX modes */
  }
  return dir;
}

/**
 * Resolves the SQLite database path for a specific partition & silo.
 * Automatically copies existing legacy or anonymous DB if present so no data is lost.
 */
export function getSiloDbPath(baseUrl?: string, userId?: string): string {
  const dir = getSiloDir(baseUrl, userId);
  const siloDb = path.join(dir, 'local.db');
  const legacyDb = path.join(getConfigDir(), 'local.db');
  const partitionKey = getBaseUriPartitionKey(baseUrl);

  if (!fs.existsSync(siloDb) && fs.existsSync(legacyDb) && partitionKey === 'default') {
    try {
      fs.copyFileSync(legacyDb, siloDb);
    } catch {}
  }

  // Also bridge legacy anonymous silo to default container if present
  const anonDb = path.join(getConfigDir(), 'silos', partitionKey, 'anonymous', 'local.db');
  if (!fs.existsSync(siloDb) && fs.existsSync(anonDb) && getAccountSlug(userId) === DEFAULT_OFFLINE_ACCOUNT) {
    try {
      fs.copyFileSync(anonDb, siloDb);
    } catch {}
  }

  return siloDb;
}

/**
 * Resolves the fallback JSON store path for a specific partition & silo.
 */
export function getSiloFallbackPath(baseUrl?: string, userId?: string): string {
  const dir = getSiloDir(baseUrl, userId);
  const siloJson = path.join(dir, 'local-store.json');
  const legacyJson = path.join(getConfigDir(), 'local-store.json');
  const partitionKey = getBaseUriPartitionKey(baseUrl);

  if (!fs.existsSync(siloJson) && fs.existsSync(legacyJson) && partitionKey === 'default') {
    try {
      fs.copyFileSync(legacyJson, siloJson);
    } catch {}
  }

  const anonJson = path.join(getConfigDir(), 'silos', partitionKey, 'anonymous', 'local-store.json');
  if (!fs.existsSync(siloJson) && fs.existsSync(anonJson) && getAccountSlug(userId) === DEFAULT_OFFLINE_ACCOUNT) {
    try {
      fs.copyFileSync(anonJson, siloJson);
    } catch {}
  }

  return siloJson;
}

function createEmptyConfig(): CliMasterConfig {
  const defaultServer = DEFAULT_API_URL;
  return {
    currentServer: defaultServer,
    servers: {
      [defaultServer]: {
        baseUrl: defaultServer,
        partitionKey: 'default',
        accounts: {},
      },
    },
    apiUrl: defaultServer,
  };
}

function syncLegacyFields(config: CliMasterConfig, activeServerUrl: string, account?: CliAccountRecord) {
  config.apiUrl = activeServerUrl;
  config.token = account?.token;
  config.userId = account?.userId;
  config.email = account?.email;
  config.name = account?.name;
  config.username = account?.username;
  config.workspaceId = account?.workspaceId;
  config.tier = account?.tier;
  config.scopes = account?.scopes;
  config.profileCachedAt = account?.profileCachedAt;
}

function canonicalizeServers(parsed: any): CliMasterConfig {
  const config = parsed as CliMasterConfig;
  const rawServers = config.servers && typeof config.servers === 'object' ? config.servers : {};
  const servers: Record<string, CliServerRecord> = {};
  for (const [key, rawServer] of Object.entries(rawServers)) {
    const server = rawServer as CliServerRecord & Record<string, unknown>;
    if (!server || typeof server !== 'object') continue;
    const normUrl = normalizeBaseUrl(server.baseUrl || key);
    const accounts = { ...(server.accounts || {}) };
    const existing = servers[normUrl];
    if (existing) {
      existing.accounts = { ...existing.accounts, ...accounts };
      if (!existing.activeAccountId && server.activeAccountId) {
        existing.activeAccountId = server.activeAccountId;
      }
      continue;
    }
    servers[normUrl] = {
      ...server,
      baseUrl: normUrl,
      partitionKey: getBaseUriPartitionKey(normUrl),
      accounts,
    };
  }
  config.servers = servers;
  const currentServer = normalizeBaseUrl(config.currentServer || DEFAULT_API_URL);
  config.currentServer = currentServer;
  if (config.apiUrl) {
    config.apiUrl = normalizeBaseUrl(config.apiUrl);
  }
  if (!config.servers[currentServer]) {
    config.servers[currentServer] = {
      baseUrl: currentServer,
      partitionKey: getBaseUriPartitionKey(currentServer),
      accounts: {},
    };
  }
  if (
    config.pendingWarning?.startsWith('Offline local data resides in default partition, but active server') &&
    getBaseUriPartitionKey(currentServer) === 'default'
  ) {
    delete config.pendingWarning;
  }
  return config;
}

function migrateConfigIfNeeded(parsed: any): CliMasterConfig {
  if (parsed && typeof parsed === 'object' && parsed.servers && typeof parsed.servers === 'object') {
    return canonicalizeServers(parsed);
  }

  // Migrate legacy flat config
  const legacyUrl = normalizeBaseUrl(parsed?.apiUrl || DEFAULT_API_URL);
  const partitionKey = getBaseUriPartitionKey(legacyUrl);
  const config = createEmptyConfig();

  config.currentServer = legacyUrl;
  const legacyUserId = parsed?.userId;

  config.servers[legacyUrl] = {
    baseUrl: legacyUrl,
    partitionKey,
    activeAccountId: legacyUserId,
    accounts: {},
  };

  if (legacyUserId || parsed?.token) {
    const accId = legacyUserId || 'legacy_user';
    config.servers[legacyUrl].activeAccountId = accId;
    config.servers[legacyUrl].accounts[accId] = {
      userId: accId,
      email: parsed?.email,
      token: parsed?.token,
      workspaceId: parsed?.workspaceId,
      tier: parsed?.tier,
      lastUsedAt: new Date().toISOString(),
    };
  }

  syncLegacyFields(config, legacyUrl, legacyUserId ? config.servers[legacyUrl].accounts[legacyUserId] : undefined);
  return config;
}

export function loadConfig(): CliMasterConfig {
  try {
    if (!fs.existsSync(getConfigFileLocation())) {
      return createEmptyConfig();
    }
    const raw = fs.readFileSync(getConfigFileLocation(), 'utf-8');
    const parsed = JSON.parse(raw);
    return migrateConfigIfNeeded(parsed);
  } catch {
    return createEmptyConfig();
  }
}

export function saveMasterConfig(config: CliMasterConfig): void {
  try {
    if (!fs.existsSync(getConfigDir())) {
      fs.mkdirSync(getConfigDir(), { recursive: true, mode: 0o700 });
    }
    try {
      fs.chmodSync(getConfigDir(), 0o700);
    } catch {
      /* best effort on platforms without POSIX modes */
    }
    fs.writeFileSync(getConfigFileLocation(), JSON.stringify(config, null, 2), { encoding: 'utf-8', mode: 0o600 });
    // `mode` is ignored when the file already exists.
    try {
      fs.chmodSync(getConfigFileLocation(), 0o600);
    } catch {
      /* best effort */
    }
  } catch (err: any) {
    throw new Error(`Failed to save config to ${getConfigFileLocation()}: ${err.message}`);
  }
}

/**
 * Saves or updates account credentials under a specific server partition.
 */
export function saveConfig(updates: Partial<CliConfig>, targetServerUrl?: string): CliMasterConfig {
  const config = loadConfig();

  const rawUrl = updates.apiUrl || targetServerUrl || config.currentServer || DEFAULT_API_URL;
  const normUrl = normalizeBaseUrl(rawUrl);
  const partitionKey = getBaseUriPartitionKey(normUrl);

  if (!config.servers[normUrl]) {
    config.servers[normUrl] = {
      baseUrl: normUrl,
      partitionKey,
      accounts: {},
    };
  }

  const server = config.servers[normUrl];

  // Determine which account is being updated
  let accId = updates.userId || server.activeAccountId;
  if (!accId) {
    accId = updates.email ? updates.email.replace(/[^a-zA-Z0-9_-]/g, '_') : 'anonymous';
  }

  const existingAcc = server.accounts[accId] || { userId: accId };
  const hasWorkspaceUpdate = 'workspaceId' in updates;
  const updatedAcc: CliAccountRecord = {
    ...existingAcc,
    userId: updates.userId || existingAcc.userId || accId,
    email: updates.email !== undefined ? updates.email : existingAcc.email,
    name: updates.name !== undefined ? updates.name : existingAcc.name,
    username: updates.username !== undefined ? updates.username : existingAcc.username,
    token: updates.token !== undefined ? updates.token : existingAcc.token,
    workspaceId: hasWorkspaceUpdate ? (updates.workspaceId || undefined) : existingAcc.workspaceId,
    tier: updates.tier !== undefined ? updates.tier : existingAcc.tier,
    scopes: updates.scopes !== undefined ? updates.scopes : existingAcc.scopes,
    profileCachedAt: updates.profileCachedAt !== undefined ? updates.profileCachedAt : existingAcc.profileCachedAt,
    lastUsedAt: new Date().toISOString(),
  };

  server.accounts[updatedAcc.userId] = updatedAcc;
  server.activeAccountId = updatedAcc.userId;
  config.currentServer = normUrl;

  syncLegacyFields(config, normUrl, updatedAcc);
  if (hasWorkspaceUpdate && !updates.workspaceId) {
    config.workspaceId = undefined;
    if (server.accounts[updatedAcc.userId]) {
      delete server.accounts[updatedAcc.userId].workspaceId;
    }
  }
  saveMasterConfig(config);
  return config;
}

export function switchAccount(idOrEmail: string, serverUrl?: string): CliAccountRecord {
  const config = loadConfig();
  const normUrl = normalizeBaseUrl(serverUrl || config.currentServer);
  const server = config.servers[normUrl];
  if (!server) {
    throw new Error(`Server ${normUrl} is not registered in configuration.`);
  }

  const query = idOrEmail.trim().toLowerCase();
  const accounts = Object.values(server.accounts);
  const matched = accounts.find(
    (a) => a.userId.toLowerCase() === query || (a.email && a.email.toLowerCase() === query)
  );

  if (!matched) {
    const list = accounts.map((a) => a.email || a.userId).join(', ');
    throw new Error(`No account found matching "${idOrEmail}" on server ${normUrl}. Available: ${list || 'none'}`);
  }

  server.activeAccountId = matched.userId;
  matched.lastUsedAt = new Date().toISOString();
  config.currentServer = normUrl;
  syncLegacyFields(config, normUrl, matched);
  saveMasterConfig(config);
  return matched;
}

export function listAccounts(serverUrl?: string): {
  serverUrl: string;
  partitionKey: string;
  activeAccountId?: string;
  accounts: CliAccountRecord[];
} {
  const config = loadConfig();
  const normUrl = normalizeBaseUrl(serverUrl || config.currentServer);
  const server = config.servers[normUrl];
  if (!server) {
    return {
      serverUrl: normUrl,
      partitionKey: getBaseUriPartitionKey(normUrl),
      activeAccountId: undefined,
      accounts: [],
    };
  }
  return {
    serverUrl: normUrl,
    partitionKey: server.partitionKey,
    activeAccountId: server.activeAccountId,
    accounts: Object.values(server.accounts),
  };
}

export function removeAccount(idOrEmail: string, serverUrl?: string): boolean {
  const config = loadConfig();
  const normUrl = normalizeBaseUrl(serverUrl || config.currentServer);
  const server = config.servers[normUrl];
  if (!server) return false;

  const query = idOrEmail.trim().toLowerCase();
  const accounts = Object.values(server.accounts);
  const matched = accounts.find(
    (a) => a.userId.toLowerCase() === query || (a.email && a.email.toLowerCase() === query)
  );
  if (!matched) return false;

  delete server.accounts[matched.userId];
  if (server.activeAccountId === matched.userId) {
    const remaining = Object.keys(server.accounts);
    server.activeAccountId = remaining.length > 0 ? remaining[0] : undefined;
  }

  const activeAcc = server.activeAccountId ? server.accounts[server.activeAccountId] : undefined;
  syncLegacyFields(config, normUrl, activeAcc);
  saveMasterConfig(config);
  return true;
}

export function clearServerAccounts(serverUrl?: string): void {
  const config = loadConfig();
  const normUrl = normalizeBaseUrl(serverUrl || config.currentServer);
  if (config.servers[normUrl]) {
    config.servers[normUrl].accounts = {};
    config.servers[normUrl].activeAccountId = undefined;
    syncLegacyFields(config, normUrl, undefined);
    saveMasterConfig(config);
  }
}

export function switchServer(serverUrl: string): CliServerRecord {
  const config = loadConfig();
  const normUrl = normalizeBaseUrl(serverUrl);
  if (!config.servers[normUrl]) {
    config.servers[normUrl] = {
      baseUrl: normUrl,
      partitionKey: getBaseUriPartitionKey(normUrl),
      accounts: {},
    };
  }
  config.currentServer = normUrl;
  const server = config.servers[normUrl];
  const activeAcc = server.activeAccountId ? server.accounts[server.activeAccountId] : undefined;
  syncLegacyFields(config, normUrl, activeAcc);
  saveMasterConfig(config);
  return server;
}

export function listServers(): {
  baseUrl: string;
  partitionKey: string;
  isCurrent: boolean;
  activeAccount?: string;
  accountCount: number;
}[] {
  const config = loadConfig();
  const entries = Object.values(config.servers);
  if (entries.length === 0) {
    return [
      {
        baseUrl: DEFAULT_API_URL,
        partitionKey: 'default',
        isCurrent: true,
        accountCount: 0,
      },
    ];
  }
  return entries.map((s) => ({
    baseUrl: s.baseUrl,
    partitionKey: s.partitionKey,
    isCurrent: s.baseUrl === config.currentServer,
    activeAccount: s.activeAccountId ? (s.accounts[s.activeAccountId]?.email || s.activeAccountId) : undefined,
    accountCount: Object.keys(s.accounts).length,
  }));
}

export function removeServer(serverUrl: string): boolean {
  const config = loadConfig();
  const normUrl = normalizeBaseUrl(serverUrl);
  if (!config.servers[normUrl]) return false;

  delete config.servers[normUrl];
  if (config.currentServer === normUrl) {
    const remaining = Object.keys(config.servers);
    config.currentServer = remaining.length > 0 ? remaining[0] : DEFAULT_API_URL;
  }
  const curServer = config.servers[config.currentServer];
  const activeAcc = curServer?.activeAccountId ? curServer.accounts[curServer.activeAccountId] : undefined;
  syncLegacyFields(config, config.currentServer, activeAcc);
  saveMasterConfig(config);
  return true;
}

export function clearConfig(): void {
  try {
    if (fs.existsSync(getConfigFileLocation())) {
      fs.unlinkSync(getConfigFileLocation());
    }
  } catch {}
}

/**
 * Resolves current environment respecting precedence:
 * cliOptions > environment variables > active account on active server > defaults.
 */
export function resolveEnvironment(cliOptions: { url?: string; token?: string; workspace?: string } = {}) {
  const config = loadConfig();

  const rawUrl = cliOptions.url || process.env.KYLRIX_API_URL || config.currentServer || DEFAULT_API_URL;
  const apiUrl = normalizeBaseUrl(rawUrl);
  const partitionKey = getBaseUriPartitionKey(apiUrl);

  const server = config.servers[apiUrl];
  const account = server?.activeAccountId ? server.accounts[server.activeAccountId] : undefined;
  const configuredUrl = normalizeBaseUrl(config.currentServer || config.apiUrl || DEFAULT_API_URL);
  const usingConfiguredServer = apiUrl === configuredUrl;

  let token =
    cliOptions.token ||
    process.env.KYLRIX_API_KEY ||
    process.env.KYLRIX_PAT ||
    process.env.KYLRIX_TOKEN ||
    (isAgentEnclaveToken(process.env.KYLRIX_AGENT_KEY)
      ? toBearerCredential(process.env.KYLRIX_AGENT_KEY as string)
      : undefined) ||
    account?.token ||
    (usingConfiguredServer ? config.token : undefined);

  // Never reuse credentials stored for a different server, or global legacy
  // credential files, when the caller targets an explicit cross-server URL.
  if (!token && usingConfiguredServer) {
    try {
      const userKeyPath = path.join(getConfigDir(), 'credentials', 'user.key');
      if (fs.existsSync(userKeyPath)) {
        const val = fs.readFileSync(userKeyPath, 'utf-8').trim();
        if (val) token = val;
      }
    } catch {}
  }
  if (!token && usingConfiguredServer) {
    try {
      const patKeyPath = path.join(getConfigDir(), 'credentials', 'pat.key');
      if (fs.existsSync(patKeyPath)) {
        const val = fs.readFileSync(patKeyPath, 'utf-8').trim();
        if (val) token = val;
      }
    } catch {}
  }
  if (!token && usingConfiguredServer) {
    try {
      const wsKeyPath = path.join(getConfigDir(), 'credentials', 'workspace.key');
      if (fs.existsSync(wsKeyPath)) {
        const val = fs.readFileSync(wsKeyPath, 'utf-8').trim();
        if (val) token = val;
      }
    } catch {}
  }
  if (!token && usingConfiguredServer) {
    try {
      const agentsDir = path.join(getConfigDir(), 'agents');
      if (fs.existsSync(agentsDir)) {
        const files = fs.readdirSync(agentsDir);
        for (const f of files) {
          if (f.endsWith('.json')) {
            const raw = fs.readFileSync(path.join(agentsDir, f), 'utf-8');
            const parsed = JSON.parse(raw);
            if (parsed?.agentToken) {
              token = parsed.agentToken;
              break;
            }
          }
        }
      }
    } catch {}
  }

  let manifestWorkspaceId: string | undefined;
  try {
    manifestWorkspaceId = readProjectManifest(process.cwd())?.manifest.workspaceId;
  } catch {}

  let workspaceId =
    cliOptions.workspace ||
    process.env.KYLRIX_WORKSPACE_ID ||
    process.env.KYLRIX_PROJECT_ID ||
    manifestWorkspaceId ||
    account?.workspaceId ||
    config.workspaceId;

  if (!workspaceId) {
    try {
      const agentsDir = path.join(getConfigDir(), 'agents');
      if (fs.existsSync(agentsDir)) {
        const files = fs.readdirSync(agentsDir);
        for (const f of files) {
          if (f.endsWith('.json')) {
            const raw = fs.readFileSync(path.join(agentsDir, f), 'utf-8');
            const parsed = JSON.parse(raw);
            if (parsed?.defaultWorkspaceId) {
              workspaceId = parsed.defaultWorkspaceId;
              break;
            }
          }
        }
      }
    } catch {}
  }

  const userId = account?.userId || config.userId;
  const email = account?.email || config.email;
  const name = account?.name || config.name;
  const username = account?.username || config.username;
  const tier = account?.tier || config.tier;
  const scopes = account?.scopes || config.scopes;
  const profileCachedAt = account?.profileCachedAt || config.profileCachedAt;

  const siloDir = getSiloDir(apiUrl, userId);
  const siloDbPath = getSiloDbPath(apiUrl, userId);
  const siloFallbackPath = getSiloFallbackPath(apiUrl, userId);

  return {
    apiUrl,
    token,
    workspaceId,
    userId,
    email,
    name,
    username,
    tier,
    scopes,
    profileCachedAt,
    serverBaseUrl: apiUrl,
    partitionKey,
    activeAccountId: account?.userId,
    siloDir,
    siloDbPath,
    siloFallbackPath,
  };
}
