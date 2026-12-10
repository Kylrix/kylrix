import { clearAccountTransitionMarker, purgeAccountScopedState } from '@/lib/services/account-sandbox';

export async function purgeAllClientStorageOnLogout(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    await purgeAccountScopedState({
      preserveKnownAccounts: false,
      // Keep the last active id so a later sign-in to a different account is
      // detected and purged even if a late request repopulated a cache.
      preserveAccountPointers: true,
    });
    clearAccountTransitionMarker();
  } catch (err) {
    console.warn('[purgeAllClientStorageOnLogout] purge warning:', err);
  }

  try {
    window.dispatchEvent(new CustomEvent('kylrix:auth:logout'));
    window.dispatchEvent(new CustomEvent('kylrix:nexus:clear'));
  } catch {}
}
