import { createFileRoute } from '@tanstack/react-router'
import { PROTOCOL_VERSION } from '@kylrix/protocol'
import { createKylrixClient } from '@kylrix/sdk'
import { systemHealth } from '../server/health'

export const Route = createFileRoute('/')({
  loader: () => systemHealth(),
  component: Home,
})

const client = createKylrixClient({ baseUrl: 'https://kylrix.space' })

type ThemeChoice = 'system' | 'light' | 'dark'

function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const resolved = choice === 'system' ? (prefersDark ? 'dark' : 'light') : choice
  root.setAttribute('data-theme', resolved)
  root.style.colorScheme = resolved
  localStorage.setItem('kylrix_theme_pref', choice)
}

function Home() {
  const health = Route.useLoaderData()

  return (
    <main className="min-h-screen bg-[var(--ob-canvas)] px-6 py-16 text-[var(--ob-text)]">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium tracking-[0.2em] uppercase text-[var(--ob-text-muted)]">
          Kylrix &middot; TanStack Start
        </p>
        <h1 className="mt-3 text-4xl font-semibold text-[var(--ob-text-strong)]">
          The rewrite is alive.
        </h1>
        <p className="mt-3 text-[var(--ob-text-muted)]">
          Protocol {PROTOCOL_VERSION} &middot; SDK {client.protocolVersion}. Default theme is the
          system preference; the choice is stored locally for now.
        </p>

        <div className="mt-8 flex gap-2">
          {(['system', 'light', 'dark'] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => applyTheme(choice)}
              className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-1.5 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
            >
              {choice}
            </button>
          ))}
        </div>

        <section className="mt-10 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Runtime env probe</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Names and counts only. This tells us whether workerd sees the injected bundle.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <dt className="text-[var(--ob-text-muted)]">process.env keys</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">{health.processKeys}</dd>
            <dt className="text-[var(--ob-text-muted)]">WORKER env keys</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">{health.workerEnvKeys}</dd>
            <dt className="text-[var(--ob-text-muted)]">TURSO_DATABASE_URL</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">
              {health.hasTursoUrl ? 'present' : 'missing'}
            </dd>
            <dt className="text-[var(--ob-text-muted)]">TURSO_AUTH_TOKEN</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">
              {health.hasTursoToken ? 'present' : 'missing'}
            </dd>
          </dl>
        </section>
      </div>
    </main>
  )
}
