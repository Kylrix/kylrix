'use client';

import React, { createContext, useContext, useState, useCallback, useMemo, ReactNode, useEffect, useRef } from 'react';
import SudoModal from '@/components/overlays/SudoModal';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { usePathname } from 'next/navigation';
import type { KylrixApp } from '@/sdk/design';

import { useAuth } from '@/context/auth/AuthContext';
import { isFlowPath } from '@/lib/routing/app-paths';
import { useRightRail } from '@/context/RightRailContext';
import { useUnlockOnDemand } from '@/hooks/useUnlockOnDemand';

interface SudoOptions {
    onSuccess: () => void;
    onCancel?: () => void;
    intent?: "unlock" | "initialize" | "reset" | "upgrade" | "change-masterpass" | "confirm" | "sync-password";
    purpose?: string;
    forcePrompt?: boolean;
    /**
     * Navigation / tab / open-surface auto prompts.
     * Suppressed when unlock-on-demand is enabled (default).
     */
    auto?: boolean;
}

interface SudoContextType {
    requestSudo: (options: SudoOptions) => void;
    promptSudo: (
        intent?: "unlock" | "initialize" | "reset" | "upgrade" | "change-masterpass" | "confirm" | "sync-password",
        forcePrompt?: boolean,
        auto?: boolean
    ) => Promise<boolean>;
    isUnlocked: boolean;
    hasMasterpass: boolean | null;
    hasPasskey: boolean | null;
    /** When true (default), skip auto MasterPass prompts. */
    unlockOnDemand: boolean;
}

const SudoContext = createContext<SudoContextType | undefined>(undefined);

function useIsDesktop() {
    const [isDesktop, setIsDesktop] = useState(false);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const media = window.matchMedia('(min-width: 768px)');
        const sync = () => setIsDesktop(media.matches);
        sync();
        media.addEventListener('change', sync);
        return () => media.removeEventListener('change', sync);
    }, []);
    return isDesktop;
}

