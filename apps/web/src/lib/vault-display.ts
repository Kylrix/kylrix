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

function parseEnvCustomFieldPairs(raw: string): { label: string; value: string }[] {
  const pairs: { label: string; value: string }[] = []
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const withoutExport = trimmed.replace(/^export\s+/, '')
    const eqIndex = withoutExport.indexOf('=')
    if (eqIndex <= 0) continue
    const label = withoutExport.slice(0, eqIndex).trim()
    if (!label || label === 'SECRETS_ID' || /\s/.test(label)) continue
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

export function customFieldPairs(raw: string | null | undefined): { label: string; value: string }[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map((entry) => ({
          label: String(entry.label ?? entry.key ?? entry.name ?? 'Field'),
          value: String(entry.value ?? ''),
        }))
        .filter((pair) => pair.value.length > 0)
    }
    if (parsed && typeof parsed === 'object') {
      return Object.entries(parsed)
        .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
        .map(([key, value]) => ({ label: key, value: String(value) }))
    }
  } catch {
    const pairs = parseEnvCustomFieldPairs(raw)
    if (pairs.length > 0) return pairs
    const hasContent = raw
      .split(/\r?\n/)
      .some((line) => line.trim() && !line.trim().startsWith('#'))
    if (!hasContent) return []
    return [{ label: 'Custom fields', value: raw.trim() }]
  }
  return []
}
