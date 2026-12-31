# Wire Any Agent Into Kylrix

For **integrators** — mobile apps, scripts, IDE agents, and autonomous agents on Kylrix. Self-hosters: [SELFHOST.md](../SELFHOST.md).

---

## Connect MCP (recommended)

Hosted Streamable HTTP endpoint — no install required:

```text
https://kylrix.tech/mcp
```

Claude Code:

```bash
claude mcp add --transport http kylrix https://kylrix.tech/mcp
```

Cursor / Claude Desktop / Codex / VS Code: add a Streamable HTTP MCP server with that URL. OAuth opens in your browser on first connect; no CLI or token is needed. See [mcp.md](./mcp.md) for client configs and PAT fallback.

### Agent signup and sign-in (discover first)

Authentication mirrors the web app. There is no password signup, no instant bootstrap actor, and no public `accountId + masterPass` recovery. Call `GET /api/v1/auth/status?email=...` or MCP `actor_auth_status` first to see deployment methods and, for an email, whether the account exists, whether Telegram sign-in is ready, and which methods to choose.

- **Email OTP signup/signin:** `send_email_otp` then `verify_email_otp` (REST `/auth/otp/send` → `/auth/otp/verify`). Unknown emails create a verified account with a personal workspace, managed vault, username, and one-time full-scope bearer token; existing emails sign in.
- **Telegram OTP sign-in (existing accounts):** `send_telegram_otp` then `verify_telegram_otp` (REST `/auth/telegram/send` → `/auth/telegram/verify`). Requires a configured bot and a verified Telegram connection; never creates accounts.
- **Existing email/password sign-in:** `sign_in_actor` / `POST /auth/signin` only when status reports `emailPasswordSignin: true`; password signup/setup stays disabled.
- **OAuth 2.1 / OIDC and owner-approved pairing:** human consent at `/oauth/authorize`, or `POST /api/v1/pairing/request` → approve → one-time `/pairing/exchange`.
- **Recovery:** email OTP, an already signed-in session, or owner-approved pairing/OAuth.
- Retired `/auth/bootstrap`, `/auth/recover`, `/auth/signup`, and `/auth/account/password` return `410` with guidance. Public auth methods are rate-limited per IP and email.

Use returned tokens as `Authorization: Bearer <token>` or pass `bearerToken` alongside MCP tool arguments (headers recommended and never logged).

---

## Optional CLI setup

Prefer the terminal, or want local agent files configured for you?

```bash
kylrix login
kylrix setup agent            # auto-detect Claude/Cursor/Gemini/VS Code and configure everything
kylrix setup agent claude     # or target a vendor explicitly (CLAUDE.md + .mcp.json)
```

