import {
  decryptRowField,
  zeroClearBytes,
  type AetResourceKey,
} from '@/lib/security/zero-exposure';
import type { KylrixClient } from '@/sdk/api/client';
import { getClient } from '../client';
import { openEnclave, type OpenEnclave } from '../enclave';

export const AET_VAULT_FIELDS = [
  'name',
  'username',
  'password',
  'url',
  'notes',
  'customFields',
  'cardNumber',
  'cardholderName',
  'cardExpiry',
  'cardCVV',
  'cardPIN',
] as const;

export const AET_TOTP_FIELDS = ['issuer', 'accountName', 'url', 'secretKey'] as const;

export interface DekUnlocker {
  unlockDek(key: AetResourceKey): Promise<Uint8Array | null>;
}

export interface AetSessionOptions {
  url?: string;
  workspace?: string;
}

export class AetSession {
  readonly enclave: OpenEnclave;
  readonly client: KylrixClient;
  private closed = false;

  constructor(enclave: OpenEnclave, client: KylrixClient) {
    this.enclave = enclave;
    this.client = client;
  }

  static async open(rawToken: string, opts: AetSessionOptions = {}): Promise<AetSession> {
    const enclave = await openEnclave(rawToken, { url: opts.url });
    const client = getClient({
      url: opts.url,
      token: enclave.bearer,
      workspace: opts.workspace,
    });
    return new AetSession(enclave, client);
  }

  unlockDek(key: AetResourceKey): Promise<Uint8Array | null> {
    return this.enclave.unlockDek(key);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.enclave.close();
  }
}

export async function openAetSession(
  rawToken: string,
  opts: AetSessionOptions = {},
): Promise<AetSession> {
  return AetSession.open(rawToken, opts);
}

function normalizeList(raw: any): any[] {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.items)) return raw.items;
  if (Array.isArray(raw?.data)) return raw.data;
  return [];
}

function dedupeById(rows: any[]): any[] {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const row of rows) {
    const id = row?.id != null ? String(row.id) : '';
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    out.push(row);
  }
  return out;
}

function clampLimit(limit: number | undefined, fallback = 50): number {
  const value = Number.isFinite(limit ?? NaN) ? Number(limit) : fallback;
  return Math.min(200, Math.max(1, Math.floor(value || fallback)));
}

export async function fetchSealedVaultRows(
  session: Pick<AetSession, 'client'>,
  opts: { limit?: number; workspaceId?: string } = {},
): Promise<any[]> {
  const raw = await session.client.vault.list({
    limit: clampLimit(opts.limit, 200),
    workspaceId: opts.workspaceId,
    sealed: true,
  });
  return dedupeById(normalizeList(raw));
}

export async function fetchSealedVaultRow(
  session: Pick<AetSession, 'client'>,
  id: string,
): Promise<any | null> {
  const raw = await session.client.vault.get(id, { sealed: true });
  if (!raw) return null;
  const row = (raw as any).data && typeof (raw as any).data === 'object' ? (raw as any).data : raw;
  return row;
}

export async function fetchSealedTotpRows(
  session: Pick<AetSession, 'client'>,
  opts: { limit?: number; workspaceId?: string } = {},
): Promise<any[]> {
  const raw = await session.client.totp.list({
    limit: clampLimit(opts.limit, 200),
    workspaceId: opts.workspaceId,
    sealed: true,
  });
  return dedupeById(normalizeList(raw));
}

export async function fetchSealedTotpRow(
  session: Pick<AetSession, 'client'>,
  id: string,
): Promise<any | null> {
  const raw = await session.client.totp.get(id, { sealed: true });
  if (!raw) return null;
  const row = (raw as any).data && typeof (raw as any).data === 'object' ? (raw as any).data : raw;
  return row;
}

