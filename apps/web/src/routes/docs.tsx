import { staticPageHead } from '../lib/site-meta'
import { createFileRoute, Link } from '@tanstack/react-router'
import { BookOpen, KeyRound, ShieldAlert, Terminal } from 'lucide-react'
import { getCurrentSession } from '../server/session'
import { Topbar } from '../components/shell/Topbar'

export const Route = createFileRoute('/docs')({
  head: () => staticPageHead('docs'),
  loader: () => getCurrentSession(),
  component: DocsPage,
})

const CURL_EXAMPLE = `curl https://your-kylrix-host/api/v1/ideas \\
  -H "Authorization: Bearer kyl_pat_..."`

const MCP_EXAMPLE = `{
  "mcpServers": {
    "kylrix": {
      "url": "https://your-kylrix-host/api/mcp",
      "headers": { "Authorization": "Bearer kyl_pat_..." }
    }
  }
}`

function Code({ children }: { children: string }) {
  return (
    <pre className="mt-2 overflow-x-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 text-xs leading-5 text-[var(--ob-text)]">
      <code>{children}</code>
    </pre>
  )
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
        {icon}
        {title}
      </h2>
      <div className="mt-2 flex flex-col gap-2 text-sm leading-6 text-white">
        {children}
      </div>
    </section>
  )
}

