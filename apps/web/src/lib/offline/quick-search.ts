import type { EventItem } from '../../server/events'
import type { Flow } from '../../server/flows'
import type { Form } from '../../server/forms'
import type { Goal } from '../../server/goals'
import type { Idea } from '../../server/ideas'
import type { LocalAgentSession } from './agent-store'
import type { LocalEvent } from './event-store'
import type { LocalFlow } from './flow-store'
import type { LocalForm } from './form-store'
import type { LocalGoal } from './goal-store'
import type { LocalIdea } from './idea-store'
import type { LocalTotpItem } from './totp-store'
import type { LocalVaultItem } from './vault-store'
import type { AgentSession } from '../../server/agents'
import type { TotpSecretRow, VaultSecretRow } from '../../server/vault'
import {
  hydrateOfflineMemory,
  listCacheSync,
  listLocalStoreSync,
  readCacheSync,
  subscribeLocalChanges,
} from './store'

export type QuickHitKind =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent_session'
  | 'vault'
  | 'totp'

export type QuickHit = {
  id: string
  kind: QuickHitKind
  title: string
  snippet: string
  updatedAt: string
  workspaceId?: string | null
  ownerId?: string | null
  score?: number
  localOnly?: boolean
  cachedOnly?: boolean
}

type SearchDoc = {
  hit: QuickHit
  titleNorm: string
  titleWords: string[]
  tagsWords: string[]
  tagsNorm: string
  bodyNorm: string
  bodyWords: string[]
  allNorm: string
  updatedMs: number
  snippetSource: string
}

type SourcedRow<T> = { row: T; fromLocal: boolean }

type SearchOptions = {
  limit?: number
}

const MIN_QUERY_LENGTH = 1

let cachedDocs: SearchDoc[] | null = null
let changesSubscribed = false
let hydrationAcknowledged = false

function subscribeToChanges(): void {
  if (changesSubscribed || typeof window === 'undefined') return
  changesSubscribed = true
  subscribeLocalChanges(() => {
    cachedDocs = null
  })
  window.addEventListener('kylrix-remote-change', () => {
    cachedDocs = null
  })
}

export function invalidateLocalSearchIndex(): void {
  cachedDocs = null
}

function localRows<T extends { id: string }>(storeName: string): T[] {
  return listLocalStoreSync<T>(storeName)
}

function cacheRows<T>(name: string): T[] {
  const entry = readCacheSync<T>(name)
  return Array.isArray(entry?.items) ? entry.items : []
}

function prefixedCacheRows<T>(prefix: string): T[] {
  const rows: T[] = []
  for (const entry of listCacheSync<T>(prefix)) {
    if (Array.isArray(entry.items)) rows.push(...entry.items)
  }
  return rows
}

function mergeSourced<T extends { id?: string; updatedAt?: string | null }>(
  local: T[],
  cached: T[],
): Array<SourcedRow<T>> {
  const seen = new Set<string>()
  const merged: Array<SourcedRow<T>> = []
  for (const row of local) {
    if (typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue
    seen.add(row.id)
    merged.push({ row, fromLocal: true })
  }
  const orderedCached = [...cached]
    .filter((row): row is T & { id: string } => typeof row.id === 'string' && row.id.length > 0)
    .sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))
  for (const row of orderedCached) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    merged.push({ row, fromLocal: false })
  }
  return merged
}

function isPendingDelete(row: unknown): boolean {
  if (!row || typeof row !== 'object') return false
  const candidate = row as { pendingDelete?: unknown; pendingKind?: unknown }
  return Boolean(candidate.pendingDelete || candidate.pendingKind === 'delete')
}

function normalizeText(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normalizeTags(value: unknown): string {
  if (Array.isArray(value)) {
    return value.filter((tag): tag is string => typeof tag === 'string').join(' ')
  }
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const parsed: unknown = JSON.parse(value)
    if (Array.isArray(parsed)) {
      return parsed.filter((tag): tag is string => typeof tag === 'string').join(' ')
    }
  } catch {
    /* plain tag string */
  }
  return value
}

function wordsOf(normalized: string, limit = 320): string[] {
  if (!normalized) return []
  return normalized.split(' ').filter(Boolean).slice(0, limit)
}

function toTimestamp(value: string | null | undefined): number {
  if (!value) return 0
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : 0
}

function buildDoc(input: {
  id: string
  kind: QuickHitKind
  title: string
  snippet: string
  body: string
  tags?: unknown
  updatedAt: string
  workspaceId?: string | null
  ownerId?: string | null
  fromLocal: boolean
}): SearchDoc {
  const title = input.title.trim() || 'Untitled'
  const body = input.body || ''
  const snippetSource = (input.snippet || body || title).trim()
  const titleNorm = normalizeText(title)
  const tagsNorm = normalizeText(normalizeTags(input.tags))
  const bodyNorm = normalizeText(body.slice(0, 20_000))
  const titleWords = wordsOf(titleNorm, 80)
  const tagsWords = wordsOf(tagsNorm, 80)
  const bodyWords = wordsOf(bodyNorm, 220)
  const updatedAt = input.updatedAt || ''
  return {
    hit: {
      id: input.id,
      kind: input.kind,
      title,
      snippet: snippetSource.slice(0, 140),
      updatedAt,
      workspaceId: input.workspaceId ?? null,
      ownerId: input.ownerId ?? null,
      localOnly: input.fromLocal,
      cachedOnly: !input.fromLocal,
    },
    titleNorm,
    titleWords,
    tagsWords,
    tagsNorm,
    bodyNorm,
    bodyWords,
    allNorm: [titleNorm, tagsNorm, bodyNorm].filter(Boolean).join(' '),
    updatedMs: toTimestamp(updatedAt),
    snippetSource,
  }
}

