import type { Workspace } from '../../server/workspaces'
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
  | 'user'
  | 'agent'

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
  workspaceIds?: string[]
  username?: string | null
  image?: string | null
  isSelf?: boolean
  isAgent?: boolean
  isStandalone?: boolean
  agentType?: string | null
}

type SearchDoc = {
  hit: QuickHit
  workspaceId?: string | null
  ownerId?: string | null
  workspaceIds?: string[]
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

export type SearchWorkspaceScope = Pick<Workspace, 'id' | 'isPersonal' | 'role'>

export type SearchUserCacheRow = {
  id: string
  kind?: 'user' | 'agent'
  name: string
  username?: string | null
  email?: string | null
  image?: string | null
  workspaceIds?: string[]
  workspaceNames?: string[]
  updatedAt?: string | null
  isSelf?: boolean
  isAgent?: boolean
  ownerId?: string | null
  isStandalone?: boolean
  agentType?: string | null
}

export type SearchOptions = {
  limit?: number
  workspace?: SearchWorkspaceScope | null
  currentUser?: {
    id: string
    name?: string | null
    username?: string | null
    email?: string | null
    image?: string | null
  } | null
}

const MIN_QUERY_LENGTH = 1

let cachedDocs: SearchDoc[] | null = null
let cachedDocsUserId: string | null = null
let cleanupChangeSubscriptions: (() => void) | null = null

function subscribeToChanges(): void {
  if (cleanupChangeSubscriptions || typeof window === 'undefined') return
  const onLocalChange = () => {
    cachedDocs = null
  }
  const onRemoteChange = () => {
    cachedDocs = null
  }
  const unsubscribe = subscribeLocalChanges(onLocalChange)
  window.addEventListener('kylrix-remote-change', onRemoteChange)
  /* v8 ignore start -- HMR dispose cleanup only runs during Vite module reload */
  cleanupChangeSubscriptions = () => {
    unsubscribe()
    window.removeEventListener('kylrix-remote-change', onRemoteChange)
    cleanupChangeSubscriptions = null
  }
  /* v8 ignore stop */
}

/* v8 ignore start -- Vite HMR dispose hook */
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cleanupChangeSubscriptions?.()
  })
}
/* v8 ignore stop */

export function invalidateLocalSearchIndex(): void {
  cachedDocs = null
  cachedDocsUserId = null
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
  workspaceIds?: string[]
  username?: string | null
  image?: string | null
  isSelf?: boolean
  isAgent?: boolean
  isStandalone?: boolean
  agentType?: string | null
  fromLocal: boolean
}): SearchDoc {
  const title = input.title.trim() || 'Untitled'
  const body = input.body
  const snippetSource = (input.snippet || body).trim()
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
      ...(input.workspaceIds && input.workspaceIds.length > 0
        ? { workspaceIds: input.workspaceIds }
        : {}),
      ...(input.username != null ? { username: input.username } : {}),
      ...(input.image != null ? { image: input.image } : {}),
      ...(input.isSelf ? { isSelf: true } : {}),
    },
    workspaceId: input.workspaceId ?? null,
    ownerId: input.ownerId ?? null,
    workspaceIds: input.workspaceIds,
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

function scalarText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(scalarText).join(' ')
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).map(scalarText).join(' ')
  }
  return ''
}

function fieldText(row: unknown, keys: string[]): string {
  const record = row as Record<string, unknown>
  return keys
    .map((key) => scalarText(record[key]))
    .filter((value) => value.length > 0)
    .join(' ')
}

function formFieldsText(row: unknown): string {
  const record = row as Record<string, unknown>
  const parts: string[] = []
  if (Array.isArray(record.detailFields)) parts.push(scalarText(record.detailFields))
  const rawFields = record.fields
  if (Array.isArray(rawFields)) {
    parts.push(scalarText(rawFields))
  } else if (typeof rawFields === 'string' && rawFields.trim()) {
    try {
      parts.push(scalarText(JSON.parse(rawFields)))
    } catch {
      parts.push(rawFields)
    }
  }
  return parts.join(' ')
}

