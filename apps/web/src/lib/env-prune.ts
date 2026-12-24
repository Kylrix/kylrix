export type EnvPair = { id?: string; label: string; value: string }

export type EnvPairCollection = {
  pairs: EnvPair[]
  sources: { customFields: boolean; notes: boolean; password: boolean }
}

function parseDotenvPairs(raw: string): EnvPair[] {
  const pairs: EnvPair[] = []
  const seen = new Set<string>()
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const withoutExport = trimmed.replace(/^export\s+/, '')
    const eq = withoutExport.indexOf('=')
    if (eq <= 0) continue
    const label = withoutExport.slice(0, eq).trim()
    if (!label || label === 'SECRETS_ID' || /\s/.test(label) || seen.has(label)) continue
    seen.add(label)
    let value = withoutExport.slice(eq + 1).trim()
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

export function parseEnvSampleKeys(raw: string): string[] {
  const result: string[] = []
  const seen = new Set<string>()
  const push = (value: unknown) => {
    const key = String(value ?? '').trim()
    if (!key || key === 'SECRETS_ID' || key.startsWith('#')) return
    if (seen.has(key)) return
    seen.add(key)
    result.push(key)
  }
  const text = String(raw).trim()
  if (!text) return result
  try {
    const parsed: unknown = JSON.parse(text)
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (typeof entry === 'string') {
          push(entry.replace(/=.*$/, ''))
        } else if (entry && typeof entry === 'object') {
          const row = entry as Record<string, unknown>
          push(row.label ?? row.key ?? row.name)
        }
      }
      return result
    }
    if (parsed && typeof parsed === 'object') {
      for (const key of Object.keys(parsed)) push(key)
      return result
    }
  } catch {
    // Not JSON; parse as dotenv or bare key list below.
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const withoutExport = trimmed.replace(/^export\s+/, '')
    const eq = withoutExport.indexOf('=')
    if (eq >= 0) {
      push(withoutExport.slice(0, eq))
    } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(withoutExport)) {
      push(withoutExport)
    }
  }
  return result
}

export function normalizeEnvSampleKeys(input: unknown): string[] {
  if (typeof input === 'string') return parseEnvSampleKeys(input)
  if (!Array.isArray(input)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const entry of input) {
    const key = String(entry ?? '').trim().replace(/=.*$/, '')
    if (!key || key === 'SECRETS_ID' || key.startsWith('#') || seen.has(key)) continue
    seen.add(key)
    result.push(key)
  }
  return result
}

export function collectEnvPairs(
  fields: Record<string, string | null | undefined>,
  fallbackTitle?: string | null,
): EnvPairCollection {
  const pairs: EnvPair[] = []
  const seen = new Set<string>()
  const push = (labelRaw: string, valueRaw: unknown, id?: string) => {
    const label = String(labelRaw).trim()
    if (!label || label === 'SECRETS_ID' || seen.has(label)) return
    seen.add(label)
    pairs.push({ ...(id ? { id } : {}), label, value: String(valueRaw ?? '') })
  }

  let customFieldsSource = false
  const rawCustom = fields.customFields
  if (rawCustom && String(rawCustom).trim()) {
    customFieldsSource = true
    const raw = String(rawCustom)
    let parsed: unknown
    let parsedOk = false
    try {
      parsed = JSON.parse(raw)
      parsedOk = true
    } catch {
      parsedOk = false
    }
    if (parsedOk && Array.isArray(parsed)) {
      parsed.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') return
        const row = entry as Record<string, unknown>
        push(String(row.label ?? row.key ?? row.name ?? ''), row.value ?? '', row.id ? String(row.id) : `cf-${index}`)
      })
    } else if (parsedOk && parsed && typeof parsed === 'object') {
      Object.entries(parsed as Record<string, unknown>).forEach(([label, value], index) => {
        push(label, value, `cf-${index}`)
      })
    } else {
      for (const pair of parseDotenvPairs(raw)) push(pair.label, pair.value)
    }
  }

  let notesSource = false
  const rawNotes = fields.notes
  if (rawNotes && String(rawNotes).trim()) {
    const notesPairs = parseDotenvPairs(String(rawNotes))
    if (notesPairs.length > 0) notesSource = true
    for (const pair of notesPairs) push(pair.label, pair.value)
  }

  let passwordSource = false
  if (pairs.length === 0 && fields.password) {
    passwordSource = true
    const fallback = String(fallbackTitle || fields.name || 'SECRET')
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '') || 'SECRET'
    push(fallback, fields.password)
  }

  return {
    pairs,
    sources: {
      customFields: customFieldsSource,
      notes: notesSource,
      password: passwordSource,
    },
  }
}

export function pruneEnvPairs(
  pairs: EnvPair[],
  sampleKeys: Iterable<string>,
): { kept: EnvPair[]; removed: string[] } {
  const allowed = new Set<string>()
  for (const key of sampleKeys) {
    const clean = String(key).trim()
    if (clean) allowed.add(clean)
  }
  const kept: EnvPair[] = []
  const removed: string[] = []
  for (const pair of pairs) {
    if (pair.label === 'SECRETS_ID' || allowed.has(pair.label)) {
      kept.push(pair)
    } else {
      removed.push(pair.label)
    }
  }
  return { kept, removed }
}

/**
 * Keeps non-env lines (comments, flags) and drops `KEY=...` lines whose key
 * is absent from the sample, so notes-backed env bundles prune cleanly too.
 */
export function filterEnvNotes(raw: string, sampleKeys: Iterable<string>): string {
  const allowed = new Set<string>()
  for (const key of sampleKeys) {
    const clean = String(key).trim()
    if (clean) allowed.add(clean)
  }
  const keptLines: string[] = []
  for (const line of String(raw).split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      keptLines.push(line)
      continue
    }
    const withoutExport = trimmed.replace(/^export\s+/, '')
    const eq = withoutExport.indexOf('=')
    if (eq <= 0) {
      keptLines.push(line)
      continue
    }
    const key = withoutExport.slice(0, eq).trim()
    if (!key || key === 'SECRETS_ID' || allowed.has(key)) keptLines.push(line)
  }
  while (keptLines.length > 0 && keptLines[keptLines.length - 1].trim() === '') keptLines.pop()
  return keptLines.join('\n')
}
