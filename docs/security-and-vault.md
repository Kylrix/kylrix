# Security, Vault Encryption & Authentication Architecture

This document details the vault encryption modes, MasterPass key derivation, managed-key trade-offs, multi-factor authentication, and memory-handling rules in Kylrix. For the disclosure policy and high-level model, see [`SECURITY.md`](../SECURITY.md).

---

## Security modes at a glance

Kylrix encrypts vault items (`credentials` and `totpSecrets`) client-side with AES-256-GCM, but **not every account is server-blind**. In product copy, **zero-exposure** refers to agent and prompt isolation (agents do not receive raw secret values in prompts or tool context); **zero-knowledge** refers only to self-custodial personal-keychain vaults the server cannot open. Check the mode before making confidentiality claims:

| Mode | Who can decrypt | Agent/prompt isolation | Server-blind / zero-knowledge? |
|---|---|---|---|
| **Personal keychain** — master password or passkey configured | Only the user's device; MEK wrapped by the user's factor (Argon2id, or PBKDF2 fallback) | **Yes** — agents never receive raw secrets | **Yes** — server stores ciphertext it cannot open |
| **Managed unlock (default until personal setup)** — no password/passkey keychain row | Server can unwrap the managed MEK via the `KYLRIX_MEK` seal chain (see §4) | **Yes** for agent/prompt isolation | **No** — platform can decrypt until a personal factor is configured |
| **Agent AET, default client-side envelope** | Only the client holding `etkSecret`; server stores wrapped DEKs/envelope only | **Yes** — decrypted locally outside prompts | Only when the underlying vault uses a personal keychain |
| **Agent AET, opt-in `X-Kylrix-Agent-Token` header** | Server decrypts in memory for one request (HTTPS or loopback only) | **No** — server-assisted decryption | **No** — never log headers |
| **Share link** | Holder of the URL fragment key; the fragment is never sent to the server | Depends on recipient handling | Key material is not sent to the server; treat the full link as the secret |

**Default-account warning.** New accounts without a personal keychain use lazy managed provisioning so the vault is usable without a setup prompt. Until the user sets a master password or passkey, the server can unwrap the vault. Setting a personal factor adopts the existing managed MEK and removes escrow dependence; managed unlock can then be disabled. Do not store high-value or team secrets on a managed-only account when server-operator confidentiality is required.

**Passkey unlock requires PRF.** Vault-unlocking passkeys wrap the MEK with the authenticator's WebAuthn PRF output. Kylrix never derives a passkey vault seed on the server and never caches one client-side. Passkeys that do not return PRF output remain usable for sign-in only; existing non-PRF keychains can still be opened with the master password.

---

## 🔒 Vault Encryption Model

- **Encrypted before transmission:** Plaintext passwords, TOTP secret seeds, and custom fields are encrypted in the client's browser or terminal before transmission. Server databases store only Web Crypto AES-256-GCM ciphertexts and salt parameters.
- **Key Derivation (MasterPass):** A user-chosen Master Password (`MasterPass`) never leaves the user's local memory. In personal-keychain mode the MEK is wrapped only by that factor and is truly zero-knowledge to the server. Accounts that have not configured a keychain instead run on **lazy managed unlock** (see §4), where the platform holds a sealed copy of the vault key so the account is usable without a setup prompt. Managed unlock is opt-out only after the user configures their own master password or passkey.

```
+-----------------------------------------------------------------------------------+
|                                  USER MASTERPASS                                  |
+-----------------------------------------------------------------------------------+
                                         |
                       Argon2id (Primary) / PBKDF2 (Fallback)
                                         v
+-----------------------------------------------------------------------------------+
|                        MASTER ENCRYPTION KEY (MEK)                                |
+-----------------------------------------------------------------------------------+
                                         |
                           Unwraps Workspace / Item DEK
                                         v
+-----------------------------------------------------------------------------------+
|                         DATA ENCRYPTION KEY (DEK)                                 |
+-----------------------------------------------------------------------------------+
                                         |
                            AES-256-GCM Decryption
                                         v
+-----------------------------------------------------------------------------------+
|                DECRYPTED VAULT ITEM (Password / TOTP Seed / URL)                  |
+-----------------------------------------------------------------------------------+
```

---

## 🔑 Key Hierarchy & Derivation Details

### 1. Master Passphrase Key Derivation (`MasterPassCrypto`)
- **Primary Algorithm:** **Argon2id**
  - **Memory:** 64 MB (`65536` KB)
  - **Iterations:** 3
  - **Parallelism:** 4
- **Fallback / Legacy Standard:** **PBKDF2-HMAC-SHA256**
  - **Iterations:** 600,000 (OWASP 2023 recommendation)
  - **Salt Size:** 32 bytes (256-bit)
  - **Key Size:** 256-bit AES-GCM

