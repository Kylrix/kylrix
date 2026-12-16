import { useEffect, useState } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { Bell, Bot, Heart, Inbox, Menu, Search, User, Wallet, X } from 'lucide-react'
import { LogoMark } from '../brand/Logo'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'

const MARKETING_NAV = [
  { label: 'Secrets', hash: 'vault' },
  { label: 'Memory', hash: 'architecture' },
  { label: 'Sponsor', to: '/sponsor' },
  { label: 'Pricing', to: '/pricing' },
] as const

const NAV_LINK_CLASS =
  'font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white transition-opacity hover:opacity-60'

function topbarLabel(pathname: string): string {
  if (pathname.startsWith('/flows')) return 'FLOW'
  if (pathname.startsWith('/codes') || pathname.startsWith('/totp')) return 'CODES'
  if (pathname.startsWith('/vault')) return 'VAULT'
  if (pathname.startsWith('/workspaces')) return 'PROJECTS'
  if (pathname.startsWith('/agents')) return 'CONNECT'
  if (pathname.startsWith('/ideas')) return 'IDEA'
  return 'KYLRIX'
}

type TopbarProps = {
  signedIn: boolean
  mode?: 'app' | 'public'
  unreadCount?: number
  avatar?: React.ReactNode
  onLogoClick?: () => void
  onOpenSearch?: () => void
  onOpenNotifications?: () => void
  onOpenInbox?: () => void
  onOpenWallet?: () => void
  onOpenProfile?: () => void
  onOpenAgent?: () => void
}

