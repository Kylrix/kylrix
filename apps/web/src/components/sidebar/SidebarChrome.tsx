import type { ReactNode } from 'react'
import { ArrowLeft, Check, RotateCcw, X } from 'lucide-react'
import type { SidebarLayerApi } from './NativeSidebar'

export const SIDEBAR_INPUT =
  'w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)] [font-family:var(--font-satoshi)]'

export const SIDEBAR_TEXTAREA =
  'w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-6 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)] [font-family:var(--font-satoshi)]'

const ACCENT_TONES: Record<string, string> = {
  '#6366F1': 'var(--ob-tone-indigo)',
  '#818CF8': 'var(--ob-tone-indigo-soft)',
  '#4F46E5': 'var(--ob-tone-indigo)',
  '#A855F7': 'var(--ob-tone-purple)',
  '#8B5CF6': 'var(--ob-tone-violet)',
  '#EC4899': 'var(--ob-tone-pink)',
  '#F472B6': 'var(--ob-tone-pink-soft)',
  '#F43F5E': 'var(--ob-tone-rose)',
  '#10B981': 'var(--ob-tone-emerald)',
  '#22C55E': 'var(--ob-tone-green)',
  '#F59E0B': 'var(--ob-tone-amber)',
  '#F97316': 'var(--ob-tone-orange)',
  '#EF4444': 'var(--ob-tone-red)',
  '#38BDF8': 'var(--ob-tone-sky)',
  '#3B82F6': 'var(--ob-tone-blue)',
  '#14B8A6': 'var(--ob-tone-teal)',
  '#06B6D4': 'var(--ob-tone-cyan)',
  '#D97757': 'var(--ob-tone-coral)',
}

export function resolveAccent(accent: string): string {
  return ACCENT_TONES[accent.toUpperCase()] ?? accent
}

export function sidebarAccentStyle(accent: string) {
  const tone = resolveAccent(accent)
  return {
    backgroundColor: `color-mix(in srgb, ${tone} 12%, transparent)`,
    borderColor: `color-mix(in srgb, ${tone} 22%, transparent)`,
    color: tone,
  }
}

export function SidebarFrame({
  icon,
  accent = '#6366F1',
  title,
  titleAccessory,
  subtitle,
  onBack,
  onClose,
  headerActions,
  footer,
  children,
  bodyClassName = 'p-4',
  dataSearchHit,
}: {
  icon?: ReactNode
  accent?: string
  title: ReactNode
  titleAccessory?: ReactNode
  subtitle?: ReactNode
  onBack?: () => void
  onClose?: () => void
  headerActions?: ReactNode
  footer?: ReactNode
  children: ReactNode
  bodyClassName?: string
  dataSearchHit?: string
}) {
  return (
    <div
      data-search-hit={dataSearchHit}
      className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-surface)] text-white select-none"
    >
      <header className="flex shrink-0 items-center justify-between gap-2.5 border-b border-[var(--ob-border)] bg-[var(--ob-panel)] px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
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
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="m-0 min-w-0 truncate text-[15px] leading-tight font-black tracking-tight text-white [font-family:var(--font-display)]">
                {title}
              </h2>
              {titleAccessory}
            </div>
            {subtitle && (
              <div className="mt-1 truncate text-[11px] leading-none font-medium text-white">{subtitle}</div>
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
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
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
        <footer className="flex shrink-0 flex-col gap-2.5 border-t border-[var(--ob-border)] bg-[var(--ob-panel)] px-4 py-3">
          {footer}
        </footer>
      )}
    </div>
  )
}

export function SidebarLabel({ children }: { children: ReactNode }) {
  return (
    <span className="block text-[10px] leading-none font-mono font-bold tracking-[0.14em] text-white uppercase">
      {children}
    </span>
  )
}

export function SidebarTitleField({
  value,
  onChange,
  maxLength,
  placeholder = 'Title',
  label = 'Title',
  auto = false,
}: {
  value: string
  onChange: (value: string) => void
  maxLength: number
  placeholder?: string
  label?: string
  auto?: boolean
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="flex items-center justify-between gap-2">
        <SidebarLabel>{label}</SidebarLabel>
        <span className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
          {auto ? 'Auto' : 'Edited'}
        </span>
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5 text-[17px] leading-snug font-black tracking-tight text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)] [font-family:var(--font-display)]"
      />
    </label>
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
      className={`rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 ${className}`}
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
      className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/20 bg-[var(--ob-surface)] px-2.5 py-1.5 text-xs font-bold text-white transition-all hover:border-red-500/40 hover:text-white disabled:opacity-40"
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
      className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
      style={{
        backgroundColor: resolveAccent(accent),
        border: '1px solid transparent',
        color: 'var(--ob-on-tone-fill)',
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
      style={{ backgroundColor: resolveAccent(accent), color: 'var(--ob-on-tone-fill)' }}
      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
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
      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-40 ${className}`}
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
          ? 'border-red-500/30 bg-red-500/15 text-white hover:bg-red-500/25'
          : active
            ? 'border-[var(--ob-primary)] bg-[#6366F1]/20 text-white'
            : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
      }`}
    >
      {children}
    </button>
  )
}

export function SidebarCharCount({ value, max }: { value: number; max: number }) {
  return (
    <span className="text-[10px] font-mono text-white">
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
    <div className="flex items-center justify-between gap-2.5 border-b border-[var(--ob-border)] bg-[var(--ob-panel)] px-3.5 py-3">
      <h2 className="text-sm font-black tracking-tight text-white [font-family:var(--font-display)]">
        {title}
      </h2>
      <button
        type="button"
        onClick={() => api.close()}
        aria-label="Close"
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]"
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