async function decryptSealedFields(
  unlocker: DekUnlocker,
  resourceKey: AetResourceKey,
  sealed: Record<string, unknown> | undefined,
  fields: readonly string[],
): Promise<Record<string, string | null> | null> {
  const dek = await unlocker.unlockDek(resourceKey);
  if (!dek) return null; // not granted: stays locked and is omitted by callers
  try {
    const unsealed: Record<string, string | null> = {};
    for (const field of fields) {
      const value = sealed?.[field];
      if (typeof value === 'string' && value.trim()) {
        unsealed[field] = await decryptRowField(value, dek);
      } else {
        unsealed[field] = null;
      }
    }
    return unsealed;
  } finally {
    zeroClearBytes(dek);
  }
}

export function decryptSealedVaultFields(
  unlocker: DekUnlocker,
  item: any,
): Promise<Record<string, string | null> | null> {
  const sealed =
    item?.sealed && typeof item.sealed === 'object' ? (item.sealed as Record<string, unknown>) : undefined;
  return decryptSealedFields(
    unlocker,
    `credential:${String(item?.id ?? '')}` as AetResourceKey,
    sealed,
    AET_VAULT_FIELDS,
  );
}

export function decryptSealedTotpFields(
  unlocker: DekUnlocker,
  item: any,
): Promise<Record<string, string | null> | null> {
  const sealed =
    item?.sealed && typeof item.sealed === 'object' ? (item.sealed as Record<string, unknown>) : undefined;
  return decryptSealedFields(
    unlocker,
    `totp:${String(item?.id ?? '')}` as AetResourceKey,
    sealed,
    AET_TOTP_FIELDS,
  );
}

function envKeyFromTitle(title?: string | null): string {
  const base = (title ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || 'SECRET';
}

function formatEnvLine(key: string, val: string): string {
  let cleanVal = val;
  if (
    (cleanVal.includes(' ') ||
      cleanVal.includes('\n') ||
      cleanVal.includes('#') ||
      cleanVal.includes('=')) &&
    !(
      (cleanVal.startsWith('"') && cleanVal.endsWith('"')) ||
      (cleanVal.startsWith("'") && cleanVal.endsWith("'"))
    )
  ) {
    cleanVal = `"${cleanVal.replace(/"/g, '\\"')}"`;
  }
  return `${key}=${cleanVal}`;
}

export function formatSecretEnv(
  unsealed: Record<string, string | null>,
  opts: { pure?: boolean; fallbackTitle?: string | null } = {},
): string | null {
  const lines: string[] = [];

  if (unsealed.customFields) {
    let parsedOk = false;
    let parsed: unknown = unsealed.customFields;
    if (typeof unsealed.customFields === 'string') {
      try {
        parsed = JSON.parse(unsealed.customFields);
        parsedOk = true;
      } catch {
        parsedOk = false;
      }
    } else {
      parsedOk = true;
    }
    if (parsedOk && Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as Record<string, unknown>;
        const key = String(record.label || record.key || record.name || '').trim();
        const val = String(record.value ?? '');
        if (key) lines.push(formatEnvLine(key, val));
      }
    } else if (parsedOk && parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (key.trim()) lines.push(formatEnvLine(key.trim(), String(value ?? '')));
      }
    } else if (!parsedOk && typeof unsealed.customFields === 'string' && unsealed.customFields.trim()) {
      const raw = unsealed.customFields;
      if (/(^|\n)\s*(?:#|export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/.test(raw)) {
        return raw;
      }
    }
  }

  if (unsealed.notes && typeof unsealed.notes === 'string') {
    for (const line of unsealed.notes.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);
      if (!match) continue;
      const key = match[1];
      let value = match[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      lines.push(formatEnvLine(key, value));
    }
  }

  if (lines.length === 0 && unsealed.password) {
    const key = envKeyFromTitle(opts.fallbackTitle || unsealed.name || 'SECRET');
    lines.push(formatEnvLine(key, String(unsealed.password)));
  }

  return lines.length > 0 ? lines.join('\n') : null;
}