export function Topbar({
  signedIn,
  mode = 'public',
  unreadCount = 0,
  avatar,
  onLogoClick,
  onOpenSearch,
  onOpenNotifications,
  onOpenInbox,
  onOpenWallet,
  onOpenProfile,
  onOpenAgent,
}: TopbarProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const { open: openLogin } = useLoginDrawer()
  const [menuOpen, setMenuOpen] = useState(false)
  const isApp = mode === 'app'
  const isLanding = !isApp && pathname === '/'
  const showMarketingChrome = !isApp

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  const logoLabel = isApp ? topbarLabel(pathname) : 'KYLRIX'

  const logoInner = (
    <>
      <LogoMark size={32} />
      <span className="font-display hidden text-[21px] font-black leading-none tracking-[-0.04em] text-white sm:block">
        {logoLabel}
      </span>
    </>
  )

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 h-[88px] w-full rounded-b-[28px] border-b-2 border-white/25 bg-black shadow-[0_16px_42px_rgba(0,0,0,0.5)]">
        <div className="mx-auto grid h-full w-full max-w-[1440px] grid-cols-[auto_1fr_auto] items-center gap-2 px-4 md:grid-cols-[1fr_auto_1fr] md:px-8">
          <div className="flex justify-start">
            {isApp ? (
              <button
                type="button"
                aria-label="Kylrix"
                onClick={onLogoClick}
                className="inline-flex shrink-0 cursor-pointer items-center gap-2.5 transition-opacity hover:opacity-90"
              >
                {logoInner}
              </button>
            ) : (
              <Link
                to="/"
                aria-label="Kylrix home"
                onClick={closeMenu}
                className="inline-flex shrink-0 cursor-pointer items-center gap-2.5 transition-opacity hover:opacity-90"
              >
                {logoInner}
              </Link>
            )}
          </div>

          {showMarketingChrome ? (
            <nav aria-label="Site navigation" className="hidden items-center gap-8 md:flex">
              {MARKETING_NAV.map((item) =>
                'to' in item ? (
                  <Link key={item.label} to={item.to} className={NAV_LINK_CLASS}>
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.label}
                    href={isLanding ? `#${item.hash}` : `/#${item.hash}`}
                    className={NAV_LINK_CLASS}
                  >
                    {item.label}
                  </a>
                ),
              )}
            </nav>
          ) : (
            <div className="flex min-w-0 items-center justify-center gap-1">
              {signedIn ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    aria-label="Search"
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-white/10 bg-[#161412] text-white shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-all duration-200 hover:border-[#6366F1]/40 hover:bg-[#1C1917] hover:shadow-[0_0_20px_rgba(99,102,241,0.15)] md:w-[160px]"
                  >
                    <Search size={18} strokeWidth={2.5} className="shrink-0" />
                    <span className="hidden text-[0.8rem] font-bold md:inline">Search</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNotifications}
                    aria-label={
                      unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
                    }
                    aria-haspopup="dialog"
                    className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#161412] text-white transition-colors hover:border-white/[0.18] hover:bg-[#1C1917]"
                  >
                    <Bell size={18} strokeWidth={2.2} />
                    {unreadCount > 0 && (
                      <span className="absolute right-2 top-2 h-[7px] w-[7px] rounded-full border-[1.5px] border-black bg-[#6366F1]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenInbox}
                    aria-label="Inbox"
                    aria-haspopup="dialog"
                    title="Inbox"
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#161412] text-white transition-colors hover:border-white/[0.18] hover:bg-[#1C1917]"
                  >
                    <Inbox size={18} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenWallet}
                    aria-label="Wallet"
                    aria-haspopup="dialog"
                    title="Wallet"
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#161412] text-white transition-colors hover:border-white/[0.18] hover:bg-[#1C1917]"
                  >
                    <Wallet size={18} strokeWidth={2.2} />
                  </button>
                </>
              ) : (
                <span className="h-11" />
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5">
              {showMarketingChrome && (
              <button
                type="button"
                aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((value) => !value)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-white transition-colors hover:bg-[#161412] md:hidden"
              >
                {menuOpen ? <X size={18} strokeWidth={2.2} /> : <Menu size={18} strokeWidth={2.2} />}
              </button>
            )}

            {isApp ? (
              signedIn ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenAgent}
                    aria-label="Workspace Copilot"
                    aria-haspopup="dialog"
                    title="Workspace Copilot"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-[#6366F1]/35 bg-[#161412] text-[#6366F1] shadow-[0_4px_16px_rgba(99,102,241,0.2)] transition-all duration-200 hover:scale-105 hover:border-[#6366F1] hover:bg-[#201D1A] hover:shadow-[0_0_20px_rgba(99,102,241,0.4)]"
                  >
                    <Bot size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    aria-label="Account"
                    aria-haspopup="dialog"
                    className="flex h-[38px] w-[38px] items-center justify-center rounded-full border border-white/10 bg-[#161412] p-0 text-sm font-semibold text-white transition-transform duration-200 hover:scale-105"
                  >
                    {avatar ?? '?'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    closeMenu()
                    openLogin()
                  }}
                  aria-haspopup="dialog"
                  className="inline-flex min-h-10 touch-manipulation cursor-pointer items-center justify-center rounded-xl bg-[#6366F1] px-5 py-2 text-sm font-black text-white transition-colors hover:bg-[#5254E8]"
                >
                  Sync
                </button>
              )
            ) : signedIn ? (
              <Link
                to="/app"
                aria-label="Open workspace"
                title="Open workspace"
                className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-full border border-white/15 bg-[#161412] p-0 text-white transition-transform duration-200 hover:scale-105"
              >
                {avatar ?? <User size={18} />}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  closeMenu()
                  openLogin()
                }}
                aria-haspopup="dialog"
                className="inline-flex min-h-10 touch-manipulation cursor-pointer items-center justify-center rounded-xl bg-[#6366F1] px-5 py-2 text-sm font-black text-white transition-colors hover:bg-[#5254E8]"
              >
                Sync
              </button>
            )}
          </div>
        </div>
      </header>

      {showMarketingChrome && menuOpen && (
        <>
          <div
            className="fixed inset-x-0 bottom-0 top-[88px] z-40 bg-black/50 md:hidden"
            onClick={closeMenu}
            aria-hidden="true"
          />
          <div className="fixed inset-x-0 top-[88px] z-50 rounded-b-3xl border-b border-white/15 bg-black px-5 pb-2 shadow-[0_24px_60px_rgba(0,0,0,0.6)] md:hidden">
            {MARKETING_NAV.map((item, index) => {
              const rowClass = `flex w-full cursor-pointer items-center justify-between bg-transparent py-[1.9rem] text-left font-display text-[1.2rem] font-semibold tracking-[-0.01em] text-white active:opacity-60 ${
                index === 0 ? '' : 'border-t border-white/10'
              }`

              if ('to' in item) {
                return (
                  <Link key={item.label} to={item.to} onClick={closeMenu} className={rowClass}>
                    <span>{item.label}</span>
                    {item.to === '/sponsor' && (
                      <Heart size={16} className="text-[#6366F1]" aria-hidden="true" />
                    )}
                  </Link>
                )
              }

              return (
                <a
                  key={item.label}
                  href={isLanding ? `#${item.hash}` : `/#${item.hash}`}
                  onClick={closeMenu}
                  className={rowClass}
                >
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
