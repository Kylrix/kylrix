import { Calendar, Check, ChevronRight } from 'lucide-react'
import type { FormField } from '../../server/forms'
import { useSidebarChoice } from '../settings/SidebarChoiceField'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { DatePickerLayer } from '../sidebar/SidebarPickers'

const INPUT_CLASS =
  'w-full rounded-2xl border border-white/15 bg-[var(--ob-canvas)] px-4 py-3 text-[15px] text-white outline-none placeholder:text-white transition-colors focus:border-[#6366F1]'

function selectedValuesFrom(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function formatDateValue(value: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (!Number.isFinite(date.getTime())) return value
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function inputPlaceholder(field: FormField): string {
  switch (field.type) {
    case 'email':
      return 'name@example.com'
    case 'number':
      return 'Enter a number'
    case 'url':
      return 'https://example.com'
    default:
      return 'Type your answer…'
  }
}

export function FormAnswerControl({
  field,
  value,
  onChange,
  onChoose,
  disabled = false,
  accent = '#6366F1',
}: {
  field: FormField
  value: string
  onChange: (value: string) => void
  onChoose?: (value: string) => void
  disabled?: boolean
  accent?: string
}) {
  const openChoice = useSidebarChoice()
  const sidebar = useNativeSidebar()
  const options = field.options.filter((option) => option.trim().length > 0)
  const isSelect = field.type === 'select'
  const isDate = field.type === 'date'
  const isMulti = field.type === 'checkbox'
  const selectedValues = isMulti ? selectedValuesFrom(value) : []

  const choose = (next: string) => {
    if (onChoose) onChoose(next)
    else onChange(next)
  }

  const openListPicker = () => {
    if (disabled || options.length === 0) return
    openChoice({
      title: field.label || 'Choose an option',
      subtitle: 'Choose one option',
      options: options.map((option) => ({ value: option, label: option })),
      value,
      accent,
      onSelect: (next) => choose(next),
    })
  }

  const openDatePicker = () => {
    if (disabled) return
    sidebar.push({
      key: `form-date-${field.id || 'field'}`,
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
      title: field.label || 'Pick a date',
      render: (pickerApi) => (
        <DatePickerLayer
          api={pickerApi}
          value={value || null}
          title={field.label || 'Pick a date'}
          accent={accent}
          onPick={(next) => onChange(next ?? '')}
        />
      ),
    })
  }

  if (isSelect) {
    return (
      <button
        type="button"
        disabled={disabled || options.length === 0}
        onClick={openListPicker}
        className={`${INPUT_CLASS} flex items-center justify-between gap-3 text-left disabled:cursor-default disabled:opacity-100`}
      >
        <span className="min-w-0 flex-1 truncate font-medium text-white">
          {value || (options.length === 0 ? 'No options yet' : 'Choose an option')}
        </span>
        <ChevronRight size={16} className="shrink-0 text-white" />
      </button>
    )
  }

  if (isDate) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={openDatePicker}
        className={`${INPUT_CLASS} flex items-center justify-between gap-3 text-left disabled:cursor-default disabled:opacity-100`}
      >
        <span className="flex min-w-0 items-center gap-2.5 font-medium text-white">
          <Calendar size={15} className="shrink-0 text-white" />
          <span className="truncate">{value ? formatDateValue(value) : 'Pick a date'}</span>
        </span>
        <ChevronRight size={16} className="shrink-0 text-white" />
      </button>
    )
  }

  if (field.type === 'radio') {
    return (
      <div className="flex flex-col gap-2.5">
        {options.length === 0 ? (
          <p className="text-xs text-white">No options yet.</p>
        ) : (
          options.map((option) => {
            const active = value === option
            return (
              <button
                key={option}
                type="button"
                disabled={disabled}
                onClick={() => choose(option)}
                aria-pressed={active}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all disabled:cursor-default ${
                  active
                    ? 'border-[#6366F1] bg-[#6366F1]/10 text-white'
                    : 'border-white/15 bg-[var(--ob-canvas)] text-white hover:border-white/30'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    active ? 'border-[#6366F1] bg-[#6366F1]' : 'border-white/30'
                  }`}
                >
                  {active && <span className="h-2 w-2 rounded-full bg-white" />}
                </span>
                <span className="min-w-0 flex-1 break-words">{option}</span>
              </button>
            )
          })
        )}
      </div>
    )
  }

  if (isMulti) {
    return (
      <div className="flex flex-col gap-2.5">
        {options.length === 0 ? (
          <p className="text-xs text-white">No options yet.</p>
        ) : (
          options.map((option) => {
            const active = selectedValues.includes(option)
            return (
              <button
                key={option}
                type="button"
                disabled={disabled}
                onClick={() => {
                  const next = active
                    ? selectedValues.filter((entry) => entry !== option)
                    : [...selectedValues, option]
                  onChange(next.join(', '))
                }}
                aria-pressed={active}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all disabled:cursor-default ${
                  active
                    ? 'border-[#6366F1] bg-[#6366F1]/10 text-white'
                    : 'border-white/15 bg-[var(--ob-canvas)] text-white hover:border-white/30'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${
                    active ? 'border-[#6366F1] bg-[#6366F1] text-white' : 'border-white/30'
                  }`}
                >
                  {active && <Check size={13} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 break-words">{option}</span>
              </button>
            )
          })
        )}
      </div>
    )
  }

  if (field.type === 'textarea' || field.type === 'long_text') {
    return (
      <textarea
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        rows={4}
        placeholder="Type your answer…"
        className={`${INPUT_CLASS} resize-y leading-7 disabled:cursor-default disabled:opacity-100`}
      />
    )
  }

  const inputType =
    field.type === 'email'
      ? 'email'
      : field.type === 'number'
        ? 'number'
        : field.type === 'url'
          ? 'url'
          : 'text'
  const inputMode =
    field.type === 'email'
      ? 'email'
      : field.type === 'number'
        ? 'decimal'
        : field.type === 'url'
          ? 'url'
          : undefined

  return (
    <input
      type={inputType}
      inputMode={inputMode}
      autoComplete={field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : undefined}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      placeholder={inputPlaceholder(field)}
      className={`${INPUT_CLASS} disabled:cursor-default disabled:opacity-100`}
    />
  )
}