export function isVaultNamesFormat(format?: string | null): boolean {
  const normalized = (format ?? '').trim().toLowerCase();
  return (
    normalized === 'names' ||
    normalized === 'names-only' ||
    normalized === 'names_only' ||
    normalized === 'env-names' ||
    normalized === 'env-names-only' ||
    normalized === 'keys'
  );
}

export function extractVaultEnvKeys(
  unsealed: Record<string, string | null>,
  opts: { fallbackTitle?: string | null } = {},
): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const key = raw.trim();
    if (!key || key === 'SECRETS_ID' || key.startsWith('#') || seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  };

  if (unsealed.customFields) {
    let parsedOk = false;
    let parsed: unknown = unsealed.customFields;
    if (typeof unsealed.customFields === 'string') {
      try {
        parsed = JSON.parse(unsealed.customFields);
        parsedOk = true;
      } catch {
        parsedOk = false;
      }
    } else {
      parsedOk = true;
    }
    if (parsedOk && Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as Record<string, unknown>;
        push(String(record.label || record.key || record.name || ''));
      }
    } else if (parsedOk && parsed && typeof parsed === 'object') {
      for (const key of Object.keys(parsed)) push(key);
    } else if (!parsedOk && typeof unsealed.customFields === 'string' && unsealed.customFields.trim()) {
      for (const line of unsealed.customFields.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(trimmed);
        if (match) push(match[1]);
      }
    }
  }

  if (unsealed.notes && typeof unsealed.notes === 'string') {
    for (const line of unsealed.notes.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(trimmed);
      if (match) push(match[1]);
    }
  }

  if (keys.length === 0 && unsealed.password) {
    push(envKeyFromTitle(opts.fallbackTitle || unsealed.name || 'SECRET'));
  }

  return keys;
}

function baseView(item: any): Record<string, any> {
  const view: Record<string, any> = { ...item };
  delete view.sealed;
  delete view.dek;
  return view;
}

function resolvedVaultName(item: any, unsealed: Record<string, string | null>): string {
  const decrypted = typeof unsealed.name === 'string' ? unsealed.name.trim() : '';
  if (decrypted) return decrypted;
  const rawName = typeof item?.name === 'string' && item.name !== 'Protected Secret' ? item.name.trim() : '';
  if (rawName) return rawName;
  const title = typeof item?.title === 'string' && item.title !== 'Protected Secret' ? item.title.trim() : '';
  return title || 'Untitled';
}

export function buildDecryptedVaultView(
  item: any,
  unsealed: Record<string, string | null>,
  opts: { format?: string | null; pure?: boolean } = {},
): Record<string, any> {
  const base = baseView(item);
  const name = resolvedVaultName(item, unsealed);
  const itemType =
    base.itemType ||
    (typeof item?.type === 'string' && item.type) ||
    (typeof item?.type === 'string' ? item.type : 'login');
  const hasSecret = !!(unsealed.password || unsealed.cardNumber);

  if (isVaultNamesFormat(opts.format)) {
    const names = extractVaultEnvKeys(unsealed, { fallbackTitle: name });
    return {
      ...base,
      name,
      itemType,
      isEnv: Boolean(
        base.isEnv || itemType === 'env' || itemType === 'environment' || names.length > 0,
      ),
      hasSecret,
      format: 'names',
      names,
      keys: names,
      envNames: names,
      envText: names.map((key) => `${key}=`).join('\n'),
      keyUsed: false,
      locked: false,
    };
  }

  const envText = formatSecretEnv(unsealed, { pure: opts.pure, fallbackTitle: name });
  return {
    ...base,
    name,
    username: unsealed.username ?? null,
    url: unsealed.url ?? null,
    hasSecret,
    envText,
    keyUsed: false,
    ...(unsealed.password ? { secret: unsealed.password, password: unsealed.password } : {}),
    ...(unsealed.notes ? { notes: unsealed.notes } : {}),
    ...(unsealed.customFields ? { customFields: unsealed.customFields } : {}),
    ...(unsealed.cardNumber ? { cardNumber: unsealed.cardNumber } : {}),
    ...(unsealed.cardholderName ? { cardholderName: unsealed.cardholderName } : {}),
    ...(unsealed.cardExpiry ? { cardExpiry: unsealed.cardExpiry } : {}),
    ...(unsealed.cardCVV ? { cardCVV: unsealed.cardCVV } : {}),
    ...(unsealed.cardPIN ? { cardPIN: unsealed.cardPIN } : {}),
  };
}

