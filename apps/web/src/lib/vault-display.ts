const TYPE_LABELS: Record<string, string> = {
  login: 'Login',
  password: 'Password',
  card: 'Card',
  note: 'Secure note',
  api_key: 'API key',
  env: 'Environment bundle',
  identity: 'Identity',
  secret: 'Secret',
}

export function vaultTypeLabel(item: { itemType?: string | null; type?: string | null }): string {
  const key = (item.itemType || item.type || '').toLowerCase()
  return TYPE_LABELS[key] ?? (key ? key.replace(/[_-]+/g, ' ') : 'Item')
}

export type VaultCustomField = { id: string; label: string; value: string }

function parseEnvCustomFieldPairs(raw: string): { label: string; value: string }[] {
  const pairs: { label: string; value: string }[] = []
  const seen = new Set<string>()
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const withoutExport = trimmed.replace(/^export\s+/, '')
    const eqIndex = withoutExport.indexOf('=')
    if (eqIndex <= 0) continue
    const label = withoutExport.slice(0, eqIndex).trim()
    if (!label || label === 'SECRETS_ID' || /\s/.test(label) || seen.has(label)) continue
    seen.add(label)
    let value = withoutExport.slice(eqIndex + 1).trim()
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1)
    }
    pairs.push({ label, value })
  }
  return pairs
}

function normalizeParsedCustomFields(parsed: unknown): VaultCustomField[] {
  if (Array.isArray(parsed)) {
    return parsed
      .map((entry, index) => {
        const row =
          entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {}
        return {
          id: String(row.id || `cf-${index}`),
          label: String(row.label ?? row.key ?? ''),
          value: String(row.value ?? ''),
        }
      })
      .filter((field) => field.label.trim() || field.value.trim())
  }
  if (parsed && typeof parsed === 'object') {
    return Object.entries(parsed as Record<string, unknown>).map(([label, value], index) => ({
      id: `cf-${index}`,
      label,
      value: String(value ?? ''),
    }))
  }
  return []
}

export function normalizeCustomFields(raw: unknown): VaultCustomField[] {
  if (raw === null || raw === undefined) return []
  if (Array.isArray(raw) || (typeof raw === 'object' && raw !== null)) {
    return normalizeParsedCustomFields(raw)
  }
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (!trimmed) return []
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (Array.isArray(parsed) || (parsed && typeof parsed === 'object')) {
      return normalizeParsedCustomFields(parsed)
    }
    return []
  } catch {
    /* not JSON: fall through to env text parsing */
  }
  const envPairs = parseEnvCustomFieldPairs(raw)
  if (envPairs.length > 0) {
    return envPairs.map((pair, index) => ({
      id: `env-${index}`,
      label: pair.label,
      value: pair.value,
    }))
  }
  const hasContent = raw
    .split(/\r?\n/)
    .some((line) => line.trim() && !line.trim().startsWith('#'))
  if (!hasContent) return []
  return [{ id: 'raw-0', label: 'Custom fields', value: trimmed }]
}

export function customFieldPairs(raw: string | null | undefined): { label: string; value: string }[] {
  return normalizeCustomFields(raw).map((field) => ({
    label: field.label || 'Field',
    value: field.value,
  }))
}
