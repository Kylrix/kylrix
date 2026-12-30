import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft, ExternalLink, ShieldCheck, Sparkles, Terminal } from 'lucide-react'
import type { ReactNode } from 'react'
import { Topbar } from '../components/shell/Topbar'
import { pageHead } from '../lib/site-meta'

export const Route = createFileRoute('/remote-mcp')({
  head: () =>
    pageHead({
      title: 'Remote MCP server · Kylrix',
      description:
        'Connect AI agents to the hosted Kylrix remote MCP server over Streamable HTTP for persistent memory, ideas, goals, forms, flows, chats, and a client-encrypted secrets vault.',
      path: '/remote-mcp',
    }),
  component: RemoteMcpPage,
})

const CONFIG_EXAMPLE = `{
  "mcpServers": {
    "kylrix": {
      "url": "https://kylrix.tech/mcp"
    }
  }
}`

function Section({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
        {icon}
        {title}
      </h2>
      <div className="mt-2 flex flex-col gap-2 text-sm leading-6 text-white">{children}</div>
    </section>
  )
}

function RemoteMcpPage() {
  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] pt-[88px] text-white">
      <Topbar signedIn={false} />

      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          to="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-white hover:underline"
        >
          <ArrowLeft size={14} />
          Back home
        </Link>

        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white">
          Remote MCP server
        </p>
        <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Give any AI agent persistent memory and a secrets vault over MCP
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-white sm:text-base">
          Kylrix runs a hosted remote MCP server at{' '}
          <code className="rounded bg-black px-1.5 py-0.5 font-mono text-[13px] text-white">
            https://kylrix.tech/mcp
          </code>{' '}
          using Streamable HTTP. Connect Claude Code, Codex, Cursor, or any MCP-capable client to
          store ideas and goals, capture persistent memory, run forms and flows, chat with agents,
          and access a client-encrypted secrets vault. Personal-keychain accounts are zero-exposure;
          default managed accounts can be server-unwrapped until you set a master password or
          passkey.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
          <a
            href="https://glama.ai/mcp/connectors/io.github.nathfavour/kylrix"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--ob-border)] px-3 py-2 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            <img
              src="https://glama.ai/mcp/connectors/io.github.nathfavour/kylrix/badges/score.svg"
              alt="Kylrix MCP connector on Glama"
              className="h-6 w-auto"
            />
            <span>Kylrix on Glama</span>
            <ExternalLink size={14} />
          </a>
          <p className="text-xs leading-5 text-white">
            View the connector listing and security score on{' '}
            <a
              href="https://glama.ai/mcp/connectors/io.github.nathfavour/kylrix"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-white"
            >
              glama.ai/mcp/connectors/io.github.nathfavour/kylrix
            </a>
            .
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-4">
          <Section icon={<Terminal size={15} />} title="Connect a client">
            <p>
              Point any Streamable HTTP MCP client at{' '}
              <code className="rounded bg-black px-1.5 py-0.5 font-mono text-[12px] text-white">
                https://kylrix.tech/mcp
              </code>
              . OAuth-aware clients can sign in with human approval; devices can use owner-approved
              pairing; or call public auth discovery with MCP{' '}
              <code className="rounded bg-black px-1.5 py-0.5 font-mono text-[12px] text-white">
                actor_auth_status
              </code>{' '}
              (or <code className="font-mono text-[12px]">GET /api/v1/auth/status</code>) and choose
              email OTP signup/signin or Telegram OTP for an existing connected account. There is no
              password signup or instant bootstrap actor.
            </p>
            <pre className="mt-2 overflow-x-auto rounded-xl border border-[var(--ob-border)] bg-black p-3 text-xs leading-5 text-white">
              <code>{CONFIG_EXAMPLE}</code>
            </pre>
          </Section>

          <Section icon={<Sparkles size={15} />} title="What agents can do">
            <ul className="ml-4 list-disc space-y-1">
              <li>Save and search ideas, goals, events, forms, flows, and workspace context.</li>
              <li>Maintain persistent agent memory across sessions, devices, and clients.</li>
              <li>Read and write inbox conversations and agent threads.</li>
              <li>
                Access secrets and auth codes through client-side encryption without exposing raw
                values in prompts.
              </li>
            </ul>
          </Section>

          <Section icon={<ShieldCheck size={15} />} title="Open source and self-hostable">
            <p>
              Kylrix is AGPL-3.0 open source and local-first. Use the hosted server or run the same
              stack on your own infrastructure. Read the{' '}
              <Link to="/docs" className="font-medium underline hover:text-white">
                developer docs
              </Link>{' '}
              for API and MCP setup details.
            </p>
          </Section>
        </div>
      </main>
    </div>
  )
}
