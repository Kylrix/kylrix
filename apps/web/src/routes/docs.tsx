import { staticPageHead } from '../lib/site-meta'
import { createFileRoute, Link } from '@tanstack/react-router'
import { BookOpen, ExternalLink, KeyRound, Terminal } from 'lucide-react'
import { getCurrentSession } from '../server/session'
import { Topbar } from '../components/shell/Topbar'

export const Route = createFileRoute('/docs')({
  head: () => staticPageHead('docs'),
  loader: () => getCurrentSession(),
  component: DocsPage,
})

const REPO = 'https://github.com/kylrix/kylrix'
const BRANCH = 'run'
const githubBlob = (path: string) => `${REPO}/blob/${BRANCH}/${path}`
const githubEdit = (path: string) => `${REPO}/edit/${BRANCH}/${path}`

const CURL_EXAMPLE = `curl "https://kylrix.tech/api/v1/auth/status?email=you@example.com"
curl https://kylrix.tech/api/v1/ideas \\
  -H "Authorization: Bearer kyl_pat_..."`

const MCP_EXAMPLE = `{
  "mcpServers": {
    "kylrix": {
      "url": "https://kylrix.tech/mcp",
      "headers": { "Authorization": "Bearer kyl_pat_..." }
    }
  }
}`

type DocLink = { file: string; title: string; blurb: string }

