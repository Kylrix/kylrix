import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Heart, Menu, X } from 'lucide-react'
import { LogoMark } from '../brand/Logo'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import type { SessionUser } from '../../server/session'

const NAV_ITEMS = [
  { label: 'Secrets', href: '#vault' },
  { label: 'Memory', href: '#architecture' },
  { label: 'Sponsor', to: '/sponsor' },
  { label: 'Pricing', to: '/pricing' },
] as const

const NAV_LINK_CLASS =
  'font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white transition-opacity hover:opacity-60'

export function LandingTopbar({ user }: { user: SessionUser | null }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const { open: openLogin } = useLoginDrawer()

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 h-[88px] w-full rounded-b-[28px] border-b-2 border-white/25 bg-black shadow-[0_16px_42px_rgba(0,0,0,0.5)]">
        <div className="mx-auto grid h-full w-full max-w-[1440px] grid-cols-[auto_1fr_auto] items-center gap-2 px-4 md:grid-cols-[1fr_auto_1fr] md:px-8">
          <div className="flex justify-start">
            <button
              type="button"
              aria-label="Kylrix"
              onClick={() => {
                closeMenu()
                if (!user) openLogin()
              }}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2.5 transition-opacity hover:opacity-90"
            >
              <LogoMark size={32} />
              <span className="hidden text-[21px] font-black leading-none tracking-[-0.04em] text-white sm:block">
                KYLRIX
              </span>
            </button>
          </div>

          <nav aria-label="Landing navigation" className="hidden items-center gap-8 md:flex">
            <a href="#vault" className={NAV_LINK_CLASS}>
              Secrets
            </a>
            <a href="#architecture" className={NAV_LINK_CLASS}>
              Memory
            </a>
            <Link to="/sponsor" className={NAV_LINK_CLASS}>
              Sponsor
            </Link>
            <Link to="/pricing" className={NAV_LINK_CLASS}>
              Pricing
            </Link>
          </nav>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-white transition-colors hover:bg-[#161412] md:hidden"
            >
              {menuOpen ? <X size={18} strokeWidth={2.2} /> : <Menu size={18} strokeWidth={2.2} />}
            </button>

            {user ? (
              <Link
                to="/app"
                className="inline-flex items-center justify-center rounded-xl bg-[#6366F1] px-5 py-2 text-sm font-black text-white transition-colors hover:bg-[#5254E8]"
              >
                Open workspace
              </Link>
            ) : (
              <button
                type="button"
                onClick={openLogin}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-[#6366F1] px-5 py-2 text-sm font-black text-white transition-colors hover:bg-[#5254E8]"
              >
                Sync
              </button>
            )}
          </div>
        </div>
      </header>

      {menuOpen && (
        <>
          <div
            className="fixed inset-x-0 bottom-0 top-[88px] z-40 bg-black/50 md:hidden"
            onClick={closeMenu}
            aria-hidden="true"
          />
          <div className="fixed inset-x-0 top-[88px] z-50 rounded-b-3xl border-b border-white/15 bg-black px-5 pb-2 shadow-[0_24px_60px_rgba(0,0,0,0.6)] md:hidden">
            {NAV_ITEMS.map((item, index) => {
              const rowClass = `flex w-full cursor-pointer items-center justify-between bg-transparent py-[1.9rem] text-left font-display text-[1.2rem] font-semibold tracking-[-0.01em] text-white active:opacity-60 ${
                index === 0 ? '' : 'border-t border-white/10'
              }`

              if ('to' in item) {
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    onClick={closeMenu}
                    className={rowClass}
                  >
                    <span>{item.label}</span>
                    {item.to === '/sponsor' && (
                      <Heart size={16} className="text-[#6366F1]" aria-hidden="true" />
                    )}
                  </Link>
                )
              }

              return (
                <a key={item.label} href={item.href} onClick={closeMenu} className={rowClass}>
                  <span>{item.label}</span>
                </a>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}
