import { PublicResourceType, PublicUrlOptions } from './resource-types';
import { buildPublicResourceUrl } from './public-url';
import { masterPassCrypto, looksEncrypted, decryptField } from '@/lib/masterpass-crypto';
import { toggleResourcePublicGuest } from '@/lib/actions/client-ops';
import { autonomicSyncEngine } from '@/lib/services/sync-engine';

function toUrlSafeBase64(base64: string): string {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface InstantShareOptions extends PublicUrlOptions {
  dek?: string | null;
  /** Current known local flags (for UI only — never skips remote publish). */
  isPublic?: boolean;
  isGuest?: boolean;
  resourceTitle?: string;
  openLoginDrawer?: (context: { title?: string; subtitle?: string; objectKind?: string }) => void;
  openMasterpassPrompt?: () => void;
  /**
   * When true: return URL immediately and publish isPublic/isGuest in the background.
   * Callers should treat `published: false` + `pending: true` as “confirming”, not “shared”.
   */
  deferPublish?: boolean;
  /** Fired when background publish finishes (only with deferPublish). */
  onPublishSettled?: (result: InstantShareResult) => void;
}

export interface InstantShareResult {
  success: boolean;
  url: string;
  copied: boolean;
  published?: boolean;
  pending?: boolean;
  isPublic?: boolean;
  isGuest?: boolean;
  requiresAuth?: boolean;
  requiresMasterpass?: boolean;
  error?: string;
}

/** Sync URL from offline id — never waits on network. */
export function buildInstantShareUrl(
  resourceType: PublicResourceType,
  resourceId: string,
  options: Pick<InstantShareOptions, 'projectId' | 'dek'> & { keyFragment?: string } = {},
): string {
  const baseUrl = buildPublicResourceUrl(resourceType, resourceId, {
    projectId: options.projectId,
  });
  if (options.keyFragment) return `${baseUrl}${options.keyFragment}`;
  return baseUrl;
}

async function resolveDekFragment(
  dek: string | null | undefined,
  openMasterpassPrompt?: () => void,
): Promise<{ keyFragment: string; requiresMasterpass: boolean }> {
  if (!dek || typeof dek !== 'string' || !dek.trim()) {
    return { keyFragment: '', requiresMasterpass: false };
  }
  const isUnlocked = masterPassCrypto.isVaultUnlocked();
  if (!isUnlocked) {
    if (openMasterpassPrompt) openMasterpassPrompt();
    return { keyFragment: '', requiresMasterpass: true };
  }
  try {
    const dekBase64 = looksEncrypted(dek) ? await decryptField(dek) : dek;
    if (dekBase64) {
      return { keyFragment: `/${toUrlSafeBase64(dekBase64)}`, requiresMasterpass: false };
    }
  } catch (err) {
    console.warn('[InstantShare] Could not unwrap DEK with MEK:', err);
  }
  return { keyFragment: '', requiresMasterpass: false };
}

/** Public URL with DEK path segment for encrypted vault/locked shares. */
export async function buildInstantShareUrlWithDek(
  resourceType: PublicResourceType,
  resourceId: string,
  options: Pick<InstantShareOptions, 'projectId' | 'dek' | 'openMasterpassPrompt'> = {},
): Promise<{ url: string; requiresMasterpass: boolean; keyFragment: string }> {
  const { keyFragment, requiresMasterpass } = await resolveDekFragment(
    options.dek,
    options.openMasterpassPrompt,
  );
  return {
    url: buildInstantShareUrl(resourceType, resourceId, {
      projectId: options.projectId,
      keyFragment,
    }),
    requiresMasterpass,
    keyFragment,
  };
}

function sharePendingKey(resourceType: PublicResourceType, resourceId: string): string | null {
  const kind = String(resourceType);
  if (kind === 'note' || kind === 'idea') return resourceId;
  if (kind === 'goal' || kind === 'task') return `goal:${resourceId}`;
  if (kind === 'credential' || kind === 'secret') return `cred:${resourceId}`;
  if (kind === 'totp') return `totp:${resourceId}`;
  if (kind === 'form') return `form:${resourceId}`;
  if (kind === 'event') return `event:${resourceId}`;
  return null;
}

/**
 * Only flush content that is already queued. Share itself is a single toggle
 * write; stamping a fresh pending row here used to double every share into a
 * content upsert plus the share update. Returns true when a pending write
 * exists and must complete before the share flags are persisted.
 */
async function enqueueShareFlush(
  resourceType: PublicResourceType,
  resourceId: string,
): Promise<boolean> {
  if (!autonomicSyncEngine.isPending(resourceId)) return false;
  const kind = String(resourceType);
  try {
    if (kind === 'note' || kind === 'idea') {
      const { getLiveNoteForSync } = await import('@/lib/sync/pending-sync-bridge');
      const live = getLiveNoteForSync(resourceId);
      if (!live) {
        autonomicSyncEngine.markPending(resourceId, new Date().toISOString(), undefined, {
          force: true,
        });
        return true;
      }
      const stamped = {
        ...live,
        $id: resourceId,
        isPublic: true,
        isGuest: true,
        isPublished: true,
        updatedAt: new Date().toISOString(),
        $updatedAt: new Date().toISOString(),
      };
      autonomicSyncEngine.markPending(resourceId, stamped.updatedAt, stamped, { force: true });
      return true;
    }

    if (kind === 'goal' || kind === 'task') {
      const { getLiveGoalForSync } = await import('@/lib/sync/pending-sync-bridge');
      const { goalPendingKey } = await import('@/lib/sync/goal-keys');
      const live = getLiveGoalForSync(resourceId);
      autonomicSyncEngine.markPending(
        goalPendingKey(resourceId),
        new Date().toISOString(),
        live ? { ...live, isPublic: true, isGuest: true } : undefined,
        { force: true },
      );
      return true;
    }

    const pendingKey = sharePendingKey(resourceType, resourceId);
    if (!pendingKey) return false;
    autonomicSyncEngine.markPending(pendingKey, new Date().toISOString(), undefined, {
      force: true,
    });
    return true;
  } catch (enqueueErr) {
    console.warn('[InstantShare] force enqueue warning:', enqueueErr);
    return true;
  }
}

const activePublishPromises = new Map<string, Promise<InstantShareResult>>();
// ShareLockButton and the drawer can both ask to confirm the same share within
// a few milliseconds of each other; a short success memo prevents the second
// caller from issuing a redundant DB update + cache invalidation + broadcast.
const recentPublishes = new Map<string, number>();
const RECENT_PUBLISH_MS = 1_500;

/**
 * Flush row + set isPublic/isGuest. Does not build URL.
 */
export async function ensureSharePublished(
  resourceType: PublicResourceType,
  resourceId: string,
  options: Pick<InstantShareOptions, 'projectId'> = {},
): Promise<InstantShareResult> {
  const cacheKey = `${resourceType}:${resourceId}:${options.projectId || ''}`;
  const existing = activePublishPromises.get(cacheKey);
  if (existing) {
    return existing;
  }

  const publishedAt = recentPublishes.get(cacheKey);
  if (publishedAt && Date.now() - publishedAt < RECENT_PUBLISH_MS) {
    return {
      success: true,
      url: buildInstantShareUrl(resourceType, resourceId, { projectId: options.projectId }),
      copied: false,
      published: true,
      pending: false,
      isPublic: true,
      isGuest: true,
    };
  }

  const promise = (async (): Promise<InstantShareResult> => {
    const url = buildInstantShareUrl(resourceType, resourceId, { projectId: options.projectId });
    try {
      const hadPending = await enqueueShareFlush(resourceType, resourceId);
      if (hadPending) {
        // Drain the queued content first so the share toggle is the final
        // writer. runCycle() now resolves to the in-flight cycle when one is
        // already running, so this cannot start a parallel duplicate flush.
        for (let attempt = 0; attempt < 3 && autonomicSyncEngine.isPending(resourceId); attempt += 1) {
          await autonomicSyncEngine.runCycle().catch(() => {});
        }
      }

      const publishRes = await toggleResourcePublicGuest({
        resourceType,
        resourceId,
        mode: 'publish',
        projectId: options.projectId,
      });

      if (!publishRes?.success || !publishRes.isPublic || !publishRes.isGuest) {
        return {
          success: false,
          url,
          copied: false,
          published: false,
          pending: false,
          isPublic: publishRes?.isPublic === true,
          isGuest: publishRes?.isGuest === true,
          error: 'Could not confirm public sharing on the server',
        };
      }

      recentPublishes.set(cacheKey, Date.now());
      return {
        success: true,
        url,
        copied: false,
        published: true,
        pending: false,
        isPublic: true,
        isGuest: true,
      };
    } catch (syncErr) {
      const rawMessage = syncErr instanceof Error ? syncErr.message : 'Share sync failed';
      console.error('[InstantShare] Share publish error:', syncErr);
      return {
        success: false,
        url,
        copied: false,
        published: false,
        pending: false,
        error: rawMessage,
      };
    } finally {
      activePublishPromises.delete(cacheKey);
    }
  })();

  activePublishPromises.set(cacheKey, promise);
  return promise;
}

/**
 * Share link + publish.
 */
export async function executeInstantShare(
  resourceType: PublicResourceType,
  resourceId: string,
  options: InstantShareOptions = {},
): Promise<InstantShareResult> {
  const {
    dek,
    openMasterpassPrompt,
    projectId,
    deferPublish = false,
    onPublishSettled,
  } = options;

  const { keyFragment, requiresMasterpass } = await resolveDekFragment(dek, openMasterpassPrompt);
  const finalUrl = buildInstantShareUrl(resourceType, resourceId, { projectId, keyFragment });

  let copied = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(finalUrl);
      copied = true;
    }
  } catch (clipErr) {
    console.warn('[InstantShare] Clipboard copy warning:', clipErr);
  }

  if (deferPublish) {
    void ensureSharePublished(resourceType, resourceId, { projectId }).then((pub) => {
      const settled: InstantShareResult = {
        ...pub,
        // finalUrl carries the DEK fragment when the vault is unlocked; the
        // publish result URL never does.
        url: finalUrl,
        copied,
        requiresMasterpass,
      };
      try {
        onPublishSettled?.(settled);
      } catch {}
    });
    return {
      success: true,
      url: finalUrl,
      copied,
      published: false,
      pending: true,
      requiresMasterpass,
    };
  }

  const pub = await ensureSharePublished(resourceType, resourceId, { projectId });
  return {
    ...pub,
    url: finalUrl,
    copied,
    requiresMasterpass,
  };
}