export function buildDecryptedTotpView(
  item: any,
  unsealed: Record<string, string | null>,
): Record<string, any> {
  const base = baseView(item);
  const secret = unsealed.secretKey ?? undefined;
  const issuer = unsealed.issuer || 'Smart Code';
  const accountName = unsealed.accountName ?? base.accountName ?? null;
  const displayName = unsealed.issuer || unsealed.accountName || base.account || base.name || 'Smart Code';
  return {
    ...base,
    name: displayName,
    label: displayName,
    account: accountName,
    issuer,
    accountName,
    url: unsealed.url ?? null,
    ...(secret ? { secretKey: secret, secret } : {}),
  };
}

export interface DecryptedVaultResult {
  view: Record<string, any>;
  unsealed: Record<string, string | null>;
}

export async function decryptSealedVaultItem(
  unlocker: DekUnlocker,
  item: any,
  opts: { format?: string | null; pure?: boolean } = {},
): Promise<DecryptedVaultResult | null> {
  const unsealed = await decryptSealedVaultFields(unlocker, item);
  if (!unsealed) return null;
  return { view: buildDecryptedVaultView(item, unsealed, opts), unsealed };
}

export async function decryptSealedTotpItem(
  unlocker: DekUnlocker,
  item: any,
): Promise<Record<string, any> | null> {
  const unsealed = await decryptSealedTotpFields(unlocker, item);
  if (!unsealed) return null;
  return buildDecryptedTotpView(item, unsealed);
}

export async function listAetVaultItems(
  session: AetSession | Pick<AetSession, 'client' | 'unlockDek'>,
  opts: { limit?: number; workspaceId?: string; format?: string | null; pure?: boolean } = {},
): Promise<any[]> {
  const limit = clampLimit(opts.limit, 50);
  const rows = await fetchSealedVaultRows(session as Pick<AetSession, 'client'>, {
    limit: 200,
    workspaceId: opts.workspaceId,
  });
  const out: any[] = [];
  for (const row of rows) {
    const decrypted = await decryptSealedVaultItem(session, row, opts);
    if (!decrypted) continue;
    out.push(decrypted.view);
    if (out.length >= limit) break;
  }
  return out;
}

export async function getAetVaultItem(
  session: AetSession | Pick<AetSession, 'client' | 'unlockDek'>,
  id: string,
  opts: { format?: string | null; pure?: boolean } = {},
): Promise<any> {
  const row = await fetchSealedVaultRow(session as Pick<AetSession, 'client'>, id);
  if (!row) throw new Error(`Vault item not found: ${id}`);
  const decrypted = await decryptSealedVaultItem(session, row, opts);
  if (!decrypted) {
    throw new Error('This agent key does not grant access to that secret.');
  }
  if (opts.format === 'env' || opts.format === 'dotenv') {
    return {
      ...decrypted.view,
      format: 'env',
      envText: decrypted.view.envText ?? '',
      keyUsed: false,
    };
  }
  return decrypted.view;
}

