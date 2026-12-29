import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { ChoicePickerLayer } from '../sidebar/SidebarPickers'
import type { ChoiceOption } from '../sidebar/SidebarPickers'

export type { ChoiceOption }

export function useSidebarChoice() {
  const sidebar = useNativeSidebar()

  return ({
    title,
    subtitle,
    options,
    value,
    accent = '#6366F1',
    searchable,
    searchPlaceholder,
    onSelect,
  }: {
    title: string
    subtitle?: string
    options: ChoiceOption[]
    value: string
    accent?: string
    searchable?: boolean
    searchPlaceholder?: string
    onSelect: (value: string) => void
  }) => {
    sidebar.push({
      key: `choice-picker-${title.trim().toLowerCase().replace(/\s+/g, '-')}`,
      width: 440,
      presentation: 'bottom',
      mobileHeight: 60,
      title,
      render: (api) => (
        <ChoicePickerLayer
          api={api}
          title={title}
          subtitle={subtitle}
          options={options}
          value={value}
          accent={accent}
          searchable={searchable}
          searchPlaceholder={searchPlaceholder}
        />
      ),
      onResult: (result) => {
        if (typeof result === 'string') onSelect(result)
      },
    })
  }
}

export function SettingsSwitch({
  checked,
  onChange,
  disabled,
  label,
  surface = 'canvas',
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  label?: string
  surface?: 'canvas' | 'surface'
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ob-primary)] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)]'
          : `border-[var(--ob-border)] ${surface === 'surface' ? 'bg-[var(--ob-surface)]' : 'bg-[var(--ob-canvas)]'}`
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-[var(--ob-on-primary)] shadow-sm transition-transform ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  )
}

export function SidebarChoiceButton({
  value,
  placeholder = 'Select an option',
  onClick,
  icon,
  disabled,
  className = '',
  surface = 'surface',
  ariaLabel,
}: {
  value: string
  placeholder?: string
  onClick: () => void
  icon?: ReactNode
  disabled?: boolean
  className?: string
  surface?: 'canvas' | 'surface'
  ariaLabel?: string
}) {
  const empty = !value
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] ${surface === 'canvas' ? 'bg-[var(--ob-canvas)]' : 'bg-[var(--ob-surface)]'} px-3 py-2 text-left text-sm transition-colors hover:border-[var(--ob-primary)] focus-visible:border-[var(--ob-primary)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0 text-white">{icon}</span>}
        <span
          className={`truncate font-medium ${
            empty ? 'text-white' : 'text-[var(--ob-text-strong)]'
          }`}
        >
          {empty ? placeholder : value}
        </span>
      </span>
      <ChevronRight size={14} className="shrink-0 text-white" />
    </button>
  )
}