`setup agent` writes the MCP client config, installs the `kylrix-mcp` skill, and adds the canonical versioned
guide block to `AGENTS.md` (or the vendor's `CLAUDE.md`/`GEMINI.md`). Agents refresh it by calling MCP
`get_agent_guide` and replacing the block when the returned version differs. It contains no secrets in shared files; the token
lives only in the MCP config it creates. Add those files to `.gitignore`.

Prefer the upstream skill instead:

```bash
npx skills add kylrix/kylrix --skill kylrix-mcp
```

Optional — all skills including REST, agents, OAuth, and self-hosting:

```bash
npx skills add kylrix/kylrix --skill '*' -y
```

| Skill | Covers |
|-------|--------|
| `kylrix-mcp` | IDE tool calls (Cursor, Claude, Windsurf, Codex, …) |
| `api` | REST `/api/v1` — scripts, mobile, CI, backends |
| `cli` | Terminal workflows, pairing, and local stdio bridge |
| `oauth2` | Sign in with Kylrix for third-party apps (optional) |
| `selfhost` | Single-container self-hosting and operations (optional) |

**Personal work** (notes, goals, vault) and **agentic work** (sessions, harness) share the same workspace. Most people install all three; REST stays relevant even when you use MCP day-to-day.

Copy-paste prompt for your coding agent:

> Install Kylrix skills: `npx skills add kylrix/kylrix --skill kylrix-mcp --skill api --skill cli`. Connect the hosted MCP endpoint at `https://kylrix.tech/mcp` (OAuth or owner approval), discover auth methods with `GET /api/v1/auth/status` / MCP `actor_auth_status`, sign up or sign in with email OTP (`send_email_otp` → `verify_email_otp`) or Telegram OTP for a connected account, or mint a PAT at **Settings → Developers** (`kyl_pat_…`). Set `KYLRIX_PAT` and `KYLRIX_API_BASE=https://kylrix.tech/api/v1`. Verify `GET /me`. Use MCP in the IDE; use REST for scripts and mobile.

---

## Mint a token

**[kylrix.tech](https://kylrix.tech)** → **Settings → Developers** → Create PAT.

**Without a token:** discover methods with `GET /api/v1/auth/status` (or MCP `actor_auth_status`), then use email OTP signup/signin (`POST /auth/otp/send` → `/auth/otp/verify` or `send_email_otp` → `verify_email_otp`), Telegram OTP for an existing account with a verified Telegram chat, OAuth human approval, or owner-approved pairing. Store returned tokens securely and never commit them. Password signup and instant bootstrap/recovery endpoints are retired.
**Legacy provisioning:** `POST /api/v1/agents/provision` with an Agent Provisioning Key remains available for workspace-scoped agent sessions.

---

## Endpoints

```bash
export KYLRIX_PAT='kyl_pat_…'
export KYLRIX_API_BASE='https://kylrix.tech/api/v1'
```

| | URL |
|---|-----|
| **REST API** | `https://kylrix.tech/api/v1` |
| **MCP** | `https://kylrix.tech/mcp` (alias `https://kylrix.tech/api/v1/mcp`) |
| **OAuth discovery** | `https://kylrix.tech/.well-known/openid-configuration` |

---

## Connect MCP with an installer

```bash
npx -y @smithery/cli install kylrix/kylrix --client cursor
npx -y @smithery/cli install kylrix/kylrix --client claude
npx -y @smithery/cli install kylrix/kylrix --client windsurf
npx -y @smithery/cli install kylrix/kylrix --client codex
npx -y @smithery/cli install kylrix/kylrix --client antigravity
```

Or copy [`.cursor/mcp.json.example`](../.cursor/mcp.json.example) → `.cursor/mcp.json` for an OAuth config, add a PAT header for clients without OAuth discovery, and reload your IDE.

---

## Payments over HTTP/MCP

Paid upgrades are fully manageable without the UI. `create_billing_checkout` (or `POST /billing/checkout`) starts a hosted card or crypto checkout and returns a normalized payment intent with `status`, `nextAction`, `amountRemainingUsd`, `expiresAt`, `pollAfterMs`, and hosted URL/instructions. Follow it with `get_billing_payment` / `GET /billing/payments/:id`, optionally `refresh_billing_payment`, poll using `pollAfterMs`, and use `cancel_billing_payment` or `resume_billing_payment` when needed. Signed provider webhooks are authoritative and idempotent; there is no client mark-paid path. Fully discounted passes apply with `claim_billing_coupon`. Requires a verified real email.

---

## Verify

```bash
curl -sS -H "Authorization: Bearer $KYLRIX_PAT" "$KYLRIX_API_BASE/me" | jq .

curl -sS -X POST "$KYLRIX_API_BASE/mcp" \
  -H "Authorization: Bearer $KYLRIX_PAT" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_workspaces","arguments":{"limit":5}}}' \
  | jq .
```

---

## MCP vs REST

Both hit the same **`ApiResources`** in-process.

| | MCP | REST |
|---|-----|------|
| **Best for** | IDE agents, multi-step tool loops | Mobile, backends, CI, shell scripts |
| **Auth** | OAuth 2.1 or `Authorization: Bearer kyl_pat_…` | `Authorization: Bearer kyl_pat_…` |
| **Workspaces** | `list_workspaces` | `GET /workspaces` or `GET /projects` |
| **Nested projects** | `list_workspace_projects` | `GET /workspaces/:id/projects` |

## Automate anything mode (personal power-user recipe)

This is how a maintainer ([@nathfavour](https://github.com/nathfavour)) personally uses Kylrix to automate anything and everything — an informal, local setup for letting an agent act across your browser, not a required onboarding step or a Kylrix-managed feature. It pairs Kylrix MCP (memory, workspace state, goals, vault) with a browser MCP so a coding harness like Claude Code, Cursor, or Qoder can automate real web tasks. It can be a light DIY alternative to hosted browser/computer-use bots and assistant services such as Dots or Grok bot (not affiliated or endorsed).

The same setup is designed to run **24/7 as a persistent operator**, not just one chat at a time: a scheduler wakes the harness on a cadence, the agent checks Kylrix inboxes/DMs and workspace state, takes action, and records a resume point so the next run continues where the last one stopped.

1. In Chrome, open `chrome://inspect/#remote-debugging` and enable **Allow remote debugging**. Prefer a dedicated Chrome profile for automation rather than your everyday profile.
2. Add the Chrome DevTools MCP server to your harness as a local stdio server — commonly `npx -y chrome-devtools-mcp@latest --browser-url http://127.0.0.1:9222` (check the MCP server's flags for your client).
3. Add Kylrix MCP at `https://kylrix.tech/mcp` (OAuth or a scoped PAT).
4. Prompt the harness to use Kylrix for durable memory/context and Chrome DevTools MCP for browser actions.
5. **Run it continuously.** Give the loop a scheduler: a Kylrix scheduled job (Pro) for Kylrix-native agent/flow work, or a local scheduler such as cron, systemd/launchd timers, or your harness's recurring-task runner on an always-on machine for browser work. Use native Kylrix inboxes/DMs as the control surface so you can steer the agent from the web app, CLI, or MCP. On each tick the agent should:
   - read unread inbox/DM messages and the relevant agent session or workspace context from Kylrix;
   - process new work and keep an idempotency ledger of handled message IDs so retries and restarts do not double-reply or duplicate actions;
   - take browser or API actions, pausing for approval before anything irreversible (spending, posting publicly, deleting data);
   - write a checkpoint or session message back to Kylrix and report failures so the next run can resume safely.
6. **Create a separate agent per role.** Give each responsibility its own named Kylrix agent identity and scoped token — for example distribution, opportunities, engineering, research, or bounties — instead of one agent juggling everything. Immediately after creating an agent, ask it to DM you a short capabilities report covering what it owns, what it can do, what it cannot do, which workspaces/channels it watches, and what approvals it needs. Then you can DM the relevant agent directly for that kind of work while each keeps its own memory, inbox, and audit trail.

```text
Scheduler (every N minutes)
  -> coding harness
       -> Kylrix MCP (inboxes/DMs, agent memory, goals, vault, checkpoints)
       -> Browser MCP (browser actions)
  -> handled-ID ledger + resume checkpoint
```

Run the 24/7 loop with a dedicated agent identity and narrowly scoped token, keep the scheduler and browser supervised, and make each run fail safe if the browser or network is down. Durable context in Kylrix is what lets the loop survive harness restarts.

**Risks and cautions:** remote debugging exposes the attached Chrome profile — cookies, logged-in sessions, open tabs, and local storage — to the connected harness. Use a dedicated profile, keep the debugging port loopback-only and never exposed to your network, close remote debugging when finished, scope/revoke Kylrix tokens, and supervise actions that spend money, post publicly, or delete data. Third-party MCP servers are not part of Kylrix and run with the access you grant them.

---

## Further reading

- [REST routes & scopes](./api.md)
- [MCP tools](./mcp.md)
- [Autonomous agents](./agents.md)
- [OAuth 2.1](./oauth2.md)
