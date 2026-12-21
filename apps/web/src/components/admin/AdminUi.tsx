import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { ReactNode } from 'react'

export const ADMIN_CARD =
  'rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-sm'
export const ADMIN_CARD_TIGHT =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4'
export const ADMIN_STAT_CARD =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4'
export const ADMIN_INPUT =
  'w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-xs text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[var(--ob-primary)]'
export const ADMIN_INPUT_NESTED = ADMIN_INPUT.replace(
  'bg-[var(--ob-canvas)]',
  'bg-[var(--ob-surface)]',
)
export const ADMIN_LABEL =
  'text-[10px] font-bold tracking-[0.12em] text-white uppercase'
export const ADMIN_BTN_PRIMARY =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--ob-primary)] bg-[var(--ob-primary)] px-3.5 py-2 text-xs font-bold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)] disabled:cursor-not-allowed disabled:opacity-50'
export const ADMIN_BTN_GHOST =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2 text-xs font-bold text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-strong)] disabled:cursor-not-allowed disabled:opacity-50'
export const ADMIN_BTN_GHOST_NESTED = ADMIN_BTN_GHOST.replace(
  'bg-[var(--ob-canvas)]',
  'bg-[var(--ob-surface)]',
)
export const ADMIN_BTN_DANGER =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-canvas)] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:border-[var(--ob-danger)] disabled:cursor-not-allowed disabled:opacity-50'
export const ADMIN_MONO =
  'font-mono text-[11px] text-white [font-family:var(--font-mono)]'

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const parsed = new Date(
    /^\d+$/.test(value) ? Number(value) * (Number(value) > 1e11 ? 1 : 1000) : value,
  )
  if (!Number.isFinite(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0,
  )
}

export function formatMoney(value: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(value) ? value : 0)
  } catch {
    return `$${Number(value || 0).toFixed(2)}`
  }
}

export function errorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof Error && caught.message) {
    if (caught.message.includes('Forbidden')) return 'Admin access required.'
    if (caught.message.includes('Unauthorized')) return 'Sign in as an admin to continue.'
    return caught.message
  }
  return fallback
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function StatusPill({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode
  tone?: 'success' | 'danger' | 'warning' | 'neutral' | 'info'
  className?: string
}) {
  const toneClass =
    tone === 'success'
      ? 'border-[var(--ob-success)] text-white'
      : tone === 'danger'
        ? 'border-[var(--ob-danger)] text-white'
        : tone === 'warning'
          ? 'border-[var(--ob-warning)] text-white'
          : tone === 'info'
            ? 'border-[var(--ob-primary)] text-white'
            : 'border-[var(--ob-border)] text-white'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide ${toneClass} ${className}`}
    >
      {children}
    </span>
  )
}

export function CopyButton({
  value,
  label,
  className = '',
}: {
  value: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      // clipboard unavailable
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={value}
      className={`inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] text-white transition-colors hover:text-[var(--ob-text-strong)] ${className}`}
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
      {label ?? value.slice(0, 10)}
    </button>
  )
}

export function ErrorNotice({
  message,
  className = '',
}: {
  message: string | null
  className?: string
}) {
  if (!message) return null
  return (
    <p className={`rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-canvas)] px-3 py-2 text-xs font-semibold text-white ${className}`}>
      {message}
    </p>
  )
}
