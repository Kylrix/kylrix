import { ulid } from '@kylrix/protocol'
import { useEffect, useState } from 'react'
import {
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Key,
  KeyRound,
  KeySquare,
  Plus,
  StickyNote,
  Terminal,
  X,
} from 'lucide-react'
import { SidebarLabel } from '../sidebar/SidebarChrome'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { vaultTypeLabel } from '../../lib/vault-display'

export const VAULT_TYPES = ['login', 'password', 'api_key', 'card', 'note', 'env'] as const
export type VaultType = (typeof VAULT_TYPES)[number]

export type VaultDraftCustomField = { id: string; label: string; value: string }

export type VaultSecretFieldValues = {
  username: string
  password: string
  url: string
  notes: string
  customFields: VaultDraftCustomField[]
  cardNumber: string
  cardholderName: string
  cardExpiry: string
  cardCVV: string
  cardPIN: string
}

export type VaultSecretFieldPatch = Partial<VaultSecretFieldValues>

type CredentialField = {
  label: string
  placeholder: string
  type?: 'url'
}

type VaultTypeConfig = {
  description: string
  credential: {
    username?: CredentialField
    secret: CredentialField
    url?: CredentialField
  } | null
  card: boolean
  variables: boolean
  customFields: { hint: string } | null
  notes: { label: string; placeholder: string; minHeight: number }
}

export const VAULT_TYPE_CONFIG: Record<VaultType, VaultTypeConfig> = {
  login: {
    description: 'Username and password for a website or app',
    credential: {
      username: { label: 'Username or email', placeholder: 'you@example.com' },
      secret: { label: 'Password', placeholder: 'Enter password' },
      url: { label: 'Website', placeholder: 'https://example.com', type: 'url' },
    },
    card: false,
    variables: false,
    customFields: { hint: 'Add recovery codes, security answers, or extra fields.' },
    notes: { label: 'Notes', placeholder: 'Optional notes...', minHeight: 80 },
  },
  password: {
    description: 'A standalone password or passphrase',
    credential: {
      secret: { label: 'Password', placeholder: 'Enter password or passphrase' },
    },
    card: false,
    variables: false,
    customFields: { hint: 'Add recovery codes or extra details.' },
    notes: { label: 'Notes', placeholder: 'Optional notes...', minHeight: 80 },
  },
  api_key: {
    description: 'An API key, token, or service credential',
    credential: {
      username: { label: 'Service or key name', placeholder: 'e.g. OpenAI, GitHub' },
      secret: { label: 'API key or token', placeholder: 'Paste the API key or token' },
      url: { label: 'Docs or endpoint link', placeholder: 'https://...', type: 'url' },
    },
    card: false,
    variables: false,
    customFields: { hint: 'Add project IDs, org IDs, scopes, or other extra values.' },
    notes: { label: 'Notes', placeholder: 'Optional notes...', minHeight: 80 },
  },
  card: {
    description: 'Payment card details and billing notes',
    credential: null,
    card: true,
    variables: false,
    customFields: { hint: 'Add billing alerts or reference codes.' },
    notes: { label: 'Notes', placeholder: 'Optional notes...', minHeight: 80 },
  },
  note: {
    description: 'Private Markdown text, keys, or recovery info',
    credential: null,
    card: false,
    variables: false,
    customFields: null,
    notes: {
      label: 'Note content',
      placeholder: 'Write your secure note...',
      minHeight: 180,
    },
  },
  env: {
    description: 'Environment variables stored as keys and values',
    credential: null,
    card: false,
    variables: true,
    customFields: null,
    notes: { label: 'Notes', placeholder: 'Optional notes...', minHeight: 80 },
  },
}

export function resolveVaultTypeKey(value: string | null | undefined): VaultType {
  const key = (value || '').toLowerCase().trim()
  if (key === 'environment' || key === 'environment_variables' || key === 'env_vars') return 'env'
  if (key === 'api-key' || key === 'apikey') return 'api_key'
  if (key === 'secure_note' || key === 'securenote') return 'note'
  return (VAULT_TYPES as readonly string[]).includes(key) ? (key as VaultType) : 'login'
}

const TYPE_ICONS: Record<VaultType, typeof KeyRound> = {
  login: KeyRound,
  password: Key,
  api_key: KeySquare,
  card: CreditCard,
  note: StickyNote,
  env: Terminal,
}