export async function listAetTotpItems(
  session: AetSession | Pick<AetSession, 'client' | 'unlockDek'>,
  opts: { limit?: number; workspaceId?: string } = {},
): Promise<any[]> {
  const limit = clampLimit(opts.limit, 50);
  const rows = await fetchSealedTotpRows(session as Pick<AetSession, 'client'>, {
    limit: 200,
    workspaceId: opts.workspaceId,
  });
  const out: any[] = [];
  for (const row of rows) {
    const view = await decryptSealedTotpItem(session, row);
    if (!view) continue;
    out.push(view);
    if (out.length >= limit) break;
  }
  return out;
}

export async function getAetTotpItem(
  session: AetSession | Pick<AetSession, 'client' | 'unlockDek'>,
  id: string,
): Promise<any> {
  const row = await fetchSealedTotpRow(session as Pick<AetSession, 'client'>, id);
  if (!row) throw new Error(`Authenticator not found: ${id}`);
  const view = await decryptSealedTotpItem(session, row);
  if (!view) {
    throw new Error('This agent key does not grant access to that authenticator.');
  }
  return view;
}

function sanitizeName(name: string | undefined, fallbackId: string): string {
  const clean = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || String(fallbackId).toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

function parseDotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(t);
    if (!m) continue;
    if (m[1] === 'SECRETS_ID') continue;
    let val = m[2];
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[m[1]] = val;
  }
  return out;
}

function looksLikeEnvBundle(item: any, unsealed: Record<string, string | null>): boolean {
  if (item?.isEnv || item?.itemType === 'env') return true;
  const notes = unsealed.notes || '';
  return /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/m.test(notes);
}

/** Builds env vars for one decrypted vault Row. Names are never secret values. */
export function buildAetEnvVars(
  item: any,
  unsealed: Record<string, string | null>,
  taken: Set<string>,
): Record<string, string> {
  const vars: Record<string, string> = {};
  const claim = (key: string, val: string) => {
    let k = key;
    let n = 2;
    while (taken.has(k)) k = `${key}_${n++}`;
    taken.add(k);
    vars[k] = val;
  };

  if (looksLikeEnvBundle(item, unsealed)) {
    for (const [k, v] of Object.entries(parseDotenv(unsealed.notes || ''))) claim(k, v);
    const rawFields: any = (unsealed as any).customFields;
    if (typeof rawFields === 'string' && rawFields.trim()) {
      let parsed: unknown;
      let parsedJson = false;
      try {
        parsed = JSON.parse(rawFields);
        parsedJson = true;
      } catch {
        parsedJson = false;
      }
      if (parsedJson && parsed && typeof parsed === 'object') {
        const entries = Array.isArray(parsed)
          ? parsed.map((f: any) => [f?.label ?? f?.key ?? f?.name, f?.value])
          : Object.entries(parsed as Record<string, unknown>);
        for (const [k, v] of entries as any[]) {
          if (k && v != null && String(k).trim() !== 'SECRETS_ID') {
            claim(String(k).trim(), String(v));
          }
        }
      } else if (!parsedJson) {
        for (const [k, v] of Object.entries(parseDotenv(rawFields))) claim(k, v);
      }
    } else if (rawFields && typeof rawFields === 'object') {
      const entries = Array.isArray(rawFields)
        ? rawFields.map((f: any) => [f?.label ?? f?.key ?? f?.name, f?.value])
        : Object.entries(rawFields as Record<string, unknown>);
      for (const [k, v] of entries as any[]) {
        if (k && v != null && String(k).trim() !== 'SECRETS_ID') {
          claim(String(k).trim(), String(v));
        }
      }
    }
    return vars;
  }

  const rawName =
    unsealed.name ||
    (item?.name && item.name !== 'Protected Secret' ? item.name : '') ||
    item?.title;
  const base = `KYLRIX_SECRET_${sanitizeName(rawName, item?.id || 'ITEM')}`;
  if (unsealed.username) claim(`${base}_USERNAME`, unsealed.username);
  if (unsealed.password) claim(`${base}_PASSWORD`, unsealed.password);
  if (unsealed.url) claim(`${base}_URL`, unsealed.url);
  return vars;
}