export function SudoProvider({ children }: { children: ReactNode }) {
    const { user } = useAuth();
    const pathname = usePathname();
    const isDesktop = useIsDesktop();
    const { open: openRightRail, close: closeRightRail } = useRightRail();
    const { unlockOnDemand } = useUnlockOnDemand();
    const unlockOnDemandRef = useRef(unlockOnDemand);
    unlockOnDemandRef.current = unlockOnDemand;
    const [isSudoOpen, setIsSudoOpen] = useState(false);
    const [securityStatus, setSecurityStatus] = useState(ecosystemSecurity.status);

    useEffect(() => {
        return ecosystemSecurity.onStatusChange((status) => {
            setSecurityStatus(status);
        });
    }, []);

    const { isUnlocked, hasMasterpass, hasPasskey } = securityStatus;

    useEffect(() => {
        if (!user?.$id) return;
        const actorId = user.$id;
        ecosystemSecurity.fetchSecuritySnapshot(actorId);
        void import('@/lib/security/enclave').then(({ SecurityEnclave }) => {
            void SecurityEnclave.hydrateFromRemote(actorId).catch(() => {});
        });

        if (!isUnlocked) {
            const recoverMEK = async () => {
                const { masterPassCrypto } = await import('@/lib/masterpass-crypto');
                let recovered = await masterPassCrypto.recoverFromServiceWorker();
                if (!recovered) {
                    // Managed accounts (including brand-new ones) hydrate with no prompt.
                    recovered = await masterPassCrypto.ensureVaultReadyForUse();
                }
                if (recovered) {
                    console.log('[SudoContext] Session re-hydrated.');
                    ecosystemSecurity.fetchSecuritySnapshot(actorId, true);
                }
            };
            recoverMEK();
        }
    }, [user?.$id, isUnlocked]);

    const sudoApp: KylrixApp = (() => {
        if (pathname?.startsWith('/vault')) return 'vault';
        if (isFlowPath(pathname)) return 'flow';
        if (pathname?.startsWith('/connect')) return 'connect';
        if (pathname?.startsWith('/accounts')) return 'accounts';
        if (pathname?.startsWith('/settings')) return 'root';
        return 'note';
    })();

    const [pendingAction, setPendingAction] = useState<SudoOptions | null>(null);
    const [sudoPromise, setSudoPromise] = useState<{ resolve: (v: boolean) => void } | null>(null);

    // Managed accounts (including brand-new ones with no keychain) open silently.
    // Only plain unlock intents are eligible; masterpass changes, resets and
    // explicit forcePrompt flows still require the real prompt.
    const trySilentUnlock = useCallback(async (): Promise<boolean> => {
        try {
            const { masterPassCrypto } = await import('@/lib/masterpass-crypto');
            const ok = await masterPassCrypto.ensureVaultReadyForUse();
            if (ok && user?.$id) {
                ecosystemSecurity.fetchSecuritySnapshot(user.$id, true);
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('kylrix:vault-unlocked'));
                }
            }
            return ok;
        } catch {
            return false;
        }
    }, [user?.$id]);

    const canSilentUnlock = useCallback((forcePrompt?: boolean, intent?: string) => {
        if (forcePrompt) return false;
        return !intent || intent === 'unlock';
    }, []);

    const requestSudo = useCallback((options: SudoOptions) => {
        if (options.auto && unlockOnDemandRef.current) {
            options.onCancel?.();
            return;
        }

        if (
            isUnlocked &&
            !options.forcePrompt &&
            options.intent !== "upgrade" &&
            options.intent !== "change-masterpass" &&
            options.intent !== "initialize" &&
            options.intent !== "reset" &&
            options.intent !== "confirm" &&
            options.intent !== "sync-password"
        ) {
            options.onSuccess();
            return;
        }

        const openPrompt = () => {
            setPendingAction(options);
            setIsSudoOpen(true);
        };

        if (!canSilentUnlock(options.forcePrompt, options.intent)) {
            openPrompt();
            return;
        }

        void trySilentUnlock().then((ok) => {
            if (ok) {
                options.onSuccess();
                return;
            }
            openPrompt();
        });
    }, [isUnlocked, canSilentUnlock, trySilentUnlock]);

    const promptSudo = useCallback((
        intent: "unlock" | "initialize" | "reset" | "upgrade" | "change-masterpass" | "confirm" | "sync-password" = "unlock",
        forcePrompt = false,
        auto = false
    ) => {
        if (auto && unlockOnDemandRef.current) return Promise.resolve(false);

        if (isUnlocked && !forcePrompt && intent !== "upgrade" && intent !== "change-masterpass" && intent !== "reset" && intent !== "confirm" && intent !== "sync-password") return Promise.resolve(true);

        const openPrompt = () => new Promise<boolean>((resolve) => {
            setSudoPromise({ resolve });
            setPendingAction({
                intent,
                forcePrompt,
                auto,
                onSuccess: () => resolve(true),
                onCancel: () => resolve(false)
            });
            setIsSudoOpen(true);
        });

        if (!canSilentUnlock(forcePrompt, intent)) return openPrompt();

        return trySilentUnlock().then((ok) => (ok ? true : openPrompt()));
    }, [isUnlocked, canSilentUnlock, trySilentUnlock]);

    const handleSuccess = useCallback(() => {
        setIsSudoOpen(false);
        closeRightRail('sudo');
        if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("kylrix:vault-unlocked"));
        }
        if (pendingAction) {
            pendingAction.onSuccess();
            setPendingAction(null);
        }
        if (sudoPromise) {
            sudoPromise.resolve(true);
            setSudoPromise(null);
        }
        if (user?.$id) {
            ecosystemSecurity.fetchSecuritySnapshot(user.$id, true);
        }
    }, [pendingAction, sudoPromise, user, closeRightRail]);

    const handleCancel = useCallback(() => {
        setIsSudoOpen(false);
        closeRightRail('sudo');
        if (pendingAction?.onCancel) {
            pendingAction.onCancel();
        }
        setPendingAction(null);
        if (sudoPromise) {
            sudoPromise.resolve(false);
            setSudoPromise(null);
        }
    }, [pendingAction, sudoPromise, closeRightRail]);

    const successRef = useRef(handleSuccess);
    const cancelRef = useRef(handleCancel);
    successRef.current = handleSuccess;
    cancelRef.current = handleCancel;

    useEffect(() => {
        if (!isDesktop) {
            closeRightRail('sudo');
            return;
        }
        if (!isSudoOpen) {
            closeRightRail('sudo');
            return;
        }

        openRightRail(
            <SudoModal
                isOpen
                presentation="embedded"
                onSuccess={() => successRef.current()}
                onCancel={() => cancelRef.current()}
                intent={pendingAction?.intent}
                purpose={pendingAction?.purpose}
                app={sudoApp}
            />,
            { key: 'sudo', width: 420 },
        );
    }, [isSudoOpen, isDesktop, pendingAction?.intent, pendingAction?.purpose, sudoApp, openRightRail, closeRightRail]);

    const contextValue = useMemo<SudoContextType>(
        () => ({ requestSudo, promptSudo, isUnlocked, hasMasterpass, hasPasskey, unlockOnDemand }),
        [requestSudo, promptSudo, isUnlocked, hasMasterpass, hasPasskey, unlockOnDemand]
    );

    return (
        <SudoContext.Provider value={contextValue}>
            {children}
            {!isDesktop && (
                <SudoModal
                    isOpen={isSudoOpen}
                    presentation="overlay"
                    onSuccess={handleSuccess}
                    onCancel={handleCancel}
                    intent={pendingAction?.intent}
                    purpose={pendingAction?.purpose}
                    app={sudoApp}
                />
            )}
        </SudoContext.Provider>
    );
}

export function useSudo() {
    const context = useContext(SudoContext);
    if (!context) {
        throw new Error("useSudo must be used within a SudoProvider");
    }
    return context;
}