### 2. Keychain Normalization (`normalizeKeychainRow`)
When loading keychain records from Turso SQLite (`listKeychainTurso`), raw columns (`encryptedPayload`, `nonce`, `metadata`) are normalized into standard fields (`$id`, `wrappedKey`, `salt`, `params`, `isArgon`) via `normalizeKeychainRow` to ensure fast unlock without decryption fallback loops.

### 3. Multi-Tiered Secret Decryption Cascade
When decrypting credentials (`CredentialItem.tsx`, `CredentialDetail.tsx`), the client executes a resilient multi-tier decryption sequence:
1. **Tier 1 (DEK AES-GCM):** Attempt decryption using workspace Data Encryption Key.
2. **Tier 2 (Direct MEK Pass):** Fall back to unwrapping fields directly using Master Encryption Key.
3. **Tier 3 (Field-Level Iteration):** Safely attempt unwrap across all candidate fields (`name`, `username`, `password`, `url`, `notes`, `customFields`).

Reactive events (`vault-unlocked`, `kylrix:vault-unlocked`, `vault-locked`) automatically trigger UI credential decryption or state clearing.

### 4. Lazy Managed Provisioning (Zero-Prompt Accounts)
Accounts with no `password`/`passkey` keychain row are auto-provisioned on first use. Provisioning mirrors a normal first-time setup — generate a random 256-bit MEK, wrap it under an Argon2id KEK — except the master password is a platform-generated **16-character strong password** (same charset and rejection-sampling logic as `generateRandomVaultSecret` in `lib/api/vault-crypto.ts`) and the wrapper is stored as a managed keychain row (`type='managed'`).

`provisionManagedVaultForUser()` in `lib/security/seal-keys.ts` is the single entry point:

1. If a managed/legacy wrapper already opens, return its MEK.
2. If the account has a personal `password`/`passkey` keychain, never mint a second MEK — the user must unlock once with their own factor.
3. If an unreadable managed/legacy wrapper exists, return null (no silent re-mint over rows encrypted with the original key). Personal setup may pass `replaceBroken: true` to recover explicitly.
4. Otherwise generate the MEK, mint the managed wrapper, and re-read the canonical wrapper so concurrent requests cannot strand rows under a losing MEK.

**Mandatory until personal setup.** `isConvenienceEnabled()` treats any account without a `password`/`passkey` row as enabled regardless of `convenience_settings`, and `disableManagedKeys()` refuses to delete the managed wrapper in that state. There is therefore always at least one way to open a vault. Disabling convenience deletes the managed wrapper, the sealed managed password and legacy escrow, but keeps the per-user seal key (`user_seal_keys`): the same key seals BYOK provider keys, so removing it would strand saved provider credentials.

**Security boundary.** Personal keychains are zero-knowledge to the server: the MEK is wrapped only by the user's password/passkey, and no server-held key opens it. Managed accounts are the explicit zero-prompt trade-off — the escrow chain lets the platform unwrap the managed MEK until the user configures their own factor, after which the vault no longer depends on escrow. In both modes agents and prompts never receive raw secrets, and agent keys never receive MEK, seal-key, envelope or plaintext material, so agents modifying the codebase stay insulated from user secrets. Human OAuth MCP actors have the same managed-keychain and owner-escrow access as human PAT actors; workspace-jailed PAT actors also keep managed fallback because workspace and object authorization already limits which rows they can reach. The per-user seal key is a shared escrow wrapper (managed password and BYOK), not an isolation boundary between users.

**Unwrap cost.** The env → seal root → seal-key hops are three AES-256-GCM unwraps of 32-byte values (well under a millisecond each). A managed open is dominated by its single Argon2id derivation (64 MB, 3 iterations, parallelism 4), roughly 0.1–0.5 s depending on CPU; the nested escrow adds only a few milliseconds. Once unlocked, the MEK lives in memory and later item reads are AES-GCM only.

**Zero-prompt surfaces.** `SudoContext.requestSudo`/`promptSudo` attempt `masterPassCrypto.ensureVaultReadyForUse()` before opening the Sudo modal for plain unlock intents. API/CLI/MCP calls with no MEK and no workspace context resolve through `resolveManagedConvenienceMekForActor(..., { allowProvision: true })` on writes and explicit unlock. As a fallback, `SudoModal` itself retries `ensureVaultReadyForUse()` when its capability probe finds no personal password/passkey and the intent is a plain unlock, which covers `forcePrompt` flows (data transfer, legacy unlock buttons) on managed-only accounts. Agent keys are always excluded from managed fallback so agents never gain personal vault access; human OAuth MCP and workspace-jailed PAT actors resolve managed keys the same way as ordinary PATs.

**Personal setup adopts the managed MEK.** `MasterPassCrypto.setupVault()` checks the server first: it refuses to overwrite an existing personal keychain and, when the account is managed-only, adopts the provisioned MEK and wraps it under the user's chosen master password instead of generating a different key.

**Nested unlock chain (managed):**