function buildDocs(): SearchDoc[] {
  const docs: SearchDoc[] = []

  const ideaRows = mergeSourced<LocalIdea | Idea>(
    localRows<LocalIdea>('ideas'),
    cacheRows<Idea>('ideas'),
  )
  for (const { row, fromLocal } of ideaRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'idea',
        title: row.title || 'Untitled idea',
        snippet: row.summary || row.content || '',
        body: [row.summary || '', row.content || ''].join(' '),
        tags: row.tags,
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
        fromLocal,
      }),
    )
  }

  const goalRows = mergeSourced<LocalGoal | Goal>(
    localRows<LocalGoal>('goals'),
    cacheRows<Goal>('goals'),
  )
  for (const { row, fromLocal } of goalRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'goal',
        title: row.title || 'Untitled goal',
        snippet: row.description || '',
        body: row.description || '',
        tags: row.tags,
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
        fromLocal,
      }),
    )
  }

  const eventRows = mergeSourced<LocalEvent | EventItem>(
    localRows<LocalEvent>('events'),
    cacheRows<EventItem>('events'),
  )
  for (const { row, fromLocal } of eventRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'event',
        title: row.title || 'Untitled event',
        snippet: row.location || row.description || '',
        body: [row.title || '', row.description || '', row.location || '', row.meetingUrl || ''].join(' '),
        updatedAt: row.updatedAt || row.startTime || '',
        workspaceId: row.workspaceId,
        ownerId: row.creatorId,
        fromLocal,
      }),
    )
  }

  const formRows = mergeSourced<LocalForm | Form>(
    localRows<LocalForm>('forms'),
    cacheRows<Form>('forms'),
  )
  for (const { row, fromLocal } of formRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'form',
        title: row.title || 'Untitled form',
        snippet: row.description || '',
        body: [row.description || '', row.status ?? ''].join(' '),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
        fromLocal,
      }),
    )
  }

  const flowRows = mergeSourced<LocalFlow | Flow>(
    localRows<LocalFlow>('flows'),
    cacheRows<Flow>('flows'),
  )
  for (const { row, fromLocal } of flowRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'flow',
        title: row.name || 'Untitled flow',
        snippet: row.description || '',
        body: [row.description || '', row.kind || ''].join(' '),
        updatedAt: row.updatedAt || '',
        workspaceId: null,
        ownerId: row.ownerId,
        fromLocal,
      }),
    )
  }

  const sessionRows = mergeSourced<LocalAgentSession | AgentSession>(
    localRows<LocalAgentSession>('agentSessions'),
    cacheRows<AgentSession>('agent-sessions'),
  )
  for (const { row, fromLocal } of sessionRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'agent_session',
        title: row.title || 'Untitled session',
        snippet: row.harness || '',
        body: [row.harness || '', row.status ?? ''].join(' '),
        updatedAt: row.updatedAt || '',
        workspaceId: row.workspaceId,
        fromLocal,
      }),
    )
  }

  const vaultRows = mergeSourced<LocalVaultItem | VaultSecretRow>(
    localRows<LocalVaultItem>('vault'),
    prefixedCacheRows<VaultSecretRow>('vault_credentials_'),
  )
  for (const { row, fromLocal } of vaultRows) {
    if (isPendingDelete(row)) continue
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'vault',
        title: row.name || 'Untitled vault item',
        snippet: [row.username, row.url].filter(Boolean).join(' · ') || 'Vault item',
        body: [row.name || '', row.username || '', row.url || ''].join(' '),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
        fromLocal,
      }),
    )
  }

  const totpRows = mergeSourced<LocalTotpItem | TotpSecretRow>(
    localRows<LocalTotpItem>('totp'),
    prefixedCacheRows<TotpSecretRow>('vault_totp_'),
  )
  for (const { row, fromLocal } of totpRows) {
    if (isPendingDelete(row)) continue
    const title = row.issuer || row.accountName || row.account || 'Authenticator'
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'totp',
        title,
        snippet: [row.accountName, row.account].filter(Boolean).join(' · ') || 'Authenticator code',
        body: [row.account || '', row.accountName || '', row.issuer || '', row.url || ''].join(' '),
        updatedAt: row.createdAt || '',
        workspaceId: row.workspaceId,
        fromLocal,
      }),
    )
  }

  return docs
}

function docsForSearch(): SearchDoc[] {
  subscribeToChanges()
  if (!cachedDocs) cachedDocs = buildDocs()
  return cachedDocs
}

