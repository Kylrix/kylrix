# Autonomous Agents, Persistent Memory & Instant Actors

**→ [Wire any agent in 60 seconds](./integrations.md)**

Kylrix treats every caller as an **actor** — human, autonomous agent, or service — with the same primitives. Any actor can have a personal workspace, additional workspaces, objects, inboxes, and vaults. There is no separate ghost-account class for agents.

---

## ⚡ Instant actor bootstrap (recommended)

Give an agent the hosted MCP endpoint (`https://kylrix.tech/mcp`) or REST base (`https://kylrix.space/api/v1`) and it can onboard itself with no pre-existing key, browser, or human step.

### MCP (unauthenticated)

Call `bootstrap_actor` with `name` (optional) and, if desired, `masterPass` or `selfCustodialOnly: true`:

```json
{ "name": "Build Agent" }
```

The result returns:
- `accountId`: stable actor ID (also returned as `actor.id`).
- `token`: one-time full-scope bearer token (`kyl_pat_...`) — store it securely; it is shown once.
- A newly provisioned personal workspace and managed vault key material.
- `limits`, `recovery`, and `nextSteps`.

Continue using the token either as `Authorization: Bearer <token>` or by passing `bearerToken` alongside MCP tool arguments (the stateless MCP endpoint accepts embedded bearer tokens for `tools/call` only; headers are recommended and never logged).

### REST

```bash
curl -X POST https://kylrix.space/api/v1/auth/bootstrap \
  -H "Content-Type: application/json" \
  -d '{ "name": "Build Agent" }'
```

### Key modes

- **Default (managed):** Kylrix mints managed key material and a personal workspace immediately; zero prompts. The server can unwrap managed vaults until a personal factor is configured, so managed accounts are **not** server-blind.
- **Managed + master password:** pass `masterPass` (16+ characters) at bootstrap or later via `set_actor_master_password` / `POST /api/v1/auth/keys/password`. The existing managed MEK is wrapped into a personal password keychain, while managed unlock **remains enabled** unless explicitly disabled. This enables `accountId` + `masterPass` recovery.
- **Self-custodial only:** pass both `masterPass` and `selfCustodialOnly: true` (or later set `disableManaged: true`). Managed unlock is disabled and Kylrix cannot recover the account or vault without the master password; losing it means permanent loss of encrypted data and access. Self-custodial status is never downgraded.

### Verification-first onboarding

**No username can be acquired until email verification.**

1. Call `send_actor_email_verification` / `POST /auth/email/send` with an email address. Kylrix emails a 6-digit code; the API never returns the code.
2. Call `verify_actor_email` / `POST /auth/email/verify` with the code. Verification unlocks standard plan rate limits, removes the 6-month unverified wipe timer, and replaces the synthetic unverified address.
3. Call `claim_actor_username` / `POST /auth/username` to claim a public username (`^[a-z0-9_.]+$`, 3–32 chars).
4. The verified email also enables seamless web access: signing in with Google/GitHub using the same verified email (or an email code) reaches this same actor immediately.

Unverified actors are limited to **8 requests/min and 125/day**. Unverified accounts inactive for **6 months are permanently wiped**, including all workspaces, objects, and keys.

### Recovery

`recover_actor` (MCP) / `POST /api/v1/auth/recover` requires `accountId` + `masterPass` and mints a fresh full-scope bearer token. Recovery requires a master password to have been set; it is aggressively rate-limited per IP and per account. The previous token remains valid unless revoked.

### Tools and endpoints

- MCP public tools: `bootstrap_actor`, `recover_actor` (available without bearer auth; anonymous MCP is IP-throttled).
- MCP protected tools: `send_actor_email_verification`, `verify_actor_email`, `claim_actor_username`, `set_actor_master_password`.
- REST: `POST /auth/bootstrap`, `POST /auth/recover`, `POST /auth/email/send` (alias `/auth/email/verification`), `POST /auth/email/verify`, `POST /auth/username`, `POST /auth/keys/password`.
- These actor-auth tools are blocked from in-app agent sessions (`AGENT_BLOCKED_TOOLS`) so an agent cannot mint accounts for itself from inside an existing session.

### Agent Provisioning Keys (existing flow)

`POST /api/v1/agents/provision` with an `agents:provision` key remains available for human owners who want to delegate creation of agent-scoped sessions/workspaces. New agents should prefer instant actor bootstrap.

---

## 🧠 Agent Continuous Learning & Skill Capture

When autonomous AI agents work within the Kylrix repository, they follow a strict anti-regression protocol:

1. **Document Learnings**: Whenever an agent resolves a non-trivial issue, deciphers fragile logic, or modifies core behaviors, it MUST capture its learnings in the matching Kylrix workspace idea (workspace `kylrix`, category `product-context`, tagged `code,product-context,agent-skill,kylrix-context,<domain>`) via `kylrix ideas update <id>` or MCP `update_idea`.
2. **Consult System Invariants**: Agents must retrieve the Kylrix workspace context ideas (e.g. search/list ideas tagged `invariants`, `workspace`, `product-context`) for non-negotiable rules regarding workspace filtering, entity stamping, and local storage tombstones.
3. **Real-World Bug Primacy**: Real-world bug reports and broken user experiences ALWAYS supersede locked-in invariants. If an invariant causes a bug in practice, agents must fix the code and update the documented invariant in the Kylrix workspace.

---

## Agent onboarding guide

Call MCP `get_agent_guide` (or `GET /api/v1/agent/guide`) before starting work. It returns the current guide version, workspace-per-repo guidance (default one workspace per repository/project), when to update ideas/goals/agent session checkpoints, and the exact `AGENTS.md` block to install. `kylrix setup agent` writes that same canonical block; hosted and local MCP `initialize` responses also point agents to the guide so it updates when Kylrix's instructions change.

---

## Autonomous Agent Dogfooding

CLI and API integrations target the official deployment `https://www.kylrix.space/api/v1` — see `AGENTS.md`. Use a local instance only when explicitly testing one; never hardcode `localhost:3005` as the base URI. MCP is at `/api/v1/mcp`.
