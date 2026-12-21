import type { CSSProperties, ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { SignInButton } from '../auth/SignInButton'
import { LogoMark } from '../brand/Logo'
import { useNativeSidebar } from '../sidebar/NativeSidebar'

export function SharedPageShell({
  signedIn,
  children,
}: {
  signedIn: boolean
  children: ReactNode
}) {
  const { width } = useNativeSidebar()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-white">
      <header className="fixed inset-x-0 top-0 z-40 h-[88px] w-full rounded-b-[28px] border-b-2 border-white/25 bg-[var(--ob-surface)] shadow-[0_16px_42px_rgba(0,0,0,0.5)]">
        <div className="mx-auto flex h-full w-full max-w-[1440px] items-center justify-between gap-3 px-4 md:px-8">
          <Link
            to="/"
            aria-label="Kylrix home"
            className="inline-flex shrink-0 items-center gap-2.5 transition-opacity hover:opacity-90"
          >
            <LogoMark size={32} />
            <span className="text-[21px] font-black leading-none tracking-[-0.04em] text-white">
              KYLRIX
            </span>
          </Link>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <Link
                to="/app"
                className="inline-flex items-center justify-center rounded-xl bg-[#6366F1] px-5 py-2 text-sm font-black text-white transition-colors hover:bg-[#5254E8]"
              >
                Open workspace
              </Link>
            ) : (
              <SignInButton className="inline-flex items-center justify-center rounded-xl bg-[#6366F1] px-5 py-2 text-sm font-black text-white transition-colors hover:bg-[#5254E8]" />
            )}
          </div>
        </div>
      </header>

      <div
        className="pt-[88px] transition-[margin-right] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] md:mr-[var(--rail-w)]"
        style={{ '--rail-w': `${width}px` } as CSSProperties}
      >
        {children}
      </div>
    </div>
  )
}

export function SharedUnavailable({
  title,
  description,
  icon,
}: {
  title: string
  description: string
  icon: ReactNode
}) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6 py-16">
      <div className="max-w-md space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-white/20 bg-[var(--ob-surface)] text-white">
          {icon}
        </div>
        <h1 className="text-xl font-bold text-white [font-family:var(--font-display)]">{title}</h1>
        <p className="text-sm leading-relaxed text-white">{description}</p>
        <Link
          to="/"
          className="inline-flex items-center justify-center rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#5254E8]"
        >
          Open Kylrix
        </Link>
      </div>
    </div>
  )
}