function matchField(words: string[], normalized: string, token: string, weight: number): number {
  if (!normalized) return 0
  if (words.includes(token)) return weight
  if (words.some((word) => word.startsWith(token))) return weight * 0.78
  if (normalized.includes(token)) return weight * 0.58
  return 0
}

function boundedEditDistance(a: string, b: string, max: number): number {
  const rows = a.length + 1
  const cols = b.length + 1
  const previous = new Array<number>(cols)
  const current = new Array<number>(cols)
  for (let j = 0; j < cols; j += 1) previous[j] = j
  for (let i = 1; i < rows; i += 1) {
    current[0] = i
    let rowMin = current[0]
    for (let j = 1; j < cols; j += 1) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1
      const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
      current[j] = value
      if (value < rowMin) rowMin = value
    }
    if (rowMin > max) return max + 1
    for (let j = 0; j < cols; j += 1) previous[j] = current[j]
  }
  return previous[cols - 1]
}

function fuzzyWordsScore(token: string, words: string[], maxDistance: number): number {
  if (token.length < 3) return 0
  let best = 0
  const checked = new Set<string>()
  for (const word of words) {
    if (word.length < 3 || checked.has(word)) continue
    checked.add(word)
    const lengthDelta = Math.abs(word.length - token.length)
    if (lengthDelta > maxDistance) continue
    const distance = boundedEditDistance(token, word, maxDistance)
    if (distance > maxDistance) continue
    const score = Math.max(12, 36 - distance * 8 - Math.min(6, lengthDelta * 2))
    if (score > best) best = score
    if (best >= 34) break
  }
  return best
}

function scoreDoc(doc: SearchDoc, queryNorm: string, tokens: string[]): number {
  let score = 0
  for (const token of tokens) {
    let tokenScore = matchField(doc.titleWords, doc.titleNorm, token, 120)
    if (tokenScore === 0) {
      tokenScore = matchField(doc.tagsWords, doc.tagsNorm, token, 72)
    }
    if (tokenScore === 0) {
      tokenScore = matchField(doc.bodyWords, doc.bodyNorm, token, 42)
    }
    if (tokenScore === 0) {
      const maxDistance = token.length <= 4 ? 1 : 2
      const fuzzyTitle = fuzzyWordsScore(token, doc.titleWords, maxDistance)
      const fuzzyTags = fuzzyWordsScore(token, doc.tagsWords, maxDistance) * 0.8
      const fuzzyBody = fuzzyWordsScore(token, doc.bodyWords, maxDistance) * 0.7
      tokenScore = Math.max(fuzzyTitle, fuzzyTags, fuzzyBody)
    }
    if (tokenScore <= 0) return 0
    score += tokenScore
  }

  if (doc.titleNorm === queryNorm) score += 260
  else if (doc.titleNorm.startsWith(queryNorm)) score += 170
  else if (doc.titleNorm.includes(queryNorm)) score += 90
  if (tokens.length > 1 && doc.tagsNorm.includes(queryNorm)) score += 40
  if (tokens.length > 1 && doc.allNorm.includes(queryNorm)) score += 30
  return score
}

function snippetFor(text: string, tokens: string[], fallback: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return fallback.slice(0, 120)
  const lower = cleaned.toLowerCase()
  let at = -1
  for (const token of tokens) {
    const index = lower.indexOf(token)
    if (index >= 0 && (at === -1 || index < at)) at = index
  }
  if (at <= 0) return cleaned.slice(0, 120)
  return `…${cleaned.slice(Math.max(0, at - 36), at + 84)}`
}

function searchDocs(raw: string, limit: number): QuickHit[] {
  const queryNorm = normalizeText(raw)
  if (queryNorm.length < MIN_QUERY_LENGTH) return []
  const tokens = wordsOf(queryNorm, 6)
  if (tokens.length === 0) return []

  const scored: Array<{ doc: SearchDoc; score: number }> = []
  for (const doc of docsForSearch()) {
    const score = scoreDoc(doc, queryNorm, tokens)
    if (score > 0) scored.push({ doc, score })
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.doc.updatedMs - a.doc.updatedMs ||
      a.doc.hit.title.localeCompare(b.doc.hit.title),
  )

  return scored.slice(0, limit).map(({ doc, score }) => ({
    ...doc.hit,
    snippet: snippetFor(doc.snippetSource, tokens, doc.hit.snippet),
    score: Math.round(score),
  }))
}

export function searchLocalEverythingSync(raw: string, options: SearchOptions = {}): QuickHit[] {
  const limit = Math.max(1, Math.min(200, Math.floor(options.limit ?? 24)))
  try {
    return searchDocs(raw, limit)
  } catch {
    return []
  }
}

export async function searchLocalEverything(
  raw: string,
  options: SearchOptions = {},
): Promise<QuickHit[]> {
  if (typeof window !== 'undefined') {
    await hydrateOfflineMemory().catch(() => undefined)
    if (!hydrationAcknowledged) {
      hydrationAcknowledged = true
      cachedDocs = null
    }
  }
  return searchLocalEverythingSync(raw, options)
}
