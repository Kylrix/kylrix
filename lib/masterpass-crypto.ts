import { logDebug, logError } from '@/lib/logger';
import { markSudoActive, resetSudo } from '@/lib/sudo-mode';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { ACCOUNT_PASSWORD_MIN_LENGTH } from '@/lib/security/password-policy';

function sameMekBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

// Enhanced crypto configuration for maximum security with optimal performance
class MasterPassCrypto {
  private static instance: MasterPassCrypto;
  private masterKey: CryptoKey | null = null;
  private isUnlocked = false;
  private static readonly DEFAULT_TIMEOUT = 10 * 60 * 1000; // 10 minutes default

  static getInstance(): MasterPassCrypto {
    if (!MasterPassCrypto.instance) {
      MasterPassCrypto.instance = new MasterPassCrypto();
    }
    return MasterPassCrypto.instance;
  }

  // Enhanced configuration constants
  private static readonly PBKDF2_ITERATIONS = 600000; // OWASP 2023 recommendation
  private static readonly SALT_SIZE = 32; // 256-bit salt
  private static readonly IV_SIZE = 16; // 128-bit IV for AES-GCM
  private static readonly KEY_SIZE = 256; // 256-bit key for AES-256

  // Argon2id Parameters
  private static readonly ARGON2_MEMORY = 65536; // 64 MB
  private static readonly ARGON2_ITERATIONS = 3;
  private static readonly ARGON2_PARALLELISM = 4;
  
  private onMigrationStart?: () => void;
  private onMigrationEnd?: (success: boolean) => void;
  private ensureReadyInflight: Promise<boolean> | null = null;
  private serviceWorkerRecoveryInflight: Promise<boolean> | null = null;
  // One canonical-key repair per unlock session. A genuinely undecryptable row
  // (workspace/agent-sealed) must not trigger a server roundtrip per field; a
  // shared promise makes concurrent field failures wait for one repair.
  private canonicalRepair: Promise<boolean> | null = null;

  setMigrationCallbacks(start: () => void, end: (success: boolean) => void) {
      this.onMigrationStart = start;
      this.onMigrationEnd = end;
  }

  // Derive key from master password using Argon2id (Primary)
  private async deriveKeyWithArgon2id(
    password: string,
    salt: Uint8Array): Promise<CryptoKey> {
    const { argon2id } = await import('hash-wasm');
    const hash = await argon2id({
      password,
      salt,
      parallelism: MasterPassCrypto.ARGON2_PARALLELISM,
      iterations: MasterPassCrypto.ARGON2_ITERATIONS,
      memorySize: MasterPassCrypto.ARGON2_MEMORY,
      hashLength: 32, // 256 bits
      outputType: 'binary'});

    return crypto.subtle.importKey(
      "raw",
      hash as any,
      { name: "AES-GCM", length: MasterPassCrypto.KEY_SIZE },
      true,
      ["encrypt", "decrypt", "wrapKey", "unwrapKey"]);
  }

