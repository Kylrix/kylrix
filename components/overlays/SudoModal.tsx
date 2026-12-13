"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
    Lock,
    Fingerprint,
    Eye,
    EyeOff,
    AlertTriangle,
    CheckCircle,
    Shield
} from "lucide-react";
import Logo from "@/components/common/Logo";
import { ecosystemSecurity } from "@/lib/ecosystem/security";
import { AppwriteService } from "@/lib/data";
import { useAuth } from "@/context/auth/AuthContext";
import { unlockWithPasskey } from "@/lib/passkey";
import { PasskeySetup } from "./PasskeySetup";
import toast from "react-hot-toast";
import { getAppTone, type KylrixApp } from "@/sdk/design";
import { masterPassCrypto } from "@/lib/masterpass-crypto";
import { initializeMasterPassVault } from "@/lib/vault/initialize-masterpass";
import { validateAccountPassword } from "@/lib/security/password-policy";
import { useDrawerState } from "@/components/ui/DrawerStateContext";
import { useAppwriteVault } from "@/context/appwrite-context";

interface SudoModalProps {
    isOpen?: boolean;
    open?: boolean;
    onSuccess: () => void;
    onCancel?: () => void;
    onClose?: () => void;
    intent?: "unlock" | "initialize" | "reset" | "upgrade" | "change-masterpass" | "confirm" | "sync-password";
    /** Optional one-line reminder of why the gate was opened. */
    purpose?: string;
    app?: KylrixApp;
    /**
     * push — desktop native right rail (default on md+).
     * overlay — legacy fixed drawer (mobile / forced).
     * embedded — fill parent (already inside a rail).
     */
    presentation?: "push" | "overlay" | "embedded";
}

// Simple custom media query hook to replace MUI useMediaQuery
function useIsDesktop() {
    const [isDesktop, setIsDesktop] = useState(false);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const media = window.matchMedia('(min-width: 768px)');
        setIsDesktop(media.matches);
        const listener = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
        media.addEventListener('change', listener);
        return () => media.removeEventListener('change', listener);
    }, []);
    return isDesktop;
}

const SUDO_DETECT_CACHE = new Map<string, {
    hasPass: boolean;
    pending: boolean;
    passkeyPresent: boolean;
    timestamp: number;
}>();
const CACHE_TTL_MS = 60 * 1000; // 1 minute Cache TTL

