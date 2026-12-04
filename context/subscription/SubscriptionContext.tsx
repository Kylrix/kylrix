'use client';

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useEffect,
  useCallback} from 'react';
import { getOpenSuiteEntitlement, isSelfHostedDeployment } from '@/lib/entitlements';
import type { BillingUiTier } from '@/lib/subscription/tier-resolution';
import type { SubscriptionTier, PaymentMethod, RegionConfig } from '@/lib/subscription/ppp';
import { PPP_DATA, calculateSubscriptionPrice } from '@/lib/subscription/ppp';
import { account } from '@/lib/data';
import { useAuth } from '@/context/auth/AuthContext';
import { BillingCacheService, type WalletSummary } from '@/lib/services/billing';

export type { BillingUiTier };

interface SubscriptionState {
  /** Tier after server entitlement + synced prefs gate (never from URL alone). */
  currentTier: BillingUiTier;
  detectedRegion: RegionConfig & { countryCode: string };
  paymentMethod: PaymentMethod;
  isLoading: boolean;
  prices: Record<SubscriptionTier, number>;
  exchangeRates: Record<string, number>;
  tokenBalance: { amount: string; symbol: string } | null;
  wallets: WalletSummary[];
  expiresAt: string | null;
  setPaymentMethod: (method: PaymentMethod) => void;
  setRegion: (countryCode: string) => void;
  refreshPrices: () => void;
  /** Re-query trusted entitlement (payments, ledger, staff prefs tracks). */
  refreshEntitlement: (force?: boolean) => Promise<void>;
  refreshBalances: (force?: boolean) => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionState | undefined>(undefined);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();

  const [currentTier, setCurrentTier] = useState<BillingUiTier>('FREE');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [_regionCode, setRegionCode] = useState<string>('DEFAULT');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CRYPTO');
  const [tierLoading, setTierLoading] = useState(true);
  const [_regionLoading, _setRegionLoading] = useState(true);
  const [exchangeRates, _setExchangeRates] = useState<Record<string, number>>({ USD: 1 });
  
  const [tokenBalance, setTokenBalance] = useState<{ amount: string; symbol: string } | null>(null);
  const [wallets, setWallets] = useState<WalletSummary[]>([]);
  const [balanceLoading, setBalanceLoading] = useState(false);

  const detectedRegion = useMemo(() => {
    return { ...PPP_DATA.DEFAULT, countryCode: 'US' };
  }, []);

  const isLoading = authLoading || tierLoading || balanceLoading;



  const prices = useMemo(
    () => ({
      PRO: calculateSubscriptionPrice('PRO', 'DEFAULT', paymentMethod),
      TEAMS: calculateSubscriptionPrice('TEAMS', 'DEFAULT', paymentMethod)}),
    [paymentMethod],
  );

  const refreshEntitlement = useCallback(async (force = false) => {
    if (authLoading || !user?.$id) return;

    const isContributorUser = Boolean(
      (user as any)?.isContributor ||
      user?.prefs?.isContributor ||
      user?.prefs?.tier === 'CONTRIBUTOR'
    );

    // Optimistic override: if user indicates contributor status, immediately set without waiting
    if (isContributorUser) {
      setCurrentTier('CONTRIBUTOR');
      setExpiresAt(null);
      if (typeof window !== 'undefined') {
        const localKey = `kylrix_entitlement_${user.$id}`;
        const cachedStr = localStorage.getItem(localKey);
        if (cachedStr && cachedStr.includes('"FREE"')) {
          localStorage.removeItem(localKey);
        }
      }
      setTierLoading(false);
      return;
    }

    setTierLoading(true);
    try {
      if (isSelfHostedDeployment()) {
        const open = getOpenSuiteEntitlement();
        setCurrentTier(open.uiTier);
        setExpiresAt(open.expiresAt);
        return;
      }
      if ((user as { isPulse?: boolean }).isPulse) {
        setCurrentTier('FREE');
        setExpiresAt(null);
        return;
      }

      // Clear stale local cache if it contains FREE while user hints contributor/pro
      if (typeof window !== 'undefined') {
        const localKey = `kylrix_entitlement_${user.$id}`;
        const cachedStr = localStorage.getItem(localKey);
        if (cachedStr && cachedStr.includes('"FREE"') && isContributorUser) {
          localStorage.removeItem(localKey);
        }
      }

      const ent = await BillingCacheService.getEntitlement(user.$id, force);
      const hasContributorHint = Boolean(
        (user as any)?.isContributor ||
        user?.prefs?.isContributor ||
        user?.prefs?.tier === 'CONTRIBUTOR'
      );
      if (ent.uiTier === 'FREE' && hasContributorHint) {
        setCurrentTier('CONTRIBUTOR');
        setExpiresAt(null);
      } else {
        setCurrentTier(ent.uiTier);
        setExpiresAt(ent.expiresAt);
      }
    } catch (err) {
      console.warn('[SubscriptionContext] Failed to refresh entitlement:', err);
    } finally {
      setTierLoading(false);
    }
  }, [user, authLoading]);

  const refreshBalances = useCallback(async (force = false) => {
    if (authLoading || !user?.$id) return;
    setBalanceLoading(true);
    try {
      const [bal, w] = await Promise.all([
        BillingCacheService.getBalance(user.$id, force),
        BillingCacheService.getWallets(user.$id, force)
      ]);
      setTokenBalance(bal);
      setWallets(w);
    } catch (err) {
      console.warn('[SubscriptionContext] Failed to refresh balances:', err);
    } finally {
      setBalanceLoading(false);
    }
  }, [user?.$id, authLoading]);