  // Derive key from master password using PBKDF2 (Legacy)
  private async deriveKeyPBKDF2(
    password: string,
    salt: Uint8Array): Promise<CryptoKey> {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveBits", "deriveKey"]);

    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: salt as any,
        iterations: MasterPassCrypto.PBKDF2_ITERATIONS,
        hash: "SHA-256"},
      keyMaterial,
      { name: "AES-GCM", length: MasterPassCrypto.KEY_SIZE },
      true, // Make extractable for passkey functionality
      ["encrypt", "decrypt", "wrapKey", "unwrapKey"]);
  }

  private async deriveKey(
    password: string,
    salt: Uint8Array,
    useArgon = true
  ): Promise<CryptoKey> {
    if (useArgon) {
        return this.deriveKeyWithArgon2id(password, salt);
    }
    return this.deriveKeyPBKDF2(password, salt);
  }

  // Getter for the master key, needed for passkey logic
  getMasterKey(): CryptoKey | null {
    return this.masterKey;
  }

  // Export the raw master key
  async exportKey(): Promise<ArrayBuffer | null> {
    if (!this.masterKey) return null;
    return crypto.subtle.exportKey("raw", this.masterKey);
  }

  // Import a raw key and set it as the master key
  async importKey(keyBytes: ArrayBuffer): Promise<void> {
    this.masterKey = await crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "AES-GCM", length: 256 },
      true, // Make it extractable so it can be re-wrapped
      ["encrypt", "decrypt", "wrapKey", "unwrapKey"]);
    
    // Auto-unlock if we just imported a key (e.g. from SW recovery)
    if (this.masterKey) {
      this.isUnlocked = true;
      try {
        const { ecosystemSecurity } = await import('./ecosystem/security');
        await ecosystemSecurity.importMasterKey(keyBytes);
      } catch {}
    }
  }

  /**
   * Section 1: Volatile MEK Preservation (The "Session Worker")
   * Attempts to recover the MEK from the Service Worker memory.
   */
  async recoverFromServiceWorker(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !navigator.serviceWorker?.controller) {
      return false;
    }
    if (this.serviceWorkerRecoveryInflight) return this.serviceWorkerRecoveryInflight;

    const recovery = new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      // A sleeping Service Worker can hold the reply for seconds. Managed
      // accounts must not wait on it: fall through to the server unlock.
      const timer = setTimeout(() => finish(false), 600);
      const channel = new MessageChannel();
      channel.port1.onmessage = async (event) => {
        clearTimeout(timer);
        if (event.data.type === 'CONTEXT_RECOVERED' && event.data.payload) {
          try {
            const rawMek = event.data.payload as ArrayBuffer;
            // Keep recovery instant: trust the worker copy here and let the
            // one-shot decrypt heal swap in the canonical managed MEK if the
            // worker outlived a reset/rotation and its key is stale.
            await this.importKey(rawMek);
            await ecosystemSecurity.importMasterKey(rawMek);
            await this.unlockWithImportedKey();
            console.log('[MasterPass] Successfully recovered MEK from Service Worker.');
            finish(true);
          } catch (err) {
            console.error('[MasterPass] Failed to import recovered MEK:', err);
            finish(false);
          }
        } else {
          finish(false);
        }
      };

      navigator.serviceWorker.controller?.postMessage({ type: 'RECOVER_CONTEXT' }, [channel.port2]);
    });

    this.serviceWorkerRecoveryInflight = recovery;
    try {
      return await recovery;
    } finally {
      this.serviceWorkerRecoveryInflight = null;
    }
  }

  /**
   * Syncs the current MEK to the Service Worker for reload preservation.
   */
  private async syncToServiceWorker() {
    if (!this.masterKey || typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !navigator.serviceWorker?.controller) return;

    try {
      const rawMek = await crypto.subtle.exportKey('raw', this.masterKey);
      navigator.serviceWorker.controller.postMessage({
        type: 'STORE_CONTEXT',
        payload: rawMek
      });
    } catch (err) {
      console.warn('[MasterPass] Failed to sync MEK to Service Worker:', err);
    }
  }

  // Mark the vault as unlocked and notify ecosystem
  private markAsUnlocked(): void {
    this.isUnlocked = true;
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem("vault_unlocked", Date.now().toString());
      sessionStorage.setItem("kylrix_vault_unlocked", "true");
      sessionStorage.removeItem("vault_login_check");
    }
    markSudoActive();
    
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vault-unlocked"));
    }
  }

  /**
   * Convenience mode is on by default. After a successful unlock we ask the
   * server whether a managed wrapper exists; only when it is missing do we send
   * the raw MEK so the server can mint one. Users who disabled convenience mode
   * are skipped server-side.
   */
  private async ensureManagedConvenience(rawMek: ArrayBuffer): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const {
        getManagedConvenienceStatusAction,
        ensureManagedConvenienceAction,
      } = await import('@/lib/actions/secure-ops/byok-convenience');
      const status = await getManagedConvenienceStatusAction();
      if (!status?.enabled || !status?.needsMint) return;

      const bytes = new Uint8Array(rawMek);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      await ensureManagedConvenienceAction({ rawUserMekBase64: btoa(binary) });
    } catch {
      // Offline or unauthenticated: retried on the next unlock.
    }
  }

  /**
   * Zero-prompt vault readiness for lazy managed accounts.
   *
   * When the vault is locked, ask the server for the managed/legacy MEK. That
   * call also mints a managed wrapper (random 16-char master password) for
   * accounts with no keychain at all, so creating a secret never dead-ends in a
   * setup prompt. Users with a personal keychain but no managed wrapper, or with
   * convenience mode disabled, still fall back to the normal unlock prompt.
   */
  async ensureVaultReadyForUse(): Promise<boolean> {
    if (this.isVaultUnlocked()) return true;
    if (typeof window === 'undefined') return false;
    if (this.ensureReadyInflight) return this.ensureReadyInflight;

    this.ensureReadyInflight = (async () => {
      try {
        const { ensureVaultProvisionedAction } = await import(
          '@/lib/actions/secure-ops/byok-convenience'
        );
        const resolved = await ensureVaultProvisionedAction();
        if (!resolved?.active || !resolved.rawUserMekBase64) return false;

        const bytes = this.decodeBase64(resolved.rawUserMekBase64);
        if (bytes.length !== 32) return false;
        const raw = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer;
        bytes.fill(0);

        // Legacy convenience rows have no managed wrapper yet: adoptRawMek mints
        // one so later unlocks and agent keys never prompt again.
        await this.adoptRawMek(raw);
        return this.isVaultUnlocked();
      } catch {
        return false;
      }
    })().finally(() => {
      this.ensureReadyInflight = null;
    });

    return this.ensureReadyInflight;
  }

  // Unlock a key has been imported (e.g., from passkey)
  async unlockWithImportedKey(): Promise<boolean> {
    this.canonicalRepair = null;
    if (!this.masterKey) {
      logError("Cannot unlock with imported key: key is not present");
      return false;
    }
    try {
      const raw = await crypto.subtle.exportKey("raw", this.masterKey);
      const { ecosystemSecurity } = await import('./ecosystem/security');
      await ecosystemSecurity.importMasterKey(raw);
      void this.ensureManagedConvenience(raw);
    } catch {}
    this.markAsUnlocked();
    await this.syncToServiceWorker();
    return true;
  }

  // Unlock vault with master password (existing vault only — use setupVault for first-time setup)
  async unlock(
    masterPassword: string,
    userId: string,
    isFirstTime: boolean = false): Promise<boolean> {
    this.canonicalRepair = null;
    if (isFirstTime) {
      await this.setupVault(masterPassword, userId);
      return true;
    }

    try {
      const keychainSuccess = await this.unlockWithKeychain(
        masterPassword,
        userId
      );
      if (keychainSuccess) {
        // Local-first check on user document
        const { SecurityEnclave } = await import("@/lib/security/enclave");
        const userDoc = await SecurityEnclave.getUserDoc(userId);
        if (userDoc && !userDoc.masterpass && userDoc.email) {
          const { AppwriteService } = await import("@/lib/data");
          void AppwriteService.setMasterpassFlag(userId, userDoc.email).catch(() => {});
        }

        // Sync with EcosystemSecurity for identity logic
        const rawMek = await crypto.subtle.exportKey("raw", this.masterKey!);
        await ecosystemSecurity.importMasterKey(rawMek);
        void this.ensureManagedConvenience(rawMek);

        // The self-provisioned master password IS the account password. Every
        // successful unlock re-checks the Better Auth credential and updates it
        // if they diverged. The server verifies the vault unwrap before writing.
        try {
          const { syncMasterpassToAccountPassword } = await import("./actions/client-ops");
          await syncMasterpassToAccountPassword(userId, masterPassword)
            .then((res: any) => {
              if (res?.changed) console.log('[Vault] Synced masterpass to account password.');
            })
            .catch((err: any) => console.warn('[Vault] Masterpass sync deferred:', err?.message || err));
        } catch (e) {
          console.warn('[Vault] Failed to trigger masterpass auth sync:', e);
        }

        this.markAsUnlocked();
        await this.syncToServiceWorker();
        return true;
      }

      return false;
    } catch (error: unknown) {
      if ((error as Error).message === 'VAULT_ALREADY_EXISTS') {
          throw error;
      }
      logError("Failed to unlock vault", error as Error);
      return false;
    }
  }

  /** First-time vault setup: creates encrypted keychain entry and unlocks in memory (offline-first). */
  async setupVault(masterPassword: string, userId: string): Promise<void> {
    this.canonicalRepair = null;
    if (masterPassword.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
      throw new Error(`Master password must be at least ${ACCOUNT_PASSWORD_MIN_LENGTH} characters.`);
    }
    try {
      const { SecurityEnclave } = await import('@/lib/security/enclave');
      const localEntries = (await SecurityEnclave.getKeychain(userId).catch(() => [])) || [];
      if (localEntries.some((e: any) => e.type === 'password' && !e.isPending)) {
        logError("[MasterPass] Refusing to initialize: Vault already exists for this user.");
        throw new Error("VAULT_ALREADY_EXISTS");
      }
    } catch (e: any) {
      if (e.message === 'VAULT_ALREADY_EXISTS') throw e;
    }

    // Never mint a second MEK when the server already has this account on a
    // managed keychain: adopt it so existing rows stay readable. Also refuse to
    // overwrite a personal keychain that simply isn't cached on this device.
    let adoptedMek: ArrayBuffer | null = null;
    try {
      const { getManagedConvenienceStatusAction, ensureVaultProvisionedAction } =
        await import('@/lib/actions/secure-ops/byok-convenience');
      const serverStatus = await getManagedConvenienceStatusAction();
      if (serverStatus?.personalKeychain === true) {
        throw new Error('VAULT_ALREADY_EXISTS');
      }
      if (serverStatus?.personalKeychain === false) {
        const provisioned = await ensureVaultProvisionedAction({ replaceBroken: true });
        if (provisioned?.active && provisioned.rawUserMekBase64) {
          const bytes = this.decodeBase64(provisioned.rawUserMekBase64);
          if (bytes.length === 32) {
            adoptedMek = bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            ) as ArrayBuffer;
          }
        }
      }
    } catch (e: any) {
      if (e?.message === 'VAULT_ALREADY_EXISTS') throw e;
      // Offline or unauthenticated: proceed with a local random MEK.
    }

    this.masterKey = adoptedMek
      ? await crypto.subtle.importKey(
          'raw',
          adoptedMek,
          { name: 'AES-GCM', length: 256 },
          true,
          ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'],
        )
      : await this.generateRandomMEK();
    await this.createKeychainEntry(this.masterKey, masterPassword, userId, true, false, true);

    const rawMek = await crypto.subtle.exportKey("raw", this.masterKey!);
    await ecosystemSecurity.importMasterKey(rawMek);
    void this.ensureManagedConvenience(rawMek);

    // Opportunistically synchronize MasterPass to Appwrite account password
    try {
      const { syncMasterpassToAccountPassword } = await import("./actions/client-ops");
      syncMasterpassToAccountPassword(userId, masterPassword)
        .then(() => console.log('[Vault] Synchronized masterpass to account password during setup.'))
        .catch((err: any) => console.warn('[Vault] Masterpass sync deferred during setup:', err));
    } catch (e) {
      console.warn('[Vault] Failed to initiate account password sync:', e);
    }

    this.markAsUnlocked();
    await this.syncToServiceWorker();
  }

  // Change master password (re-wrap MEK)
  async changeMasterPassword(newPassword: string, userId: string): Promise<void> {
    if (!this.masterKey) {
      throw new Error("Vault is locked");
    }
    if (newPassword.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
      throw new Error(`Master password must be at least ${ACCOUNT_PASSWORD_MIN_LENGTH} characters.`);
    }

    const rawMek = await crypto.subtle.exportKey("raw", this.masterKey);
    const freshSalt = crypto.getRandomValues(new Uint8Array(MasterPassCrypto.SALT_SIZE));
    const freshAuthKey = await this.deriveKey(newPassword, freshSalt, true);
    const freshIv = crypto.getRandomValues(new Uint8Array(MasterPassCrypto.IV_SIZE));
    const freshEncryptedMek = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: freshIv },
      freshAuthKey,
      rawMek
    );

    // MANDATORY ROUNDTRIP INTEGRITY CHECK
    const testDecrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: freshIv },
      freshAuthKey,
      freshEncryptedMek
    );
    if (!testDecrypted || testDecrypted.byteLength !== rawMek.byteLength) {
      throw new Error("KEYCHAIN_ENCRYPTION_VERIFICATION_FAILED: Encrypted MEK failed in-memory roundtrip validation");
    }

    const freshCombined = new Uint8Array(freshIv.length + freshEncryptedMek.byteLength);
    freshCombined.set(freshIv);
    freshCombined.set(new Uint8Array(freshEncryptedMek), freshIv.length);

    const wrappedKeyBase64 = btoa(String.fromCharCode(...freshCombined));
    const saltBase64 = btoa(String.fromCharCode(...freshSalt));
    const paramsJson = JSON.stringify({
      memory: MasterPassCrypto.ARGON2_MEMORY,
      iterations: MasterPassCrypto.ARGON2_ITERATIONS,
      parallelism: MasterPassCrypto.ARGON2_PARALLELISM,
      algo: "Argon2id"
    });

    try {
      const { upgradeKeychainToArgon } = await import("./actions/client-ops");
      const res = await upgradeKeychainToArgon({
        userId,
        wrappedKey: wrappedKeyBase64,
        salt: saltBase64,
        params: paramsJson,
      });

      if (res?.success) {
        const { SecurityEnclave } = await import('@/lib/security/enclave');
        await SecurityEnclave.setKeychain(userId, []);
      } else {
        await this.createKeychainEntry(this.masterKey, newPassword, userId);
      }
    } catch {
      await this.createKeychainEntry(this.masterKey, newPassword, userId);
    }

    // A masterpass change IS an account password change: mirror it immediately.
    try {
      const { syncMasterpassToAccountPassword } = await import("./actions/client-ops");
      await syncMasterpassToAccountPassword(userId, newPassword)
        .then(() => console.log('[Vault] Synced masterpass change to account password.'))
        .catch((err: any) => console.warn('[Vault] Masterpass sync on change deferred:', err?.message || err));
    } catch (e) {
      console.warn('[Vault] Failed to trigger masterpass auth sync on change:', e);
    }
  }

  // Generate a random Master Encryption Key (MEK)
  private async generateRandomMEK(): Promise<CryptoKey> {
    return await crypto.subtle.generateKey(
      {
        name: "AES-GCM",
        length: 256},
      true,
      ["encrypt", "decrypt", "wrapKey", "unwrapKey"]
    );
  }

  private decodeBase64(base64: string): Uint8Array {
      try {
          const normalized = base64.replace(/-/g, '+').replace(/_/g, '/');
          const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
          const binary = atob(padded);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
          }
          return bytes;
      } catch {
          return new Uint8Array(0);
      }
  }

  /**
   * Read the server-canonical managed MEK without minting anything. Used to
   * validate/repair a browser key that no longer opens the rows (stale service
   * worker copy after a reset). Never provisions: minting here would create a
   * fresh MEK over rows sealed with the original one.
   */
  private async resolveCanonicalManagedMek(): Promise<ArrayBuffer | null> {
    try {
      const { resolveConvenienceMekAction } = await import('@/lib/actions/secure-ops/byok-convenience');
      const resolved = await resolveConvenienceMekAction();
      if (!resolved?.active || !resolved.rawUserMekBase64) return null;
      const bytes = this.decodeBase64(resolved.rawUserMekBase64);
      if (bytes.length !== 32) return null;
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    } catch {
      return null;
    }
  }

  /** Install a raw MEK into both unlock layers and persist it for reloads. */
  private async adoptRawMek(raw: ArrayBuffer, opts?: { mintWrapper?: boolean }): Promise<void> {
    this.masterKey = await crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'],
    );
    await ecosystemSecurity.importMasterKey(raw);
    this.markAsUnlocked();
    if (opts?.mintWrapper !== false) void this.ensureManagedConvenience(raw);
    await this.syncToServiceWorker();
  }

  // Unlock using the Keychain architecture
  private async unlockWithKeychain(password: string, userId: string): Promise<boolean> {
    try {
      let keychainEntry = await ecosystemSecurity.fetchKeychain(userId);

      if (!keychainEntry) {
        return false; // No keychain entry found
      }

      const { normalizeKeychainRow } = await import("@/lib/vault/normalize-keychain");
      keychainEntry = normalizeKeychainRow(keychainEntry);
      if (!keychainEntry || !keychainEntry.wrappedKey || !keychainEntry.salt) {
        return false;
      }

      // Deterministic Argon2id detection: check explicit boolean, 32-byte salt length, or JSON string/object param
      const salt = this.decodeBase64(keychainEntry.salt);
      const isArgonBySalt = salt.length === MasterPassCrypto.SALT_SIZE;
      const isArgonByParam = typeof keychainEntry.params === 'string'
        ? keychainEntry.params.includes("Argon2id")
        : (keychainEntry.params?.algo === 'Argon2id' || !!keychainEntry.params?.memory);
      
      let isArgon = Boolean(keychainEntry.isArgon || isArgonBySalt || isArgonByParam);

      logDebug(`[Vault] Unlocking with ${isArgon ? "Argon2id" : "Legacy PBKDF2"}...`);
      let authKey = await this.deriveKey(password, salt, isArgon);

      // Unwrap the MEK
      const wrappedKeyBytes = this.decodeBase64(keychainEntry.wrappedKey);

      // Extract IV (first 16 bytes)
      const iv = wrappedKeyBytes.slice(0, MasterPassCrypto.IV_SIZE);
      const ciphertext = wrappedKeyBytes.slice(MasterPassCrypto.IV_SIZE);

      let decryptedMek: ArrayBuffer | null = null;
      let usedFallbackPBKDF2 = false;

      try {
        decryptedMek = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: iv },
          authKey,
          ciphertext
        );
      } catch (_primaryErr) {
        // Safe fallback: If primary failed and we assumed Argon2id, test legacy PBKDF2 derivation ONCE
        if (isArgon) {
          try {
            logDebug("[Vault] Primary Argon2id unlock failed. Trying legacy PBKDF2 fallback...");
            const fallbackKey = await this.deriveKey(password, salt, false);
            decryptedMek = await crypto.subtle.decrypt(
              { name: "AES-GCM", iv: iv },
              fallbackKey,
              ciphertext
            );
            if (decryptedMek) {
              usedFallbackPBKDF2 = true;
            }
          } catch (_fallbackErr) {}
        }
      }

      // JIT Recovery: If initial local decrypt failed or was missing, attempt immediate remote sync
      if (!decryptedMek && typeof navigator !== 'undefined' && navigator.onLine !== false) {
        try {
          logDebug("[Vault] Local unwrap failed. Attempting JIT remote sync of keychain...");
          const { SecurityEnclave } = await import('@/lib/security/enclave');
          await SecurityEnclave.hydrateFromRemote(userId, { force: true });
          const { AppwriteService } = await import('@/lib/data');
          const freshEntries = await AppwriteService.listKeychainEntries(userId).catch(() => []);
          const passwordEntries = freshEntries.filter((r: any) => r.type === 'password');

          for (const entry of passwordEntries) {
            if (!entry.wrappedKey || !entry.salt) continue;
            const entrySalt = this.decodeBase64(entry.salt);
            const isArgonCheck = Boolean(
              entry.isArgon ||
              (typeof entry.params === 'string' && entry.params.includes('Argon2id')) ||
              entry.params?.algo === 'Argon2id'
            );

            const candidateKeyBytes = this.decodeBase64(entry.wrappedKey);
            if (candidateKeyBytes.length <= MasterPassCrypto.IV_SIZE) continue;
            const candidateIv = candidateKeyBytes.slice(0, MasterPassCrypto.IV_SIZE);
            const candidateCiphertext = candidateKeyBytes.slice(MasterPassCrypto.IV_SIZE);

            for (const tryArgon of (isArgonCheck ? [true, false] : [false, true])) {
              try {
                const freshAuthKey = await this.deriveKey(password, entrySalt, tryArgon);
                const testMek = await crypto.subtle.decrypt(
                  { name: 'AES-GCM', iv: candidateIv },
                  freshAuthKey,
                  candidateCiphertext
                );
                if (testMek) {
                  decryptedMek = testMek;
                  keychainEntry = entry;
                  isArgon = tryArgon;
                  usedFallbackPBKDF2 = !tryArgon && isArgonCheck;
                  logDebug('[Vault] JIT recovery unwrap succeeded.');
                  break;
                }
              } catch {}
            }
            if (decryptedMek) break;
          }
        } catch (recoveryErr) {
          logDebug('[Vault] Recovery sync failed:', { error: String(recoveryErr) });
        }
      }

      if (!decryptedMek) return false;

      // Import the verified MEK
      this.masterKey = await crypto.subtle.importKey(
        "raw",
        decryptedMek,
        { name: "AES-GCM", length: 256 },
        true,
        ["encrypt", "decrypt", "wrapKey", "unwrapKey"]
      );

      // Cleanse stale boolean and update Enclave state
      try {
        const { SecurityEnclave } = await import('@/lib/security/enclave');
        await SecurityEnclave.touchMeta(userId, {
          hasMasterpass: true,
          keychainCount: Math.max(1, (await SecurityEnclave.getKeychain(userId)).length),
        });
      } catch {}

      // --- SEAMLESS MIGRATION: Trigger ONLY after confirmed PBKDF2 unlock ---
      if (!isArgon || usedFallbackPBKDF2) {
          logDebug("[Migration] Confirmed legacy PBKDF2 unlock. Initializing Double-Lock upgrade...");
          this.onMigrationStart?.();
          
          // Failsafe: Store encrypted RAM backup
          const backupId = `kylrix_mek_backup_${userId}`;
          const rawMek = await crypto.subtle.exportKey("raw", this.masterKey!);
          const backupSecret = crypto.getRandomValues(new Uint8Array(32));
          
          try {
              // Encrypt backup for sessionStorage
              const backupIv = crypto.getRandomValues(new Uint8Array(16));
              const backupKey = await crypto.subtle.importKey("raw", backupSecret, { name: "AES-GCM" }, false, ["encrypt"]);
              const encryptedBackup = await crypto.subtle.encrypt({ name: "AES-GCM", iv: backupIv }, backupKey, rawMek);
              const combinedBackup = new Uint8Array(backupIv.length + encryptedBackup.byteLength);
              combinedBackup.set(backupIv);
              combinedBackup.set(new Uint8Array(encryptedBackup), backupIv.length);
              
              sessionStorage.setItem(backupId, btoa(String.fromCharCode(...combinedBackup)));
              
              // Derive fresh Argon2id key and wrap MEK
              const freshSalt = crypto.getRandomValues(new Uint8Array(MasterPassCrypto.SALT_SIZE));
              const freshAuthKey = await this.deriveKey(password, freshSalt, true);
              const freshIv = crypto.getRandomValues(new Uint8Array(MasterPassCrypto.IV_SIZE));
              const freshEncryptedMek = await crypto.subtle.encrypt(
                { name: "AES-GCM", iv: freshIv },
                freshAuthKey,
                rawMek
              );

              // MANDATORY ROUNDTRIP INTEGRITY CHECK
              const testDecrypted = await crypto.subtle.decrypt(
                { name: "AES-GCM", iv: freshIv },
                freshAuthKey,
                freshEncryptedMek
              );
              if (!testDecrypted || testDecrypted.byteLength !== rawMek.byteLength) {
                throw new Error("KEYCHAIN_ENCRYPTION_VERIFICATION_FAILED: Encrypted MEK failed in-memory roundtrip validation");
              }

              const freshCombined = new Uint8Array(freshIv.length + freshEncryptedMek.byteLength);
              freshCombined.set(freshIv);
              freshCombined.set(new Uint8Array(freshEncryptedMek), freshIv.length);

              const wrappedKeyBase64 = btoa(String.fromCharCode(...freshCombined));
              const saltBase64 = btoa(String.fromCharCode(...freshSalt));
              const paramsJson = JSON.stringify({
                memory: MasterPassCrypto.ARGON2_MEMORY,
                iterations: MasterPassCrypto.ARGON2_ITERATIONS,
                parallelism: MasterPassCrypto.ARGON2_PARALLELISM,
                algo: "Argon2id"
              });

              // Execute atomic multi-table transaction
              const { upgradeKeychainToArgon } = await import("./actions/client-ops");
              const res = await upgradeKeychainToArgon({
                userId,
                wrappedKey: wrappedKeyBase64,
                salt: saltBase64,
                params: paramsJson,
              });

              if (res?.success) {
                const { SecurityEnclave } = await import('@/lib/security/enclave');
                await SecurityEnclave.setKeychain(userId, []);
              }

              logDebug("[Migration] Successfully upgraded to Argon2id via atomic transaction.");
              sessionStorage.removeItem(backupId); // Purge backup immediately
              this.onMigrationEnd?.(true);
          } catch (err) {
              logError("[Migration] Failure during Double-Lock upgrade. Existing row preserved.", err as Error);
              this.onMigrationEnd?.(false);
          }
      }

      return true;
    } catch (error: unknown) {
      logError("Error in unlockWithKeychain", error as Error);
      return false;
    }
  }

  // Create a new keychain entry (wraps the MEK with the password)
  private async createKeychainEntry(mek: CryptoKey, password: string, userId: string, useArgon = true, isPending = false, authPass = true): Promise<any> {
    try {
      const { AppwriteService } = await import("@/lib/data");

      // Generate new random salt for the AuthKey
      const salt = crypto.getRandomValues(new Uint8Array(MasterPassCrypto.SALT_SIZE));
      const authKey = await this.deriveKey(password, salt, useArgon);

      // Export MEK to raw bytes
      const mekBytes = await crypto.subtle.exportKey("raw", mek);

      // Encrypt (Wrap) the MEK with AuthKey
      const iv = crypto.getRandomValues(new Uint8Array(MasterPassCrypto.IV_SIZE));
      const encryptedMek = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: iv },
        authKey,
        mekBytes
      );

      // MANDATORY ROUNDTRIP INTEGRITY CHECK
      const testDecrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv },
        authKey,
        encryptedMek
      );
      if (!testDecrypted || testDecrypted.byteLength !== mekBytes.byteLength) {
        throw new Error("KEYCHAIN_ENCRYPTION_VERIFICATION_FAILED: Encrypted MEK failed in-memory roundtrip validation");
      }

      // Combine IV + Encrypted MEK
      const combined = new Uint8Array(iv.length + encryptedMek.byteLength);
      combined.set(iv);
      combined.set(new Uint8Array(encryptedMek), iv.length);

      const wrappedKeyBase64 = btoa(String.fromCharCode(...combined));
      const saltBase64 = btoa(String.fromCharCode(...salt));
      const paramsJson = JSON.stringify(useArgon ? {
        memory: MasterPassCrypto.ARGON2_MEMORY,
        iterations: MasterPassCrypto.ARGON2_ITERATIONS,
        parallelism: MasterPassCrypto.ARGON2_PARALLELISM,
        algo: "Argon2id"
      } : {
        iterations: MasterPassCrypto.PBKDF2_ITERATIONS,
        algo: "SHA-256"
      });

      const localEntry = {
        $id: `keychain_${userId}_password`,
        id: `keychain_${userId}_password`,
        userId,
        type: 'password',
        credentialId: null,
        wrappedKey: wrappedKeyBase64,
        salt: saltBase64,
        isArgon: useArgon,
        isPending: isPending,
        params: paramsJson,
        isBackup: false,
        authPass: Boolean(authPass),
        $createdAt: new Date().toISOString(),
      };

      // Instantly persist in local SecurityEnclave & LocalEngine
      try {
        const { SecurityEnclave } = await import('@/lib/security/enclave');
        await SecurityEnclave.setKeychain(userId, [localEntry]);
        const { LocalEngine } = await import('@/lib/services/LocalEngine');
        await LocalEngine.cacheSet(`f_keychain_${userId}`, [localEntry]);
      } catch {}

      // Opportunistic background sync to Appwrite
      try {
        const existing = await AppwriteService.listKeychainEntries(userId).catch(() => []);
        const passwordEntries = existing.filter((k: any) => k.type === 'password');
        
        if (isPending) {
          const pendingEntries = passwordEntries.filter((e: any) => e.isPending);
          for (const pe of pendingEntries) {
            await AppwriteService.deleteKeychainEntry(pe.$id).catch(() => {});
          }
        } else {
          const stableEntries = passwordEntries.filter((e: any) => !e.isPending);
          for (const se of stableEntries) {
            await AppwriteService.deleteKeychainEntry(se.$id).catch(() => {});
          }
        }

        const remote = await AppwriteService.createKeychainEntry({
          userId,
          type: 'password',
          credentialId: null,
          wrappedKey: wrappedKeyBase64,
          salt: saltBase64,
          isArgon: useArgon,
          isPending: isPending,
          params: paramsJson,
          isBackup: false,
          authPass: Boolean(authPass)
        }).catch(() => null);

        if (remote) {
          try {
            const { SecurityEnclave } = await import('@/lib/security/enclave');
            await SecurityEnclave.setKeychain(userId, [remote]);
          } catch {}
          return remote;
        }
      } catch {
        // Offline or backend unavailable — local entry remains valid
      }

      return localEntry;

    } catch (error: unknown) {
      logError("Failed to create keychain entry", error as Error);
      throw error;
    }
  }

  // Lock vault (clear master key from memory)
  lock(): void {
    this.masterKey = null;
    this.isUnlocked = false;
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("vault_unlocked");
      sessionStorage.removeItem("kylrix_vault_unlocked");
    }
    resetSudo();
  }

  // Reset master password (clear vault and force new setup)
  async resetMasterPassword(): Promise<boolean> {
    try {
      this.lockApplication();

      // Trigger server-side purge of Tier 2 data
      const { executeMasterPurgeSecure } = await import('@/lib/actions/secure-ops');
      const result = await executeMasterPurgeSecure();
      if (!result.success) {
        logError("Failed to trigger server-side purge during reset");
        return false;
      }

      // Clear any setup flags
      if (typeof window !== "undefined") {
        const userId = sessionStorage.getItem("current_user_id");
        if (userId) {
          localStorage.removeItem(`masterpass_setup_${userId}`);
        }
      }

      logDebug("Master password reset and data purge successful");
      return true;
    } catch (error: unknown) {
      logError("Critical failure during master password reset", error as Error);
      return false;
    }
  }

  // Get timeout setting from localStorage or use default
  private getTimeoutSetting(): number {
    if (typeof localStorage === "undefined") return MasterPassCrypto.DEFAULT_TIMEOUT;
    const saved = localStorage.getItem("vault_timeout_minutes");
    return saved
      ? parseInt(saved) * 60 * 1000
      : MasterPassCrypto.DEFAULT_TIMEOUT;
  }

  // Set timeout setting
  static setTimeoutMinutes(minutes: number): void {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("vault_timeout_minutes", minutes.toString());
    }
  }

  // Get timeout in minutes for UI
  static getTimeoutMinutes(): number {
    if (typeof localStorage === "undefined") return 10;
    const saved = localStorage.getItem("vault_timeout_minutes");
    return saved ? parseInt(saved) : 10; // default 10 minutes
  }

  // Check if vault is unlocked with dynamic timeout
  isVaultUnlocked(): boolean {
    // Dynamic sync with ecosystemSecurity to prevent locked/unlocked divergence
    if (!ecosystemSecurity.status.isUnlocked) {
      if (this.isUnlocked) {
        this.lockApplication();
      }
      return false;
    }

    if (!this.isUnlocked || !this.masterKey) {
      const ecoKey = ecosystemSecurity.getMasterKey();
      if (ecoKey) {
        this.masterKey = ecoKey;
        this.isUnlocked = true;
        if (typeof sessionStorage !== "undefined" && !sessionStorage.getItem("vault_unlocked")) {
          sessionStorage.setItem("vault_unlocked", Date.now().toString());
          sessionStorage.setItem("kylrix_vault_unlocked", "true");
        }
      }
    }

    if (this.isUnlocked && !!this.masterKey) {
      // If memory is unlocked, verify timeout
      if (typeof sessionStorage !== "undefined") {
        const unlockTime = sessionStorage.getItem("vault_unlocked");
        if (unlockTime) {
          const elapsed = Date.now() - parseInt(unlockTime);
          const timeout = this.getTimeoutSetting();
          if (elapsed > timeout) {
            logDebug("Vault timeout reached", { elapsed, timeout });
            this.lockApplication();
            return false;
          }
        }
      }
      return true;
    }

    return false;
  }

  // Encrypt data before sending to database
  async encryptData(data: unknown): Promise<string> {
    logDebug("encryptData called", {
      isVaultUnlocked: this.isVaultUnlocked(),
      hasMasterKey: !!this.masterKey,
      isUnlockedFlag: this.isUnlocked
    });

    if (!this.isVaultUnlocked()) {
      throw new Error("Vault is locked - cannot encrypt data");
    }

    // Validate input data
    if (data === null || data === undefined) {
      throw new Error("Cannot encrypt null or undefined data");
    }

    // Convert to string if not already
    const dataToEncrypt = typeof data === "string" ? data : String(data);

    if (dataToEncrypt.trim().length === 0) {
      throw new Error("Cannot encrypt empty string");
    }

    try {
      const encoder = new TextEncoder();
      const plaintext = encoder.encode(JSON.stringify(dataToEncrypt));

      // Generate larger IV for enhanced security
      const iv = crypto.getRandomValues(
        new Uint8Array(MasterPassCrypto.IV_SIZE));

      const encrypted = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: iv },
        this.masterKey!,
        plaintext);

      // Combine IV and encrypted data
      const combined = new Uint8Array(iv.length + encrypted.byteLength);
      combined.set(iv);
      combined.set(new Uint8Array(encrypted), iv.length);

      // Return base64 encoded string
      const result = btoa(String.fromCharCode(...combined));
      logDebug("Encryption successful", { resultLength: result.length });
      return result;
    } catch (error: unknown) {
      logError("Encryption failed", error as Error);
      throw new Error("Failed to encrypt data: " + error);
    }
  }

  private async decryptWithMasterKey(encryptedData: string): Promise<unknown> {
    // Decode base64
    const combined = new Uint8Array(
      atob(encryptedData)
        .split("")
        .map((char: any) => char.charCodeAt(0)));

    // Extract IV (now 16 bytes) and encrypted data
    const iv = combined.slice(0, MasterPassCrypto.IV_SIZE);
    const encrypted = combined.slice(MasterPassCrypto.IV_SIZE);

    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv },
      this.masterKey!,
      encrypted);

    const decoder = new TextDecoder();
    const plaintext = decoder.decode(decrypted);
    // Payloads sealed outside encryptData (e.g. vault-crypto wrapped DEKs, whose
    // plaintext is raw base64 text) are not JSON — return them verbatim instead
    // of failing the whole decryption. Mirrors decryptDataForWorkspace.
    try {
      return JSON.parse(plaintext);
    } catch {
      return plaintext;
    }
  }

  /**
   * A browser session can hold a MEK that is no longer the one sealing the rows
   * (service-worker copy from before a reset/rotation, or a personal keychain
   * minted around a different key). The managed wrapper is server-recoverable
   * and canonical for these accounts, so repair once per unlock session and let
   * the caller retry. Returns false when the canonical key is unavailable or
   * identical (i.e. the row is sealed under workspace/agent keys instead).
   */
  private healWithCanonicalManagedMek(): Promise<boolean> {
    if (!this.canonicalRepair) {
      this.canonicalRepair = (async () => {
        try {
          const canonical = await this.resolveCanonicalManagedMek();
          if (!canonical) return false;
          const current = this.masterKey ? await crypto.subtle.exportKey("raw", this.masterKey) : null;
          if (current && sameMekBytes(current, canonical)) return false;
          await this.adoptRawMek(canonical, { mintWrapper: false });
          console.warn("[MasterPass] Replaced a stale MEK with the canonical managed key.");
          return true;
        } catch {
          return false;
        }
      })();
    }
    return this.canonicalRepair;
  }

  // Decrypt data received from database
  async decryptData(encryptedData: string): Promise<unknown> {
    if (!this.isVaultUnlocked()) {
      throw new Error("Vault is locked");
    }

    // Validate input
    if (!encryptedData || typeof encryptedData !== "string") {
      throw new Error("Invalid encrypted data provided");
    }

    if (encryptedData.trim().length === 0) {
      throw new Error("Cannot decrypt empty string");
    }

    try {
      return await this.decryptWithMasterKey(encryptedData);
    } catch (error: unknown) {
      if (await this.healWithCanonicalManagedMek()) {
        try {
          return await this.decryptWithMasterKey(encryptedData);
        } catch {}
      }
      logError("Decryption failed", error as Error);
      throw new Error("Failed to decrypt data");
    }
  }

  // Decrypt data with dynamic workspace MEK resolution (Agentic Workspace support)
  async decryptDataForWorkspace(
    encryptedData: string,
    workspace?: { isAgentic?: boolean; agentId?: string | null } | null,
    wrappedDek?: string | null
  ): Promise<unknown> {
    if (workspace?.isAgentic && workspace?.agentId) {
      try {
        const text = await ecosystemSecurity.decryptWithWorkspace(encryptedData, workspace, wrappedDek);
        try {
          return JSON.parse(text);
        } catch {
          return text;
        }
      } catch (err) {
        logError("Agentic workspace decryption failed, attempting standard fallback:", err as Error);
      }
    }
    return this.decryptData(encryptedData);
  }

  // Application lock functionality
  lockApplication(): void {
    // Clear all decrypted data from memory
    this.masterKey = null;
    this.isUnlocked = false;
    this.canonicalRepair = null;
    resetSudo();

    // Wipe from Service Worker
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'WIPE_CONTEXT' });
    }

    // Clear session storage
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("vault_unlocked");
      sessionStorage.removeItem("kylrix_vault_unlocked");
    }

    // Clear any cached decrypted data
    this.clearDecryptedCache();

    // Force garbage collection if available
    if (typeof window !== "undefined" && "gc" in window) {
      (window as Window & { gc?: () => void }).gc?.();
    }
  }

  // Clear any cached decrypted data from components
  private clearDecryptedCache(): void {
    // Dispatch custom event to notify components to clear their decrypted data
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("vault-locked"));
    }
  }

  // Update activity timestamp
  updateActivity(): void {
    if (this.isUnlocked) {
      // Throttle updates to once per second to avoid rapid event bursts
      if (typeof sessionStorage !== "undefined") {
        const last = sessionStorage.getItem("vault_unlocked");
        const now = Date.now();
        if (!last || now - parseInt(last) >= 1000) {
          sessionStorage.setItem("vault_unlocked", now.toString());
        }
      }
    }
  }

  // Explicit lock trigger for UI actions
  lockNow(): void {
    this.lockApplication();
  }

  async isMigrationInterrupted(userId: string): Promise<boolean> {
    try {
      const { AppwriteService } = await import("@/lib/data");
      const entries = await AppwriteService.listKeychainEntries(userId);
      const passwordEntries = entries.filter((e: any) => e.type === "password");
      return passwordEntries.some((e: any) => e.isPending);
    } catch (err) {
      logError("Failed to check vault migration status", err as Error);
      return false;
    }
  }
}