```
KYLRIX_MEK (env)
  -> seal_roots (sealed root, AAD kylrix:seal_root:v<version>)
    -> user_seal_keys (SEK, AAD kylrix:sek:<userId>)
      -> managed_key_seals (16-char managed master password, sek1: envelope)
        -> Argon2id KEK
          -> keychain (type='managed', wrapped MEK)
            -> item DEK (metadata.dek)
              -> item ciphertext
```

Agentic workspaces add one step before the item DEK: the workspace/agent MEK is resolved from the agent record (`agents.config.mekHex` or profile preferences) instead of the user's managed wrapper. Workspace-targeted API calls never fall back to the personal managed MEK.

---

## 🤖 Dual-Wrapped Enclave Crypto & Agent Enclave Tokens (AET)

Kylrix provides persistent memory for AI agents (Claude Code, Cursor, AutoGPT, CLI, VS Code, REST API, WebMCP, Discord/Telegram) and agent-isolated secret access in the default client-side AET mode via **Dual-Wrapped Enclave Crypto** (raw secrets never enter prompts; the vault is server-blind only with a personal keychain). The opt-in `X-Kylrix-Agent-Token` header mode is server-assisted and not zero-exposure.

### Token Secret (`etkSecret`) & Item-Level DEK Wrapping
An AET has the canonical form `kyl_aet_<8 hex>_<32 b64url auth secret>.etk_<64 hex>`. The part left of the dot is the bearer credential (SHA-256 hashed in `apikey.key`); `etk_<64 hex>` is a 32-byte unlock secret that never leaves the client. `kyl_apk_` remains reserved for Agent Provisioning Keys.

When an agent key is minted in Settings:
1. **Local Vault Unlock**: The browser unlocks the vault locally using MEK or Passkey PRF.
2. **Ephemeral Secret Generation**: The client generates a 256-bit `etkSecret`.
3. **Envelope Construction**: For each permitted Row, the client unwraps the Row DEK with the MEK and re-wraps it under an HKDF-SHA256 key derived from `etkSecret` + a random 16-byte envelope salt. Each entry is AES-256-GCM sealed with AAD equal to its resource key (`credential:<id>` or `totp:<id>`), so entries cannot be swapped between items. Rows without a wrapped DEK (legacy MEK-direct encryption) are skipped and reported.
4. **Metadata Persistence**: The envelope is stored at `apikey.metadata.aet`. It is never returned by PAT list/me endpoints; `GET /api/v1/token/enclave` serves it only to the authenticating agent key itself.
5. **Client-Side Envelope Decryption (default mode)**: The server holds the envelope and **never receives `etkSecret`**, and agents do not receive raw secret values in prompts. Personal-keychain MEKs never reach the server, while managed-vault accounts remain server-unwrappable until personal setup. The opt-in `X-Kylrix-Agent-Token` header mode decrypts in server memory for one request (HTTPS or loopback only), is a documented non-zero-exposure trade-off, and its headers must never be logged.

```json
{
  "v": 1,
  "alg": "AES-256-GCM",
  "kdf": "HKDF-SHA256",
  "salt": "<b64, 16 bytes>",
  "resources": { "credential": true, "totp": true, "note": false },
  "createdAt": "2026-01-01T00:00:00.000Z",
  "deks": {
    "credential:<id>": { "wrappedDek": "<b64>", "iv": "<b64, 12 bytes>", "algorithm": "AES-256-GCM" }
  }
}
```

Agents read ciphertext via `?sealed=1` on `GET /api/v1/vault[/id]` and `GET /api/v1/totp[/id]` (agent keys only; the MEK-wrapped `dek` is never included), fetch their envelope from `GET /api/v1/token/enclave`, and unlock locally — see `packages/cli/src/enclave.ts`.

---

## 🛡️ RAM Memory Protection & Zeroing (`kylrix exec`)

To prevent process memory dumps or sub-shell environment leakage when running commands with injected vault secrets via `kylrix exec <idOrUrl> -- <command>`:

1. Secrets are decrypted directly in Node.js process RAM.
2. Transient variables are injected into `childEnv = { ...process.env, ...resolved.variables }`.
3. Upon process termination (`child.on('exit')`), references to decrypted values are deleted from the child env map:
   ```typescript
   for (const key of Object.keys(vars)) {
     delete (childEnv as any)[key];
     delete (vars as any)[key];
   }
   ```
   Note: JavaScript strings are immutable and cannot be overwritten in memory — only `Uint8Array` buffers (unlock keys, salts, DEKs) are truly zeroed via `.fill(0)`. String references are dropped so the GC can reclaim them.

---

## 🔐 Authentication, 2FA & Passkeys

- **Better Auth Integration:** Universal session management, supporting OAuth 2.1, magic links, email/password, and WebAuthn Passkeys.
- **2FA & Passkeys:** Status queries check user `twoFactorEnabled` and `authClient.passkey.listUserPasskeys()`. Configuration updates force-refresh session state using `authClient.getSession({ query: { disableCookieCache: true } })`.
- **Sudo Mode:** High-security actions (deleting workspaces, changing passwords, exporting vault secrets) enforce Sudo Mode re-authentication, which expires after a 10-minute window.