  const checkSubscriptionExpiry = useCallback(async (expiresAtVal: string | null, active: boolean) => {
    if (!active || !expiresAtVal || !user?.$id) return;

    const lastCheckKey = `kylrix_expiry_reminder_check_${user.$id}`;
    const lastCheck = localStorage.getItem(lastCheckKey);
    const nowMs = Date.now();

    // Cache check weekly: skip if checked within the last 7 days
    if (lastCheck && (nowMs - parseInt(lastCheck)) < 7 * 24 * 60 * 60 * 1000) {
      return;
    }

    const expiryTime = new Date(expiresAtVal).getTime();
    const twoDaysFromNow = nowMs + 2 * 24 * 60 * 60 * 1000;

    // Send expiry reminder email 2 days before actual expiry
    if (expiryTime <= twoDaysFromNow && expiryTime > nowMs) {
      try {
        const { sendSubscriptionExpiryReminderAction } = await import('@/lib/actions/billing/billing');
        const jwt = await account.createJWT().then((r: { jwt?: string }) => r?.jwt || '').catch(() => '');
        const res = await sendSubscriptionExpiryReminderAction(jwt || undefined);
        if (res?.success) {
          console.log('[SubscriptionContext] Expiry reminder email sent successfully.');
          localStorage.setItem(lastCheckKey, nowMs.toString());
        }
      } catch (err) {
        console.warn('[SubscriptionContext] Failed to send subscription expiry email:', err);
      }
    }
  }, [user?.$id]);

  const hydrateSubscriptionState = useCallback(async (force = false) => {
    if (authLoading || !user?.$id) return;
    setTierLoading(true);
    setBalanceLoading(true);
    try {
      if (isSelfHostedDeployment()) {
        const open = getOpenSuiteEntitlement();
        setCurrentTier(open.uiTier);
        setExpiresAt(open.expiresAt);
        setTokenBalance(null);
        setWallets([]);
        return;
      }
      if ((user as { isPulse?: boolean }).isPulse) {
        setCurrentTier('FREE');
        setTokenBalance(null);
        setWallets([]);
        setExpiresAt(null);
        return;
      }

      const hasContributorHint = Boolean(
        (user as any)?.isContributor ||
        user?.prefs?.isContributor ||
        user?.prefs?.tier === 'CONTRIBUTOR'
      );

      if (hasContributorHint) {
        setCurrentTier('CONTRIBUTOR');
        setExpiresAt(null);
        if (typeof window !== 'undefined') {
          const localKey = `kylrix_entitlement_${user.$id}`;
          const cachedStr = localStorage.getItem(localKey);
          if (cachedStr && cachedStr.includes('"FREE"')) {
            localStorage.removeItem(localKey);
          }
        }
      }

      // Try server hydration first for initial load or forced refresh
      if (force) {
        const serverData = await BillingCacheService.hydrateFromServer(user.$id);
        if (serverData?.billing) {
            setTokenBalance({ amount: serverData.billing.balance.amount, symbol: serverData.billing.balance.symbol });
            setWallets(serverData.billing.wallets);
            const resolvedTier = (serverData.billing.tier === 'FREE' && hasContributorHint) ? 'CONTRIBUTOR' : serverData.billing.tier;
            setCurrentTier(resolvedTier);
            setExpiresAt(serverData.billing.expiresAt);
            void checkSubscriptionExpiry(serverData.billing.expiresAt, serverData.billing.active || hasContributorHint);
            return;
        }
      }

      const [bal, w, ent] = await BillingCacheService.hydrate(user.$id, force);
      setTokenBalance(bal);
      setWallets(w);
      const resolvedTier = (ent.uiTier === 'FREE' && hasContributorHint) ? 'CONTRIBUTOR' : ent.uiTier;
      setCurrentTier(resolvedTier);
      setExpiresAt(ent.expiresAt);
      void checkSubscriptionExpiry(ent.expiresAt, ent.active || hasContributorHint);
    } catch (err) {
      console.warn('[SubscriptionContext] Failed to hydrate subscription state:', err);
    } finally {
      setTierLoading(false);
      setBalanceLoading(false);
    }
  }, [user, authLoading, checkSubscriptionExpiry]);

  useEffect(() => {
    void hydrateSubscriptionState();
  }, [hydrateSubscriptionState]);

  useEffect(() => {
    const handler = () => {
      void hydrateSubscriptionState(true); // Force refresh on ledger events
    };
    window.addEventListener('kylrix:token-event', handler);
    return () => window.removeEventListener('kylrix:token-event', handler);
  }, [hydrateSubscriptionState]);

  const value: SubscriptionState = useMemo(
    () => ({
      currentTier,
      detectedRegion,
      paymentMethod,
      isLoading,
      prices,
      exchangeRates,
      tokenBalance,
      wallets,
      expiresAt,
      setPaymentMethod,
      setRegion: setRegionCode,
      refreshPrices: () => {},
      refreshEntitlement,
      refreshBalances,
    }),
    [
      currentTier,
      detectedRegion,
      paymentMethod,
      isLoading,
      prices,
      exchangeRates,
      tokenBalance,
      wallets,
      expiresAt,
      refreshEntitlement,
      refreshBalances],
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (!context) throw new Error('useSubscription must be used within a SubscriptionProvider');
  return context;
}