function DocsPage() {
  const user = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] pt-[88px] text-[var(--ob-text)]">
      <Topbar signedIn={Boolean(user)} />

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        <div className="mb-6">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-white">
            Developers
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            Build on Kylrix
          </h1>
          <p className="mt-2 text-sm leading-6 text-white">
            The API and MCP server use personal tokens. Create one in Settings → Agent Keys, or
            let any actor onboard itself instantly with POST /auth/bootstrap (or MCP
            bootstrap_actor) — no credentials needed, returns an accountId, one-time bearer token,
            personal workspace, and managed keys. Unverified actors can&apos;t claim a username and
            are limited to 8 req/min + 125/day; unverified accounts inactive for 6 months are wiped.
            Verify an email to unlock standard limits, claim a username, and link Google/GitHub web
            sign-in to the same account. Agents and people can also sign up or sign in passwordlessly
            with POST /auth/otp/send then /auth/otp/verify (or MCP send_email_otp then
            verify_email_otp), and verified actors can set an account password via
            POST /auth/account/password. Recovery uses accountId + master password via
            POST /auth/recover.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <Section icon={<KeyRound size={15} />} title="1. Create a token">
            <p>
              Open{' '}
              <Link to="/settings" className="font-medium text-white hover:underline">
                Settings
              </Link>{' '}
              → Agent Keys, name the token, pick permissions, and copy it. The full token is shown
              once.
            </p>
          </Section>

          <Section icon={<Terminal size={15} />} title="2. Call the REST API">
            <p>Base path is /api/v1. Supported resources today:</p>
            <ul className="list-inside list-disc">
              <li>POST /auth/bootstrap · POST /auth/recover (public, IP-throttled)</li>
              <li>POST /auth/otp/send · POST /auth/otp/verify (public passwordless signup + signin)</li>
              <li>POST /auth/email/send · POST /auth/email/verify · POST /auth/username · POST /auth/keys/password · POST /auth/account/password</li>
              <li>POST /auth/signin · POST /auth/signup · GET /auth/status</li>
              <li>GET /me</li>
              <li>GET /workspaces · POST /workspaces</li>
              <li>GET /notes · POST /notes · GET/PATCH/DELETE /notes/:id (alias: /ideas)</li>
              <li>GET /goals · POST /goals · GET/PATCH/DELETE /goals/:id</li>
              <li>GET /events · POST /events · GET/PATCH/DELETE /events/:id</li>
              <li>GET /forms · POST /forms · GET/PATCH/DELETE /forms/:id</li>
              <li>GET /forms/:id/responses</li>
              <li>GET /flows · POST /flows · GET/PATCH/DELETE /flows/:id</li>
              <li>GET /vault · POST /vault · GET/PATCH/DELETE /vault/:id</li>
              <li>GET /vault/public/:id (shared secret, optional shareKey)</li>
              <li>GET /vault/keychain/status · GET/POST /vault/unlock</li>
              <li>GET /totp · POST /totp · GET/PATCH/DELETE /totp/:id</li>
              <li>GET /trash · POST /trash/restore · POST /trash/purge</li>
              <li>GET /chats · POST /chats · GET /chats/:id</li>
              <li>GET/POST /chats/:id/messages · GET/POST /chats/:id/channels</li>
              <li>PATCH/DELETE /chats/:id/channels/:channelId</li>
              <li>GET/POST /threads · GET /threads/:id · GET/POST /threads/:id/messages</li>
              <li>
                POST /pairing/request · GET /pairing/verify · POST /pairing/approve · POST
                /pairing/exchange (device pairing for CLI and self-hosted nodes)
              </li>
              <li>GET /tags · POST /tags · DELETE /tags/:id · GET /search?q=</li>
              <li>GET /token · GET/POST /token/scopes · DELETE /token</li>
              <li>GET/POST /pats · DELETE /pats/:id</li>
              <li>POST /feedback (bug reports and feature requests)</li>
              <li>GET /objects · GET /identities · GET /sync/handshake · POST /sync/account</li>
              <li>GET /billing/status · GET /billing/coins · POST /billing/checkout · POST /billing/claim</li>
              <li>GET/POST/PATCH/DELETE /collaborators (union sharing)</li>
              <li>GET/POST /collaborators/tokens · GET/DELETE /collaborators/tokens/:id</li>
              <li>GET /security · POST /security/scan</li>
              <li>POST /security/tokens/:id/report-leak · POST /security/tokens/:id/restrict</li>
              <li>POST /security/tokens/:id/revoke · DELETE /security/tokens/:id</li>
              <li>GET /agents/sessions · POST /agents/sessions</li>
              <li>GET /agents/sessions/:id/messages · POST /agents/sessions/:id/messages</li>
              <li>POST /agents/harness · POST /agents/sessions/:id/mirror</li>
              <li>GET/POST /agents/sessions/:id/checkpoints · GET /agents/sessions/:id/brief</li>
              <li>GET /agents/resume?repo=</li>
            </ul>
            <Code>{CURL_EXAMPLE}</Code>
          </Section>

          <Section icon={<BookOpen size={15} />} title="3. Connect an MCP client">
            <p>
              Point Claude Code, Cursor, or any MCP client at /api/mcp and pass the same bearer
              token. The full catalog is exposed through <code>tools/list</code>; highlights include
              notes, goals, events, forms and responses, flows, chats and channels, discussion
              threads, vault metadata and unlock, agent sessions and checkpoints, workspaces,
              collaborators, tags, trash, token introspection, and account export.
            </p>
            <Code>{MCP_EXAMPLE}</Code>
          </Section>

          <Section icon={<KeyRound size={15} />} title="Scoped keys">
            <p>
              Standard agent keys carry a broad permission set. Scoped keys are different: you pick
              the exact objects — for example a note with id xxx, a goal with id yyy, and a vault
              item with id zzz — and the key can reach only those selected objects with one shared
              read, write, or admin access level.
            </p>
            <p>
              Create them from Settings → Developers → Scoped keys, from any object&apos;s Scoped
              keys panel (locked to that single object), from the CLI with{' '}
              <code>kylrix collaborators key &lt;itemId&gt; --permission read|write|admin</code>, or
              over REST/MCP with <code>POST /collaborators/tokens</code> (scope{' '}
              <code>collaborators:write</code>) or <code>create_collaborator_token</code>. Pass a{' '}
              <code>resources</code> array of <code>{'{ resourceType, resourceId }'}</code> entries
              to scope a key to several objects, or the single <code>resourceId</code> shorthand.
              Resource types are detected automatically when omitted. They are available on Pro and
              Teams plans.
            </p>
          </Section>

          <Section icon={<ShieldAlert size={15} />} title="Security Manager (Teams)">
            <p>
              Settings → Security Manager watches live key activity for leaks and abuse. Leaked or
              abusive keys are automatically restricted to read-only scopes, scoped keys are reduced
              to viewer on every assigned object, and every incident is recorded in an
              audit trail.
            </p>
            <p>
              Team managers can act instantly from the dashboard or remotely with a token carrying{' '}
              <code>security:read</code> / <code>security:write</code>:
            </p>
            <ul className="list-inside list-disc">
              <li>GET /security — overview, token risk states, incident trail</li>
              <li>POST /security/scan — rescan and auto-restrict risky keys</li>
              <li>POST /security/tokens/:id/report-leak — report a leak and reduce scopes</li>
              <li>POST /security/tokens/:id/restrict — restrict a key to read-only scopes</li>
              <li>POST /security/tokens/:id/revoke or DELETE /security/tokens/:id — instant remote revoke</li>
            </ul>
            <p className="font-mono text-xs text-white">
              MCP tools: get_security_manager, scan_key_activity, report_leaked_key,
              restrict_key_scopes, revoke_key_remotely
            </p>
          </Section>

          <Section icon={<KeyRound size={15} />} title="Accounts and upgrades without the UI">
            <p>
              Three signup/sign-in paths work entirely over HTTP or MCP: instant actor bootstrap
              (POST /auth/bootstrap or bootstrap_actor; no email), passwordless email OTP
              (POST /auth/otp/send then /auth/otp/verify, or send_email_otp then verify_email_otp;
              unknown emails create a verified account, existing emails sign in), and email/password
              where enabled (POST /auth/signup and /auth/signin, or sign_up_actor and sign_in_actor).
              Verified actors can add a login password with POST /auth/account/password or
              set_actor_account_password. GET /auth/status or actor_auth_status reports which methods
              the deployment enables.
            </p>
            <p>
              Plan changes also work through the API/MCP: get_billing_status or GET /billing/status
              shows the current tier and transaction states, and claim_billing_coupon or
              POST /billing/claim applies fully discounted passes immediately. For paid Pro/Teams
              upgrades, create_billing_checkout or POST /billing/checkout returns a provider-hosted
              card or crypto payment URL (with planId, method, optional seats/months); payment
              completion happens on that provider page and the signed webhook activates the plan.
              Verify a real email before paid checkout—unverified bootstrap actors have a placeholder
              address.
            </p>
          </Section>

          <Section icon={<KeyRound size={15} />} title="Safety">
            <p>
              Tokens are stored as hashes, never in plain text. They inherit your account, so keep
              them out of public repositories and revoke anything you stop using. Vault and
              authenticator secrets are never readable through the API; they stay encrypted on
              your devices.
            </p>
          </Section>
        </div>
      </main>
    </div>
  )
}