const DOC_GROUPS: Array<{ title: string; items: DocLink[] }> = [
  {
    title: 'Authentication, agents & protocols',
    items: [
      {
        file: 'docs/api.md',
        title: 'REST HTTP API',
        blurb: 'Base URI, PAT auth, scopes, auth discovery, OTP signup/signin, pairing, and endpoint summary.',
      },
      {
        file: 'docs/mcp.md',
        title: 'MCP server',
        blurb: 'Streamable HTTP endpoint, OAuth/PAT connect, public auth tools, billing tools, and catalog.',
      },
      {
        file: 'docs/agents.md',
        title: 'Autonomous agents',
        blurb: 'Actor auth discovery, email/Telegram OTP, OAuth and pairing, recovery, keys, and agent onboarding.',
      },
      {
        file: 'docs/integrations.md',
        title: 'Agent integrations',
        blurb: 'Wire an agent in 60 seconds, verify connectivity, CLI setup, MCP vs REST, and the personal Automate anything mode recipe.',
      },
      {
        file: 'docs/oauth2.md',
        title: 'OAuth 2.1 / OIDC',
        blurb: 'Authorization code + PKCE, discovery endpoints, consent approval, and token exchange.',
      },
      {
        file: 'docs/PAIRING_PROTOCOL.md',
        title: 'Device pairing',
        blurb: 'Owner-approved device pairing requests, verification, approval, and one-time exchange.',
      },
    ],
  },
  {
    title: 'Billing, platform & internals',
    items: [
      {
        file: 'docs/billing.md',
        title: 'Billing & payments',
        blurb: 'Normalized payment lifecycle, providers, signed webhooks, coupons, fulfillment, and entitlements.',
      },
      {
        file: 'docs/architecture.md',
        title: 'System architecture',
        blurb: 'Stack, runtime, local-first sync, identity, API, MCP, and security modes.',
      },
      {
        file: 'docs/database.md',
        title: 'Database & persistence',
        blurb: 'Turso SQLite schema, Drizzle mirroring, migrations, and query hygiene.',
      },
      {
        file: 'docs/security-and-vault.md',
        title: 'Security & vault',
        blurb: 'Client-side encryption, personal vs managed keychains, AET, 2FA, and audit rules.',
      },
      {
        file: 'docs/workspaces.md',
        title: 'Workspaces',
        blurb: 'Personal vs concrete workspaces, joins, membership, and object moves.',
      },
      {
        file: 'docs/cli.md',
        title: 'CLI',
        blurb: 'Local-first CLI, sync, pairing, stdio MCP bridge, and setup commands.',
      },
      {
        file: 'docs/README.md',
        title: 'Full documentation index',
        blurb: 'Every technical guide in the repository docs directory.',
      },
    ],
  },
]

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
            This is a curated hub. The canonical, versioned guides live in the repository under{' '}
            <a
              href={githubBlob('docs')}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline hover:text-[var(--ob-text-strong)]"
            >
              docs/
            </a>
            ; each entry below deep-links to its GitHub page and has an Edit on GitHub link.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <Section icon={<KeyRound size={15} />} title="Discover auth methods, then choose">
            <p>
              Authentication mirrors the web app. There is no password signup, no instant
              bootstrap actor, and no public master-password recovery. Call{' '}
              <code>GET /api/v1/auth/status?email=...</code> or MCP{' '}
              <code>actor_auth_status</code> first to see deployment methods and, for an email,
              whether the account exists, whether Telegram sign-in is ready, and which methods the
              caller can choose.
            </p>
            <ul className="list-inside list-disc">
              <li>
                Email OTP signup/signin: <code>POST /auth/otp/send</code> then{' '}
                <code>POST /auth/otp/verify</code> (MCP <code>send_email_otp</code> /{' '}
                <code>verify_email_otp</code>). Unknown emails create a verified account with a
                personal workspace, managed vault, username, and one-time full-scope PAT.
              </li>
              <li>
                Telegram OTP sign-in for existing accounts with a verified Telegram chat:{' '}
                <code>POST /auth/telegram/send</code> then <code>POST /auth/telegram/verify</code>{' '}
                (MCP <code>send_telegram_otp</code> / <code>verify_telegram_otp</code>). Sign-in
                only; never creates accounts.
              </li>
              <li>
                Existing email/password sign-in: <code>POST /auth/signin</code> (MCP{' '}
                <code>sign_in_actor</code>) only when status reports{' '}
                <code>emailPasswordSignin: true</code>. Password signup and account-password setup
                stay disabled.
              </li>
              <li>
                Human-approved OAuth 2.1 / OIDC via <code>/oauth/authorize</code>, or owner-approved
                device pairing via <code>POST /api/v1/pairing/request</code>,{' '}
                <code>/verify</code>, <code>/approve</code>, and one-time <code>/exchange</code>.
              </li>
              <li>
                Recovery uses email OTP, an already signed-in account, or owner-approved
                pairing/OAuth. Retired <code>/auth/bootstrap</code>,{' '}
                <code>/auth/recover</code>, <code>/auth/signup</code>, and{' '}
                <code>/auth/account/password</code> return <code>410</code> with guidance.
              </li>
            </ul>
            <p>
              Existing authenticated accounts can still manage credentials with{' '}
              <code>POST /auth/email/send</code>, <code>POST /auth/email/verify</code>,{' '}
              <code>POST /auth/username</code>, and <code>POST /auth/keys/password</code> (keychain
              master passphrase). Create a PAT in{' '}
              <Link to="/settings" className="font-medium text-white hover:underline">
                Settings
              </Link>{' '}
              → Agent Keys, or use OAuth/pairing from a client.
            </p>
          </Section>

          <Section icon={<BookOpen size={15} />} title="Payments and upgrades over HTTP/MCP">
            <p>
              Payments are fully manageable programmatically through a platform-owned normalized
              lifecycle wrapping BlockBee crypto, Bachs/Kelviq card, and the stub provider. Statuses
              are <code>awaiting_payment</code>, <code>confirming</code>, <code>completed</code>,{' '}
              <code>underpaid</code>, <code>expired</code>, <code>failed</code>, and{' '}
              <code>cancelled</code>. Every payment includes <code>nextAction</code> (message,
              instructions, url, status/refresh/cancel/resume URLs), <code>amountRemainingUsd</code>,{' '}
              <code>expiresAt</code>, <code>pollAfterMs</code>, provider/method, and hosted URL or
              instructions.
            </p>
            <ul className="list-inside list-disc">
              <li>
                Start or inspect: <code>POST /billing/checkout</code> (MCP{' '}
                <code>create_billing_checkout</code>) or <code>GET /billing/status</code> (MCP{' '}
                <code>get_billing_status</code>).
              </li>
              <li>
                Follow: <code>GET /billing/payments</code>, <code>GET /billing/payments/:id</code>,{' '}
                <code>POST /billing/payments/:id/refresh</code>, <code>/cancel</code>,{' '}
                <code>/resume</code> (MCP <code>list_billing_payments</code>,{' '}
                <code>get_billing_payment</code>, <code>refresh_billing_payment</code>,{' '}
                <code>cancel_billing_payment</code>, <code>resume_billing_payment</code>).
              </li>
              <li>
                Signed provider webhooks are authoritative and idempotent; there is no client
                mark-paid path. Refresh can surface <code>confirming</code> for provider-paid
                checkouts but only the signed webhook completes fulfillment. Resume reopens an
                awaiting/confirming checkout or starts a fresh checkout for expired, cancelled,
                failed, or underpaid payments.
              </li>
              <li>
                Fully discounted passes: <code>POST /billing/claim</code> (MCP{' '}
                <code>claim_billing_coupon</code>) applies immediately. Paid checkout requires a
                verified real email.
              </li>
            </ul>
          </Section>

          <Section icon={<Terminal size={15} />} title="Call REST or MCP">
            <p>
              Base REST path is <code>https://kylrix.tech/api/v1</code>. MCP is Streamable HTTP at{' '}
              <code>https://kylrix.tech/mcp</code> (aliases <code>/api/v1/mcp</code> and{' '}
              <code>/api/mcp</code>). Public auth discovery and OTP tools work without a token;
              protected tools accept OAuth or <code>Authorization: Bearer kyl_pat_...</code>.
            </p>
            <Code>{CURL_EXAMPLE}</Code>
            <Code>{MCP_EXAMPLE}</Code>
          </Section>

          <Section icon={<BookOpen size={15} />} title="Documentation hub">
            <div className="flex flex-col gap-5">
              {DOC_GROUPS.map((group) => (
                <div key={group.title} className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                    {group.title}
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {group.items.map((item) => (
                      <li
                        key={item.file}
                        className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <a
                            href={githubBlob(item.file)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 font-medium text-white hover:underline"
                          >
                            {item.title}
                            <ExternalLink size={13} />
                          </a>
                          <a
                            href={githubEdit(item.file)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-white hover:underline"
                          >
                            Edit on GitHub
                            <ExternalLink size={12} />
                          </a>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-white">{item.blurb}</p>
                        <p className="mt-1 font-mono text-[11px] text-white">{item.file}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Section>

          <Section icon={<KeyRound size={15} />} title="Scoped keys and Security Manager">
            <p>
              Standard PATs carry broad permissions. Object-scoped collaborator tokens (
              <code>kyl_ct_</code>) grant one shared <code>read</code>/<code>write</code>/
              <code>admin</code> level to selected objects via{' '}
              <code>/api/v1/collaborators/tokens</code> or MCP{' '}
              <code>create_collaborator_token</code>; they never inherit owner/workspace/vault
              access. Teams Security Manager tools (<code>get_security_manager</code>,{' '}
              <code>scan_key_activity</code>, <code>report_leaked_key</code>,{' '}
              <code>restrict_key_scopes</code>, <code>revoke_key_remotely</code>) watch and restrict
              risky keys remotely. See the{' '}
              <a
                href={githubBlob('docs/api.md')}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline hover:text-[var(--ob-text-strong)]"
              >
                REST API guide
              </a>{' '}
              and{' '}
              <a
                href={githubBlob('SECURITY.md')}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline hover:text-[var(--ob-text-strong)]"
              >
                SECURITY.md
              </a>
              .
            </p>
          </Section>
        </div>
      </main>
    </div>
  )
}
