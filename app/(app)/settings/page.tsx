'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { 
    ArrowLeft, 
    Fingerprint,
    Trash2,
    ChevronRight,
    Bot,
    Lightbulb,
    ShieldCheck as SecurityIcon,
    Settings2 as RootAccountIcon,
    ShieldAlert as AdminIcon,
    Code2 as DevelopersIcon,
    FolderKanban as WorkspaceIcon,
    CreditCard as BillingIcon,
    Users,
    Activity,
    Copy,
    Check,
    Download,
    AlertTriangle,
    ArrowUpDown,
    LogOut,
    Crown,
    User,
    Sliders,
} from 'lucide-react';
import { WorkspaceTab } from '@/components/settings/WorkspaceTab';
import { AgentsSettingsTab } from '@/components/settings/AgentsSettingsTab';
import { TeamsTab } from '@/components/settings/TeamsTab';
import { AuditLogsTab } from '@/components/settings/AuditLogsTab';
import { SecurityTab } from '@/components/settings/SecurityTab';
import { PrivacyTab } from '@/components/settings/PrivacyTab';
import { DevelopersTab } from '@/components/settings/DevelopersTab';
import { useOpenEcosystemPorter } from '@/components/porter/useOpenEcosystemPorter';
import DataTransferDrawer from '@/components/transfer/DataTransferDrawer';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { getPublicProductName } from '@/lib/config/product-client';
import { useAuth } from '@/lib/auth';
import { KeychainService } from '@/lib/data';
import { useSudo } from '@/context/SudoContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { EditProfileModal } from '@/components/profile/EditProfileModal';
import { UsersService } from '@/lib/services/users';
import { toast } from 'react-hot-toast';
import { TelegramDrawer } from '@/components/overlays/TelegramDrawer';
import { checkTelegramConnection } from '@/lib/actions/telegram';
import { readSnapshot, writeSnapshot } from '@/lib/local-first/snapshot';

const TELEGRAM_STATUS_SNAPSHOT = 'telegram:connected';
const TELEGRAM_STATUS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
import { MultiSectionContainer } from '@/context/SectionContext';
import { useAppwriteVault } from '@/context/appwrite-context';
import { getUserProfilePicId, getEffectiveUsername } from '@/lib/utils';
import { getComputeBalanceAction } from '@/lib/actions/ai';
import { getCachedProfilePreview } from '@/lib/profile-preview';
import { getUserProfilePicId as getSdkUserProfilePicId } from '@/lib/user-utils';
import { useSubscription } from '@/context/subscription/SubscriptionContext';

// Consolidated settings subpage imports
import ConnectedIdentities from '@/components/ConnectedIdentities';
import PreferencesManager from '@/components/PreferencesManager';
import { TwoFactorPanel } from '@/components/overlays/TwoFactorDrawer';
import { BillingDrawer, BillingContent } from '@/components/overlays/BillingDrawer';
import AdminDashboardPage from '@/components/admin/AdminDashboard';
import UsersManagement from '@/components/admin/UsersManagement';
import EmailOrchestrator from '@/components/admin/EmailOrchestrator';
import AdminCouponsPage from '@/components/admin/AdminCoupons';
import SealKeyManager from '@/components/admin/SealKeyManager';
import AuditLogPanel from '@/components/admin/AuditLogPanel';
import { PasskeySetup } from '@/components/overlays/PasskeySetup';
import { useOverlay } from '@/components/ui/OverlayContext';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { useSidebar } from '@/components/ui/SidebarContext';
import { useNativeSidebarOptional } from '@/context/RightRailContext';
import { DeleteAccountFlow } from '@/components/settings/DeleteAccountFlow';
import { AccountSwitcher } from '@/components/auth/AccountSwitcher';

// Inline Custom Telegram Icon SVG for lucide alignment
function TelegramIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.11.02-1.93 1.23-5.46 3.62-.51.35-.98.53-1.39.51-.46-.01-1.35-.26-2.01-.48-.81-.27-1.46-.42-1.4-.88.03-.24.37-.49 1.02-.75 3.98-1.73 6.64-2.88 7.98-3.45 3.79-1.63 4.58-1.91 5.09-1.92.11 0 .36.03.52.16.14.12.18.28.2.43-.02.07-.02.16-.02.25z"/>
    </svg>
  );
}

// Reuseable custom Switch

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center bg-[#0A0908]">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#6366F1]" />
        </div>
      }
    >
      <SettingsPageInner />
    </Suspense>
  );
}

