'use server';

import { getActor } from '../secure-ops/shared';
import { decryptWithKylrixMek } from '@/lib/crypto/kylrix-mek';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, desc, inArray } from 'drizzle-orm';

export interface AgentByokKeySummary {
  id: string;
  provider: string;
  keyHint: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function listAgentByokKeysAction(params?: { jwt?: string }): Promise<AgentByokKeySummary[]> {
  try {
    const actor = await getActor(params?.jwt);
    if (!actor) return [];

    const rows = await db
      .select()
      .from(schema.agentByokKeys)
      .where(eq(schema.agentByokKeys.userId, actor.$id))
      .orderBy(desc(schema.agentByokKeys.createdAt));

    return rows.map((r) => ({
      id: r.id,
      provider: r.provider,
      keyHint: r.keyHint || r.keyHash || '••••',
      enabled: r.status === 'active',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  } catch (err: any) {
    console.error('Failed to list agent BYOK keys:', err);
    return [];
  }
}

export async function saveAgentByokKeyAction(params: {
  provider: string;
  apiKey: string;
  jwt?: string;
}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor) throw new Error('Unauthorized');

    const cleanKey = params.apiKey.trim();
    if (!cleanKey) throw new Error('API Key cannot be empty');

    const provider = params.provider.trim().toLowerCase();
    if (!provider) throw new Error('Provider cannot be empty');

    const keyHint = cleanKey.length > 8 ? `${cleanKey.slice(0, 4)}…${cleanKey.slice(-4)}` : '••••';
    const sealed = await sealForUser(actor.$id, cleanKey);
    const encryptedKey = sealed.envelope;
    const nowIso = new Date().toISOString();
    const rowId = `byok_${actor.$id}_${provider}`;

    const existing = await db
      .select()
      .from(schema.agentByokKeys)
      .where(
        and(
          eq(schema.agentByokKeys.userId, actor.$id),
          eq(schema.agentByokKeys.provider, provider)
        )
      )
      .limit(1);

    if (existing && existing.length > 0) {
      await db
        .update(schema.agentByokKeys)
        .set({
          encryptedKey,
          keyHint,
          keyHash: keyHint,
          status: 'active',
          updatedAt: nowIso,
        })
        .where(eq(schema.agentByokKeys.id, existing[0].id));
    } else {
      await db.insert(schema.agentByokKeys).values({
        id: rowId,
        userId: actor.$id,
        provider,
        keyHint,
        keyHash: keyHint,
        encryptedKey,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    return { success: true, id: rowId, keyHint };
  } catch (err: any) {
    console.error('Failed to save agent BYOK key:', err);
    throw new Error(err.message || 'Failed to save BYOK key');
  }
}

export async function deleteAgentByokKeyAction(params: {
  keyId?: string;
  provider?: string;
  jwt?: string;
}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor) throw new Error('Unauthorized');

    const provider = params.provider ? params.provider.trim().toLowerCase() : undefined;

    if (params.keyId) {
      await db
        .delete(schema.agentByokKeys)
        .where(
          and(
            eq(schema.agentByokKeys.userId, actor.$id),
            eq(schema.agentByokKeys.id, params.keyId)
          )
        );
    } else if (provider) {
      await db
        .delete(schema.agentByokKeys)
        .where(
          and(
            eq(schema.agentByokKeys.userId, actor.$id),
            eq(schema.agentByokKeys.provider, provider)
          )
        );
    }

    return { success: true };
  } catch (err: any) {
    console.error('Failed to delete agent BYOK key:', err);
    throw new Error(err.message || 'Failed to delete BYOK key');
  }
}

export async function hasAgentByokKeyAction(params?: { provider?: string; jwt?: string }): Promise<boolean> {
  try {
    const actor = await getActor(params?.jwt);
    if (!actor) return false;

    const provider = (params?.provider || 'gemini').trim().toLowerCase();
    const providerAliases = provider === 'gemini' || provider === 'google' ? ['gemini', 'google'] : [provider];

    const rows = await db
      .select({ id: schema.agentByokKeys.id })
      .from(schema.agentByokKeys)
      .where(
        and(
          eq(schema.agentByokKeys.userId, actor.$id),
          inArray(schema.agentByokKeys.provider, providerAliases),
          eq(schema.agentByokKeys.status, 'active')
        )
      )
      .limit(1);

    return rows.length > 0;
  } catch {
    return false;
  }
}

export async function getDecryptedAgentByokKey(userId: string, provider: string): Promise<string | null> {
  // Exported from a 'use server' module: browser invocations must match the
  // authenticated session. Server-internal callers (no next-action header) may
  // pass the owner id explicitly.
  try {
    const { headers } = await import('next/headers');
    const hdrs = await headers();
    if (hdrs.get('next-action')) {
      const actor = await getActor();
      if (!actor?.$id || actor.$id !== userId) return null;
    }
  } catch {
    // No request context (background job / cron): server-internal caller.
  }

  const normProvider = provider.trim().toLowerCase();
  const providerAliases = normProvider === 'gemini' || normProvider === 'google' ? ['gemini', 'google'] : [normProvider];

  try {
    const rows = await db
      .select({ id: schema.agentByokKeys.id, encryptedKey: schema.agentByokKeys.encryptedKey })
      .from(schema.agentByokKeys)
      .where(
        and(
          eq(schema.agentByokKeys.userId, userId),
          inArray(schema.agentByokKeys.provider, providerAliases),
          eq(schema.agentByokKeys.status, 'active')
        )
      )
      .limit(1);

    if (rows && rows.length > 0 && rows[0].encryptedKey) {
      const envelope = rows[0].encryptedKey;
      if (envelope.startsWith('sek1:')) {
        return await openForUser(userId, envelope);
      }
      // Legacy rows were sealed directly with the env root. Open them, then
      // re-seal under the user's seal key so future root rotations are safe.
      const legacy = decryptWithKylrixMek(envelope);
      try {
        const reSealed = await sealForUser(userId, legacy);
        await db
          .update(schema.agentByokKeys)
          .set({ encryptedKey: reSealed.envelope, updatedAt: new Date().toISOString() })
          .where(eq(schema.agentByokKeys.id, rows[0].id));
      } catch {}
      return legacy;
    }
  } catch (err) {
    console.warn('[getDecryptedAgentByokKey] Turso query warning:', err);
  }

  return null;
}

import {
  disableManagedKeys,
  ensureSealTables,
  getOrCreateUserSealKey,
  hasPersonalKeychain,
  isConvenienceEnabled,
  mintManagedKey,
  openForUser,
  provisionManagedVaultForUser,
  resolveManagedMek,
  sealForUser,
  setConvenienceEnabled,
} from '@/lib/security/seal-keys';

function decodeUserMek(rawUserMekBase64: string): Buffer {
  const mek = Buffer.from(String(rawUserMekBase64 || ''), 'base64');
  if (mek.length !== 32) {
    throw new Error('Invalid user key material');
  }
  return mek;
}

async function hasManagedWrapper(userId: string): Promise<boolean> {
  await ensureSealTables();
  const rows = await db
    .select({ keychainId: schema.managedKeySeals.keychainId })
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId))
    .limit(1);
  return rows.length > 0;
}

export async function getManagedConvenienceStatusAction(params?: { jwt?: string }) {
  try {
    const actor = await getActor(params?.jwt);
    if (!actor?.$id) {
      return { enabled: false, managed: false, legacy: false, needsMint: false, personalKeychain: false };
    }
    await ensureSealTables();
    const enabled = await isConvenienceEnabled(actor.$id);
    const managed = await hasManagedWrapper(actor.$id);
    const personalKeychain = await hasPersonalKeychain(actor.$id);
    const legacyRows = await db
      .select({ id: schema.userConvenienceSessions.id })
      .from(schema.userConvenienceSessions)
      .where(eq(schema.userConvenienceSessions.userId, actor.$id))
      .limit(1);
    return {
      enabled,
      managed,
      legacy: legacyRows.length > 0,
      // The MEK is in hand whenever this is consulted after an unlock, so the
      // managed wrapper can be minted regardless of whether the user also has
      // a personal keychain (e.g. accounts created before managed keys).
      needsMint: enabled && !managed,
      personalKeychain,
    };
  } catch {
    return { enabled: false, managed: false, legacy: false, needsMint: false, personalKeychain: false };
  }
}

/**
 * Called after every successful unlock. Mints a managed wrapper only when the
 * user has convenience mode enabled and no managed keychain row exists yet
 * (new users and accounts that predate this feature).
 */
export async function ensureManagedConvenienceAction(params: {
  rawUserMekBase64: string;
  jwt?: string;
}) {
  const actor = await getActor(params.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  // Every account gets a per-user seal key as soon as it touches the vault, so
  // agent BYOK keys and other sealed secrets have room without a setup prompt.
  try {
    await getOrCreateUserSealKey(actor.$id);
  } catch {}

  if (!(await isConvenienceEnabled(actor.$id))) {
    return { success: true, skipped: true };
  }
  if (await hasManagedWrapper(actor.$id)) {
    return { success: true, existed: true };
  }

  await mintManagedKey(actor.$id, decodeUserMek(params.rawUserMekBase64));
  return { success: true, managed: true };
}

export async function enableConvenienceModeAction(params: {
  rawUserMekBase64: string;
  durationSeconds?: number | null;
  jwt?: string;
}) {
  try {
    const actor = await getActor(params.jwt);
    if (!actor) throw new Error('Unauthorized');

    await setConvenienceEnabled(actor.$id, true);
    if (!(await hasManagedWrapper(actor.$id))) {
      await mintManagedKey(actor.$id, decodeUserMek(params.rawUserMekBase64));
    }

    return { success: true, expiresAt: null };
  } catch (err: any) {
    console.error('Failed to enable convenience mode:', err);
    throw new Error(err.message || 'Failed to enable convenience mode');
  }
}

export async function disableConvenienceModeAction(params?: { jwt?: string }) {
  try {
    const actor = await getActor(params?.jwt);
    if (!actor?.$id) throw new Error('Unauthorized');

    await disableManagedKeys(actor.$id);
    return { success: true };
  } catch (err: any) {
    console.error('Failed to disable convenience mode:', err);
    throw new Error(err.message || 'Failed to disable convenience mode');
  }
}

/**
 * Zero-prompt vault readiness for the browser and first-party clients.
 *
 * Lazily mints a managed wrapper (random 16-char master password) for accounts
 * with no keychain at all, and otherwise unwraps the existing managed/legacy
 * wrapper. It never mints a fresh MEK for accounts that already have a personal
 * keychain — those must unlock once with their own password or passkey.
 */
export async function ensureVaultProvisionedAction(params?: {
  jwt?: string;
  replaceBroken?: boolean;
}): Promise<{
  active: boolean;
  rawUserMekBase64?: string;
  source?: 'managed' | 'legacy' | 'created';
  provisioned?: boolean;
  reason?: 'masterpass_required';
}> {
  try {
    const actor = await getActor(params?.jwt);
    if (!actor?.$id) return { active: false };

    // Progressive + retroactive: existing accounts get their seal key the first
    // time the vault is provisioned, even if a personal keychain blocks the
    // managed MEK handoff.
    try {
      await getOrCreateUserSealKey(actor.$id);
    } catch {}

    const resolved = await provisionManagedVaultForUser(actor.$id, {
      replaceBroken: params?.replaceBroken === true,
    });
    if (!resolved) return { active: false, reason: 'masterpass_required' };

    const rawUserMekBase64 = resolved.mek.toString('base64');
    resolved.mek.fill(0);
    return {
      active: true,
      rawUserMekBase64,
      source: resolved.source,
      provisioned: resolved.created,
    };
  } catch (err: any) {
    console.error('Failed to provision managed vault:', err);
    return { active: false };
  }
}

export async function resolveConvenienceMekAction(params?: { jwt?: string }): Promise<{
  active: boolean;
  rawUserMekBase64?: string;
  expiresAt?: string | null;
  source?: 'managed' | 'legacy';
}> {
  try {
    const actor = await getActor(params?.jwt);
    if (!actor?.$id) return { active: false };

    const resolved = await resolveManagedMek(actor.$id);
    if (!resolved) return { active: false };

    return {
      active: true,
      rawUserMekBase64: resolved.mek.toString('base64'),
      expiresAt: null,
      source: resolved.source,
    };
  } catch (err: any) {
    console.error('Failed to resolve convenience MEK:', err);
    return { active: false };
  }
}
