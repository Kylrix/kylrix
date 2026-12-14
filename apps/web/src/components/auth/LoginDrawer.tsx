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
    const media = window.matchMedia('(min-width: 640px)')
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
        className={`fixed inset-0 z-[1298] bg-black/60 transition-opacity duration-300 sm:hidden ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Sign in"
        className={`fixed inset-0 z-[1299] flex flex-col overflow-hidden bg-[var(--ob-panel)] shadow-[-12px_0_48px_rgba(0,0,0,0.55)] transition-transform duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] sm:inset-auto sm:top-[88px] sm:right-0 sm:bottom-0 sm:left-auto sm:w-[480px] sm:border-l sm:border-white/[0.06] lg:w-[520px] ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <LoginPanel onClose={close} onSuccess={handleSuccess} />
      </aside>
    </>
  )
}
