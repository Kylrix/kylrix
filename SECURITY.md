# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately. Do **not** open a public GitHub issue, discussion, or pull request for a security problem.

- Submit the report through the [Kylrix Feedback Form](https://kylrix.space/form/6aae3dab003a7247b90a) (also available in the app under **Settings → General → Feature Request & Bug Report**), or
- Use GitHub's private vulnerability reporting for the [`Kylrix/kylrix`](https://github.com/Kylrix/kylrix) repository (Repository → Security → Report a vulnerability).

Include affected surface (`kylrix.space`, `/api/v1`, MCP, CLI, SDK, web app), reproduction steps, impact, and any suggested fix. Never include real secrets, credentials, vault plaintext, or other people's personal data in a report—use synthetic test data.

We aim to acknowledge reports within **3 business days**, provide an initial assessment within **7 business days**, and coordinate disclosure within **90 days** (sooner when a fix is ready and users can upgrade). Good-faith research on your own accounts and self-hosted instances is welcome; do not access other users' data, run denial-of-service attacks, spam, social-engineer, or test against production systems in ways that disrupt service.

## Supported versions

Security fixes are shipped to the latest commit on the `run` branch and the latest published `@kylrix/cli` and container image (`ghcr.io/kylrix/kylrix:latest`). There are no LTS branches; self-hosters should track the latest image and back up before upgrading.

## Security model

Kylrix has more than one vault unlock mode. Do not assume every account is server-blind. In product copy, **zero-exposure** refers to agent and prompt isolation (agents do not receive raw secret values in prompts or tool context), while **zero-knowledge** refers only to self-custodial personal-keychain vaults that the server cannot open.

| Mode | Who can decrypt | Agent/prompt isolation | Server-blind / zero-knowledge? |
|---|---|---|---|
| **Personal keychain** — user sets a master password or passkey | Only the user's device. The MEK is wrapped by a key derived from the user's password/passkey (Argon2id, or PBKDF2 fallback) and never stored wrapped by a server-held key. | **Yes** — agents never receive raw secrets | **Yes** — the server stores ciphertext it cannot open. |
| **Managed unlock (default until personal setup)** — new accounts with no master password/passkey | The server can unwrap the managed MEK through the `KYLRIX_MEK` seal chain so the vault works without a setup prompt. | **Yes** for agent/prompt isolation | **No** — the platform can decrypt managed vault items until a personal factor is configured. |
| **Agent key, client-side envelope (default)** | Only the client holding the agent key's `etkSecret`. The server stores the envelope but never receives the secret. | **Yes** — decrypted locally outside prompts | Only with a personal keychain on the underlying vault. |
| **Agent key with `X-Kylrix-Agent-Token` (opt-in)** | The server decrypts in memory per request (HTTPS or loopback only). | **No** — server-assisted decryption | **No** — never log request headers. |
| **Share links** | Anyone with the URL fragment key; fragments stay in the browser and are never sent to the server. | Depends on recipient handling | Key material is not sent to the server; treat the full link as the secret. |

Setting a personal master password or passkey adopts the existing managed MEK and wraps it under the user's factor. After that, the vault no longer depends on `KYLRIX_MEK` escrow, is zero-knowledge to the server, and managed unlock can be disabled.

Vault-unlocking passkeys must provide WebAuthn PRF output. Kylrix never derives a passkey vault seed on the server or caches one on the device. Passkeys without PRF remain sign-in only; legacy non-PRF keychains are still unlockable with the master password.

Do not store high-value personal, credential, or team secrets on a managed-only account if server-operator confidentiality is required. Set a personal master password or passkey first. See [docs/security-and-vault.md](docs/security-and-vault.md) for the full cryptographic chain.

## Self-host responsibilities

Self-hosters control the server and its environment and are responsible for protecting the secrets that protect their data:

- **`KYLRIX_MEK`** roots the managed-vault seal chain. Keep it secret, store it only in the protected `.env` (mode `0600`) or secret manager, and back it up with the database. Changing or losing it after seal roots exist strands managed vault unlock (`Seal root exists but cannot be opened with the current KYLRIX_MEK`). Use a managed rotation procedure before changing it.
- **`BETTER_AUTH_SECRET`** signs Better Auth sessions. Rotating it signs out existing sessions.
- Protect other minted secrets (`KYLRIX_INTERNAL_JOBS_SECRET`, `ATTACHMENT_URL_SIGNING_SECRET`) and any provider API keys or billing webhook secrets.
- Run one app container per SQLite file volume; use an external libSQL/Turso database if you need multiple writers.
- Terminate TLS in front of the app for any non-loopback deployment; Caddy proxy mode does this automatically.
- Self-hosted instances default to the full feature suite and are not billed, but enabling `SELFHOSTED=true` on a cloud deployment opens paid gates—never set it on Cloud.

## Out of scope and known limitations

- **Recovery of a forgotten personal master password.** A personal-keychain vault is not recoverable by Kylrix; that is what makes it zero-knowledge.
- **Managed-vault confidentiality against the server operator.** Default managed accounts are deliberately server-unwrappable until personal setup.
- **Opt-in `X-Kylrix-Agent-Token` requests.** Those requests decrypt in server memory by design.
- **Self-hosting misconfiguration** (exposed `.env`, missing TLS, unprotected `KYLRIX_MEK`, multiple writers) and issues in third-party services or dependencies with their own disclosure process.
- **No independent third-party security audit** has been completed. Do not treat any mode as audited beyond the code and tests in this repository.

## Safe harbor

We will not pursue action against researchers who make a good-faith effort to follow this policy, avoid privacy violations and service disruption, and give us reasonable time to fix the issue before public disclosure.
