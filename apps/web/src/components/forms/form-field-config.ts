import type { ChoiceOption } from '../settings/SidebarChoiceField'

export const CHOICE_TYPES = new Set(['select', 'radio', 'checkbox'])
export const POLL_FIELD_TYPES = new Set(['select', 'radio'])

export const FIELD_TYPE_OPTIONS: ChoiceOption[] = [
  { value: 'text', label: 'Short text', description: 'One-line answer.' },
  { value: 'textarea', label: 'Long text', description: 'Multi-line paragraph answer.' },
  { value: 'email', label: 'Email', description: 'Validated email address.' },
  { value: 'number', label: 'Number', description: 'Numeric answer.' },
  { value: 'date', label: 'Date', description: 'Pick a date from the calendar sheet.' },
  { value: 'url', label: 'URL', description: 'Web address.' },
  { value: 'select', label: 'List picker', description: 'Choose one option from a bottom sheet list.' },
  { value: 'radio', label: 'Single choice', description: 'Choose one visible option.' },
  { value: 'checkbox', label: 'Checkboxes', description: 'Select one or more options.' },
]

export const POLL_FIELD_TYPE_OPTIONS = FIELD_TYPE_OPTIONS.filter((option) =>
  POLL_FIELD_TYPES.has(option.value),
)

export function fieldTypeLabel(value: string): string {
  return FIELD_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? 'Short text'
}

export function normalizeFieldType(value: string, isPoll = false): string {
  const type = FIELD_TYPE_OPTIONS.some((option) => option.value === value) ? value : 'text'
  if (isPoll && !POLL_FIELD_TYPES.has(type)) return 'radio'
  return type
}
