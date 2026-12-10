import { randomBytes } from 'crypto';
import { eq, inArray } from 'drizzle-orm';
import { PatService } from '@/lib/services/pats';
import { getProductName } from '@/lib/config/product';
import { normalizeScopes } from '@/lib/api/scopes';
import { ulid } from '@/lib/utils/ulid';

const PAIRING_EXPIRY_SECONDS = 900;
const POLLING_INTERVAL_SECONDS = 5;

// Pairing sessions are persisted in the Better Auth `verification` table so
// request -> verify -> approve -> exchange can land on different serverless
// instances without losing the session.
const USER_IDENTIFIER_PREFIX = 'pairing:user:';
const DEVICE_IDENTIFIER_PREFIX = 'pairing:device:';

function generateHumanUserCode(): string {
  const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = randomBytes(8);
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 4; i++) {
    p1 += chars[bytes[i] % chars.length];
    p2 += chars[bytes[i + 4] % chars.length];
  }
  return `${p1}-${p2}`;
}

export function normalizeUserCode(input: string): string {
  let clean = input.trim().toUpperCase().replace(/\s+/g, '');
  if (/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

interface MemoryPairingRecord {
  id: string;
  clientId: string;
  redirectUri: string;
  requestedScopes: string[];
  deviceCode: string;
  userCode: string;
  status: 'pending' | 'approved' | 'denied' | 'expired';
  requestMeta: string;
  createdAt: string;
  expiresAt: string;
  userId?: string;
  decidedAt?: string;
}

type PairingMemoryStore = {
  byUserCode: Map<string, MemoryPairingRecord>;
  byDeviceCode: Map<string, MemoryPairingRecord>;
};

const pairingStoreKey = '__kylrix_pairing_memory_store__';
const pairingGlobal = globalThis as typeof globalThis & {
  [pairingStoreKey]?: PairingMemoryStore;
};

const pairingStore: PairingMemoryStore = pairingGlobal[pairingStoreKey] || {
  byUserCode: new Map<string, MemoryPairingRecord>(),
  byDeviceCode: new Map<string, MemoryPairingRecord>(),
};
pairingGlobal[pairingStoreKey] = pairingStore;

const memorySessionsByUserCode = pairingStore.byUserCode;
const memorySessionsByDeviceCode = pairingStore.byDeviceCode;

function userIdentifier(userCode: string): string {
  return `${USER_IDENTIFIER_PREFIX}${normalizeUserCode(userCode)}`;
}

function deviceIdentifier(deviceCode: string): string {
  return `${DEVICE_IDENTIFIER_PREFIX}${deviceCode.trim()}`;
}

async function readingDb() {
  const [{ db }, schema] = await Promise.all([import('@/lib/db'), import('@/lib/db/schema')]);
  return { db, schema };
}

async function deleteIdentifiers(identifiers: string[]): Promise<void> {
  if (identifiers.length === 0) return;
  const { db, schema } = await readingDb();
  await db.delete(schema.verification).where(inArray(schema.verification.identifier, identifiers));
}

async function readRecord(identifier: string): Promise<MemoryPairingRecord | null> {
  try {
    const { db, schema } = await readingDb();
    const rows = await db
      .select()
      .from(schema.verification)
      .where(eq(schema.verification.identifier, identifier))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.expiresAt.getTime() <= Date.now()) {
      await deleteIdentifiers([identifier]).catch(() => undefined);
      return null;
    }
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? (parsed as MemoryPairingRecord) : null;
  } catch {
    return null;
  }
}

async function persistRecord(record: MemoryPairingRecord): Promise<boolean> {
  const identifiers = [userIdentifier(record.userCode), deviceIdentifier(record.deviceCode)];
  const value = JSON.stringify(record);
  const expiresAt = new Date(record.expiresAt);
  const now = new Date();
  try {
    const { db, schema } = await readingDb();
    await db.delete(schema.verification).where(inArray(schema.verification.identifier, identifiers));
    await db.insert(schema.verification).values(
      identifiers.map((identifier, index) => ({
        id: `${record.id}_${index}`,
        identifier,
        value,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })),
    );
  } catch (err) {
    // Local development may run without a database; the in-memory mirror still
    // serves single-instance flows.
    console.error('[pairing] Failed to persist session:', err);
    return false;
  }

  memorySessionsByUserCode.set(normalizeUserCode(record.userCode), record);
  memorySessionsByDeviceCode.set(record.deviceCode, record);
  return true;
}

function findInMemory(userCode: string): MemoryPairingRecord | null {
  const normalized = normalizeUserCode(userCode);
  return memorySessionsByUserCode.get(normalized) || memorySessionsByUserCode.get(userCode.trim().toUpperCase()) || null;
}

function isExpired(record: MemoryPairingRecord): boolean {
  return new Date(record.expiresAt).getTime() < Date.now();
}

function parseMeta(record: MemoryPairingRecord): Record<string, any> {
  try {
    return JSON.parse(record.requestMeta || '{}');
  } catch {
    return {};
  }
}

// Device pairing is initiated by unauthenticated clients, so the approver must
// never be able to hand out credential-management, billing, or admin powers.
const PAIRING_BLOCKED_SCOPES = new Set([
  'pats:read',
  'pats:write',
  'agents:provision',
  'admin:keys',
  'billing:write',
]);

function sanitizePairingScopes(input: unknown) {
  return normalizeScopes(input).filter((scope) => !PAIRING_BLOCKED_SCOPES.has(scope));
}

export const PairingService = {
  async requestPairing(
    input: any,
    baseUrl = 'https://kylrix.space'
  ) {
    const requestId = ulid();
    const deviceCode = `dev_${randomBytes(24).toString('base64url')}`;
    const userCode = generateHumanUserCode();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PAIRING_EXPIRY_SECONDS * 1000);

    const clientName = input.clientName || `${getProductName()} Client`;
    const clientType = input.clientType || 'cli';
    const requestedScopes = sanitizePairingScopes(input.requestedScopes);

    const verificationUri = `${baseUrl}/pair`;
    const verificationUriComplete = `${baseUrl}/pair?code=${encodeURIComponent(userCode)}`;

    const record: MemoryPairingRecord = {
      id: requestId,
      clientId: `pairing_${clientType}`,
      redirectUri: verificationUri,
      requestedScopes,
      deviceCode,
      userCode,
      status: 'pending',
      requestMeta: JSON.stringify({
        isPairing: true,
        deviceCode,
        userCode,
        clientName,
        clientType,
        pairingMetadata: input.pairingMetadata || null,
      }),
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    await persistRecord(record);

    return {
      id: requestId,
      deviceCode,
      userCode,
      verificationUri,
      verificationUriComplete,
      expiresIn: PAIRING_EXPIRY_SECONDS,
      interval: POLLING_INTERVAL_SECONDS,
      clientName,
      clientType,
      requestedScopes,
      status: 'pending',
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };
  },

  async lookupByUserCode(userCode: string) {
    const normalized = normalizeUserCode(userCode.trim().toUpperCase());

    const record = (await readRecord(userIdentifier(normalized))) || findInMemory(normalized);
    if (!record) return null;

    if (isExpired(record)) {
      record.status = 'expired';
      await persistRecord(record).catch(() => undefined);
      return null;
    }

    const meta = parseMeta(record);

    return {
      id: record.id,
      clientName: meta.clientName || `${getProductName()} Client`,
      clientType: meta.clientType || 'cli',
      requestedScopes: record.requestedScopes,
      status: record.status,
      expiresAt: record.expiresAt,
      pairingMetadata: meta.pairingMetadata || null,
    };
  },

  async decidePairing(params: {
    userCode: string;
    userId: string;
    action: 'approve' | 'deny';
    grantedScopes?: string[];
  }): Promise<{ ok: boolean; error?: string }> {
    const rawClean = params.userCode.trim().toUpperCase();
    const normalized = normalizeUserCode(rawClean);

    const record = (await readRecord(userIdentifier(normalized))) || findInMemory(normalized);
    if (!record) {
      return { ok: false, error: 'Pairing session not found or expired.' };
    }

    if (record.status !== 'pending') {
      return { ok: false, error: `Pairing session has already been ${record.status}.` };
    }
    if (isExpired(record)) {
      record.status = 'expired';
      await persistRecord(record).catch(() => undefined);
      return { ok: false, error: 'Pairing session has expired.' };
    }

    if (params.action === 'deny') {
      record.status = 'denied';
      record.decidedAt = new Date().toISOString();
      await persistRecord(record);
      return { ok: true };
    }

    const meta = parseMeta(record);

    // Cloud Sync is a paid cloud feature. Pairing the self-hosted sync client
    // must be authorized by a cloud account with a real paid tier; the local
    // self-hosted "open suite" entitlement must never satisfy this check.
    if (meta.clientType === 'self_hosted_sync') {
      const { billingTierHasPaidAccess } = await import('@/lib/subscription/tier-resolution');
      const { getVerifiedProEntitlementForUser } = await import(
        '@/lib/services/internal/subscription-entitlement'
      );
      const entitlement = await getVerifiedProEntitlementForUser(params.userId).catch(() => null);
      const paid = Boolean(entitlement?.active) && billingTierHasPaidAccess(entitlement?.uiTier || 'FREE');
      if (!paid) {
        return {
          ok: false,
          error:
            'Cloud Sync requires a paid cloud plan. Upgrade the destination cloud account to Pro, ' +
            'or to Teams/Org if this self-hosted instance belongs to an organization, then approve again.',
        };
      }
    }

    const requested = sanitizePairingScopes(record.requestedScopes);
    const granted = sanitizePairingScopes(params.grantedScopes || []);
    const scopes = granted.length > 0
      ? granted.filter((scope) => requested.includes(scope))
      : requested;

    if (scopes.length === 0) {
      return { ok: false, error: 'No acceptable scopes were requested for this pairing session.' };
    }

    record.userId = params.userId;
    record.status = 'approved';
    record.decidedAt = new Date().toISOString();
    // The raw bearer is minted on the first device poll and is never persisted.
    record.requestMeta = JSON.stringify({
      ...meta,
      grantedUserId: params.userId,
      grantedScopes: scopes,
    });

    await persistRecord(record);

    return { ok: true };
  },

  /**
   * Read-only status probe. Unlike exchangeDeviceCode this never burns the
   * punch token, so integrations (e.g. Discord) can poll "Check Status"
   * repeatedly without invalidating the grant.
   */
  async peekPairingStatus(deviceCode: string): Promise<{
    status: 'pending' | 'approved' | 'denied' | 'expired' | 'unknown';
    userId?: string;
  }> {
    const clean = deviceCode.trim();
    if (!clean) return { status: 'unknown' };

    const record = (await readRecord(deviceIdentifier(clean))) || memorySessionsByDeviceCode.get(clean) || null;
    if (!record) return { status: 'unknown' };
    if (isExpired(record) || record.status === 'expired') return { status: 'expired' };

    return {
      status: record.status,
      userId: record.userId,
    };
  },

  async exchangeDeviceCode(deviceCode: string) {
    const cleanDeviceCode = deviceCode.trim();
    if (!cleanDeviceCode) {
      return { status: 'access_denied', error: 'device_code is required' };
    }

    const record =
      (await readRecord(deviceIdentifier(cleanDeviceCode))) ||
      memorySessionsByDeviceCode.get(cleanDeviceCode) ||
      null;

    if (!record) {
      return { status: 'access_denied', error: 'Invalid pairing session state' };
    }

    if (isExpired(record) || record.status === 'expired') {
      record.status = 'expired';
      await persistRecord(record).catch(() => undefined);
      return { status: 'expired', error: 'Pairing code expired' };
    }

    if (record.status === 'denied') {
      return { status: 'access_denied', error: 'User denied authorization' };
    }

    if (record.status === 'pending') {
      return { status: 'authorization_pending' };
    }

    if (record.status === 'approved') {
      const meta = parseMeta(record);
      if (meta.exchangedAt) {
        return { status: 'access_denied', error: 'Pairing grant has already been exchanged' };
      }

      const scopes = sanitizePairingScopes(meta.grantedScopes || record.requestedScopes);
      if (scopes.length === 0) {
        return { status: 'access_denied', error: 'Pairing grant has no acceptable scopes' };
      }

      const clientName = meta.clientName || 'Paired Client';
      const { token, pat } = await PatService.create({
        userId: record.userId || meta.grantedUserId,
        name: `${clientName} (Punch Grant)`,
        scopes,
        keyCategory: 'punch_token',
      });

      meta.punchPatId = pat.id;
      meta.exchangedAt = new Date().toISOString();
      record.requestMeta = JSON.stringify(meta);
      await persistRecord(record);

      return {
        status: 'approved',
        token,
        tokenType: 'Bearer',
        userId: record.userId || 'user',
        scopes,
      };
    }

    return { status: 'access_denied', error: 'Invalid pairing session state' };
  },
};
