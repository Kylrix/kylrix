'use client';

import { getPublicProductName } from '@/lib/config/product-client';

import React, { useEffect, useState } from 'react';
import {
  Fingerprint,
  Lock,
  LockOpen,
  Trash2,
  Plus,
  Mail,
  Smartphone,
  ShieldCheck,
  ShieldAlert,
  ArrowUpCircle,
  Clock,
  KeyRound,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import { RememberUnlockSettings } from '@/components/settings/RememberUnlockSettings';
import { AgentByokSettings } from '@/components/settings/AgentByokSettings';
import { UnlockOnDemandSettings } from '@/components/settings/UnlockOnDemandSettings';
import { HardVerificationSettings } from '@/components/settings/HardVerificationSettings';
import { FlowInstallSecuritySettings } from '@/components/settings/FlowInstallSecuritySettings';
import { formatDateWithFallback } from '@/lib/date-utils';
import { useAppwriteVault } from '@/context/appwrite-context';
import { useAuth } from '@/lib/auth';
import { useDevMode } from '@/lib/dev-mode';
import { useSudo } from '@/context/SudoContext';
import { getMasterpassSyncStatusAction } from '@/lib/actions/secure-ops';
import { toast } from 'react-hot-toast';

function BareBonesMasterpassUnlock() {
  const { user } = useAuth();
  const userId = user?.id || user?.$id;
  const [pwd, setPwd] = useState('');
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [detectedEngine, setDetectedEngine] = useState<{
    algo: 'Argon2id' | 'PBKDF2' | 'None' | 'Passkey' | 'Checking';
    saltBytes: number;
    hasPasswordEntry: boolean;
    hasPasskeyEntry: boolean;
    totalEntries: number;
    rawParams?: any;
  }>({
    algo: 'Checking',
    saltBytes: 0,
    hasPasswordEntry: false,
    hasPasskeyEntry: false,
    totalEntries: 0,
  });

  const detectLiveEngine = React.useCallback(async () => {
    const userId = (user as any)?.id || user?.$id;
    if (!userId) return;
    try {
      const { SecurityEnclave } = await import('@/lib/security/enclave');
      const { KeychainService } = await import('@/lib/data');

      let entries = await SecurityEnclave.getKeychain(userId);
      if ((!entries.length || entries.length === 0) && typeof navigator !== 'undefined' && navigator.onLine) {
        entries = await KeychainService.listKeychainEntries(userId).catch(() => []);
      }

      if (!entries.length) {
        setDetectedEngine({
          algo: 'None',
          saltBytes: 0,
          hasPasswordEntry: false,
          hasPasskeyEntry: false,
          totalEntries: 0,
        });
        return;
      }

      const pwdEntry = entries.find((e: any) => e.type === 'password');
      const hasPasskey = entries.some((e: any) => e.type === 'passkey');

      if (!pwdEntry) {
        setDetectedEngine({
          algo: hasPasskey ? 'Passkey' : 'None',
          saltBytes: 0,
          hasPasswordEntry: false,
          hasPasskeyEntry: hasPasskey,
          totalEntries: entries.length,
        });
        return;
      }

      const decodeB64Len = (b64: string) => {
        try {
          const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
          const pad = norm.padEnd(Math.ceil(norm.length / 4) * 4, '=');
          return atob(pad).length;
        } catch {
          return 0;
        }
      };

      const saltLen = pwdEntry.salt ? decodeB64Len(pwdEntry.salt) : 0;
      const isArgon = Boolean(
        pwdEntry.isArgon ||
        saltLen === 32 ||
        (typeof pwdEntry.params === 'string' && pwdEntry.params.includes('Argon2id')) ||
        pwdEntry.params?.algo === 'Argon2id' ||
        pwdEntry.algorithm === 'Argon2id' ||
        !pwdEntry.algorithm
      );

      setDetectedEngine({
        algo: isArgon ? 'Argon2id' : 'PBKDF2',
        saltBytes: saltLen,
        hasPasswordEntry: true,
        hasPasskeyEntry: hasPasskey,
        totalEntries: entries.length,
        rawParams: pwdEntry.params,
      });
    } catch {
      setDetectedEngine(prev => ({ ...prev, algo: 'None' }));
    }
  }, [userId]);

  React.useEffect(() => {
    detectLiveEngine();
  }, [detectLiveEngine]);

  const handleCopyLogs = () => {
    if (!logs.length) return;
    navigator.clipboard.writeText(logs.join('\n'));
    setCopied(true);
    toast.success('Logs copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTestUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const userId = (user as any)?.id || user?.$id;
    if (!pwd || !userId) return;
    setBusy(true);
    setLogs([]);
    const addLog = (msg: string) => setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);

    try {
      addLog(`=== STARTING DIRECT CRYPTO PROBE ===`);
      addLog(`User ID: "${userId}", Email: "${user?.email || 'N/A'}"`);
      
      const { SecurityEnclave } = await import('@/lib/security/enclave');
      const { listKeychainTurso } = await import('@/lib/actions/turso-ops');

      // 1. Inspect User Document
      try {
        addLog('User profile: Better Auth session active');
      } catch (err: any) {
        addLog(`UserDoc fetch error: ${err?.message || err}`);
      }

      // 2. Fetch Enclave and Remote Keychain
      const localKeychain = await SecurityEnclave.getKeychain(userId);
      addLog(`Enclave Local Cache Rows: ${localKeychain.length}`);

      const remoteResult = await listKeychainTurso(userId).catch((err: any) => {
        addLog(`Remote listKeychainEntries error: ${err?.message || err}`);
        return { rows: [] };
      });
      const remoteEntries = remoteResult.rows || [];
      addLog(`Remote Turso keychain rows: ${remoteEntries.length}`);

      const allEntries = remoteEntries.length > 0 ? remoteEntries : localKeychain;
      if (allEntries.length === 0) {
        addLog(`ERROR: ZERO keychain entries found on account! Vault is uninitialized or wiped.`);
        toast.error('Zero keychain entries found');
        return;
      }

      // 3. Inspect Every Entry
      allEntries.forEach((entry: any, i: number) => {
        addLog(`--- Entry #${i + 1} [$id: ${entry.$id}, type: "${entry.type}"] ---`);
        addLog(`  salt: length=${entry.salt?.length || 0} (${entry.salt ? `${entry.salt.slice(0, 8)}...` : 'NONE'})`);
        addLog(`  wrappedKey: length=${entry.wrappedKey?.length || 0} (${entry.wrappedKey ? `${entry.wrappedKey.slice(0, 16)}...` : 'NONE'})`);
        addLog(`  isArgon: ${Boolean(entry.isArgon)}, isPending: ${Boolean(entry.isPending)}`);
        addLog(`  params: ${typeof entry.params === 'object' ? JSON.stringify(entry.params) : String(entry.params)}`);
        addLog(`  $createdAt: ${entry.$createdAt || 'N/A'}`);
      });

      const pwdEntries = allEntries.filter((e: any) => e.type === 'password');
      addLog(`Found ${pwdEntries.length} 'password' type entries to test against.`);

      if (pwdEntries.length === 0) {
        addLog(`WARNING: No entries with type: 'password' (only passkeys or uninitialized entries exist).`);
      }

      // 4. Test Step-by-Step Low-Level Derivation and AES-GCM Decrypt
      const { masterPassCrypto } = await import('@/lib/masterpass-crypto');

      for (let idx = 0; idx < pwdEntries.length; idx++) {
        const entry = pwdEntries[idx];
        addLog(`\n>>> Testing Decryption on Password Entry #${idx + 1} (${entry.$id}) <<<`);

        if (!entry.salt || !entry.wrappedKey) {
          addLog(`  SKIPPED: Missing salt or wrappedKey.`);
          continue;
        }

        // Base64 decode
        const decodeB64 = (b64: string) => {
          const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
          const pad = norm.padEnd(Math.ceil(norm.length / 4) * 4, '=');
          const bin = atob(pad);
          const bytes = new Uint8Array(bin.length);
          for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
          return bytes;
        };

        const saltBytes = decodeB64(entry.salt);
        const wrappedKeyBytes = decodeB64(entry.wrappedKey);
        addLog(`  Decoded Salt: ${saltBytes.length} bytes; Decoded WrappedKey: ${wrappedKeyBytes.length} bytes`);

        const iv = wrappedKeyBytes.slice(0, 16);
        const ciphertext = wrappedKeyBytes.slice(16);
        addLog(`  IV: ${iv.length} bytes, Ciphertext: ${ciphertext.length} bytes`);

        // Test with Argon2id and PBKDF2
        for (const algo of ['Argon2id', 'PBKDF2']) {
          const isArgonFlag = algo === 'Argon2id';
          const t0 = performance.now();
          try {
            addLog(`  Deriving key with [${algo}]...`);
            const authKey = await (masterPassCrypto as any).deriveKey(pwd, saltBytes, isArgonFlag);
            const dt = (performance.now() - t0).toFixed(1);
            addLog(`  Key derived in ${dt}ms. Attempting crypto.subtle.decrypt AES-GCM...`);

            const testMek = await crypto.subtle.decrypt(
              { name: 'AES-GCM', iv },
              authKey,
              ciphertext
            );
            addLog(`  >>> SUCCESS [${algo}]! Decrypted MEK byteLength: ${testMek.byteLength} <<<`);
          } catch (decryptErr: any) {
            addLog(`  FAILED [${algo}]: ${decryptErr?.name || 'Error'} - ${decryptErr?.message || String(decryptErr)}`);
          }
        }
      }

      // 5. Run full masterPassCrypto.unlock()
      addLog(`\n>>> Running official masterPassCrypto.unlock() <<<`);
      const success = await masterPassCrypto.unlock(pwd, userId, false);

      if (success) {
        addLog(`=== VERDICT: UNLOCK SUCCEEDED! Vault is active in memory. ===`);
        toast.success('Direct unlock succeeded!');
      } else {
        addLog(`=== VERDICT: UNLOCK FAILED! Master password did not decrypt any keychain candidate. ===`);
        toast.error('Unlock failed');
      }
    } catch (err: any) {
      addLog(`CRITICAL FATAL PROBE ERROR: ${err?.name || 'Error'}: ${err?.message || String(err)}`);
      console.error('[BareBonesUnlock]', err);
      toast.error(`Error: ${err?.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Direct Masterpass Unlock (Diagnostic)">
      <div className="flex flex-col gap-3">
        <p className="text-xs text-white/50 leading-relaxed font-satoshi">
          Bare-bones first-principles diagnostic: tests key derivation (Argon2id/PBKDF2) and MEK unwrap with real-time logs.
        </p>

        {/* Live Detected Engine Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0A0908] border border-white/5">
          <div className="flex items-center gap-2">
            <span className="text-xs text-white/50 font-medium">Live Detected Engine:</span>
            {detectedEngine.algo === 'Checking' ? (
              <span className="text-[11px] font-mono text-white/40">Detecting…</span>
            ) : detectedEngine.algo === 'Argon2id' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-extrabold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <ShieldCheck className="w-3 h-3" />
                Argon2id (T5 Modern)
              </span>
            ) : detectedEngine.algo === 'PBKDF2' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-extrabold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <ShieldAlert className="w-3 h-3" />
                PBKDF2 (Legacy T4)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-white/5 text-white/40 border border-white/10">
                No Password Credential
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono text-white/40">
            <span>Salt: {detectedEngine.saltBytes}B</span>
            <span>·</span>
            <span>Entries: {detectedEngine.totalEntries}</span>
            <button
              type="button"
              onClick={detectLiveEngine}
              className="text-[10px] text-white/60 hover:text-white underline cursor-pointer"
            >
              Refresh
            </button>
          </div>
        </div>

        <form onSubmit={handleTestUnlock} className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            placeholder="Enter master password to test..."
            value={pwd}
            onChange={(e) => setPwd(e.target.value)}
            disabled={busy}
            className="flex-1 bg-[#0A0908] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-amber-400/50 font-mono"
          />
          <button
            type="submit"
            disabled={busy || !pwd}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-extrabold text-xs shrink-0 cursor-pointer transition-all flex items-center justify-center gap-1.5"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {busy ? 'Testing...' : 'Unlock Direct'}
          </button>
        </form>

        {logs.length > 0 && (
          <div className="flex flex-col gap-2 mt-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono text-white/40 uppercase tracking-wider">
                Probe Output ({logs.length} events)
              </span>
              <button
                type="button"
                onClick={handleCopyLogs}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 px-2.5 py-1 rounded-lg cursor-pointer transition-all"
              >
                {copied ? 'Copied!' : 'Copy Full Logs'}
              </button>
            </div>
            <div className="p-3 bg-[#0A0908] border border-white/5 rounded-xl font-mono text-[11px] text-white/70 flex flex-col gap-1 max-h-64 overflow-y-auto whitespace-pre-wrap select-all">
              {logs.map((log, idx) => (
                <div
                  key={idx}
                  className={
                    log.includes('SUCCESS')
                      ? 'text-emerald-400 font-bold'
                      : log.includes('ERROR') || log.includes('FAILED') || log.includes('FATAL')
                      ? 'text-red-400 font-bold'
                      : log.includes('>>>')
                      ? 'text-amber-400 font-semibold'
                      : ''
                  }
                >
                  {log}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

function PasskeyPreferenceSettings() {
  const { usePasskeysByDefault, setUsePasskeysByDefault } = useAppwriteVault();
  return (
    <Section title="Unlock Preferences">
      <Row
        icon={<Fingerprint className="w-4 h-4" />}
        title="Prefer passkeys by default"
        meta="Automatically prompt passkey verification for sudo unlock modal"
        trailing={
          <button
            type="button"
            onClick={() => setUsePasskeysByDefault(!usePasskeysByDefault)}
            className={`py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border-none transition-all ${
              usePasskeysByDefault
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'bg-white/5 text-white/40 hover:text-white hover:bg-white/10'
            }`}
          >
            {usePasskeysByDefault ? 'Enabled' : 'Disabled'}
          </button>
        }
      />
    </Section>
  );
}

type PasskeyEntry = {
  $id: string;
  $createdAt?: string;
  authPasskey?: boolean;
  params?: {
    name?: string;
    created?: string;
    transports?: string[];
    rpId?: string;
    prf?: boolean;
  };
};

type Props = {
  isUnlocked: boolean;
  hasMasterpass?: boolean | null;
  isArgon?: boolean | null;
  isAuthPassConfigured?: boolean;
  masterpassChangedAt?: string | null;
  onLockVault: () => void;
  onUnlockVault: () => void;
  onSetupVault?: () => void;
  onManageVault?: () => void;
  onChangeMasterpass?: () => void;
  onResetVault?: () => void;
  loadingPasskeys: boolean;
  passkeyEntries: PasskeyEntry[];
  onAddPasskey: () => void;
  onRemovePasskey: (id: string) => void;
  accountMfaEnabled: boolean;
  mfaFactors: { email?: boolean; totp?: boolean; passkey?: boolean; mfaEnabled?: boolean } | null;
  onManageMfa: () => void;
};

function passkeyCreatedAt(pk: PasskeyEntry): string | null {
  return pk.params?.created || pk.$createdAt || null;
}

function passkeyDeviceKind(pk: PasskeyEntry): string {
  const transports = pk.params?.transports || [];
  if (transports.includes('internal') || transports.includes('hybrid')) return 'This device';
  if (transports.some((t) => ['usb', 'nfc', 'ble'].includes(t))) return 'Security key';
  return 'Passkey';
}

function passkeyUseLabels(pk: PasskeyEntry): string[] {
  const labels: string[] = ['Unlock'];
  if (pk.authPasskey) labels.unshift('Sign in');
  return labels;
}

/** Continuous ash panel — one fill; nested pieces bring their own surface. */
function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[22px] bg-[#161412] border-2 border-white/20 p-5 space-y-3.5 shadow-xl">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/70 font-satoshi">
          {title}
        </h3>
        {action}
      </div>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

function Row({
  icon,
  title,
  meta,
  trailing,
}: {
  icon: React.ReactNode;
  title: string;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-[#0A0908] border-2 border-white/15 px-3.5 py-3.5 hover:border-white/30 transition-colors">
      <div className="p-2 rounded-xl bg-[#161412] border-2 border-white/20 text-[#6366F1] shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-white truncate">{title}</p>
        {meta ? <div className="mt-1 text-[11px] text-white/40 font-satoshi">{meta}</div> : null}
      </div>
      {trailing}
    </div>
  );
}

type MasterpassSyncStatus = {
  hasVault: boolean;
  hasCredential: boolean;
  synced: boolean;
};

/**
 * Dual-use password: the vault master password doubles as the account
 * sign-in password. It is always on; this section is purely informational
 * until the credential row needs syncing.
 */
function AccountPasswordSection() {
  const { requestSudo } = useSudo();
  const [status, setStatus] = useState<MasterpassSyncStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = React.useCallback(async () => {
    try {
      setStatus(await getMasterpassSyncStatusAction());
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const synced = Boolean(status?.synced);
  const hasVault = Boolean(status?.hasVault);
  const canSync = hasVault && !synced;

  const title = loading
    ? 'Checking account password…'
    : !status
      ? 'Account password status unavailable'
      : synced
        ? 'Sign-in password synced'
        : hasVault
          ? 'Sign-in password not synced'
          : 'No vault password yet';

  const meta = loading
    ? 'Comparing your vault password with your sign-in password.'
    : !status
      ? 'Reconnect to check whether your sign-in password matches your vault.'
      : synced
        ? 'Your vault password and account password are the same. Nothing to do.'
        : hasVault
          ? 'Confirm your master password once to make it your sign-in password.'
          : 'Set up a vault password first; it becomes your sign-in password too.';

  return (
    <Section title="Account password">
      <Row
        icon={<KeyRound className="w-4 h-4" />}
        title="One password for vault and sign-in"
        meta="The password that unlocks your vault is the same one that signs you in. Always on — it cannot be turned off."
        trailing={
          <span className="shrink-0 text-[10px] font-bold text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
            Always on
          </span>
        }
      />
      <Row
        icon={
          synced ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          )
        }
        title={title}
        meta={meta}
        trailing={
          loading ? (
            <RefreshCw className="w-4 h-4 animate-spin text-white/30 shrink-0" />
          ) : synced ? (
            <span className="shrink-0 text-[10px] font-bold text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
              Synced
            </span>
          ) : canSync ? (
            <button
              type="button"
              onClick={() =>
                requestSudo({
                  intent: 'sync-password',
                  purpose:
                    'Confirm your master password to make it your account sign-in password. Only the master password can complete this sync.',
                  forcePrompt: true,
                  onSuccess: () => void load(),
                })
              }
              className="shrink-0 py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-[#6366F1]/40 bg-[#6366F1]/10 text-[#6366F1] hover:bg-[#6366F1]/20 transition-all"
            >
              Unlock to sync
            </button>
          ) : null
        }
      />
    </Section>
  );
}

export function SecurityTab({
  isUnlocked,
  hasMasterpass,
  isArgon,
  isAuthPassConfigured,
  masterpassChangedAt,
  onLockVault,
  onUnlockVault,
  onSetupVault,
  onManageVault,
  onChangeMasterpass,
  onResetVault,
  loadingPasskeys,
  passkeyEntries,
  onAddPasskey,
  onRemovePasskey,
  accountMfaEnabled,
  mfaFactors,
  onManageMfa,
}: Props) {
  const { devMode } = useDevMode();

  // Account has configured vault if masterpass exists or passkey entries exist
  const hasPasskey = Array.isArray(passkeyEntries) && passkeyEntries.length > 0;
  const vaultLoading = hasMasterpass === null && loadingPasskeys;

  // Managed-only accounts are fully usable; offer to take ownership instead of
  // asking for a current master password they never chose.
  const [managedOnly, setManagedOnly] = useState(false);
  const [managedStatusLoaded, setManagedStatusLoaded] = useState(false);
  const [managedStatus, setManagedStatus] = useState<{
    enabled: boolean;
    managed: boolean;
    legacy: boolean;
    needsMint: boolean;
    personalKeychain: boolean;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void import('@/lib/actions/secure-ops/byok-convenience')
      .then(({ getManagedConvenienceStatusAction }) => getManagedConvenienceStatusAction())
      .then((status) => {
        if (!active) return;
        setManagedStatus(status || null);
        setManagedOnly(Boolean(status?.enabled && !status?.personalKeychain));
        setManagedStatusLoaded(true);
      })
      .catch(() => {
        if (active) setManagedStatusLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // If the vault is unlocked while this page checks the status, finish the
  // managed keychain setup right away — same idempotent mint the unlock path
  // runs. Never mints while locked: the MEK only leaves the device on active
  // unlock (or this check, which requires an unlocked vault).
  useEffect(() => {
    if (!managedStatus || managedStatus.managed || !managedStatus.needsMint || !isUnlocked) return;
    void (async () => {
      try {
        const { masterPassCrypto } = await import('@/lib/masterpass-crypto');
        const { ensureManagedConvenienceAction } = await import(
          '@/lib/actions/secure-ops/byok-convenience'
        );
        const rawMek = await masterPassCrypto.exportKey();
        if (!rawMek) return;
        const bytes = new Uint8Array(rawMek);
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        bytes.fill(0);
        await ensureManagedConvenienceAction({ rawUserMekBase64: btoa(binary) });
        setManagedStatus((prev) => (prev ? { ...prev, managed: true, needsMint: false } : prev));
      } catch {
        // Offline or session hiccup — the next unlock retries.
      }
    })();
  }, [managedStatus, isUnlocked]);

  const vaultSetup = hasMasterpass === true || hasPasskey || managedOnly;
  const needsSetup =
    managedStatusLoaded && !managedOnly && hasMasterpass === false && !hasPasskey && !loadingPasskeys;

  return (
    <div className="flex flex-col gap-4 pb-24 w-full max-w-[1440px] text-white">
      <Section
        title="Vault"
        action={
          managedOnly ? (
            <button
              type="button"
              onClick={onSetupVault}
              className="py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border-none bg-[#6366F1] text-white hover:bg-[#5254E8]"
            >
              Set up password
            </button>
          ) : vaultSetup ? (
            <button
              type="button"
              onClick={isUnlocked ? onLockVault : onUnlockVault}
              className={`py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border-none transition-all ${
                isUnlocked ? 'bg-amber-500 text-black' : 'bg-[#6366F1] text-white hover:bg-[#5254E8]'
              }`}
            >
              {isUnlocked ? 'Lock' : 'Unlock'}
            </button>
          ) : needsSetup ? (
            <button
              type="button"
              onClick={onSetupVault}
              className="py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border-none bg-[#6366F1] text-white hover:bg-[#5254E8]"
            >
              Set up vault
            </button>
          ) : null
        }
      >
        {/* Lock / unlock status */}
        <Row
          icon={isUnlocked ? <LockOpen className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          title={
            vaultLoading
              ? 'Checking vault…'
              : managedOnly
              ? 'Managed unlock active'
              : needsSetup
              ? 'Master password not configured'
              : isUnlocked
              ? 'Vault unlocked'
              : 'Vault locked'
          }
          meta={
            vaultLoading
              ? 'Verifying status…'
              : managedOnly
              ? `${getPublicProductName()} holds a sealed copy of your vault key. Set your own master password to take full control.`
              : needsSetup
              ? 'Set up a master password to encrypt your credentials, keychains, and private ideas'
              : isUnlocked
              ? 'Decrypted encryption key active in memory'
              : 'Locked with your master password or passkey'
          }
          trailing={
            managedOnly ? (
              <button
                type="button"
                onClick={onSetupVault}
                className="shrink-0 py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-[#6366F1]/40 bg-[#6366F1]/10 text-[#6366F1] hover:bg-[#6366F1]/20 transition-all"
              >
                Set up password
              </button>
            ) : needsSetup && !vaultLoading ? (
              <button
                type="button"
                onClick={onSetupVault}
                className="shrink-0 py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-[#6366F1]/40 bg-[#6366F1]/10 text-[#6366F1] hover:bg-[#6366F1]/20 transition-all"
              >
                Set up vault
              </button>
            ) : vaultSetup ? (
              <button
                type="button"
                onClick={onChangeMasterpass || onManageVault}
                className="shrink-0 py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-white/[0.08] bg-white/5 text-white/70 hover:text-white hover:bg-white/10 transition-all"
              >
                Change password
              </button>
            ) : null
          }
        />

        {/* Encryption engine */}
        {vaultSetup && (() => {
          const isEngineArgon = Boolean(isArgon);
          return (
            <Row
              icon={
                isEngineArgon ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                )
              }
              title={isEngineArgon ? 'T5 Argon2id engine' : 'Legacy T4 engine'}
              meta={
                isEngineArgon
                  ? 'Argon2id 64MB/3 iterations — maximum security'
                  : 'Older encryption engine — upgrade available'
              }
              trailing={
                !isEngineArgon ? (
                  <button
                    type="button"
                    onClick={onManageVault}
                    className="shrink-0 flex items-center gap-1 py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-amber-500/30 bg-amber-500/10 text-amber-400"
                  >
                    <ArrowUpCircle className="w-3 h-3" />
                    Upgrade
                  </button>
                ) : (
                  <span className="text-[10px] font-bold text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                    Latest
                  </span>
                )
              }
            />
          );
        })()}

        {/* Master password info & sign-in status */}
        {vaultSetup && (
          <Row
            icon={<Clock className="w-4 h-4" />}
            title="Master password details"
            meta={
              masterpassChangedAt ? (
                <>
                  Last changed{' '}
                  {formatDateWithFallback(masterpassChangedAt, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                  {' · '}
                  {isAuthPassConfigured ? 'Used for sign-in' : 'Vault encryption only'}
                </>
              ) : (
                isAuthPassConfigured ? 'Configured for sign-in & encryption' : 'Configured for vault encryption'
              )
            }
          />
        )}
      </Section>

      <AccountPasswordSection />

      {/* First-principles direct unlock diagnostic */}
      {devMode && <BareBonesMasterpassUnlock />}

      <Section
        title="Passkeys"
        action={
          <button
            type="button"
            onClick={onAddPasskey}
            className="inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#0A0908] border border-white/[0.08] text-white/80 text-[11px] font-extrabold cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add
          </button>
        }
      >
        {loadingPasskeys ? (
          <div className="py-8 flex justify-center">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#6366F1]" />
          </div>
        ) : passkeyEntries.length === 0 ? (
          <button
            type="button"
            onClick={onAddPasskey}
            className="w-full flex items-center gap-3 rounded-[16px] bg-[#0A0908] border border-dashed border-white/10 px-3 py-4 text-left cursor-pointer"
          >
            <div className="p-2 rounded-xl bg-[#161412] border border-white/[0.06] text-[#6366F1]">
              <Fingerprint className="w-4 h-4" />
            </div>
            <span className="text-sm font-bold text-white/70">Add a passkey</span>
          </button>
        ) : (
          passkeyEntries.map((pk) => {
            const created = passkeyCreatedAt(pk);
            return (
              <Row
                key={pk.$id}
                icon={<Fingerprint className="w-4 h-4" />}
                title={pk.params?.name || 'Device passkey'}
                meta={
                  <span className="flex flex-wrap gap-x-2 gap-y-0.5">
                    <span>{passkeyUseLabels(pk).join(' · ')}</span>
                    <span>{passkeyDeviceKind(pk)}</span>
                    {created ? (
                      <span>
                        {formatDateWithFallback(created, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    ) : null}
                  </span>
                }
                trailing={
                  <button
                    type="button"
                    onClick={() => onRemovePasskey(pk.$id)}
                    className="p-2 rounded-lg bg-[#161412] border border-red-500/20 text-red-400 cursor-pointer shrink-0"
                    aria-label="Remove passkey"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                }
              />
            );
          })
        )}
      </Section>

      <PasskeyPreferenceSettings />

      <UnlockOnDemandSettings />

      <HardVerificationSettings />

      <RememberUnlockSettings />

      <AgentByokSettings />

      <FlowInstallSecuritySettings />

      {/* Redesigned 2FA Section connected to Better Auth */}
      <section className="rounded-[22px] bg-[#161412] border-2 border-white/20 p-5 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-white font-satoshi">
                Two-Factor Authentication (2FA)
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border ${
                  accountMfaEnabled || mfaFactors?.mfaEnabled
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                }`}
              >
                {accountMfaEnabled || mfaFactors?.mfaEnabled ? (
                  <>
                    <ShieldCheck className="w-3 h-3 text-emerald-400" />
                    Protected
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3 h-3 text-amber-400" />
                    Disabled
                  </>
                )}
              </span>
            </div>
            <p className="text-[11px] text-white/50 font-satoshi mt-0.5">
              Require a second step — a code from an authenticator app or an emailed code — when signing in.
            </p>
          </div>

          <button
            type="button"
            onClick={onManageMfa}
            className={`shrink-0 py-2 px-4 rounded-xl text-xs font-extrabold cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
              accountMfaEnabled || mfaFactors?.mfaEnabled
                ? 'bg-[#161412] hover:bg-white/10 text-white border-2 border-white/20'
                : 'bg-[#6366F1] hover:bg-[#5254E8] text-white border-2 border-[#6366F1] shadow-lg shadow-[#6366F1]/20'
            }`}
          >
            {accountMfaEnabled || mfaFactors?.mfaEnabled ? 'Manage 2FA Settings' : 'Set Up 2FA Now'}
          </button>
        </div>

        {/* Status banner */}
        <div
          className={`p-3.5 rounded-[16px] border flex items-center justify-between gap-3 ${
            accountMfaEnabled || mfaFactors?.mfaEnabled
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
              : 'bg-[#0A0908] border-white/10 text-white/60'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-xl shrink-0 ${
                accountMfaEnabled || mfaFactors?.mfaEnabled
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-white/5 text-white/40'
              }`}
            >
              {accountMfaEnabled || mfaFactors?.mfaEnabled ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
            </div>
            <div className="text-xs">
              <p className="font-bold text-white">
                {accountMfaEnabled || mfaFactors?.mfaEnabled
                  ? 'Two-Factor Authentication is Active'
                  : 'Your account is currently using single-factor password verification'}
              </p>
              <p className="text-[11px] text-white/50 mt-0.5 font-satoshi">
                {accountMfaEnabled || mfaFactors?.mfaEnabled
                  ? 'Sensitive operations, new device logins, and vault recovery require 2FA verification.'
                  : 'Enable 2FA to prevent unauthorized access even if your password is compromised.'}
              </p>
            </div>
          </div>
        </div>

        {/* 2FA Factors Grid */}
        <div className="grid grid-cols-1 gap-2.5">
          {/* TOTP Authenticator App */}
          <div
            onClick={onManageMfa}
            className="flex items-center justify-between gap-3 rounded-[16px] bg-[#0A0908] border-2 border-white/15 px-3.5 py-3 hover:border-white/30 transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-[#161412] border-2 border-white/20 text-[#6366F1] shrink-0 group-hover:scale-105 transition-transform">
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-white">Authenticator App (TOTP)</p>
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/5 text-white/50 border border-white/10 font-semibold">
                    Recommended
                  </span>
                </div>
                <p className="text-[11px] text-white/40 font-satoshi truncate">
                  Google Authenticator, 1Password, Aegis, Bitwarden, or Authy
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded border ${
                  mfaFactors?.totp
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-white/5 text-white/35 border-white/10'
                }`}
              >
                {mfaFactors?.totp ? 'Enabled' : 'Off'}
              </span>
            </div>
          </div>

          {/* Email OTP */}
          <div
            onClick={onManageMfa}
            className="flex items-center justify-between gap-3 rounded-[16px] bg-[#0A0908] border-2 border-white/15 px-3.5 py-3 hover:border-white/30 transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-[#161412] border-2 border-white/20 text-[#6366F1] shrink-0 group-hover:scale-105 transition-transform">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Email Security Code</p>
                <p className="text-[11px] text-white/40 font-satoshi truncate">
                  One-time 6-digit code emailed to you automatically whenever 2FA is on
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded border ${
                  mfaFactors?.email
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-white/5 text-white/35 border-white/10'
                }`}
              >
                {mfaFactors?.email ? 'Enabled' : 'Off'}
              </span>
            </div>
          </div>

          {/* Passkeys & Biometrics */}
          <div
            onClick={passkeyEntries.length > 0 ? onManageMfa : onAddPasskey}
            className="flex items-center justify-between gap-3 rounded-[16px] bg-[#0A0908] border-2 border-white/15 px-3.5 py-3 hover:border-white/30 transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-[#161412] border-2 border-white/20 text-[#6366F1] shrink-0 group-hover:scale-105 transition-transform">
                <Fingerprint className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Passkeys & Hardware Keys</p>
                <p className="text-[11px] text-white/40 font-satoshi truncate">
                  Touch ID, Face ID, Windows Hello, or physical YubiKeys for biometric 2FA
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {passkeyEntries.length > 0 ? (
                <span className="text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {passkeyEntries.length} {passkeyEntries.length === 1 ? 'Key' : 'Keys'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddPasskey();
                  }}
                  className="py-1 px-2.5 rounded-lg bg-[#6366F1]/10 hover:bg-[#6366F1]/20 text-[#818CF8] text-[10px] font-extrabold border border-[#6366F1]/30 transition-all"
                >
                  + Register
                </button>
              )}
            </div>
          </div>

          {/* Emergency Backup Codes */}
          <div
            onClick={onManageMfa}
            className="flex items-center justify-between gap-3 rounded-[16px] bg-[#0A0908] border-2 border-white/15 px-3.5 py-3 hover:border-white/30 transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-[#161412] border-2 border-white/20 text-[#6366F1] shrink-0 group-hover:scale-105 transition-transform">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Emergency Recovery Codes</p>
                <p className="text-[11px] text-white/40 font-satoshi truncate">
                  Single-use codes created automatically when you turn on 2FA
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded border ${
                  accountMfaEnabled || mfaFactors?.mfaEnabled
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-white/5 text-white/35 border-white/10'
                }`}
              >
                {accountMfaEnabled || mfaFactors?.mfaEnabled ? 'Created with 2FA' : 'Not set'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Managed Keychain */}
      <section className="rounded-[22px] bg-[#161412] border-2 border-white/20 p-5 space-y-3.5 shadow-xl">
        <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-white font-satoshi">
                Managed Keychain
              </h3>
              {!managedStatusLoaded ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border bg-white/5 text-white/40 border-white/10">
                  Checking…
                </span>
              ) : managedStatus?.managed ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  Active
                </span>
              ) : managedStatus?.enabled ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border bg-amber-500/15 text-amber-400 border-amber-500/30">
                  <ShieldAlert className="w-3 h-3 text-amber-400" />
                  Waiting for unlock
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border bg-white/5 text-white/40 border-white/10">
                  Off
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/50 font-satoshi mt-0.5">
              Lets {getPublicProductName()} open your vault on this device without asking for your master password every time.
            </p>
          </div>
        </div>

        <Row
          icon={<KeyRound className="w-4 h-4" />}
          title={
            managedStatus?.managed
              ? 'Your managed keychain is set up'
              : managedStatus?.enabled
                ? 'Activation is automatic'
                : 'Managed unlock is turned off'
          }
          meta={
            !managedStatusLoaded
              ? 'Checking your vault keys…'
              : managedStatus?.managed
                ? 'Unlocks on this device are handled silently and securely. Turn it off from Unlock Preferences above.'
                : managedStatus?.enabled
                  ? managedStatus?.personalKeychain
                    ? 'Unlock your vault once — the managed keychain activates itself during that unlock (or right now, since your vault is already open).'
                    : 'It is created automatically the first time you unlock your vault.'
                  : 'Enable "Unlock on this device" in Unlock Preferences to use a managed keychain.'
          }
        />
      </section>

      {/* Danger Zone — Reset Vault (isolated at bottom) */}
      {vaultSetup && onResetVault && (
        <section className="rounded-[22px] bg-[#161412] border border-red-500/20 p-5 space-y-3.5 mt-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-red-400/80 font-satoshi">
              Danger Zone
            </h3>
          </div>
          <div className="space-y-2.5">
            <Row
              icon={<ShieldAlert className="w-4 h-4 text-red-400" />}
              title="Reset Vault"
              meta="Permanently wipe vault keys and encrypted metadata. Multi-step confirmation required."
              trailing={
                <button
                  type="button"
                  onClick={onResetVault}
                  className="shrink-0 py-1.5 px-3 rounded-lg text-[11px] font-extrabold cursor-pointer border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-all"
                >
                  Reset Vault…
                </button>
              }
            />
          </div>
        </section>
      )}
    </div>
  );
}