function SettingsPageInner() {
    const { user, refreshUser, getJWT, logout } = useAuth();
    const { currentTier } = useSubscription();
    const {} = useAppwriteVault();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { requestSudo} = useSudo();
    const { open: openDrawer } = useUnifiedDrawer();
    const { openOverlay, closeOverlay } = useOverlay();
    const { openSidebar, closeSidebar } = useDynamicSidebar();
    const { isRightRailPushing } = useSidebar();
    const _nativeSidebar = useNativeSidebarOptional();

    // Tab state (9 core domains + admin)
    const [activeTab, setActiveTab] = useState<'general' | 'security' | 'identities' | 'workspace' | 'teams' | 'audit' | 'agents' | 'developers' | 'billing' | 'admin'>('general');
    const [billingDrawerOpen, setBillingDrawerOpen] = useState(false);
    const [mfaFactors, setMfaFactors] = useState<any>(null);
    const [accountMfaEnabled, setAccountMfaEnabled] = useState(false);
    const [isAdmin, setIsAdmin] = useState(false);
    const [adminSubTab, setAdminSubTab] = useState<'dashboard' | 'users' | 'email' | 'coupons' | 'seal' | 'audit'>('dashboard');

    useEffect(() => {
        const section = (searchParams.get('section') || '').toLowerCase();
        const tab = (searchParams.get('tab') || '').toLowerCase();
        const allowed = new Set(['general', 'security', 'identities', 'workspace', 'teams', 'audit', 'agents', 'developers', 'billing', 'admin']);
        if (section.startsWith('admin') || tab === 'admin') {
            setActiveTab('admin');
            if (section.includes('user')) setAdminSubTab('users');
            else if (section.includes('email')) setAdminSubTab('email');
            else if (section.includes('coupon')) setAdminSubTab('coupons');
            else if (section.includes('seal')) setAdminSubTab('seal');
            else if (section.includes('audit')) setAdminSubTab('audit');
            else setAdminSubTab('dashboard');
            return;
        }
        if (section === 'profile' || tab === 'profile') {
            setIsEditModalOpen(true);
            setActiveTab('general');
            return;
        }
        if (tab === 'assistants' || tab === 'agent') {
            setActiveTab('agents');
            return;
        }
        // Legacy tab mappings: privacy -> security, preferences & account -> general, drop activity & sessions
        if (tab === 'privacy') {
            setActiveTab('security');
            return;
        }
        if (tab === 'preferences' || tab === 'account' || tab === 'sessions' || tab === 'activity') {
            setActiveTab('general');
            return;
        }
        const drawer = (searchParams.get('drawer') || '').toLowerCase();
        if (drawer === 'telegram' || tab === 'telegram' || searchParams.get('telegram') === 'true') {
            setActiveTab('general');
            if (user?.$id) {
                setTgDrawerOpen(true);
            } else {
                openDrawer('login');
            }
            return;
        }
        if (tab === 'sync' || section === 'sync' || tab === 'selfhosted' || section === 'selfhosted') {
            setActiveTab('developers');
            if (typeof window !== 'undefined') {
                setTimeout(() => {
                    document.getElementById('cloud-sync')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 300);
            }
            return;
        }
        if (tab && allowed.has(tab)) {
            setActiveTab(tab as typeof activeTab);
        }
        if (typeof window !== 'undefined' && window.location.hash === '#mfa') {
            setActiveTab('security');
        }
    }, [searchParams, user?.$id, openDrawer]);

    const refreshMfaFactors = useCallback(async () => {
        if (!user?.$id) return;
        try {
            const { listCurrentMfaFactors } = await import('@/lib/mfa');
            const factors = await listCurrentMfaFactors();
            setMfaFactors(factors);
            setAccountMfaEnabled(Boolean(factors?.mfaEnabled));
        } catch (err) {
            console.warn('Failed to load MFA factors:', err);
        }
    }, [user?.$id]);

    useEffect(() => {
        if (user?.$id) {
            void refreshMfaFactors();
        }
    }, [user?.$id, refreshMfaFactors]);

    const openTwoFactorSurface = useCallback(async () => {
        if (!user?.$id) return;

        const close = () => {
            if (typeof window !== 'undefined' && window.innerWidth >= 768) closeSidebar();
            else closeOverlay();
        };
        const panel = (
            <TwoFactorPanel
                userId={user.$id}
                loginMethod="password"
                hasPasskeys={passkeyEntries.length > 0}
                onAddPasskey={() => setPasskeySetupOpen(true)}
                onClose={close}
                onChanged={() => {
                    void refreshMfaFactors();
                }}
            />
        );
        if (typeof window !== 'undefined' && window.innerWidth >= 768) {
            openSidebar(panel, '2fa-setup', { hideHeader: true });
        } else {
            openOverlay(panel);
        }
    }, [user?.$id, openSidebar, closeSidebar, openOverlay, closeOverlay, refreshMfaFactors]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (window.location.hash !== '#mfa') return;
        if (!user?.$id) return;
        openTwoFactorSurface();
        // Open once when user is ready for deep-link; avoid re-opening on callback identity churn.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.$id]);

    // Delete/export state
    const [_confirmExportOpen, _setConfirmExportOpen] = useState(false);
    const [_confirmDeleteOpen, _setConfirmDeleteOpen] = useState(false);
    const [isUnlocked, setIsUnlocked] = useState(ecosystemSecurity.status.isUnlocked);
    const [isArgon, setIsArgon] = useState(ecosystemSecurity.status.isArgon);
    const [_hasMasterpass, setHasMasterpass] = useState<boolean | null>(null);
    const [_isAuthPassConfigured, setIsAuthPassConfigured] = useState<boolean>(false);
    const [_masterpassChangedAt, setMasterpassChangedAt] = useState<string | null>(null);

    // Telegram state
    const [tgDrawerOpen, setTgDrawerOpen] = useState(false);
    const [telegramConnected, setTelegramConnected] = useState(false);
  
    // Passkey state
    const [passkeySetupOpen, setPasskeySetupOpen] = useState(false);
    const [passkeyEntries, setPasskeyEntries] = useState<any[]>([]);
    const [loadingPasskeys, setLoadingPasskeys] = useState(true);

    // Switches preferences state
    const [_pushEnabled, _setPushEnabled] = useState(true);
    const [_statusEnabled, _setStatusEnabled] = useState(true);
    const [_isLocalhost, setIsLocalhost] = useState(false);
    const [_demoModeEnabled, setDemoModeEnabled] = useState(false);
    const [computeBalance, setComputeBalance] = useState<{ balance: number; maxBalance: number; tier: string; percent: number } | null>(null);
    const [_profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(null);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [profile, setProfile] = useState<any>(null);
    const openPorter = useOpenEcosystemPorter({ surface: 'settings' });

    const effUsername = getEffectiveUsername(user);

    const fetchProfile = useCallback(async () => {
        if (!effUsername) return;
        try {
            const data = await UsersService.getProfile(effUsername);
            if (data) setProfile(data);
        } catch (e) {
            console.error("Failed to load profile", e);
        }
    }, [effUsername]);

    useEffect(() => {
        fetchProfile();
    }, [fetchProfile]);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            setIsLocalhost(window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
        }
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const hash = window.location.hash;
        if (!hash) return;
        const scrollToHash = () => {
            const el = document.querySelector(hash);
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        const timer = setTimeout(scrollToHash, 300);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        let active = true;
        async function checkTg() {
            // Hydrate instantly from the last known snapshot, then revalidate.
            const cached = readSnapshot<{ isVerified?: boolean }>(
                TELEGRAM_STATUS_SNAPSHOT,
                TELEGRAM_STATUS_TTL_MS
            );
            if (active && cached && typeof cached.isVerified === 'boolean') {
                setTelegramConnected(cached.isVerified);
            }
            // Offline: keep the cached snapshot, never block on the network.
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            try {
                const res = await checkTelegramConnection();
                if (active && res.success) {
                    const verified = Boolean(res.isVerified);
                    setTelegramConnected(verified);
                    writeSnapshot(TELEGRAM_STATUS_SNAPSHOT, { isVerified: verified });
                }
            } catch (err) {
                console.warn('Failed to check Telegram connection:', err);
            }
        }
        checkTg();
        return () => { active = false; };
    }, []);

    const profilePicId = getUserProfilePicId(user) || getSdkUserProfilePicId(user);

    useEffect(() => {
        let mounted = true;
        const fetchAvatar = async () => {
            if (!profilePicId) {
                if (mounted) setProfileAvatarUrl(null);
                return;
            }
            try {
                const cached = getCachedProfilePreview(profilePicId);
                if (cached) {
                    if (mounted) setProfileAvatarUrl(cached ?? null);
                    return;
                }
                const { fetchProfilePreview } = await import('@/lib/profile-preview');
                const url = await fetchProfilePreview(profilePicId, 80, 80);
                if (mounted) setProfileAvatarUrl(url);
            } catch (_e) {
                if (mounted) setProfileAvatarUrl(null);
            }
        };
        fetchAvatar();
        return () => { mounted = false; };
    }, [profilePicId]);

    const isContributor = currentTier === 'CONTRIBUTOR';
    const isPro = currentTier === 'PRO' || currentTier === 'LIFETIME' || currentTier === 'ORG' || currentTier === 'CONTRIBUTOR';

    // Initialize with optimistic default based on client-side tier
    useEffect(() => {
        if (user && !computeBalance) {
            setComputeBalance({
                balance: isPro ? 100000 : 0,
                maxBalance: isPro ? 100000 : 10000,
                tier: isPro ? 'pro' : 'free',
                percent: isPro ? 100 : 0
            });
        }
    }, [user, isPro, computeBalance]);

    useEffect(() => {
        const fetchCompute = async () => {
            const balance = await getComputeBalanceAction();
            if (balance) setComputeBalance(balance);
        };
        fetchCompute();
    }, []);

    useEffect(() => {
        if (user?.prefs) {
            setDemoModeEnabled(!!user.prefs.demo_mode);
        }
    }, [user]);

    const FEATURE_FORM_ID = process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID || '6aae3dab003a7247b90a';

    const [referralStats, setReferralStats] = useState<{
        totalReferred: number;
        referralLink: string;
    } | null>(null);
    const [copiedReferral, setCopiedReferral] = useState(false);

    useEffect(() => {
        if (user?.$id && effUsername) {
            import('@/lib/actions/referrals')
                .then(m => m.getReferralStatsAction(effUsername))
                .then(stats => setReferralStats(stats))
                .catch(() => null);
        }
    }, [user?.$id, effUsername, getJWT]);

    const handleCopyReferral = async () => {
        if (!user?.$id) return;
        const refParam = effUsername ? `u_${effUsername}` : `id_${user.$id}`;
        const baseUri = typeof window !== 'undefined' ? window.location.origin : 'https://kylrix.space';
        const link = `${baseUri}/?ref=${refParam}`;
        try {
            await navigator.clipboard.writeText(link);
            setCopiedReferral(true);
            toast.success('Referral link copied!');
            setTimeout(() => setCopiedReferral(false), 2000);
        } catch {
            toast.error('Failed to copy link');
        }
    };

    useEffect(() => {
        let active = true;
        async function checkAdmin() {
            if (!user?.$id) return;
            try {
                const { isUserAdmin } = await import('@/lib/actions/admin/check-admin');
                const result = await isUserAdmin();
                if (active) setIsAdmin(result);
            } catch (err) {
                console.error('Failed to check admin status:', err);
            }
        }
        checkAdmin();
        return () => { active = false; };
    }, [user?.$id, getJWT]);

    const loadPasskeys = useCallback(async () => {
        if (!user?.$id) return;
        try {
            const entries = await KeychainService.listKeychainEntries(user.$id);
            const pkEntries = entries.filter((e: any) => e.type === 'passkey').map((e: any) => ({
                ...e,
                params: typeof e.params === 'string' ? JSON.parse(e.params) : e.params
            }));
            
            setPasskeyEntries(pkEntries);
        } catch (e) {
            console.error("Failed to load passkeys", e);
        } finally {
            setLoadingPasskeys(false);
        }
    }, [user?.$id]);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const shouldScroll = sessionStorage.getItem('scroll_to_google_workspace');
            if (shouldScroll === 'true') {
                sessionStorage.removeItem('scroll_to_google_workspace');
                setTimeout(() => {
                    const el = document.getElementById('google-workspace-settings');
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        // Premium glowing pulse highlight effect
                        const originalBorder = el.style.borderColor;
                        el.style.boxShadow = '0 0 32px rgba(99, 102, 241, 0.35)';
                        el.style.borderColor = '#6366F1';
                        setTimeout(() => {
                            el.style.boxShadow = 'none';
                            el.style.borderColor = originalBorder || 'rgba(255, 255, 255, 0.05)';
                        }, 2800);
                    }
                }, 350);
            }
        }
    }, []);

    useEffect(() => {
        const unsubscribe = ecosystemSecurity.onStatusChange((status) => {
            if (status.isUnlocked !== isUnlocked) {
                setIsUnlocked(status.isUnlocked);
            }
            if (status.isArgon !== isArgon) {
                setIsArgon(status.isArgon);
            }
            if (status.hasMasterpass !== undefined) {
                setHasMasterpass(status.hasMasterpass);
            }
        });

        if (user?.$id) {
            loadPasskeys();
            (async () => {
                try {
                    const { SecurityEnclave } = await import('@/lib/security/enclave');
                    const probe = await SecurityEnclave.probeCapabilities(user.$id);
                    setHasMasterpass(probe.hasMasterpass || probe.hasPasskey || probe.keychain.length > 0);
                    const passwordEntry = probe.keychain.find((e: any) => e.type === 'password');
                    setIsAuthPassConfigured(Boolean(passwordEntry?.authPass || user?.prefs?.hasPass));
                    setMasterpassChangedAt(passwordEntry?.$updatedAt || passwordEntry?.$createdAt || null);
                } catch (e) {
                    console.error('Failed to check masterpass presence', e);
                    try {
                        const entries = await KeychainService.listKeychainEntries(user.$id);
                        const passwordEntry = entries.find((e: any) => e.type === 'password');
                        setHasMasterpass(!!passwordEntry || entries.some((e: any) => e.type === 'passkey'));
                        setIsAuthPassConfigured(Boolean(passwordEntry?.authPass || user?.prefs?.hasPass));
                        setMasterpassChangedAt(passwordEntry?.$updatedAt || passwordEntry?.$createdAt || null);
                    } catch {
                        setHasMasterpass(null);
                    }
                }
            })();
        }

        return unsubscribe;
    }, [isUnlocked, isArgon, user, loadPasskeys]);

    const handleRemovePasskey = (id: string) => {
        openDrawer('delete-confirm', {
            title: 'Remove Passkey?',
            description: 'Are you sure you want to remove this passkey? This cannot be undone.',
            confirmLabel: 'Remove',
            onConfirm: async () => {
                requestSudo({
                    onSuccess: async () => {
                        try {
                            await KeychainService.deleteKeychainEntry(id);
                            toast.success("Passkey removed");
                            loadPasskeys();
                        } catch (_e) {
                            toast.error("Failed to remove passkey");
                        }
                    }
                });
            }
        });
    };

    const handleBack = () => {
        const hasHistory = typeof window !== 'undefined' && window.history.length > 1;
        const referrer = typeof document !== 'undefined' ? document.referrer : '';
        const sameOriginReferrer =
            typeof window !== 'undefined' && !!referrer && referrer.startsWith(window.location.origin);

        if (hasHistory && sameOriginReferrer) {
            router.back();
            return;
        }
        router.push('/app');
    };

    const tabsList = [
        { id: 'general', label: 'General', icon: RootAccountIcon },
        { id: 'security', label: 'Security & 2FA', icon: SecurityIcon },
        { id: 'identities', label: 'Connected Apps', icon: Fingerprint },
        { id: 'workspace', label: 'Agent Workspace', icon: WorkspaceIcon },
        { id: 'teams', label: 'Teams & Collaborators', icon: Users },
        { id: 'audit', label: 'Audit Logs', icon: Activity },
        { id: 'agents', label: 'Smart Agents', icon: Bot },
        { id: 'developers', label: 'Agent Keys', icon: DevelopersIcon },
        { id: 'billing', label: 'Billing & Plans', icon: BillingIcon },
    ];
    if (isAdmin) {
        tabsList.push({ id: 'admin', label: 'Admin', icon: AdminIcon });
    }

    const openTransfer = () => {
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
        if (isDesktop) {
            openSidebar(
                <DataTransferDrawer embedded onClose={() => closeSidebar()} />,
                'data-transfer',
                { hideHeader: true },
            );
        } else {
            openOverlay(<DataTransferDrawer onClose={() => closeOverlay()} />);
        }
    };

    const triggerDeleteAccount = () => {
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
        const node = <DeleteAccountFlow onClose={isDesktop ? closeSidebar : closeOverlay} />;
        if (isDesktop) openSidebar(node, 'delete-account', { hideHeader: true });
        else openOverlay(node);
    };

    return (
        <MultiSectionContainer>
            <div className="relative w-full max-w-full mx-auto pt-4 md:pt-6 pb-12 px-3 md:px-4 z-10 select-none transition-all duration-300 overflow-x-hidden">

            {/* Back Button */}
            <button
                onClick={handleBack}
                className="mb-6 h-9 px-4 rounded-xl border-2 border-white/20 hover:border-white/40 bg-[#000000] hover:bg-[#161412] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all select-none"
            >
                <ArrowLeft size={16} />
                <span>Back</span>
            </button>

            {/* Header Title Section */}
            <header className="mb-6 flex flex-col gap-1">
                <h1 className="text-2xl md:text-3xl font-black font-clash text-white tracking-tight">
                    Settings
                </h1>
                <p className="text-xs md:text-sm text-white/50 font-medium">
                    Manage your account preferences, subscription, security, and workspaces.
                </p>
            </header>

            {/* Desktop: fluid canvas — vertical nav + content; Mobile: horizontal pills */}
            <div className={`grid grid-cols-1 gap-6 md:gap-8 items-start ${isRightRailPushing ? 'xl:grid-cols-[240px_minmax(0,1fr)]' : 'lg:grid-cols-[260px_minmax(0,1fr)]'} min-w-0 w-full`}>
                {/* Desktop vertical nav — hidden on mobile, sticky, aware of right rail */}
                <aside className={`${isRightRailPushing ? 'hidden xl:block' : 'hidden lg:block'} sticky top-[96px] self-start z-10 min-w-0 w-full`}>
                    <div className="flex flex-col gap-3 p-3 bg-[#161412] border-2 border-white/15 rounded-2xl shadow-2xl">
                        <div className="px-2 pt-1 pb-0.5 border-b border-white/10 flex items-center justify-between">
                            <span className="text-[10px] font-mono font-bold text-white/40 uppercase tracking-widest">
                                Navigation
                            </span>
                            <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-[#6366F1]/10 text-[#818CF8] font-bold border border-[#6366F1]/20">
                                OpenBricks 4
                            </span>
                        </div>
                        <nav className="flex flex-col gap-1.5">
                            {tabsList.map((t) => {
                                const Icon = t.icon;
                                const isActive = activeTab === t.id;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setActiveTab(t.id as any)}
                                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left w-full cursor-pointer ${
                                            isActive
                                                ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_16px_rgba(99,102,241,0.4)] font-extrabold'
                                                : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/15'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Icon size={16} className={isActive ? 'text-white shrink-0' : 'text-white/60 shrink-0'} />
                                            <span className="truncate">{t.label}</span>
                                        </div>
                                        {isActive && (
                                            <ChevronRight size={14} className="text-white shrink-0" />
                                        )}
                                    </button>
                                );
                            })}
                        </nav>
                    </div>
                </aside>

                {/* Mobile horizontal tabs — visible below aside breakpoint */}
                <div className={`${isRightRailPushing ? 'xl:hidden' : 'lg:hidden'} col-span-1 -mx-3 md:-mx-4 px-3 md:px-4 flex gap-2 overflow-x-auto pb-3 border-b-2 border-white/15 scrollbar-none select-none snap-x snap-mandatory min-w-0 w-full`}>
                    {tabsList.map((t) => {
                        const Icon = t.icon;
                        const isActive = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setActiveTab(t.id as any)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex-shrink-0 cursor-pointer snap-start ${
                                    isActive 
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]' 
                                        : 'bg-[#161412] hover:bg-[#201d1a] text-white/70 border-2 border-white/15 hover:border-white/30'
                                }`}
                            >
                                <Icon size={14} />
                                <span>{t.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Content — fluid, right-rail aware */}
                <div className="w-full relative min-h-[400px] min-w-0 overflow-x-hidden col-span-1">
                {activeTab === 'teams' && (
                    <TeamsTab />
                )}

                {activeTab === 'audit' && (
                    <AuditLogsTab />
                )}

                {activeTab === 'agents' && (
                    <AgentsSettingsTab />
                )}

                {activeTab === 'workspace' && (
                    <WorkspaceTab />
                )}

                {activeTab === 'general' && (
                    <div className="space-y-10 pb-24 w-full max-w-[1440px]">
                        {/* Profile & Identity Banner */}
                        <div className="p-6 md:p-7 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                            <div className="flex items-center gap-4 min-w-0 flex-1">
                                <div className="w-16 h-16 rounded-2xl bg-[#161412] border-2 border-white/20 text-white/40 flex items-center justify-center shrink-0 font-clash text-2xl font-black">
                                    {profile?.displayName?.charAt(0)?.toUpperCase() || effUsername?.charAt(0)?.toUpperCase() || user?.name?.charAt(0)?.toUpperCase() || <User size={28} className="text-white/60" />}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h3 className="text-lg font-black text-white font-clash m-0 truncate">
                                            {profile?.displayName || user?.name || effUsername || 'User Profile'}
                                        </h3>
                                        {effUsername && (
                                            <span className="text-xs font-mono text-[#818CF8] bg-[#6366F1]/15 px-2 py-0.5 rounded-md border border-[#6366F1]/30">
                                                @{effUsername}
                                            </span>
                                        )}
                                        {isContributor && (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-black uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                                <Crown size={10} className="text-emerald-400" />
                                                Contributor
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-white/50 font-medium mt-1 m-0 truncate">
                                        {profile?.bio || user?.email || 'Manage your public persona, avatar, and bio'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsEditModalOpen(true)}
                                className="w-full sm:w-auto h-11 px-5 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border-2 border-[#6366F1] shadow-lg shadow-[#6366F1]/20 shrink-0"
                            >
                                <User size={14} />
                                <span>Edit Profile</span>
                            </button>
                        </div>

                        {/* Top Columns: Growth & Integrations */}
                        <div className={`grid gap-8 items-start ${isRightRailPushing ? 'grid-cols-1 xl:grid-cols-[1.1fr_1fr]' : 'grid-cols-1 md:grid-cols-[1.1fr_1fr]'}`}>
                            {/* Left Column: Referral & Feedback */}
                            <div className="flex flex-col gap-8">
                                {/* Referral Program */}
                                <div className="p-5 md:p-6 bg-[#000000] border-2 border-white/20 rounded-[22px] shadow-2xl flex flex-col gap-4 max-w-full overflow-hidden">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div className="w-10 h-10 rounded-xl bg-[#6366F1]/10 border-2 border-[#6366F1]/30 text-[#818CF8] flex items-center justify-center shrink-0">
                                                <Users size={18} />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                     <h4 className="text-white font-bold text-sm md:text-base font-clash m-0 truncate">
                                                         Referral & Growth
                                                     </h4>
                                                 </div>
                                                 <p className="text-white/60 text-xs font-medium mt-0.5 m-0 line-clamp-2 sm:line-clamp-none">
                                                     Invite others to {getPublicProductName()} and grow your trusted network.
                                                 </p>
                                             </div>
                                        </div>

                                        {/* Inset Metric Badges */}
                                        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                                            <div className="bg-[#161412] border-2 border-white/20 rounded-xl px-3 py-1.5 flex flex-col items-center justify-center min-w-[70px]">
                                                <span className="text-[9px] font-bold text-white/50 uppercase tracking-widest font-mono">Referred</span>
                                                <span className="text-white font-black text-xs font-mono">{referralStats?.totalReferred ?? 0}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Shareable Link Box */}
                                    <div className="flex items-center gap-2 bg-[#161412] p-1.5 pl-3 rounded-xl border-2 border-white/20 max-w-full min-w-0">
                                        <input 
                                            type="text"
                                            readOnly
                                            value={typeof window !== 'undefined' ? `${window.location.origin}/?ref=${getEffectiveUsername(user) ? `u_${getEffectiveUsername(user)}` : `id_${user?.$id || ''}`}` : ''}
                                            className="flex-1 bg-transparent text-xs font-mono text-[#818CF8] border-none outline-none truncate min-w-0 select-all"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleCopyReferral}
                                            className="h-8 px-3.5 rounded-lg bg-[#6366F1] hover:bg-[#5254E8] text-white font-bold text-xs flex items-center gap-1.5 transition-all select-none shrink-0 cursor-pointer shadow-md"
                                        >
                                            {copiedReferral ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
                                            <span>{copiedReferral ? 'Copied' : 'Copy Link'}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Feature Requests Section */}
                                <div>
                                    <h3 className="text-white font-black text-lg tracking-tight leading-tight flex items-center gap-2 mb-3 font-mono">
                                        <Lightbulb size={20} className="text-[#6366F1]" />
                                        <span>Feedback & Intelligence</span>
                                    </h3>
                                    <div className="p-6 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl hover:border-white/40 transition-all duration-300">
                                        <div className="flex items-center justify-between gap-4 flex-wrap">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h4 className="text-white font-extrabold text-sm truncate m-0">
                                                        Feature Request & Bug Report
                                                    </h4>
                                                    {isContributor && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-black uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                                            <Crown size={10} className="text-emerald-400" />
                                                            High Priority
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-white/60 text-xs font-semibold font-sans mt-0.5 leading-relaxed">
                                                    Help us improve the {getPublicProductName()} ecosystem by reporting issues or suggesting new features.
                                                    {isContributor && (
                                                        <span className="block mt-1 text-emerald-400 font-bold">
                                                            ★ Contributor Perk: Requests from your account are tagged as high priority and evaluated directly for TODO.md & ROADMAP.md.
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => openDrawer('form', { formId: FEATURE_FORM_ID })}
                                                className="h-10 px-5 rounded-xl bg-[#6366F1] hover:bg-[#5458E8] text-white font-extrabold text-xs flex items-center justify-center transition-all w-full md:w-auto cursor-pointer border-2 border-[#6366F1]"
                                            >
                                                Open Portal
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Right Column */}
                            <div className="flex flex-col gap-8">
                                {/* Trash Management Card */}
                                <button
                                    type="button"
                                    onClick={() => openDrawer('trash')}
                                    className="w-full text-left p-6 bg-[#000000] border-2 border-white/20 hover:border-white/40 rounded-[28px] shadow-2xl flex items-center justify-between gap-4 transition-all duration-300 group cursor-pointer"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-11 h-11 rounded-xl bg-[#EF4444]/10 text-[#EF4444] border-2 border-[#EF4444]/30 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                                            <Trash2 size={22} />
                                        </div>
                                        <div className="min-w-0">
                                            <h4 className="text-white font-black text-base leading-tight font-mono">
                                                Trash bin
                                            </h4>
                                            <p className="text-white/60 text-xs font-semibold mt-0.5 leading-relaxed">
                                                Review and manage recently soft-deleted ideas, credentials, tags, forms, events, and tasks.
                                            </p>
                                        </div>
                                    </div>
                                    <ChevronRight size={20} className="text-white/40 group-hover:text-white transition-colors" />
                                </button>

                                {/* Telegram panel */}
                                <div className="p-6 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl flex flex-col gap-5">
                                    <div className="flex items-center justify-between border-b-2 border-white/10 pb-3">
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-9 h-9 rounded-xl bg-[#0088cc]/10 text-[#0088cc] border border-[#0088cc]/30 flex items-center justify-center">
                                                <TelegramIcon />
                                            </div>
                                            <div>
                                                <h4 className="font-extrabold text-sm text-white">Telegram Notifications</h4>
                                                <p className="text-[10px] text-white/50 font-bold">Push notifications outlet</p>
                                            </div>
                                        </div>
                                        <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                                            telegramConnected 
                                                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                                                : 'bg-white/5 border-white/10 text-white/40'
                                        }`}>
                                            {telegramConnected ? 'active' : 'off'}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setTgDrawerOpen(true)}
                                        className="py-3 px-5 rounded-xl border-2 border-white/20 text-white hover:text-white font-extrabold text-xs hover:border-white/40 transition-all text-center w-full bg-transparent cursor-pointer"
                                    >
                                        {telegramConnected ? 'Manage Link' : 'Link Telegram Bot'}
                                    </button>
                                </div>

                                {/* Primary Account Email Card */}
                                <div className="p-6 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl flex flex-col gap-3">
                                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                        <div>
                                            <span className="text-[10px] text-white/50 font-bold font-mono uppercase tracking-wider block mb-1">
                                                Primary Mail Relay
                                            </span>
                                            <span className="text-sm md:text-base text-white font-extrabold font-mono tracking-tight break-all">
                                                {user?.email || 'No email attached'}
                                            </span>
                                        </div>
                                        {user?.email && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    navigator.clipboard.writeText(String(user.email));
                                                    toast.success('Email copied');
                                                }}
                                                className="py-2 px-4 rounded-xl border-2 border-white/20 text-white font-bold text-xs hover:border-[#6366F1] hover:bg-[#6366F1]/10 transition-all cursor-pointer flex-shrink-0"
                                            >
                                                Copy Email
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Merged Preferences Section */}
                        <div className="space-y-4 pt-4 border-t-2 border-white/10">
                            <div className="flex items-center gap-2">
                                <Sliders size={18} className="text-[#6366F1]" />
                                <h3 className="text-lg font-black font-clash text-white tracking-tight">
                                    System Preferences
                                </h3>
                            </div>
                            <div className="bg-[#000000] border-2 border-white/20 rounded-[28px] p-6 md:p-8 shadow-2xl">
                                <PreferencesManager />
                            </div>
                        </div>

                        {/* Merged Account Management & Danger Zone */}
                        <div id="root-mgmt" className="space-y-6 pt-4 border-t-2 border-white/10 select-none">
                            <div>
                                <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-white/40 m-0">
                                    Sovereignty & Lifecycle
                                </p>
                                <h3 className="text-lg font-black font-clash text-white tracking-tight capitalize mt-0.5">
                                    Account Management
                                </h3>
                            </div>

                            {/* Accounts on this Device */}
                            <div className="p-6 md:p-7 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl space-y-4">
                                <div className="flex items-center gap-4">
                                    <div className="w-11 h-11 rounded-2xl bg-[#6366F1]/10 text-[#6366F1] flex items-center justify-center shrink-0 border-2 border-[#6366F1]/30">
                                        <Users size={20} />
                                    </div>
                                    <div className="min-w-0">
                                        <h4 className="text-base font-black text-white font-clash m-0">
                                            Accounts on this Device
                                        </h4>
                                        <p className="text-xs text-white/50 leading-relaxed font-medium mt-0.5 m-0">
                                            Switch between signed-in profiles, add another account, or remove one from this device.
                                        </p>
                                    </div>
                                </div>
                                <AccountSwitcher />
                            </div>

                            {/* Sign Out Card */}
                            <div className="p-6 md:p-7 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                                <div className="flex items-center gap-4">
                                    <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center shrink-0 border-2 border-rose-500/30">
                                        <LogOut size={20} />
                                    </div>
                                    <div className="min-w-0">
                                        <h4 className="text-base font-black text-white font-clash m-0">
                                            Sign Out
                                        </h4>
                                        <p className="text-xs text-white/50 leading-relaxed font-medium mt-0.5 m-0">
                                            End your active session on this device cleanly.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => void logout()}
                                    className="w-full sm:w-auto h-11 px-6 rounded-xl bg-[#161412] hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border-2 border-rose-500/40 shrink-0"
                                >
                                    <LogOut size={14} />
                                    <span>Sign Out</span>
                                </button>
                            </div>

                            {/* Export & Data Sovereignty Card */}
                            <div className="p-6 md:p-7 bg-[#000000] border-2 border-white/20 rounded-[28px] shadow-2xl space-y-5">
                                <div className="flex items-start gap-4">
                                    <div className="w-11 h-11 rounded-2xl bg-[#6366F1]/10 text-[#6366F1] flex items-center justify-center shrink-0 border-2 border-[#6366F1]/30">
                                        <Download size={20} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <h4 className="text-base font-black text-white font-clash m-0">
                                                Export or Import Your Data
                                            </h4>
                                            <span className="px-2 py-0.5 rounded bg-white/5 border-2 border-white/15 text-[9px] font-mono text-white/60 font-bold uppercase">
                                                JSON · MD · ZIP
                                            </span>
                                        </div>
                                        <p className="text-xs text-white/50 leading-relaxed font-medium mt-1 m-0">
                                            Choose exactly what leaves your account — ideas, goals, forms, events, secrets, and codes. Import your own markdown, ZIP archives, or a previous {getPublicProductName()} export at any time. Secrets stay protected under your local master key.
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-2xl bg-[#161412] border-2 border-white/15">
                                    <div className="p-2.5 rounded-xl bg-[#000000] border-2 border-white/10">
                                        <span className="text-[9px] font-mono uppercase tracking-wider text-white/40 font-bold block">
                                            Portability
                                        </span>
                                        <span className="text-xs font-mono text-white font-bold block mt-0.5">
                                            100% Sovereign
                                        </span>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-[#000000] border-2 border-white/10">
                                        <span className="text-[9px] font-mono uppercase tracking-wider text-white/40 font-bold block">
                                            Encryption
                                        </span>
                                        <span className="text-xs font-mono text-emerald-400 font-bold block mt-0.5">
                                            Client Sealed
                                        </span>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-[#000000] border-2 border-white/10">
                                        <span className="text-[9px] font-mono uppercase tracking-wider text-white/40 font-bold block">
                                            Format
                                        </span>
                                        <span className="text-xs font-mono text-white font-bold block mt-0.5">
                                            Formatted JSON
                                        </span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={openTransfer}
                                    className="w-full sm:w-auto h-11 px-6 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-[#6366F1]/10 border-2 border-[#6366F1]"
                                >
                                    <ArrowUpDown size={14} />
                                    <span>Export or Import Data</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={openPorter}
                                    className="w-full sm:w-auto h-11 px-6 rounded-xl bg-[#000000] hover:bg-[#161412] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border-2 border-white/20"
                                >
                                    <ArrowUpDown size={14} />
                                    <span>Transfer Secrets &amp; Codes</span>
                                </button>
                            </div>

                            {/* Irreversible Account Purge (Danger Zone) */}
                            <div className="p-6 md:p-7 bg-[#000000] border-2 border-rose-500/40 rounded-[28px] shadow-2xl space-y-5">
                                <div className="flex items-start gap-4">
                                    <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center shrink-0 border-2 border-rose-500/40">
                                        <AlertTriangle size={20} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <h4 className="text-base font-black text-rose-400 font-clash m-0">
                                                Permanent Master Purge
                                            </h4>
                                            <span className="px-2 py-0.5 rounded bg-rose-500/10 border-2 border-rose-500/30 text-[9px] font-mono text-rose-300 font-bold uppercase">
                                                No Undo
                                            </span>
                                        </div>
                                        <p className="text-xs text-white/50 leading-relaxed font-medium mt-1 m-0">
                                            Instantly destroy all account records, vault credentials, private ideas, workspaces, and identity bindings. There is no grace period, no recycle bin, and no recovery possible.
                                        </p>
                                    </div>
                                </div>

                                <div className="p-4 rounded-2xl bg-[#161412] border-2 border-rose-500/20 space-y-2">
                                    <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-rose-400/80 m-0">
                                        Purge Scope Breakdown
                                    </p>
                                    <ul className="text-xs text-white/70 space-y-1.5 list-disc pl-4 m-0 font-medium leading-relaxed">
                                        <li>All vault secrets, TOTP keys, keychain identities, and encrypted rows</li>
                                        <li>All workspaces, ideas, goals, tasks, forms, feeds, and thread discussions</li>
                                        <li>Instant termination of active sessions across all devices</li>
                                    </ul>
                                </div>

                                <button
                                    type="button"
                                    onClick={triggerDeleteAccount}
                                    className="w-full sm:w-auto h-11 px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-rose-600/20 border-2 border-rose-500"
                                >
                                    <Trash2 size={14} />
                                    <span>Initiate Account Purge</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'billing' && (
                    <div className="pb-24 w-full max-w-[1440px]">
                        <BillingContent />
                    </div>
                )}

                {activeTab === 'security' && (
                    <div className="space-y-8 pb-24 w-full max-w-[1440px]">
                        <SecurityTab
                            isUnlocked={isUnlocked}
                            hasMasterpass={_hasMasterpass}
                            isArgon={isArgon}
                            isAuthPassConfigured={_isAuthPassConfigured}
                            masterpassChangedAt={_masterpassChangedAt}
                            onLockVault={() => {
                                ecosystemSecurity.lock();
                                setIsUnlocked(false);
                                toast.success('Vault locked successfully');
                            }}
                            onUnlockVault={() => {
                                requestSudo({
                                    intent: 'unlock',
                                    forcePrompt: true,
                                    onSuccess: () => {
                                        setIsUnlocked(true);
                                        toast.success('Vault unlocked successfully');
                                    }
                                });
                            }}
                            onSetupVault={() => {
                                requestSudo({
                                    intent: 'initialize',
                                    forcePrompt: true,
                                    onSuccess: () => {
                                        // Refresh masterpass state
                                        if (user?.$id) {
                                            KeychainService.listKeychainEntries(user.$id).then(entries => {
                                                const pe = entries.find((e: any) => e.type === 'password');
                                                setHasMasterpass(!!pe);
                                                setIsAuthPassConfigured(Boolean(pe?.authPass || user?.prefs?.hasPass));
                                                setMasterpassChangedAt(pe?.$updatedAt || pe?.$createdAt || null);
                                            }).catch(() => {});
                                        }
                                        // Prompt passkey setup after masterpass is configured
                                        setTimeout(() => {
                                            toast((t) => (
                                                <span className="flex items-center gap-2 text-sm">
                                                    Vault set up! Add a passkey as a backup unlock method?
                                                    <button
                                                        className="ml-2 px-2 py-1 rounded bg-[#6366F1] text-white text-xs font-bold"
                                                        onClick={() => { toast.dismiss(t.id); setPasskeySetupOpen(true); }}
                                                    >
                                                        Set up passkey
                                                    </button>
                                                </span>
                                            ), { duration: 8000 });
                                        }, 600);
                                    }
                                });
                            }}
                            onManageVault={() => {
                                if (isUnlocked) {
                                if (!isArgon) {
                                    requestSudo({
                                        intent: 'upgrade',
                                        forcePrompt: true,
                                        onSuccess: () => {
                                            setIsArgon(true);
                                            toast.success('Vault upgraded to T5 Argon2id');
                                        }
                                    });
                                } else {
                                    requestSudo({
                                        intent: 'change-masterpass',
                                        forcePrompt: true,
                                        onSuccess: () => {
                                            if (user?.$id) {
                                                KeychainService.listKeychainEntries(user.$id).then((entries: any[]) => {
                                                    const pe = entries.find((e: any) => e.type === 'password');
                                                    setMasterpassChangedAt(pe?.$updatedAt || pe?.$createdAt || null);
                                                }).catch(() => {});
                                            }
                                            toast.success('Master password updated');
                                        }
                                    });
                                }
                            } else {
                                requestSudo({
                                    intent: 'unlock',
                                    forcePrompt: true,
                                    onSuccess: () => {
                                        setIsUnlocked(true);
                                        toast.success('Vault unlocked');
                                    }
                                });
                            }
                        }}
                        onChangeMasterpass={() => {
                            requestSudo({
                                intent: 'change-masterpass',
                                forcePrompt: true,
                                onSuccess: () => {
                                    if (user?.$id) {
                                        KeychainService.listKeychainEntries(user.$id).then((entries: any[]) => {
                                            const pe = entries.find((e: any) => e.type === 'password');
                                            setMasterpassChangedAt(pe?.$updatedAt || pe?.$createdAt || null);
                                        }).catch(() => {});
                                    }
                                    toast.success('Master password updated');
                                }
                            });
                        }}
                        onResetVault={() => {
                            requestSudo({
                                intent: 'reset',
                                forcePrompt: true,
                                onSuccess: () => {
                                    setHasMasterpass(false);
                                    setIsUnlocked(false);
                                    toast.success('Vault reset complete');
                                }
                            });
                        }}
                        loadingPasskeys={loadingPasskeys}
                        passkeyEntries={passkeyEntries}
                        onAddPasskey={() => setPasskeySetupOpen(true)}
                        onRemovePasskey={handleRemovePasskey}
                        accountMfaEnabled={accountMfaEnabled}
                        mfaFactors={mfaFactors}
                        onManageMfa={openTwoFactorSurface}
                    />

                    {/* Folded Privacy Settings */}
                    <div className="pt-4 border-t-2 border-white/10">
                        <PrivacyTab />
                    </div>
                </div>
                )}

                {activeTab === 'developers' && <DevelopersTab />}

                {activeTab === 'identities' && (
                    <div id="oauth" className="pb-24 w-full max-w-[1440px] space-y-4">
                        <h2 className="text-xl font-black font-clash text-white tracking-tight">
                            Connected Apps
                        </h2>
                        <ConnectedIdentities />
                    </div>
                )}

                {activeTab === 'admin' && isAdmin && (
                    <div className="flex flex-col lg:flex-row gap-6 pb-24 w-full">
                        {/* Admin sub-menu */}
                        <div className="p-2 bg-[#000000] border-2 border-white/20 rounded-2xl shadow-xl flex flex-col gap-1.5 w-full lg:w-[220px] flex-shrink-0 self-start">
                            <button
                                type="button"
                                onClick={() => setAdminSubTab('dashboard')}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all text-left w-full cursor-pointer ${
                                    adminSubTab === 'dashboard'
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                                        : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/20'
                                }`}
                            >
                                System Dashboard
                            </button>
                            <button
                                type="button"
                                onClick={() => setAdminSubTab('users')}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all text-left w-full cursor-pointer ${
                                    adminSubTab === 'users'
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                                        : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/20'
                                }`}
                            >
                                User Directory
                            </button>
                            <button
                                type="button"
                                onClick={() => setAdminSubTab('email')}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all text-left w-full cursor-pointer ${
                                    adminSubTab === 'email'
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                                        : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/20'
                                }`}
                            >
                                Email Orchestrator
                            </button>
                            <button
                                type="button"
                                onClick={() => setAdminSubTab('coupons')}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all text-left w-full cursor-pointer ${
                                    adminSubTab === 'coupons'
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                                        : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/20'
                                }`}
                            >
                                Coupons Registry
                            </button>
                            <button
                                type="button"
                                onClick={() => setAdminSubTab('audit')}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all text-left w-full cursor-pointer ${
                                    adminSubTab === 'audit'
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                                        : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/20'
                                }`}
                            >
                                Audit Log
                            </button>
                            <button
                                type="button"
                                onClick={() => setAdminSubTab('seal')}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all text-left w-full cursor-pointer ${
                                    adminSubTab === 'seal'
                                        ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                                        : 'text-white/70 hover:text-white hover:bg-white/[0.06] border-2 border-transparent hover:border-white/20'
                                }`}
                            >
                                Seal Keys
                            </button>
                        </div>
                        {/* Render the selected admin subpage */}
                        <div className="flex-grow min-w-0">
                            {adminSubTab === 'dashboard' && <AdminDashboardPage />}
                            {adminSubTab === 'users' && <UsersManagement />}
                            {adminSubTab === 'email' && <EmailOrchestrator />}
                            {adminSubTab === 'coupons' && <AdminCouponsPage />}
                            {adminSubTab === 'seal' && <SealKeyManager />}
                            {adminSubTab === 'audit' && <AuditLogPanel title="Team Audit Log" />}
                        </div>
                    </div>
                )}
                </div>
            </div>

        {/* TOS & Privacy Policy Links */}
        <footer className="mt-12 pt-6 border-t border-white/5 flex items-center justify-center gap-4 text-xs font-semibold text-white/30 select-none">
            <button 
                onClick={() => router.push('/terms-of-service')}
                className="hover:text-white/60 transition-colors cursor-pointer"
            >
                Terms of Service
            </button>
            <span>•</span>
            <button 
                onClick={() => router.push('/privacy-policy')}
                className="hover:text-white/60 transition-colors cursor-pointer"
            >
                Privacy Policy
            </button>
        </footer>

        </div>

        {/* Conditionally unmounted overlays/drawers mathematically preventing click blocking */}
        {tgDrawerOpen && (
            <TelegramDrawer
                open={tgDrawerOpen}
                onClose={() => setTgDrawerOpen(false)}
                onSuccess={() => {
                    setTgDrawerOpen(false);
                    setTelegramConnected(true);
                    writeSnapshot(TELEGRAM_STATUS_SNAPSHOT, { isVerified: true });
                }}
            />
        )}
        {profile && (
            <EditProfileModal
                open={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                profile={profile}
                onUpdate={async () => {
                    await refreshUser(true);
                    await fetchProfile();
                }}
            />
        )}
        {billingDrawerOpen && (
            <BillingDrawer
                isOpen={billingDrawerOpen}
                onClose={() => setBillingDrawerOpen(false)}
            />
        )}
        {passkeySetupOpen && (
            <PasskeySetup
                open={passkeySetupOpen}
                onClose={() => setPasskeySetupOpen(false)}
                userId={user?.$id || ""}
                onSuccess={() => {
                    setPasskeySetupOpen(false);
                    loadPasskeys();
                }}
                trustUnlocked={true}
            />
        )}
    </MultiSectionContainer>
  );
}