export const masterPassCrypto = MasterPassCrypto.getInstance();

// Export utility functions for settings page


// Utility functions for field-specific encryption with validation
export const encryptField = async (value: string): Promise<string> => {
  // Validate input before encryption
  if (value === null || value === undefined) {
    throw new Error("Cannot encrypt null or undefined value");
  }

  if (typeof value !== "string") {
    throw new Error("Can only encrypt string values");
  }

  if (value.trim().length === 0) {
    throw new Error("Cannot encrypt empty string");
  }

  return masterPassCrypto.encryptData(value);
};

export const decryptField = async (encryptedValue: string): Promise<string> => {
  // Validate input before decryption
  if (!encryptedValue || typeof encryptedValue !== "string") {
    throw new Error("Invalid encrypted value provided");
  }

  if (encryptedValue.trim().length === 0) {
    throw new Error("Cannot decrypt empty string");
  }

  return masterPassCrypto.decryptData(encryptedValue) as Promise<string>;
};

export function looksEncrypted(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  const v = val.trim();
  if (
    v.startsWith('aes-gcm:') ||
    v.startsWith('{"iv"') ||
    v.startsWith('{"ct"') ||
    v.includes('::') ||
    v.startsWith('[DECRYPTION_')
  ) {
    return true;
  }
  
  // MasterPass / AES-GCM base64 format check:
  // Must be valid base64, length >= 44 (16-byte IV + 16-byte tag + ciphertext in base64),
  // and contain standard padding or base64 structure without common plaintext whitespace/punctuation.
  if (v.length >= 44 && /^[A-Za-z0-9+/]+={0,2}$/.test(v)) {
    try {
      const decoded = atob(v);
      // Minimum AES-GCM envelope is 16 bytes IV + 16 bytes tag = 32 bytes binary
      if (decoded.length >= 32) {
        // If decoding produces binary non-printable control bytes in the first 16 bytes (IV), it's ciphertext
        let nonPrintable = 0;
        for (let i = 0; i < Math.min(decoded.length, 16); i++) {
          const code = decoded.charCodeAt(i);
          if (code < 32 || code > 126) nonPrintable++;
        }
        if (nonPrintable >= 2) return true;
      }
    } catch {
      return false;
    }
  }
  
  return false;
}
