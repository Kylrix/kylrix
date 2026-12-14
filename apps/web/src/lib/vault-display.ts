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
    return [{ label: 'Custom fields', value: raw }]
  }
  return []
}
