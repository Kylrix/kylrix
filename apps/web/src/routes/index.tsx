import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowRight,
  Bot,
  CalendarDays,
  FileText,
  KeyRound,
  Lock,
  Terminal,
  Users,
  WifiOff,
  Workflow,
} from 'lucide-react'
import { Logo } from '../components/brand/Logo'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/')({
  loader: async () => {
    try {
      return await getCurrentSession()
    } catch {
      return null
    }
  },
  component: LandingPage,
})

const CLI_STEPS = `npm i -g @kylrix/cli
kylrix login
kylrix agents resume --repo your-org/your-repo`

const FEATURES = [
  {
    icon: FileText,
    title: 'Ideas and notes',
    body: 'Capture drafts in one keystroke, pin what matters, and tag everything so it comes back when you need it.',
  },
  {
    icon: CalendarDays,
    title: 'Goals, events, and forms',
    body: 'Plan the week, track what is blocked, and collect answers from people without adding another tool.',
  },
  {
    icon: Bot,
    title: 'Shared agent memory',
    body: 'Claude Code, Codex, and your phone all write into the same session. Start on the train, finish at the desk.',
  },
  {
    icon: Lock,
    title: 'Private vault',
    body: 'Passwords and one-time codes stay sealed on your device. Nothing readable is ever stored on the server.',
  },
  {
    icon: Users,
    title: 'Workspaces and sharing',
    body: 'Invite teammates, connect one plan to a project, or publish a single object with its own link.',
  },
  {
    icon: WifiOff,
    title: 'Works offline',
    body: 'Local-first storage opens instantly and survives dead zones. Changes catch up the moment you are back.',
  },
]

function LandingPage() {
  const user = Route.useLoaderData()
  const { open: openLogin } = useLoginDrawer()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="fixed inset-x-0 top-0 z-40 flex h-[88px] w-full items-center rounded-b-[28px] border-b-2 border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-[0_16px_42px_rgba(0,0,0,0.35)]">
        <div className="mx-auto flex h-full w-full max-w-[1440px] items-center justify-between px-4 md:px-8">
          <Logo size={32} />
          <div className="flex items-center gap-2">
            <Link
              to="/pricing"
              className="hidden rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] sm:inline-flex"
            >
              Pricing
            </Link>
            <Link
              to="/docs"
              className="hidden rounded-xl px-3 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] sm:inline-flex"
            >
              Docs
            </Link>
            {user ? (
              <Link
                to="/app"
                className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
              >
                Open workspace
              </Link>
            ) : (
              <button
                type="button"
                onClick={openLogin}
                className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="h-[88px]" aria-hidden="true" />

      <main className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <section className="py-16 text-center md:py-24">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1 text-[11px] font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
            Local-first workspace
          </span>
          <h1 className="mx-auto mt-5 max-w-2xl text-3xl font-semibold tracking-tight text-[var(--ob-text-strong)] sm:text-5xl">
            A calm home for your ideas, and your agents&apos; memory.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-[var(--ob-text-muted)] sm:text-base sm:leading-7">
            Kylrix keeps notes, plans, forms, and secrets in one private workspace. Connect Claude
            Code, Codex, or your phone, and every session picks up exactly where the last one
            stopped.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            {user ? (
              <Link
                to="/app"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto"
              >
                Open workspace
                <ArrowRight size={15} />
              </Link>
            ) : (
              <button
                type="button"
                onClick={openLogin}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto"
              >
                Create your workspace
                <ArrowRight size={15} />
              </button>
            )}
            <Link
              to="/docs"
              className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--ob-border)] px-5 py-3 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] sm:w-auto"
            >
              Read the docs
            </Link>
          </div>
        </section>

        <section className="grid gap-3 pb-16 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-muted)]">
                <Icon size={17} />
              </span>
              <h2 className="mt-3 text-sm font-semibold text-[var(--ob-text-strong)]">{title}</h2>
              <p className="mt-1.5 text-sm leading-6 text-[var(--ob-text-muted)]">{body}</p>
            </article>
          ))}
        </section>

        <section className="mb-16 grid items-center gap-6 rounded-3xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 md:grid-cols-2 md:p-10">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              <Terminal size={19} />
              Your terminal already remembers
            </h2>
            <p className="mt-3 text-sm leading-6 text-[var(--ob-text-muted)]">
              Install the CLI, approve the pairing code in your browser, and each coding session
              checkpoints into Kylrix. A new harness resumes with the same brief — what changed,
              what is next, and what is blocking.
            </p>
            <ul className="mt-4 flex flex-col gap-2 text-sm text-[var(--ob-text-muted)]">
              <li className="flex items-start gap-2">
                <KeyRound size={15} className="mt-0.5 shrink-0 text-[var(--ob-text-subtle)]" />
                Tokens are scoped and revocable from Settings.
              </li>
              <li className="flex items-start gap-2">
                <Workflow size={15} className="mt-0.5 shrink-0 text-[var(--ob-text-subtle)]" />
                Works with Claude Code, Codex, Cursor, and scripts.
              </li>
              <li className="flex items-start gap-2">
                <WifiOff size={15} className="mt-0.5 shrink-0 text-[var(--ob-text-subtle)]" />
                Offline writes flush automatically on reconnect.
              </li>
            </ul>
          </div>
          <pre className="overflow-x-auto rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 text-xs leading-6 text-[var(--ob-text)]">
            <code>{CLI_STEPS}</code>
          </pre>
        </section>

        <section className="pb-20 text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            Keep the momentum between sessions.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--ob-text-muted)]">
            Free to start. Self-host it when you want the whole stack on your own machine.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            {user ? (
              <Link
                to="/app"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto"
              >
                Open workspace
                <ArrowRight size={15} />
              </Link>
            ) : (
              <button
                type="button"
                onClick={openLogin}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] px-5 py-3 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 sm:w-auto"
              >
                Get started free
                <ArrowRight size={15} />
              </button>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-[var(--ob-text-subtle)] sm:flex-row sm:px-6">
          <span>Kylrix — private by default, yours to keep.</span>
          <div className="flex items-center gap-4">
            <Link to="/pricing" className="hover:text-[var(--ob-text)]">
              Pricing
            </Link>
            <Link to="/docs" className="hover:text-[var(--ob-text)]">
              Docs
            </Link>
            {user ? (
              <Link to="/app" className="hover:text-[var(--ob-text)]">
                Workspace
              </Link>
            ) : (
              <button type="button" onClick={openLogin} className="hover:text-[var(--ob-text)]">
                Sign in
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}
