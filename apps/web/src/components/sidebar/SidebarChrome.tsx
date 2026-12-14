import type { ReactNode } from 'react'
import { ArrowLeft, Check, RotateCcw, X } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'

export const SIDEBAR_INPUT =
  'w-full rounded-xl border border-white/[0.12] bg-[#0A0908] px-3 py-2 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-white/30'

export const SIDEBAR_TEXTAREA =
  'w-full resize-y rounded-xl border border-white/[0.12] bg-[#0A0908] px-3 py-2.5 text-sm leading-6 text-white outline-none transition-colors placeholder:text-white/25 focus:border-white/30'

export function sidebarAccentStyle(accent: string) {
  return {
    backgroundColor: `${accent}1F`,
    borderColor: `${accent}33`,
    color: accent,
  }
}

export function SidebarFrame({
  icon,
  accent = '#6366F1',
  title,
  subtitle,
  onBack,
  onClose,
  headerActions,
  footer,
  children,
  bodyClassName = 'p-4',
}: {
  icon?: ReactNode
  accent?: string
  title: ReactNode
  subtitle?: ReactNode
  onBack?: () => void
  onClose?: () => void
  headerActions?: ReactNode
  footer?: ReactNode
  children: ReactNode
  bodyClassName?: string
}) {
  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[#161412] text-white select-none">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#161412] px-3 py-2.5 shadow-[0_1px_0_rgba(0,0,0,0.5)]">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white"
            >
              <ArrowLeft size={15} />
            </button>
          )}
          {icon && (
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
              style={sidebarAccentStyle(accent)}
            >
              {icon}
            </div>
          )}
          <div className="flex min-w-0 flex-col">
            <h2 className="m-0 truncate text-sm leading-tight font-black tracking-tight text-white [font-family:var(--font-display)]">
              {title}
            </h2>
            {subtitle && (
              <div className="mt-0.5 truncate text-[10px] font-medium text-white/40">{subtitle}</div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {headerActions}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </header>

      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${bodyClassName}`}>
        {children}
      </div>

      {footer && (
        <footer className="flex shrink-0 flex-col gap-2.5 border-t border-white/[0.08] bg-[#161412] p-3">
          {footer}
        </footer>
      )}
    </div>
  )
}

export function SidebarLabel({ children }: { children: ReactNode }) {
  return (
    <span className="block text-[10px] font-mono font-bold tracking-widest text-white/40 uppercase">
      {children}
    </span>
  )
}

export function SidebarCard({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={`ob-depth-card rounded-[18px] border border-white/[0.14] bg-[#000000] p-3.5 ${className}`}
    >
      {children}
    </div>
  )
}

export function SidebarClearButton({
  onClick,
  disabled,
  label = 'Clear',
}: {
  onClick: () => void
  disabled?: boolean
  label?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/20 px-2.5 py-1.5 text-xs font-bold text-red-400 transition-all hover:bg-white/5 hover:text-red-300 disabled:opacity-40"
    >
      <RotateCcw size={13} />
      <span>{label}</span>
    </button>
  )
}

export function SidebarDoneButton({
  onClick,
  disabled,
  busy,
  label = 'Done',
  accent = '#10B981',
  type = 'button',
  icon = true,
}: {
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
  label?: string
  accent?: string
  type?: 'button' | 'submit'
  icon?: boolean
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-all disabled:cursor-not-allowed disabled:opacity-45"
      style={{
        backgroundColor: `${accent}26`,
        border: `1px solid ${accent}4D`,
        color: accent,
      }}
    >
      {icon && <Check size={13} strokeWidth={3} />}
      <span>{busy ? 'Saving…' : label}</span>
    </button>
  )
}

export function SidebarPrimaryButton({
  onClick,
  disabled,
  children,
  type = 'button',
  accent = '#6366F1',
  className = '',
}: {
  onClick?: () => void
  disabled?: boolean
  children: ReactNode
  type?: 'button' | 'submit'
  accent?: string
  className?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{ backgroundColor: accent }}
      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-black transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
    >
      {children}
    </button>
  )
}

export function SidebarGhostButton({
  onClick,
  disabled,
  children,
  className = '',
}: {
  onClick?: () => void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-bold text-white/60 transition-all hover:bg-white/[0.06] hover:text-white disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  )
}

export function SidebarIconAction({
  onClick,
  label,
  active,
  danger,
  children,
}: {
  onClick: () => void
  label: string
  active?: boolean
  danger?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-all ${
        danger
          ? 'border-red-500/20 bg-red-500/10 text-red-400 hover:bg-red-500/20'
          : active
            ? 'border-[#6366F1]/40 bg-[#6366F1]/15 text-[#818CF8]'
            : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
      }`}
    >
      {children}
    </button>
  )
}

export function SidebarCharCount({ value, max }: { value: number; max: number }) {
  return (
    <span className="text-[10px] font-mono text-white/25">
      {value}/{max}
    </span>
  )
}

export function SidebarStackHeader({
  api,
  title,
}: {
  api: SidebarLayerApi
  title: string
}) {
  return (
    <div className="flex items-center justify-between border-b border-white/5 px-3 py-2.5">
      <h2 className="text-sm font-black tracking-tight text-white [font-family:var(--font-display)]">
        {title}
      </h2>
      <button
        type="button"
        onClick={() => api.close()}
        aria-label="Close"
        className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 hover:text-white"
      >
        <X size={15} />
      </button>
    </div>
  )
}

export function toLocalInputValue(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function fromLocalInputValue(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return date.toISOString()
}

export function toDateInputValue(value: string | null | undefined): string {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatSidebarDay(value: string | null | undefined): string {
  if (!value) return 'No date set'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'No date set'
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatSidebarClock(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}