function buildDocs(currentUser?: SearchOptions['currentUser']): SearchDoc[] {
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
        body: [
          row.summary || '',
          row.content || '',
          fieldText(row, ['category', 'format']),
        ].join(' '),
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
        body: [
          row.description || '',
          fieldText(row, ['status', 'priority', 'dueDate']),
        ].join(' '),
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
        body: [
          row.title || '',
          row.description || '',
          row.location || '',
          row.meetingUrl || '',
          row.status || '',
          row.startTime || '',
          row.endTime || '',
        ].join(' '),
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
        body: [row.description || '', row.status ?? '', formFieldsText(row)].join(' '),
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
        body: [
          row.description || '',
          row.kind || '',
          fieldText(row, ['niche', 'reviewStatus', 'detailSteps', 'detailTriggers']),
        ].join(' '),
        updatedAt: row.updatedAt || '',
        workspaceId: row.workspaceId ?? null,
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
        body: [
          row.harness || '',
          row.status ?? '',
          fieldText(row, ['targetType', 'targetId']),
        ].join(' '),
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
        body: [
          row.name || '',
          row.username || '',
          row.url || '',
          fieldText(row, ['itemType', 'type']),
        ].join(' '),
        updatedAt: row.updatedAt,
        workspaceId: row.workspaceId,
        ownerId: row.userId,
        workspaceIds: row.workspaceIds,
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
        workspaceIds: row.workspaceIds,
        fromLocal,
      }),
    )
  }

  const cachedUsers = cacheRows<unknown>('search_users')
  const userRows = new Map<string, { row: SearchUserCacheRow; fromLocal: boolean }>()
  for (const value of cachedUsers) {
    if (!value || typeof value !== 'object') continue
    const row = value as SearchUserCacheRow
    if (typeof row.id !== 'string' || !row.id) continue
    userRows.set(row.id, { row, fromLocal: false })
  }
  if (currentUser && typeof currentUser.id === 'string' && currentUser.id) {
    const existing = userRows.get(currentUser.id)
    userRows.set(currentUser.id, {
      row: {
        ...(existing?.row ?? { id: currentUser.id, name: currentUser.name || currentUser.username || 'You' }),
        id: currentUser.id,
        name: currentUser.name || existing?.row.name || currentUser.username || 'You',
        username: currentUser.username ?? existing?.row.username ?? null,
        email: currentUser.email ?? existing?.row.email ?? null,
        image: currentUser.image ?? existing?.row.image ?? null,
        isSelf: true,
      },
      fromLocal: true,
    })
  }
  for (const { row, fromLocal } of userRows.values()) {
    const username = typeof row.username === 'string' ? row.username.replace(/^@+/, '').trim() : ''
    const isAgent = row.kind === 'agent' || Boolean(row.isAgent)
    const name = (row.name || username || (isAgent ? 'Agent' : 'Kylrix user')).trim()
    const workspaceNames = Array.isArray(row.workspaceNames)
      ? row.workspaceNames.filter((value): value is string => typeof value === 'string' && Boolean(value))
      : []
    const handle = username ? `@${username}` : ''
    if (isAgent) {
      const agentType = typeof row.agentType === 'string' && row.agentType ? row.agentType : 'Agent'
      docs.push(
        buildDoc({
          id: row.id,
          kind: 'agent',
          title: name,
          snippet:
            [handle, agentType, row.isStandalone ? 'Standalone' : '']
              .filter(Boolean)
              .join(' · ') || 'Agent',
          body: [name, username, row.email ?? '', agentType].join(' '),
          updatedAt: row.updatedAt || '',
          workspaceId: null,
          ownerId: row.ownerId ?? row.id,
          workspaceIds: Array.isArray(row.workspaceIds) ? row.workspaceIds : [],
          username: username || null,
          image: row.image ?? null,
          isAgent: true,
          isStandalone: Boolean(row.isStandalone),
          agentType,
          fromLocal,
        }),
      )
      continue
    }
    docs.push(
      buildDoc({
        id: row.id,
        kind: 'user',
        title: name,
        snippet: [handle, row.isSelf ? 'You' : '', workspaceNames.slice(0, 2).join(', ')]
          .filter(Boolean)
          .join(' · ') || 'Kylrix user',
        body: [name, username, row.email ?? '', workspaceNames.join(' ')].join(' '),
        tags: workspaceNames,
        updatedAt: row.updatedAt || '',
        workspaceId: null,
        ownerId: row.id,
        workspaceIds: Array.isArray(row.workspaceIds) ? row.workspaceIds : [],
        username: username || null,
        image: row.image ?? null,
        isSelf: Boolean(row.isSelf),
        fromLocal,
      }),
    )
  }

  return docs
}

function docMatchesWorkspace(doc: SearchDoc, workspace?: SearchWorkspaceScope | null): boolean {
  if (!workspace) return true
  const hit = doc.hit
  if (hit.kind === 'user') {
    if (hit.isSelf) return true
    return Boolean(doc.workspaceIds?.includes(workspace.id))
  }
  if (hit.kind === 'agent') {
    if (hit.isStandalone) return true
    if (doc.workspaceIds?.includes(workspace.id)) return true
    if (workspace.isPersonal && doc.ownerId === workspace.id) return true
    return false
  }
  const workspaceId = doc.workspaceId ?? null
  const ownerId = doc.ownerId ?? null
  if (workspace.isPersonal) {
    if (workspaceId) return workspaceId === workspace.id
    if (doc.workspaceIds?.includes(workspace.id)) return true
    if (ownerId) return ownerId === workspace.id
    return workspace.role === 'owner'
  }
  if (workspaceId) return workspaceId === workspace.id
  return Boolean(doc.workspaceIds?.includes(workspace.id))
}

function docsForSearch(currentUser?: SearchOptions['currentUser']): SearchDoc[] {
  subscribeToChanges()
  const userId = currentUser?.id ?? null
  if (!cachedDocs || cachedDocsUserId !== userId) {
    cachedDocs = buildDocs(currentUser)
    cachedDocsUserId = userId
  }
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

function searchDocs(
  raw: string,
  limit: number,
  options: { workspace?: SearchWorkspaceScope | null; currentUser?: SearchOptions['currentUser'] } = {},
): QuickHit[] {
  const queryNorm = normalizeText(raw)
  if (queryNorm.length < MIN_QUERY_LENGTH) return []
  const tokens = wordsOf(queryNorm, 6)

  const scored: Array<{ doc: SearchDoc; score: number }> = []
  for (const doc of docsForSearch(options.currentUser)) {
    if (!docMatchesWorkspace(doc, options.workspace)) continue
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
    return searchDocs(raw, limit, options)
  } catch {
    return []
  }
}