export function VaultTypePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string
  onChange: (type: VaultType) => void
  disabled?: boolean
}) {
  const activeKey = resolveVaultTypeKey(value)
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
      <SidebarLabel>Type</SidebarLabel>
      <div role="radiogroup" aria-label="Secret type" className="grid gap-2 sm:grid-cols-2">
        {VAULT_TYPES.map((option) => {
          const config = VAULT_TYPE_CONFIG[option]
          const Icon = TYPE_ICONS[option]
          const active = activeKey === option
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(option)}
              style={
                active
                  ? {
                      backgroundColor:
                        'color-mix(in srgb, var(--ob-primary) 12%, var(--ob-surface))',
                    }
                  : undefined
              }
              className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? 'border-[var(--ob-primary)] text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
                <Icon size={14} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-white">
                  {vaultTypeLabel({ itemType: option })}
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-white">
                  {config.description}
                </span>
              </span>
              {active && (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--ob-primary)] text-white">
                  <Check size={11} />
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function VaultSecretFields({
  type,
  value,
  onChange,
  autoFocus = false,
}: {
  type: string
  value: VaultSecretFieldValues
  onChange: (patch: VaultSecretFieldPatch) => void
  autoFocus?: boolean
}) {
  const typeKey = resolveVaultTypeKey(type)
  const config = VAULT_TYPE_CONFIG[typeKey]
  const [showSecret, setShowSecret] = useState(false)

  useEffect(() => {
    setShowSecret(false)
  }, [typeKey])

  const customFields = value.customFields
  const isEnv = config.variables
  const sectionTitle = isEnv ? 'Environment variables' : 'Custom fields'
  const addLabel = isEnv ? 'Add variable' : 'Add field'
  const emptyHint = isEnv
    ? 'Add each environment variable as a key and value, such as DATABASE_URL.'
    : (config.customFields?.hint ?? '')

  return (
    <>
      {config.credential && (
        <div
          className={`grid gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 ${
            config.credential.username ? 'sm:grid-cols-2' : ''
          }`}
        >
          {config.credential.username && (
            <label className="flex flex-col gap-1.5">
              <SidebarLabel>{config.credential.username.label}</SidebarLabel>
              <input
                value={value.username}
                onChange={(event) => onChange({ username: event.target.value })}
                placeholder={config.credential.username.placeholder}
                autoComplete="off"
                autoFocus={autoFocus}
                className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
              />
            </label>
          )}
          <div
            className={`flex flex-col gap-1.5 ${config.credential.username ? '' : 'sm:col-span-2'}`}
          >
            <SidebarLabel>{config.credential.secret.label}</SidebarLabel>
            <div className="relative">
              <input
                type={showSecret ? 'text' : 'password'}
                value={value.password}
                onChange={(event) => onChange({ password: event.target.value })}
                placeholder={config.credential.secret.placeholder}
                autoComplete="new-password"
                spellCheck={false}
                autoFocus={autoFocus && !config.credential.username}
                className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 pr-10 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
              />
              <button
                type="button"
                onClick={() => setShowSecret((current) => !current)}
                aria-label={showSecret ? `Hide ${config.credential.secret.label}` : `Show ${config.credential.secret.label}`}
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white transition-colors hover:border hover:border-[var(--ob-border-strong)]"
              >
                {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          {config.credential.url && (
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <SidebarLabel>{config.credential.url.label}</SidebarLabel>
              <input
                value={value.url}
                onChange={(event) => onChange({ url: event.target.value })}
                placeholder={config.credential.url.placeholder}
                type={config.credential.url.type ?? 'text'}
                autoComplete="off"
                className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
              />
            </label>
          )}
        </div>
      )}

      {config.card && (
        <div className="grid gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Card number</SidebarLabel>
            <input
              value={value.cardNumber}
              onChange={(event) => onChange({ cardNumber: event.target.value })}
              placeholder="•••• •••• •••• ••••"
              autoComplete="off"
              inputMode="numeric"
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Cardholder</SidebarLabel>
            <input
              value={value.cardholderName}
              onChange={(event) => onChange({ cardholderName: event.target.value })}
              placeholder="Name on card"
              autoComplete="off"
              autoFocus={autoFocus}
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Expiry</SidebarLabel>
            <input
              value={value.cardExpiry}
              onChange={(event) => onChange({ cardExpiry: event.target.value })}
              placeholder="MM/YY"
              autoComplete="off"
              inputMode="numeric"
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>CVV</SidebarLabel>
            <input
              value={value.cardCVV}
              onChange={(event) => onChange({ cardCVV: event.target.value })}
              placeholder="•••"
              autoComplete="off"
              inputMode="numeric"
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>PIN</SidebarLabel>
            <input
              value={value.cardPIN}
              onChange={(event) => onChange({ cardPIN: event.target.value })}
              placeholder="Optional"
              autoComplete="off"
              inputMode="numeric"
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-sm leading-5 text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
            />
          </label>
        </div>
      )}

      {(config.variables || config.customFields) && (
        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <SidebarLabel>{sectionTitle}</SidebarLabel>
              {isEnv && (
                <span className="text-[11px] leading-5 text-white">
                  Use a key and value for each variable, such as DATABASE_URL.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                onChange({
                  customFields: [...customFields, { id: ulid(), label: '', value: '' }],
                })
              }
              className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <Plus size={12} />
              <span>{addLabel}</span>
            </button>
          </div>
          {customFields.length > 0 ? (
            <div className="flex flex-col gap-2">
              {customFields.map((field, index) => (
                <div key={field.id} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    value={field.label}
                    onChange={(event) =>
                      onChange({
                        customFields: customFields.map((row) =>
                          row.id === field.id ? { ...row, label: event.target.value } : row,
                        ),
                      })
                    }
                    placeholder={isEnv ? 'KEY' : 'Label'}
                    autoFocus={autoFocus && isEnv && index === 0}
                    spellCheck={false}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 font-mono text-xs text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
                  />
                  <input
                    value={field.value}
                    onChange={(event) =>
                      onChange({
                        customFields: customFields.map((row) =>
                          row.id === field.id ? { ...row, value: event.target.value } : row,
                        ),
                      })
                    }
                    placeholder="Value"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-xs text-white outline-none transition-colors placeholder:text-white focus:border-[var(--ob-border-strong)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        customFields: customFields.filter((row) => row.id !== field.id),
                      })
                    }
                    aria-label={isEnv ? 'Remove variable' : 'Remove custom field'}
                    className="flex h-9 w-9 shrink-0 items-center justify-center self-end rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)] sm:self-auto"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-5 text-white">{emptyHint}</p>
          )}
        </div>
      )}

      <label className="flex flex-col gap-2">
        <SidebarLabel>{config.notes.label}</SidebarLabel>
        <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[var(--ob-primary)]">
          <MarkdownEditor
            value={value.notes}
            onChange={(notes) => onChange({ notes })}
            autoFocus={autoFocus && typeKey === 'note'}
            placeholder={config.notes.placeholder}
            minHeight={config.notes.minHeight}
          />
        </div>
      </label>
    </>
  )
}
