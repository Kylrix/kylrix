import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { PageHeader } from '../components/shell/PageHeader'
import { systemHealth } from '../server/health'
import type { ThemeChoice } from '../lib/theme'
import { applyTheme, readThemeChoice } from '../lib/theme'

export const Route = createFileRoute('/_app/settings')({
  loader: () => systemHealth(),
  component: SettingsPage,
})

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

function SettingsPage() {
  const health = Route.useLoaderData()
  const [theme, setTheme] = useState<ThemeChoice>(readThemeChoice)

  return (
    <>
      <PageHeader title="Settings" description="Appearance, workspace, and runtime details." />

      <div className="flex flex-col gap-4">
        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Appearance</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Follow your device, or pin a theme for this browser.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
              const isActive = theme === value
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setTheme(value)
                    applyTheme(value)
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition-colors ${
                    isActive
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  <Icon size={15} />
                  {label}
                  {isActive && <Check size={14} className="text-[var(--ob-primary)]" />}
                </button>
              )
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Runtime</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Names and counts only. Secrets are injected at runtime and never rendered.
          </p>
          <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            <dt className="text-[var(--ob-text-muted)]">Injected variables</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">{health.processKeys}</dd>
            <dt className="text-[var(--ob-text-muted)]">Worker bindings</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">{health.workerEnvKeys}</dd>
            <dt className="text-[var(--ob-text-muted)]">Database URL</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">
              {health.hasTursoUrl ? 'configured' : 'missing'}
            </dd>
            <dt className="text-[var(--ob-text-muted)]">Database token</dt>
            <dd className="font-mono text-[var(--ob-text-strong)]">
              {health.hasTursoToken ? 'configured' : 'missing'}
            </dd>
          </dl>
        </section>
      </div>
    </>
  )
}
