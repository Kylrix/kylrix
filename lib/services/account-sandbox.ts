'use client';

const ACTIVE_ACCOUNT_KEY = 'kylrix_active_account_id';
const TRANSITION_FROM_KEY = 'kylrix_account_transition_from';

// Device-level UI preferences that are safe to survive an account change.
const DEVICE_PREF_KEYS = new Set([
  'kylrix-theme-mode',
  'kylrix_theme_pref',
  'kylrix-docs-lang',
  'kylrix:dev_mode',
  'user-shortcuts',
]);

export type AccountPurgeOptions = {
  preserveKnownAccounts?: boolean;
  preserveAccountPointers?: boolean;
};

export function getStoredActiveAccountId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const active = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
    if (active) return active;
    const raw = localStorage.getItem('kylrix_user_snapshot');
    if (!raw) return null;
    const snapshot = JSON.parse(raw);
    return snapshot?.$id || snapshot?.id || null;
  } catch {
    return null;
  }
}

export function setStoredActiveAccountId(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, userId);
  } catch {}
}

export function getPendingAccountTransitionFrom(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(TRANSITION_FROM_KEY) || null;
  } catch {
    return null;
  }
}

/**
 * Remember the account that is active before a sign-in that may replace it.
 * The marker survives the OAuth redirect so the new document can clear the old
 * account's caches before any provider hydrates them.
 */
export function markAccountTransitionPending(fromUserId?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  const from = (fromUserId || '').trim() || getStoredActiveAccountId();
  if (!from) return null;
  try {
    localStorage.setItem(TRANSITION_FROM_KEY, from);
    return from;
  } catch {
    return null;
  }
}

export function clearAccountTransitionMarker(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(TRANSITION_FROM_KEY);
  } catch {}
}

export function clearAccountScopedClientStateSync(options: AccountPurgeOptions = {}): void {
  if (typeof window === 'undefined') return;

  const preserved = new Set(DEVICE_PREF_KEYS);
  if (options.preserveKnownAccounts !== false) preserved.add('kylrix_known_accounts');
  if (options.preserveAccountPointers !== false) {
    preserved.add(ACTIVE_ACCOUNT_KEY);
    preserved.add(TRANSITION_FROM_KEY);
  }

  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key && !preserved.has(key)) localStorage.removeItem(key);
    }
  } catch {}

  try {
    sessionStorage.clear();
  } catch {}

  try {
    const win = window as any;
    Object.keys(win).forEach((key) => {
      if (key.startsWith('__kylrix_baseline_')) delete win[key];
    });
  } catch {}
}

let purgeChain: Promise<void> = Promise.resolve();

async function runAccountPurge(options: AccountPurgeOptions): Promise<void> {
  clearAccountScopedClientStateSync(options);

  try {
    const { masterPassCrypto } = await import('@/lib/masterpass-crypto');
    masterPassCrypto.lock();
  } catch {}
  try {
    const { ecosystemSecurity } = await import('@/lib/ecosystem/security');
    ecosystemSecurity.lock();
  } catch {}
  try {
    const { clearSessionProjectsList } = await import('@/lib/projects/projects-cache');
    clearSessionProjectsList();
  } catch {}
  try {
    const { clearAllChatMemory } = await import('@/lib/chat/local-chat-cache');
    clearAllChatMemory();
  } catch {}
  try {
    const { clearInstalledFlowsMemory } = await import('@/lib/flows/installed');
    clearInstalledFlowsMemory();
  } catch {}
  try {
    const { purgeRxDB } = await import('@/lib/webrtc/RxDBManager');
    await purgeRxDB();
  } catch {}
}

/** Purge every account-scoped cache and in-memory store. Serialized so
 *  concurrent boot/auth/logout purges cannot interleave. */
export function purgeAccountScopedState(options: AccountPurgeOptions = {}): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  purgeChain = purgeChain.then(
    () => runAccountPurge(options),
    () => runAccountPurge(options),
  );
  return purgeChain;
}

let bootGuardHandled = false;

/**
 * Runs synchronously before the provider tree renders. When an account
 * transition marker exists (set before an OAuth add-account redirect), the old
 * account's localStorage/sessionStorage is gone before any child provider can
 * read it; RxDB is purged in the background.
 */
export function ensureAccountSandboxBoot(): void {
  if (typeof window === 'undefined' || bootGuardHandled) return;
  bootGuardHandled = true;
  if (!getPendingAccountTransitionFrom()) return;
  // Synchronous: this runs during the provider render, before children can
  // read any previous-account cache. The async purge handles RxDB below.
  clearAccountScopedClientStateSync();
  void purgeAccountScopedState();
}
