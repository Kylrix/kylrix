import { useEffect } from 'react'
import { useLocation, useRouter } from '@tanstack/react-router'
import { LoginPanel } from './LoginPanel'
import { useLoginDrawer } from './LoginDrawerProvider'
import { purgeLocalAccountData } from '../../lib/offline/store'
import { getCurrentSession } from '../../server/session'

const PUBLIC_PATHS = new Set(['/', '/login', '/sign-in'])

export function LoginDrawer() {
  const { isOpen, close, options } = useLoginDrawer()
  const location = useLocation()
  const router = useRouter()
  const isAddAccount = Boolean(options.isAddAccount || options.mode === 'add-account')

  useEffect(() => {
    if (!isOpen) return
    // Desktop pushes content instead of blocking it; only the mobile
    // fullscreen sheet owns the scroll.
    const media = window.matchMedia('(min-width: 768px)')
    const syncOverflow = () => {
      document.body.style.overflow = media.matches ? '' : 'hidden'
    }
    syncOverflow()
    media.addEventListener('change', syncOverflow)
    return () => {
      media.removeEventListener('change', syncOverflow)
      document.body.style.overflow = ''
    }
  }, [isOpen])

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
    if (new URLSearchParams(window.location.search).has('sig')) return
    if (isAddAccount) {
      void (async () => {
        await purgeLocalAccountData()
        window.location.reload()
      })()
      return
    }
    if (PUBLIC_PATHS.has(location.pathname)) {
      window.location.assign('/app')
      return
    }
    void (async () => {
      const session = await getCurrentSession().catch(() => null)
      if (session?.locked) {
        window.location.assign('/app')
        return
      }
      void router.invalidate()
    })()
  }

  return (
    <>
      <div
        onClick={close}
        aria-hidden
        className="fixed inset-0 z-[1398] bg-black/60 md:hidden"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={isAddAccount ? 'Add another account' : 'Sign in'}
        className="fixed inset-x-0 bottom-0 z-[1399] flex h-[60dvh] max-h-[60dvh] flex-col overflow-hidden rounded-t-[24px] border-t border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-[0_-24px_60px_rgba(0,0,0,0.85)] md:inset-auto md:top-[88px] md:right-0 md:bottom-0 md:left-auto md:h-auto md:max-h-none md:w-[480px] md:rounded-none md:border-t-0 md:border-l md:border-[var(--ob-border)] md:shadow-[-12px_0_48px_rgba(0,0,0,0.55)] lg:w-[520px]"
      >
        <LoginPanel
          onClose={close}
          onSuccess={handleSuccess}
          initialEmail={options.email}
          isAddAccount={isAddAccount}
        />
      </aside>
    </>
  )
}