export default function SudoModal({
    isOpen: isOpenProp,
    open,
    onSuccess,
    onCancel,
    onClose,
    intent,
    purpose,
    app = "note",
    presentation: presentationProp}: SudoModalProps) {
    const { setIsDrawerOpen } = useDrawerState();
    const { usePasskeysByDefault } = useAppwriteVault();
    const isOpen = isOpenProp ?? open ?? false;
    const isDesktop = useIsDesktop();
    const presentation =
      presentationProp ?? (isDesktop ? "push" : "overlay");

    useEffect(() => {
        // Only overlay mode blocks the whole app chrome as a drawer.
        setIsDrawerOpen(isOpen && presentation === "overlay");
        return () => setIsDrawerOpen(false);
    }, [isOpen, presentation, setIsDrawerOpen]);

    const cancelHandler = useMemo(() => onCancel ?? onClose ?? (() => {}), [onCancel, onClose]);
    const { user } = useAuth();
    const [currentPassword, setCurrentPassword] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [passkeyLoading, setPasskeyLoading] = useState(false);
    const [hasPasskey, setHasPasskey] = useState(false);
    const [hasMasterpass, setHasMasterpass] = useState<boolean | null>(null);
    const [confirmPassword, setConfirmPassword] = useState("");
    const [resetConfirmation, setResetConfirmation] = useState("");
    const [resetPasswordConfirm, setResetPasswordConfirm] = useState("");
    const [resetStep, setResetStep] = useState<1 | 2>(1);
    const [mode, setMode] = useState<"passkey" | "password" | "initialize" | "change-masterpass" | "reset-confirm" | "migrating" | null>(null);
    const [isDetecting, setIsDetecting] = useState(true);
    const [isPendingVault, setIsPendingVault] = useState(false);
    const [showPasskeyIncentive, setShowPasskeyIncentive] = useState(false);
    const passkeyTriggeredRef = useRef(false);
    const passkeyAbortRef = useRef<AbortController | null>(null);
    const isManualSwitchRef = useRef(false);
    const appTone = getAppTone(app);
    const accentColor = appTone.secondary;
    const isKylrixDomain =
        typeof window !== "undefined" &&
        ((window.location.hostname === "kylrix.space" || window.location.hostname.endsWith(".kylrix.space")) ||
         (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"));

    // Migration state
    const [migrationStatus, setMigrationStatus] = useState<'idle' | 'upgrading' | 'success' | 'error'>('idle');
    const [migrationProgress, setMigrationProgress] = useState(0);
    const [isCriticalError, setIsCriticalError] = useState(false);
    const isMigratingRef = useRef(false);
    const onSuccessRef = useRef(onSuccess);

    // Keep onSuccessRef updated without triggering useEffect re-runs
    useEffect(() => {
        onSuccessRef.current = onSuccess;
    }, [onSuccess]);

    useEffect(() => {
        if (!isOpen) return;

        masterPassCrypto.setMigrationCallbacks(
            () => {
                isMigratingRef.current = true;
                setMode("migrating");
                setMigrationStatus('upgrading');
                setIsCriticalError(false);
            },
            (success) => {
                setMigrationStatus(success ? 'success' : 'error');
                if (!success) {
                    setIsCriticalError(true);
                    return;
                }
                setTimeout(() => {
                    if (isOpen) {
                        handleSuccessWithSync();
                        isMigratingRef.current = false;
                    }
                }, 1500);
            }
        );
        
        return () => {
            if (!isMigratingRef.current) {
                masterPassCrypto.setMigrationCallbacks(() => {}, () => {});
            }
        };
    }, [isOpen]);

    useEffect(() => {
        if (migrationStatus !== 'upgrading') {
            if (migrationStatus === 'success') setMigrationProgress(100);
            return;
        }
        
        setMigrationProgress(0);
        const interval = setInterval(() => {
            setMigrationProgress(prev => {
                if (prev >= 95) {
                    clearInterval(interval);
                    return prev;
                }
                return prev + Math.random() * 15;
            });
        }, 350);
        
        return () => clearInterval(interval);
    }, [migrationStatus]);

    const handleSuccessWithSync = useCallback(() => {
        // Unlock UI immediately — identity / enclave sync must never gate the vault session.
        onSuccessRef.current();
        if (user?.$id) {
            void (async () => {
                try {
                    await ecosystemSecurity.ensureE2EIdentity(user.$id);
                } catch (err) {
                    console.warn("[Kylrix] Background identity sync failure:", err);
                }
                try {
                    const { SecurityEnclave } = await import('@/lib/security/enclave');
                    await SecurityEnclave.hydrateFromRemote(user.$id);
                } catch {}
            })();
        }
    }, [user?.$id]);

    const handleRedirectToVaultSetup = useCallback(() => {
        setMode("initialize");
    }, []);

    const handleSwitchToPassword = useCallback(() => {
        isManualSwitchRef.current = true;
        // Abort any in-flight WebAuthn prompt — prevents NotAllowedError from surfacing as failure
        try { passkeyAbortRef.current?.abort(); } catch {}
        passkeyAbortRef.current = null;
        setPasskeyLoading(false);
        setMode("password");
        // Clear the abort flag after the passkey promise settles
        setTimeout(() => { isManualSwitchRef.current = false; }, 1500);
    }, []);

    const handlePasskeyVerify = useCallback(async () => {
        if (!user || passkeyLoading) return;
        // Fresh abort controller for this attempt so switch can cancel it
        const aborter = new AbortController();
        passkeyAbortRef.current = aborter;
        isManualSwitchRef.current = false;
        setPasskeyLoading(true);
        try {
            const success = await unlockWithPasskey(user.$id, aborter.signal);
            if (aborter.signal.aborted || isManualSwitchRef.current) return;
            if (success) {
                try {
                    const masterKey = ecosystemSecurity.getMasterKey();
                    if (masterKey) {
                        const rawMek = await crypto.subtle.exportKey("raw", masterKey);
                        await masterPassCrypto.importKey(rawMek);
                        await masterPassCrypto.unlockWithImportedKey();
                    }
                } catch (cryptoErr) {
                    console.warn("[SudoModal] Crypto import warning:", cryptoErr);
                }

                toast.success("Verified");
                if (intent === "upgrade" || intent === "change-masterpass") {
                    setMode("change-masterpass");
                } else {
                    handleSuccessWithSync();
                }
            } else {
                // Suppressed when user intentionally switched to password (abort/interrupt is not a failure)
                if (isManualSwitchRef.current) return;
                toast.error("Passkey verification failed");
            }
        } catch (error: any) {
            if (aborter.signal.aborted || isManualSwitchRef.current) return;
            // User cancelled WebAuthn prompt is NotAllowedError — already handled as false, don't double-toast
            if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') return;
            console.error(error);
            toast.error(error.message || "Verification failed");
        } finally {
            if (passkeyAbortRef.current === aborter) passkeyAbortRef.current = null;
            setPasskeyLoading(false);
        }
    }, [user, passkeyLoading, handleSuccessWithSync]);

    // Detect capabilities
    useEffect(() => {
        if (!isOpen || !user) return;

        let active = true;
        
        async function detect() {
            try {
                setIsDetecting(true);
                const userId = user?.$id || '';
                const cached = SUDO_DETECT_CACHE.get(userId);
                const now = Date.now();

                let hasPass: boolean;
                let pending: boolean;
                let passkeyPresent = false;

                if (cached && (now - cached.timestamp < CACHE_TTL_MS)) {
                    hasPass = cached.hasPass;
                    pending = cached.pending;
                    passkeyPresent = cached.passkeyPresent;
                } else {
                    // Instant local probe — never hang unlock UI on a dead socket
                    const { SecurityEnclave } = await import('@/lib/security/enclave');
                    const probe = await SecurityEnclave.probeCapabilities(userId);
                    let entriesRes = probe.keychain;
                    // If local probe returned empty but device is online, attempt AppwriteService fetch as secondary verification
                    if (entriesRes.length === 0 && typeof navigator !== 'undefined' && navigator.onLine !== false) {
                        try {
                            const remoteEntries = await Promise.race([
                                AppwriteService.listKeychainEntries(userId),
                                new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 3500)),
                            ]);
                            if (remoteEntries.length > 0) {
                                entriesRes = remoteEntries;
                                await SecurityEnclave.setKeychain(userId, remoteEntries);
                            }
                        } catch (_err) {}
                    }

                    hasPass =
                        probe.hasMasterpass ||
                        entriesRes.some((e: any) => e.type === 'password' || e.type === 'passkey');
                    pending = entriesRes.some((e: any) => e.type === 'password' && e.isPending);

                    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
                    const isLocalHost = currentHost === 'localhost' || currentHost === '127.0.0.1';
                    passkeyPresent = entriesRes.some((e: any) => {
                        if (e.type !== "passkey") return false;
                        let rpId = '';
                        try {
                            const parsed = typeof e.params === 'string' ? JSON.parse(e.params) : e.params;
                            rpId = parsed?.rpId || '';
                        } catch (_err) {}
                        if (isLocalHost) {
                            return rpId === 'localhost' || rpId === '127.0.0.1';
                        } else {
                            return rpId !== 'localhost' && rpId !== '127.0.0.1';
                        }
                    }) || probe.hasPasskey;

                    SUDO_DETECT_CACHE.set(userId, {
                        hasPass,
                        pending,
                        passkeyPresent,
                        timestamp: now
                    });

                    // Background soft refresh when online (does not block detect)
                    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
                        void SecurityEnclave.hydrateFromRemote(userId).catch(() => {});
                    }
                }

                if (!active) return;
                setHasMasterpass(hasPass);

                // Hoop: hasPass/hasMasterpass false from stale enclave pocket — trigger background sync of dedicated pocket sec_enclave_keychain_{userId} via RxDB/LocalEngine only (rxdb-local-storage-only).
                if (hasPass === false) {
                    void import('@/lib/security/enclave').then(({ SecurityEnclave: _SecurityEnclave }) => _SecurityEnclave.hydrateFromRemote(userId, { force: true }).catch(() => {}));
                }

                // Fail-safe: NEVER default to initialize mode unless explicitly requested by caller (intent === 'initialize')
                // Default to 'password' mode if capability probe is empty due to transient network lag
                if (hasPass === false && intent !== 'initialize') {
                    // Managed-only accounts have no password to type yet. Unlock
                    // through the platform-managed wrapper instead of dead-ending
                    // on a prompt they cannot satisfy.
                    if (intent === 'unlock' || !intent) {
                        try {
                            const { masterPassCrypto } = await import('@/lib/masterpass-crypto');
                            const ready = await masterPassCrypto.ensureVaultReadyForUse();
                            if (ready && active) {
                                toast.success('Vault unlocked');
                                handleSuccessWithSync();
                                return;
                            }
                        } catch {}
                    }
                    setMode("password");
                    setIsDetecting(false);
                    return;
                }

                setIsPendingVault(pending);

                const passkeyAllowed = passkeyPresent && isKylrixDomain;
                setHasPasskey(passkeyAllowed);

                // Determine default mode
                if (intent === "initialize") {
                    setMode("initialize");
                } else if (intent === "change-masterpass") {
                    if (!ecosystemSecurity.status.isUnlocked) {
                        setMode(passkeyAllowed && usePasskeysByDefault ? "passkey" : "password");
                    } else {
                        setMode("change-masterpass");
                    }
                } else if (intent === "reset") {
                    setMode("reset-confirm");
                    setResetStep(1);
                } else if (intent === "upgrade") {
                    setMode("password");
                } else if (intent === "confirm") {
                    // Confirmation gate: always require the master password,
                    // even if the vault is already unlocked or managed-unlock
                    // would otherwise satisfy an `unlock` intent.
                    setMode("password");
                } else if (intent === "sync-password") {
                    // Syncing the account password needs the actual master
                    // password; passkeys and managed unlock carry no password
                    // to mirror, so they must not satisfy this gate.
                    setMode("password");
                } else if (pending) {
                    setMode("password");
                } else if (passkeyAllowed && usePasskeysByDefault) {
                    setMode("passkey");
                } else {
                    setMode("password");
                }

                // Trigger passkey verification immediately if it's default
                if (
                    passkeyAllowed &&
                    usePasskeysByDefault &&
                    !passkeyTriggeredRef.current &&
                    intent !== "change-masterpass" &&
                    intent !== "initialize" &&
                    intent !== "reset" &&
                    intent !== "confirm" &&
                    intent !== "sync-password"
                ) {
                    passkeyTriggeredRef.current = true;
                    // Run async to avoid blocking
                    setTimeout(() => {
                        if (active) handlePasskeyVerify();
                    }, 100);
                }
            } catch (err) {
                console.error("SudoModal detection error:", err);
                if (active) setMode("password");
            } finally {
                if (active) setIsDetecting(false);
            }
        }

        detect();

        return () => {
            active = false;
        };
    }, [isOpen, user, intent, usePasskeysByDefault, handlePasskeyVerify, isKylrixDomain]);

    // Reset ref when closed
    useEffect(() => {
        if (!isOpen) {
            passkeyTriggeredRef.current = false;
            setCurrentPassword("");
            setPassword("");
            setConfirmPassword("");
            setResetConfirmation("");
            setResetPasswordConfirm("");
            setResetStep(1);
            setLoading(false);
            setPasskeyLoading(false);
            setMigrationStatus('idle');
            setMigrationProgress(0);
            setIsCriticalError(false);
            isMigratingRef.current = false;
        }
    }, [isOpen]);

    const handlePasswordVerify = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!user?.$id) return;

        if (hasMasterpass === false) {
            // Hoop: hasMasterpass false from enclave probe — sync dedicated pocket (sec_enclave_keychain_{userId}) via LocalEngine/RxDB only, no UI fetch. Don't block unlock.
            void import('@/lib/security/enclave').then(({ SecurityEnclave }) => SecurityEnclave.hydrateFromRemote(user.$id, { force: true }).catch(() => {}));
            // Still attempt unlock if password provided — decouple from stale probe (masterpass-crypto SoT). Only redirect to setup if unlock+verified zero rows.
            if (!password) {
                // Confirmation and sync gates must never fall through to vault setup.
                if (intent === "confirm" || intent === "sync-password") return;
                handleRedirectToVaultSetup();
                return;
            }
            // fall through to unlock attempt below
        }

        if (!password) return;

        setLoading(true);
        try {
            const success = await masterPassCrypto.unlock(
              password,
              user.$id,
              false
            );

                if (success) {
                setHasMasterpass(true);
                SUDO_DETECT_CACHE.set(user.$id, {
                    hasPass: true,
                    pending: false,
                    passkeyPresent: hasPasskey || false,
                    timestamp: Date.now()
                });

                // If user has an existing Appwrite account and password is not yet synced to Turso, register it
                try {
                    const { getUserPasswordSyncStatusTurso, checkAndSyncAppwritePasswordToBetterAuth } = await import('@/lib/actions/turso-ops');
                    const pwdStatus = await getUserPasswordSyncStatusTurso({ userId: user.$id, email: user.email || undefined });
                    if (pwdStatus.needsAppwritePasswordCheck) {
                        await checkAndSyncAppwritePasswordToBetterAuth({
                            email: user.email || `${user.$id}@kylrix.local`,
                            password,
                            appwriteUserId: user.$id,
                        });
                    }
                } catch (syncErr) {
                    console.warn('[SudoModal] Password sync to Better Auth warning:', syncErr);
                }

                if (intent === "sync-password") {
                    // Only a real master password can be mirrored to the
                    // sign-in credential; this branch is unreachable from the
                    // passkey or managed paths by design.
                    try {
                        const { syncMasterpassToAccountPassword } = await import('@/lib/actions/client-ops');
                        const result = await syncMasterpassToAccountPassword(user.$id, password);
                        if (result?.success) {
                            toast.success(
                                result.changed
                                    ? 'Account password synced'
                                    : 'Account password already synced',
                            );
                        } else {
                            toast.error('Password verified, but the account sync did not complete');
                        }
                    } catch (syncErr: any) {
                        toast.error(syncErr?.message || 'Password verified, but the account sync failed');
                    }
                }

                // IF MIGRATING: Don't call handleSuccessWithSync yet.
                if (isMigratingRef.current) {
                    return;
                }
                if (intent === "upgrade" || intent === "change-masterpass") {
                    setMode("change-masterpass");
                    if (password) {
                        setCurrentPassword(password);
                    }
                    setPassword("");
                    setConfirmPassword("");
                } else {
                    toast.success("Verified");
                    handleSuccessWithSync();
                }
            } else {
                toast.error("Incorrect master password");
            }
        } catch (error: any) {
            console.error(error);
            if (error.message === 'VAULT_ALREADY_EXISTS') {
                toast.error("Vault already initialized.");
                handleSuccessWithSync();
            } else {
                toast.error("Verification failed");
            }
        } finally {
            setLoading(false);
        }
    };

    const validateMasterPassword = (pwd: string): string | null =>
        validateAccountPassword(pwd, {
            email: user?.email,
            username: (user as any)?.username,
            name: user?.name,
        });

    const handleInitialize = async (e: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!user?.$id || !user.email) return;
        
        const valError = validateMasterPassword(password);
        if (valError) {
            toast.error(valError);
            return;
        }
        if (password !== confirmPassword) {
            toast.error("Passwords do not match.");
            return;
        }
        setLoading(true);
        try {
            await initializeMasterPassVault({
                userId: user.$id,
                email: user.email,
                masterPassword: password,
                name: user.name ?? undefined,
            });

            setHasMasterpass(true);
            toast.success("MasterPass configured.");
            handleSuccessWithSync();
        } catch (err: any) {
            console.error("Initialization error:", err);
            toast.error(err.message || "Failed to initialize master password.");
        } finally {
            setLoading(false);
        }
    };

    const handleChangeMasterpass = async (e: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!user?.$id) return;
        
        // If current password input was provided, verify it first
        if (!currentPassword) {
            toast.error("Please enter your current master password.");
            return;
        }
        const valError = validateMasterPassword(password);
        if (valError) {
            toast.error(valError);
            return;
        }
        if (password !== confirmPassword) {
            toast.error("New passwords do not match.");
            return;
        }
        if (currentPassword === password) {
            toast.error("New password must be different from current password.");
            return;
        }

        setLoading(true);
        try {
            // First unlock/verify with the current password to ensure session MEK is active and valid
            const unlocked = await masterPassCrypto.unlock(currentPassword, user.$id, false);
            if (!unlocked) {
                toast.error("Incorrect current master password.");
                setLoading(false);
                return;
            }

            await masterPassCrypto.changeMasterPassword(password, user.$id);
            toast.success("MasterPass successfully updated.");
            handleSuccessWithSync();
        } catch (err: any) {
            console.error("Change MasterPass error:", err);
            toast.error(err.message || "Failed to change master password.");
        } finally {
            setLoading(false);
        }
    };

    const handleResetStepOne = (e: React.FormEvent) => {
        if (e) e.preventDefault();
        if (resetConfirmation.trim().toUpperCase() !== "PERMANENTLY DELETE") {
            toast.error('Please type "PERMANENTLY DELETE" to proceed.');
            return;
        }
        setResetStep(2);
    };

    const handleResetWipe = async (e: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!user?.$id) return;
        if (!resetPasswordConfirm) {
            toast.error("Please enter your account or master password to confirm.");
            return;
        }
        setLoading(true);
        try {
            const success = await masterPassCrypto.resetMasterPassword();
            if (success) {
                toast.success("Vault wiped and reset successfully.");
                setHasMasterpass(false);
                setMode("initialize");
                setCurrentPassword("");
                setPassword("");
                setConfirmPassword("");
                setResetConfirmation("");
                setResetPasswordConfirm("");
                setResetStep(1);
            } else {
                toast.error("Reset failed.");
            }
        } catch (err: any) {
            console.error("Reset error:", err);
            toast.error(err.message || "Failed to reset vault.");
        } finally {
            setLoading(false);
        }
    };

    if (showPasskeyIncentive && user) {
        return (
            <PasskeySetup
                open={true}
                onClose={() => {
                    setShowPasskeyIncentive(false);
                    onSuccess();
                }}
                userId={user.$id}
                onSuccess={() => {
                    setShowPasskeyIncentive(false);
                    onSuccess();
                }}
                trustUnlocked={true}
            />
        );
    }

    if (!isOpen) return null;

    const shellClass =
      presentation === "embedded" || presentation === "push"
        ? "relative h-full w-full bg-[#161412] border-l border-white/8 flex flex-col overflow-hidden"
        : `fixed z-[9999999] bg-[#161412] border-white/5 shadow-2xl transition-all duration-300 flex flex-col overflow-hidden bottom-0 right-0 w-full sm:w-[420px] rounded-t-[32px] sm:rounded-tr-none sm:rounded-l-[32px] border ${
            isDesktop ? "animate-slideInRight" : "animate-slideInUp"
          }`;

    const shellStyle =
      presentation === "embedded" || presentation === "push"
        ? undefined
        : {
            top: isDesktop ? "88px" : "auto",
            height: isDesktop ? "calc(100vh - 88px)" : "auto",
            maxHeight: isDesktop ? "calc(100vh - 88px)" : "calc(100vh - 12px)",
          };

    return (
        <>
            {presentation === "overlay" ? (
            <div 
                className="fixed inset-0 z-[9999998] bg-black/60 transition-all duration-300 animate-fadeIn"
                onClick={cancelHandler}
            />
            ) : null}

            {/* Modal/Drawer Container */}
            <div 
                style={shellStyle}
                className={shellClass}
            >
                <style>{`
                    @keyframes race {
                        from { stroke-dashoffset: 240; }
                        to { stroke-dashoffset: 0; }
                    }
                    @keyframes pulse-hex {
                        0% { transform: scale(1); opacity: 1; }
                        50% { transform: scale(1.05); opacity: 0.8; }
                        100% { transform: scale(1); opacity: 1; }
                    }
                    .animate-race {
                        animation: race 2s linear infinite;
                    }
                    .animate-pulseHex {
                        animation: pulse-hex 2s infinite ease-in-out;
                    }
                `}</style>

                {/* Handle / Header Bar */}
                <div className="relative px-5 pt-3 pb-2 flex-shrink-0 bg-[#161412]">
                    <div className="flex justify-center mb-3">
                        <div className="width-11 h-1.5 rounded-full bg-white/10" style={{ width: 44, height: 5 }} />
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="relative">
                            <Logo 
                                variant="icon" 
                                size={48} 
                                app={app}
                            />
                            <div 
                                style={{
                                    backgroundColor: accentColor,
                                    boxShadow: `0 4px 12px ${accentColor}66`}}
                                className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-lg text-white flex items-center justify-center border-3 border-[#0a0a0a] z-10"
                            >
                                <Lock className="w-3 h-3 stroke-[3]" />
                            </div>
                        </div>
                        <div className="min-w-0">
                            <h3 className="font-clash font-black text-white text-lg tracking-tight leading-tight truncate">
                                {mode === "change-masterpass"
                                    ? "Change Master Password"
                                    : mode === "initialize"
                                    ? "Setup Vault MasterPass"
                                    : mode === "reset-confirm"
                                    ? "Reset Security Vault"
                                    : (user?.name && user.name.trim() !== 'User')
                                    ? user.name
                                    : (user?.username || user?.email?.split('@')[0] || (user?.$id ? `Account ${user.$id.slice(0, 8)}` : 'Local Account'))}
                            </h3>
                            <p className="text-xs text-white/40 font-semibold font-satoshi mt-1">
                                {mode === "change-masterpass"
                                    ? "Enter current & new password"
                                    : mode === "initialize"
                                    ? "Set master password to encrypt vault"
                                    : mode === "reset-confirm"
                                    ? "Danger zone: Vault purge"
                                    : "Enter MasterPass to continue"}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="h-px bg-white/8 w-full my-1" />

                {/* Content Area */}
                <div className="px-5 py-4 flex-1 overflow-y-auto bg-[#161412] pb-[calc(1rem+env(safe-area-inset-bottom))]">
                    {isDetecting || (loading && !password && mode !== 'migrating') ? (
                        <div className="flex justify-center items-center py-6">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2" style={{ borderColor: accentColor }} />
                        </div>
                    ) : mode === "migrating" ? (
                        <div className="py-6 flex flex-col items-center justify-center text-center gap-6 animate-fadeIn">
                            <div className="relative flex items-center justify-center w-20 h-20">
                                <svg className="w-full h-full transform -rotate-90">
                                    <circle
                                        cx="40"
                                        cy="40"
                                        r="36"
                                        stroke="rgba(255,255,255,0.05)"
                                        strokeWidth="2"
                                        fill="transparent"
                                    />
                                    <circle
                                        cx="40"
                                        cy="40"
                                        r="36"
                                        stroke={migrationStatus === 'error' ? '#EF4444' : accentColor}
                                        strokeWidth="3"
                                        fill="transparent"
                                        strokeDasharray="226"
                                        strokeDashoffset={226 - (226 * migrationProgress) / 100}
                                        className="transition-all duration-300"
                                    />
                                </svg>
                                <div className="absolute flex flex-col items-center justify-center">
                                    {migrationStatus === 'upgrading' && (
                                        <>
                                            <Shield className="w-6 h-6" style={{ color: accentColor }} />
                                            <span className="text-[10px] font-mono font-bold text-white mt-1">
                                                {Math.round(migrationProgress)}%
                                            </span>
                                        </>
                                    )}
                                    {migrationStatus === 'success' && <CheckCircle className="w-8 h-8 text-emerald-500" />}
                                    {migrationStatus === 'error' && <AlertTriangle className="w-8 h-8 text-red-500" />}
                                </div>
                            </div>

                            <div className="space-y-2">
                                <h4 className="font-clash font-black text-white text-base tracking-tight leading-tight">
                                    {migrationStatus === 'upgrading' && 'Hardening Security...'}
                                    {migrationStatus === 'success' && 'Upgrade Complete'}
                                    {migrationStatus === 'error' && 'Critical Update Interrupted'}
                                </h4>
                                <p className="text-xs text-[#9B9691] max-w-[320px] mx-auto leading-relaxed">
                                    {migrationStatus === 'upgrading' && 'Upgrading your vault to Argon2id protection.'}
                                    {migrationStatus === 'success' && 'Your identity is now protected with elite architectural standards.'}
                                    {migrationStatus === 'error' && (
                                        <span className="block text-[#F59E0B] font-bold">
                                            DO NOT REFRESH THIS TAB. <br/>
                                            <span className="font-medium text-xs opacity-80 mt-1 block">Your encryption key is currently resident in RAM. We are stabilizing your secure perimeter.</span>
                                        </span>
                                    )}
                                </p>

                                {isCriticalError && (
                                    <button
                                        type="button"
                                        onClick={handlePasswordVerify}
                                        className="mt-4 px-6 py-2.5 bg-[#F59E0B] hover:bg-[#D97706] text-black font-black text-xs rounded-xl transition-all cursor-pointer"
                                    >
                                        Retry Stabilization
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : mode === "passkey" ? (
                        <div className="flex flex-col items-center gap-4 py-4 animate-fadeIn">
                            <div 
                                onClick={handlePasskeyVerify}
                                className="w-20 h-20 flex items-center justify-center cursor-pointer relative hover:scale-105 transition-all duration-300"
                            >
                                <svg className="absolute inset-0 w-full h-full" viewBox="0 0 80 80">
                                    <path
                                        d="M40 5 L70 22.5 L70 57.5 L40 75 L10 57.5 L10 22.5 Z"
                                        fill="transparent"
                                        stroke="rgba(255, 255, 255, 0.1)"
                                        strokeWidth="2"
                                        strokeDasharray="4 4"
                                    />
                                    {passkeyLoading && (
                                        <path
                                            d="M40 5 L70 22.5 L70 57.5 L40 75 L10 57.5 L10 22.5 Z"
                                            fill="transparent"
                                            stroke="url(#racingGradient)"
                                            strokeWidth="3"
                                            strokeDasharray="60 180"
                                            className="animate-race"
                                        />
                                    )}
                                    <defs>
                                        <linearGradient id="racingGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                                            <stop offset="0%" stopColor={accentColor} />
                                            <stop offset="100%" stopColor={accentColor} />
                                        </linearGradient>
                                    </defs>
                                </svg>
                                <div className={`absolute flex items-center justify-center ${passkeyLoading ? 'animate-pulseHex' : ''}`}>
                                    <Fingerprint className="w-8 h-8" style={{ color: passkeyLoading ? accentColor : 'rgba(var(--ob-ink-rgb), 0.4)' }} />
                                </div>
                            </div>

                            <span className="text-[10px] text-white/30 font-bold tracking-widest uppercase mt-2">
                                {passkeyLoading ? "CONFIRM ON DEVICE" : "TAP TO VERIFY"}
                            </span>
                        </div>
                    ) : mode === "initialize" ? (
                        <form onSubmit={handleInitialize} className="space-y-4 animate-fadeIn">
                            <div className="p-4 bg-white/[0.02] border border-white/[0.06] rounded-2xl flex gap-3.5 items-start">
                                <div className="w-10 h-10 rounded-xl bg-[#0A0908] border border-white/[0.08] flex items-center justify-center shrink-0">
                                    <Shield className="w-5 h-5 text-[#6366F1]" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-extrabold text-white text-sm font-clash">Create Master Password</h4>
                                    <p className="text-xs text-white/45 font-satoshi leading-relaxed mt-1">
                                        Set a password to encrypt your vault. Write this password down; it cannot be recovered.
                                    </p>
                                </div>
                            </div>
                            <div className="space-y-3.5">
                                <div className="space-y-1.5">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        CREATE MASTER PASSWORD
                                    </span>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                            <Lock className="w-4 h-4 text-white/30" />
                                        </div>
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            placeholder="Create master password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            required
                                            autoFocus
                                            className="w-full bg-white/[0.03] pl-11 pr-12 py-3.5 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] hover:border-white/20 transition-all font-satoshi"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute inset-y-0 right-4 flex items-center text-white/30 hover:text-white transition-all cursor-pointer"
                                        >
                                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        CONFIRM MASTER PASSWORD
                                    </span>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                            <Lock className="w-4 h-4 text-white/30" />
                                        </div>
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            placeholder="Confirm master password"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            required
                                            className="w-full bg-white/[0.03] pl-11 pr-12 py-3.5 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] hover:border-white/20 transition-all font-satoshi"
                                        />
                                    </div>
                                </div>
                            </div>
                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}CC 100%)`,
                                    boxShadow: loading ? 'none' : `0 8px 25px ${accentColor}40`
                                }}
                                className="w-full py-3.5 rounded-xl text-white font-extrabold text-sm hover:scale-[1.01] hover:shadow-lg active:scale-100 transition-all cursor-pointer flex justify-center items-center disabled:opacity-50"
                            >
                                {loading ? <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" /> : "Initialize Vault"}
                            </button>
                        </form>
                    ) : mode === "change-masterpass" ? (
                        <form onSubmit={handleChangeMasterpass} className="space-y-4 animate-fadeIn">
                            <div className="p-4 bg-[#6366F1]/5 border border-[#6366F1]/20 rounded-2xl flex gap-3 items-start">
                                <Lock className="w-5 h-5 text-[#6366F1] mt-0.5 flex-shrink-0" />
                                <div>
                                    <h4 className="font-extrabold text-white text-sm">Change Master Password</h4>
                                    <p className="text-xs text-[#9B9691] leading-relaxed mt-1">
                                        Re-encrypt your private vault with a new master password.
                                    </p>
                                </div>
                            </div>
                            <div className="space-y-3.5">
                                <div className="space-y-1.5">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        CURRENT MASTER PASSWORD
                                    </span>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                            <Lock className="w-4 h-4 text-white/30" />
                                        </div>
                                        <input
                                            type={showCurrentPassword ? "text" : "password"}
                                            placeholder="Enter current master password"
                                            value={currentPassword}
                                            onChange={(e) => setCurrentPassword(e.target.value)}
                                            required
                                            autoFocus
                                            className="w-full bg-white/[0.03] pl-11 pr-12 py-3 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] hover:border-white/20 transition-all font-satoshi"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                                            className="absolute inset-y-0 right-4 flex items-center text-white/30 hover:text-white transition-all cursor-pointer"
                                        >
                                            {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        NEW MASTER PASSWORD
                                    </span>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                            <Lock className="w-4 h-4 text-white/30" />
                                        </div>
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            placeholder="Create new master password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            required
                                            className="w-full bg-white/[0.03] pl-11 pr-12 py-3 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] hover:border-white/20 transition-all font-satoshi"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute inset-y-0 right-4 flex items-center text-white/30 hover:text-white transition-all cursor-pointer"
                                        >
                                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        CONFIRM NEW PASSWORD
                                    </span>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                            <Lock className="w-4 h-4 text-white/30" />
                                        </div>
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            placeholder="Confirm new master password"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            required
                                            className="w-full bg-white/[0.03] pl-11 pr-12 py-3 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] hover:border-white/20 transition-all font-satoshi"
                                        />
                                    </div>
                                </div>
                            </div>
                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}CC 100%)`,
                                    boxShadow: loading ? 'none' : `0 8px 25px ${accentColor}40`}}
                                className="w-full py-3.5 rounded-xl text-white font-extrabold text-sm hover:scale-[1.01] hover:shadow-lg active:scale-100 transition-all cursor-pointer flex justify-center items-center disabled:opacity-50"
                            >
                                {loading ? <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" /> : "Update Master Password"}
                            </button>
                        </form>
                    ) : mode === "reset-confirm" ? (
                        resetStep === 1 ? (
                            <form onSubmit={handleResetStepOne} className="space-y-4 animate-fadeIn">
                                <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex gap-3 items-start">
                                    <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                                    <div>
                                        <h4 className="font-extrabold text-white text-sm">Reset Vault — Step 1 of 2</h4>
                                        <p className="text-xs text-red-400 leading-relaxed mt-1">
                                            This permanently purges your encrypted keys and resets your vault. Type <strong className="text-white">PERMANENTLY DELETE</strong> below to proceed.
                                        </p>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        TYPE &quot;PERMANENTLY DELETE&quot;
                                    </span>
                                    <input
                                        type="text"
                                        placeholder="Type PERMANENTLY DELETE"
                                        value={resetConfirmation}
                                        onChange={(e) => setResetConfirmation(e.target.value)}
                                        required
                                        autoFocus
                                        className="w-full bg-red-500/5 px-4 py-3 rounded-xl border border-red-500/20 text-white text-sm font-semibold focus:outline-none focus:border-red-500 transition-all placeholder:text-red-500/30"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={resetConfirmation.trim().toUpperCase() !== "PERMANENTLY DELETE"}
                                    className="w-full py-3.5 bg-red-600 hover:bg-red-700 disabled:bg-red-800/40 text-white font-extrabold text-sm rounded-xl transition-all cursor-pointer flex justify-center items-center"
                                >
                                    Proceed to Final Step →
                                </button>
                            </form>
                        ) : (
                            <form onSubmit={handleResetWipe} className="space-y-4 animate-fadeIn">
                                <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex gap-3 items-start">
                                    <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                                    <div>
                                        <h4 className="font-extrabold text-white text-sm">Confirm Account Wipe — Step 2 of 2</h4>
                                        <p className="text-xs text-red-400 leading-relaxed mt-1">
                                            Enter your current master password or sign-in password to finalize complete vault destruction.
                                        </p>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                        PASSWORD CONFIRMATION
                                    </span>
                                    <input
                                        type="password"
                                        placeholder="Enter password to confirm"
                                        value={resetPasswordConfirm}
                                        onChange={(e) => setResetPasswordConfirm(e.target.value)}
                                        required
                                        autoFocus
                                        className="w-full bg-red-500/5 px-4 py-3 rounded-xl border border-red-500/20 text-white text-sm font-semibold focus:outline-none focus:border-red-500 transition-all placeholder:text-red-500/30"
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setResetStep(1)}
                                        className="py-3.5 px-4 bg-white/5 hover:bg-white/10 text-white font-bold text-sm rounded-xl transition-all cursor-pointer"
                                    >
                                        Back
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={loading || !resetPasswordConfirm}
                                        className="flex-1 py-3.5 bg-red-600 hover:bg-red-700 disabled:bg-red-800/40 text-white font-extrabold text-sm rounded-xl transition-all cursor-pointer flex justify-center items-center"
                                    >
                                        {loading ? <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" /> : "Permanently Destroy Vault"}
                                    </button>
                                </div>
                            </form>
                        )
                    ) : (
                        <form onSubmit={handlePasswordVerify} className="space-y-4 animate-fadeIn">
                            {isPendingVault && (
                                <div className="p-4 bg-[#F59E0B]/5 border border-[#F59E0B]/20 rounded-2xl flex gap-3 items-start">
                                    <AlertTriangle className="w-5 h-5 text-[#F59E0B] mt-0.5 flex-shrink-0" />
                                    <div>
                                        <h4 className="font-extrabold text-white text-sm">Resuming High-Priority Upgrade</h4>
                                        <p className="text-xs text-[#9B9691] leading-relaxed mt-1">
                                            A previous cryptographic transition was interrupted. Please enter your master password to stabilize and finalize your T5 Core upgrade.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {purpose && (
                                <div className="p-3 bg-[#6366F1]/5 border border-[#6366F1]/20 rounded-xl flex gap-2.5 items-start">
                                    <Shield className="w-4 h-4 text-[#A5B4FC] mt-0.5 shrink-0" />
                                    <p className="text-[11px] font-semibold text-white/60 leading-relaxed">
                                        {purpose}
                                    </p>
                                </div>
                            )}

                            <div className="space-y-2">
                                <span className="text-[10px] text-white/40 font-bold tracking-wider uppercase block">
                                    MASTER PASSWORD
                                </span>

                                <div className="relative">
                                    <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                        <Lock className="w-4 h-4 text-white/30" />
                                    </div>
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Enter your master password"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                        autoFocus
                                        className="w-full bg-white/[0.03] pl-11 pr-12 py-3 rounded-xl border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-[#6366F1] hover:border-white/20 transition-all"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute inset-y-0 right-4 flex items-center text-white/30 hover:text-white transition-all cursor-pointer"
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}CC 100%)`,
                                    boxShadow: loading ? 'none' : `0 8px 25px ${accentColor}40`}}
                                className="w-full py-3.5 rounded-xl text-white font-extrabold text-sm hover:scale-[1.01] hover:shadow-lg active:scale-100 transition-all cursor-pointer flex justify-center items-center disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" />
                                ) : (
                                    "Verify Identity"
                                )}
                            </button>
                        </form>
                    )}
                </div>

                {/* Footer Switch mode — abort in-flight passkey so password unlock is not blocked */}
                {mode === "passkey" && (
                    <div className="flex-shrink-0 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 border-t border-white/5 bg-[#161412]">
                        <button
                            type="button"
                            onClick={handleSwitchToPassword}
                            className="w-full min-h-[46px] flex items-center justify-center gap-2 border border-white/10 rounded-xl text-white font-extrabold text-sm bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20 transition-all cursor-pointer"
                        >
                            <Fingerprint className="w-4 h-4" />
                            <span>Use Master Password</span>
                        </button>
                    </div>
                )}
            </div>
        </>
    );
}

