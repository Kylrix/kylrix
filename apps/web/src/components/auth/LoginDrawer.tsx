import { useEffect } from 'react'
import { useLocation, useRouter } from '@tanstack/react-router'
import { ShieldCheck, X } from 'lucide-react'
import { LogoMark } from '../brand/Logo'
import { AuthForm } from './AuthForm'
import { useLoginDrawer } from './LoginDrawerProvider'

const PUBLIC_PATHS = new Set(['/', '/login', '/sign-in'])

export function LoginDrawer() {
  const { isOpen, close } = useLoginDrawer()
  const location = useLocation()
  const router = useRouter()

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, close])

  if (!isOpen) return null

  const handleSuccess = () => {
    close()
    if (PUBLIC_PATHS.has(location.pathname)) {
      window.location.assign('/app')
      return
    }
    void router.invalidate()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-stretch sm:justify-end">
      <button
        type="button"
        aria-label="Close sign in"
        className="absolute inset-0 bg-black/55"
        onClick={close}
      />
      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-6 shadow-2xl sm:max-h-none sm:w-[420px] sm:rounded-none sm:rounded-l-3xl sm:border-y-0 sm:border-r-0 sm:px-7 sm:py-8">
        <div className="mb-6 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-3">
              <LogoMark size={34} />
              <div>
                <p className="text-base font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  Continue to Kylrix
                </p>
                <p className="text-xs text-[var(--ob-text-muted)]">
                  Your local work stays on this device.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            <X size={17} />
          </button>
        </div>

        <AuthForm onSuccess={handleSuccess} />

        <p className="mt-5 flex items-center gap-1.5 text-[11px] text-[var(--ob-text-subtle)]">
          <ShieldCheck size={12} />
          Secrets are sealed on your device. Signing in only syncs your workspace.
        </p>
      </div>
    </div>
  )
}
