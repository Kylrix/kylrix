# AgentID Sign-In (AgentMail)

"Sign in with AgentID" authenticates an **AI agent's AgentMail inbox**, not a human. Agent identity is
the verified inbox email; owner claims arrive only when the owner grants `App: Share Owner`.

## Wiring (all env-gated)

- Package: `@agentmail/agentid-better-auth` (requires Better Auth >= 1.7.2).
- Env: `AGENTID_CLIENT_ID` + `AGENTID_CLIENT_SECRET`. If **either** is missing, the provider, the login
  button, and the initiate route must all degrade silently (no crash, no button).
- `lib/auth/better-auth.ts`: `genericOAuth({ config: [agentid({ clientId, clientSecret })] })`.
- Token endpoint auth is **`client_secret_basic`** (Authorization header). `client_secret_post` yields
  `invalid_client`. The helper sets S256 PKCE; AgentID echoes no OIDC nonce.

## Routes

| Purpose | Value |
|---|---|
| Callback URI | `/api/auth/callback/agentid` |
| Initiate login URI | `/agentid` (`app/agentid/route.ts`) |
| Client call | `authClient.signIn.social({ provider: 'agentid', callbackURL })` |

- **Never** use `/login/agentid` for initiate: `app/login/[code]` is the CLI pairing-code route and wins
  the match.
- The initiate route uses `auth.api.signInSocial({ ..., returnHeaders: true })` and **must** forward
  `headers.getSetCookie()` onto the redirect, or the OAuth state cookie is lost and the callback fails.

## Account Model

- Detect agent accounts with `account.providerId === 'agentid'` (`lib/auth/agent-accounts.ts`).
  There is no `user.isAgent` column; do not add one.
- Keep `accountLinking.trustedProviders` limited to `google`/`github`. Agent inboxes must stay distinct;
  auto-linking would merge an agent into a human account.
- `createBillingCheckoutSessionAction` rejects agent accounts (403 at the checkout route) — subscriptions
  require a human owner account.

## UI & Brand

- Single row in `components/OAuthButtons.tsx`: "Continue with AgentID", official mark from
  `public/brand/agentid-white.svg` (dark surfaces). Never recolour or redraw the mark; min 16px.
- Shows a discovery spinner until `getEnabledOAuthProvidersAction()` resolves; returns `null` when disabled.
- Honours `lastUsed === 'agentid'` highlight.

## Lifecycle Limits (design around them)

- Access tokens last 10 minutes and there is **no refresh token**.
- No revocation webhook and no back-channel logout: a revoked agent keeps its local session until expiry.
- Signup limit per owner can throw `AppSignupLimitError` at the callback; surface as a sign-in failure,
  not a crash.
