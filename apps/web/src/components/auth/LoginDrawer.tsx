import { useEffect, useState } from 'react'
import { useLocation, useRouter } from '@tanstack/react-router'
import { LoginPanel } from './LoginPanel'
import { useLoginDrawer } from './LoginDrawerProvider'

const PUBLIC_PATHS = new Set(['/', '/login', '/sign-in'])

export function LoginDrawer() {
  const { isOpen, close } = useLoginDrawer()
  const location = useLocation()
  const router = useRouter()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setMounted(true)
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
    if (isOpen || !mounted) return
    const timer = setTimeout(() => setMounted(false), 300)
    return () => clearTimeout(timer)
  }, [isOpen, mounted])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, close])

  if (!mounted) return null

  const handleSuccess = () => {
    close()
    if (PUBLIC_PATHS.has(location.pathname)) {
      window.location.assign('/app')
      return
    }
    void router.invalidate()
  }

  return (
    <>
      <div
        onClick={close}
        aria-hidden
        className={`fixed inset-0 z-[1298] bg-black/60 transition-opacity duration-300 md:hidden ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Sign in"
        className={`fixed inset-x-0 bottom-0 z-[1299] flex h-[92dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-white/[0.08] bg-[var(--ob-panel)] shadow-[0_-24px_60px_rgba(0,0,0,0.85)] transition-transform duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] md:inset-auto md:top-[88px] md:right-0 md:bottom-0 md:left-auto md:h-auto md:w-[480px] md:rounded-none md:border-t-0 md:border-l md:border-white/[0.06] md:shadow-[-12px_0_48px_rgba(0,0,0,0.55)] lg:w-[520px] ${
          isOpen ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'
        }`}
      >
        <LoginPanel onClose={close} onSuccess={handleSuccess} />
      </aside>
    </>
  )
}
