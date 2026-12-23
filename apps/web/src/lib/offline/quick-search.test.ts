// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const localRows = new Map<string, unknown[]>()
  const cacheEntries = new Map<string, { items: unknown }>()
  const localListeners = new Set<() => void>()
  const failLocalStores = new Set<string>()
  return {
    localRows,
    cacheEntries,
    localListeners,
    failLocalStores,
    listLocalStoreSync: vi.fn((name: string) => {
      if (failLocalStores.has(name)) throw new Error(`local store failed: ${name}`)
      return [...(localRows.get(name) ?? [])]
    }),
    readCacheSync: vi.fn((name: string) => {
      const entry = cacheEntries.get(name)
      return entry ? { items: entry.items, savedAt: null } : null
    }),
    listCacheSync: vi.fn((prefix = '') =>
      [...cacheEntries.entries()]
        .filter(([name]) => name.startsWith(prefix))
        .map(([name, entry]) => ({ name, items: entry.items })),
    ),
    subscribeLocalChanges: vi.fn((listener: () => void) => {
      localListeners.add(listener)
      return () => {
        localListeners.delete(listener)
      }
    }),
  }
})

vi.mock('./store', () => ({
  listCacheSync: mocks.listCacheSync,
  listLocalStoreSync: mocks.listLocalStoreSync,
  readCacheSync: mocks.readCacheSync,
  subscribeLocalChanges: mocks.subscribeLocalChanges,
}))

type QuickSearchModule = typeof import('./quick-search')
let mod: QuickSearchModule

const remoteListeners = new Set<EventListenerOrEventListenerObject>()
const nativeWindowAdd = window.addEventListener.bind(window)
const nativeWindowRemove = window.removeEventListener.bind(window)

function dispatchRemoteChange() {
  const event = new Event('kylrix-remote-change')
  for (const listener of [...remoteListeners]) {
    if (typeof listener === 'function') listener(event)
    else listener.handleEvent(event)
  }
}

function triggerLocalChange() {
  for (const listener of [...mocks.localListeners]) listener()
}

function setLocal(name: string, rows: unknown[]) {
  mocks.localRows.set(name, rows)
}

function setCache(name: string, items: unknown) {
  mocks.cacheEntries.set(name, { items })
}

beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  mocks.localRows.clear()
  mocks.cacheEntries.clear()
  mocks.localListeners.clear()
  mocks.failLocalStores.clear()
  remoteListeners.clear()
  window.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (type === 'kylrix-remote-change') {
      remoteListeners.add(listener)
      return
    }
    nativeWindowAdd(type, listener, options)
  }) as typeof window.addEventListener
  window.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ) => {
    if (type === 'kylrix-remote-change') {
      remoteListeners.delete(listener)
      return
    }
    nativeWindowRemove(type, listener, options)
  }) as typeof window.removeEventListener
  mod = await import('./quick-search')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.addEventListener = nativeWindowAdd as typeof window.addEventListener
  window.removeEventListener = nativeWindowRemove as typeof window.removeEventListener
})

describe('searchLocalEverythingSync indexing', () => {
  it('indexes every local object kind and builds searchable field text', () => {
    setLocal('ideas', [
      {
        id: 'i1',
        title: 'Idea Alpha',
        summary: 'Summary alpha',
        content: 'Content alpha',
        category: 'work',
        format: 'short',
        tags: ['tag1', 42, null],
        workspaceId: 'ws1',
        userId: 'u1',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'i2',
        title: '',
        summary: '',
        content: 'Body i2',
        tags: [{ nested: 'tagvalue' }],
        updatedAt: 'not-a-date',
      },
      { id: 'i3', title: '   ', summary: 'Whitespace title body' },
      {
        id: 'i4',
        title: 'Fallback Title',
        summary: '',
        content: '',
        category: '',
        format: '',
      },
      { id: 'i5', title: 'Long Snippet', summary: 'longword '.repeat(30) },
      {
        id: 'i6',
        title: 'Tag JSON',
        tags: '["jsonTag","otherTag",5,"",null]',
      },
      { id: 'i7', title: 'Tag Invalid', tags: 'plainTag' },
      { id: 'i8', title: 'Tag Object', tags: '{"a":"objTag"}' },
      { id: 'i9', title: 'Tag Empty', tags: '   ' },
      { id: 'i10', title: 'Tag Number', tags: 42 },
      { id: 'i11', title: 'Tag Object Value', tags: { a: 1 } },
    ])
    setLocal('goals', [
      {
        id: 'g1',
        title: 'Goal Alpha',
        description: 'Goal desc',
        status: 'todo',
        priority: 3,
        dueDate: true,
        tags: ['g'],
        workspaceId: 'ws1',
        userId: 'u1',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
      { id: 'g2', title: '', description: '', updatedAt: '' },
    ])
    setLocal('events', [
      {
        id: 'e1',
        title: 'Event Alpha',
        description: 'desc',
        location: 'Loc',
        meetingUrl: 'https://meet.example',
        status: 'live',
        startTime: '2026-01-03',
        endTime: '2026-01-04',
        workspaceId: 'ws1',
        creatorId: 'u1',
        updatedAt: '',
      },
      { id: 'e2', title: 'Event Beta', location: '', description: '', updatedAt: '' },
      { id: 'e3' },
    ])
    setLocal('forms', [
      {
        id: 'f1',
        title: 'Form Alpha',
        description: 'desc',
        status: 'open',
        detailFields: [{ label: 'name', n: 1 }, 'x', null],
        fields: [{ label: 'email' }, 42, true],
        workspaceId: 'ws1',
        userId: 'u1',
        updatedAt: '2026-01-06T00:00:00.000Z',
      },
      {
        id: 'f2',
        title: '',
        description: '',
        status: null,
        detailFields: 'not-array',
        fields: '[{"label":"jsonfield"}]',
        updatedAt: '2026-01-06T00:00:00.000Z',
      },
      { id: 'f3', title: 'Form Gamma', fields: 'not json' },
      { id: 'f4', title: 'Form Delta', fields: '   ', detailFields: [] },
    ])
    setLocal('flows', [
      {
        id: 'fl1',
        name: 'Flow Alpha',
        description: 'desc',
        kind: 'auto',
        niche: 'dev',
        reviewStatus: 'ok',
        detailSteps: { a: 'step' },
        detailTriggers: ['trig'],
        workspaceId: 'ws1',
        ownerId: 'u1',
        updatedAt: '2026-01-07T00:00:00.000Z',
      },
      { id: 'fl2', name: '', description: '', workspaceId: null },
    ])
    setLocal('agentSessions', [
      {
        id: 'a1',
        title: 'Session Alpha',
        harness: 'codex',
        status: 'running',
        targetType: 'idea',
        targetId: 'i1',
        workspaceId: 'ws1',
        updatedAt: '2026-01-08T00:00:00.000Z',
      },
      { id: 'a2', title: '', harness: '', status: null, updatedAt: '' },
    ])
    setLocal('vault', [
      {
        id: 'v1',
        name: 'Vault Alpha',
        username: 'alice',
        url: 'https://v.example',
        itemType: 'login',
        type: 'password',
        workspaceId: 'ws1',
        workspaceIds: ['ws1'],
        userId: 'u1',
        updatedAt: '2026-01-09T00:00:00.000Z',
      },
      { id: 'v2', name: '', username: '', url: '', updatedAt: '' },
    ])
    setLocal('totp', [
      {
        id: 't1',
        issuer: 'TOTP Alpha',
        accountName: 'acct',
        account: 'acct2',
        url: 'otpauth://x',
        workspaceId: 'ws1',
        workspaceIds: ['ws1'],
        createdAt: '2026-01-10T00:00:00.000Z',
      },
      { id: 't2', accountName: 'OnlyAccount' },
      { id: 't3', account: 'OnlyAcct' },
      { id: 't4' },
    ])

    const hits = mod.searchLocalEverythingSync('alpha', { limit: 50 })
    const byTitle = new Map(hits.map((hit) => [hit.title, hit]))
    expect(byTitle.get('Idea Alpha')).toMatchObject({
      id: 'i1',
      kind: 'idea',
      snippet: '…Summary alpha',
      workspaceId: 'ws1',
      ownerId: 'u1',
      localOnly: true,
      cachedOnly: false,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(byTitle.get('Goal Alpha')).toMatchObject({
      id: 'g1',
      kind: 'goal',
      snippet: 'Goal desc',
    })
    expect(byTitle.get('Event Alpha')).toMatchObject({
      id: 'e1',
      kind: 'event',
      snippet: 'Loc',
      updatedAt: '2026-01-03',
      ownerId: 'u1',
    })
    expect(byTitle.get('Form Alpha')).toMatchObject({
      id: 'f1',
      kind: 'form',
      snippet: 'desc',
    })
    expect(byTitle.get('Flow Alpha')).toMatchObject({
      id: 'fl1',
      kind: 'flow',
      snippet: 'desc',
      ownerId: 'u1',
      workspaceId: 'ws1',
    })
    expect(byTitle.get('Session Alpha')).toMatchObject({
      id: 'a1',
      kind: 'agent_session',
      snippet: 'codex',
      workspaceId: 'ws1',
    })
    expect(byTitle.get('Vault Alpha')).toMatchObject({
      id: 'v1',
      kind: 'vault',
      snippet: 'alice · https://v.example',
      workspaceIds: ['ws1'],
      ownerId: 'u1',
    })
    expect(byTitle.get('TOTP Alpha')).toMatchObject({
      id: 't1',
      kind: 'totp',
      snippet: 'acct · acct2',
      workspaceIds: ['ws1'],
    })

    expect(mod.searchLocalEverythingSync('whitespace').map((hit) => hit.title)).toEqual([
      'Untitled',
    ])
    expect(mod.searchLocalEverythingSync('fallback').map((hit) => hit.snippet)).toEqual([''])
    const longHit = mod.searchLocalEverythingSync('longword')[0]
    expect(longHit.snippet.length).toBeLessThanOrEqual(140)
    expect(longHit.snippet.startsWith('…')).toBe(false)

    expect(mod.searchLocalEverythingSync('email').map((hit) => hit.id)).toContain('f1')
    expect(mod.searchLocalEverythingSync('jsonfield').map((hit) => hit.id)).toEqual(['f2'])
    expect(mod.searchLocalEverythingSync('not').map((hit) => hit.id)).toContain('f3')
    expect(mod.searchLocalEverythingSync('step').map((hit) => hit.id)).toEqual(['fl1'])
    expect(mod.searchLocalEverythingSync('jsontag').map((hit) => hit.id)).toEqual(['i6'])
    expect(mod.searchLocalEverythingSync('plaintag').map((hit) => hit.id)).toEqual(['i7'])
    expect(mod.searchLocalEverythingSync('objtag').map((hit) => hit.id)).toEqual(['i8'])
    expect(mod.searchLocalEverythingSync('untitled event').map((hit) => hit.id)).toEqual([
      'e3',
    ])
    expect(mod.searchLocalEverythingSync('running').map((hit) => hit.id)).toEqual(['a1'])
    expect(mod.searchLocalEverythingSync('vault item').map((hit) => hit.id)).toContain('v2')
    expect(mod.searchLocalEverythingSync('onlyaccount').map((hit) => hit.id)).toEqual([
      't2',
    ])
    expect(mod.searchLocalEverythingSync('onlyacct').map((hit) => hit.id)).toEqual(['t3'])
    expect(mod.searchLocalEverythingSync('authenticator').map((hit) => hit.id)).toEqual([
      't4',
    ])
  })

  it('merges local and cached rows, skips invalid ids and pending deletes, and sorts caches', () => {
    setLocal('ideas', [
      { id: 'dup', title: 'Local Duplicate', updatedAt: '2026-01-01' },
      { id: '', title: 'empty id' },
      { title: 'missing id' },
      { id: 'dup', title: 'duplicate local' },
      { id: 'deleted-local', title: 'Deleted idea', pendingDelete: true },
      { id: 'deleted-kind', title: 'Deleted idea kind', pendingKind: 'delete' },
    ])
    setCache('ideas', [
      { id: 'dup', title: 'Cache Duplicate' },
      { id: '', title: 'empty cache id' },
      { title: 'missing cache id' },
      { id: 42, title: 'number id' },
      { id: 'c1', title: 'Cached Idea Old', updatedAt: '2026-01-01' },
      { id: 'c2', title: 'Cached Idea New', updatedAt: '2026-01-03' },
      { id: 'c3', title: 'Cached No Date' },
      { id: 'c4', title: 'Cached Deleted', pendingDelete: true },
      { id: 'c5', title: 'Cached Deleted Kind', pendingKind: 'delete' },
    ])
    setCache('goals', 'not-an-array')
    setLocal('goals', [{ id: 'g1', title: 'Goal Deleted', pendingDelete: true }])
    setLocal('events', [{ id: 'del-e', title: 'Deleted event', pendingDelete: true }])
    setLocal('forms', [{ id: 'del-f', title: 'Deleted form', pendingKind: 'delete' }])
    setLocal('flows', [{ id: 'del-fl', name: 'Deleted flow', pendingDelete: true }])
    setLocal('agentSessions', [
      { id: 'del-a', title: 'Deleted session', pendingDelete: true },
    ])
    setLocal('vault', [
      { id: 'v-local-dup', name: 'Vault Local Dup' },
      { id: 'del-v', name: 'Deleted vault', pendingDelete: true },
    ])
    setLocal('totp', [{ id: 'del-t', issuer: 'Deleted totp', pendingKind: 'delete' }])
    setCache('vault_credentials_u1', [
      { id: 'v-cache', name: 'Vault Cached Alpha', updatedAt: '2026-01-02' },
      { id: 'v-local-dup', name: 'Vault Cache Dup' },
    ])
    setCache('vault_credentials_bad', 'not-an-array')
    setCache('vault_totp_u1', [
      { id: 't-cache', issuer: 'Totp Cached Alpha', createdAt: '2026-01-02' },
    ])

    const duplicates = mod.searchLocalEverythingSync('duplicate')
    expect(duplicates).toHaveLength(1)
    expect(duplicates[0]).toMatchObject({
      id: 'dup',
      title: 'Local Duplicate',
      localOnly: true,
      cachedOnly: false,
    })

    const cachedHits = mod.searchLocalEverythingSync('cached')
    expect(cachedHits.map((hit) => hit.id)).toEqual([
      'c2',
      'c1',
      'c3',
      't-cache',
      'v-cache',
    ])
    expect(cachedHits.every((hit) => hit.localOnly === false && hit.cachedOnly === true)).toBe(
      true,
    )

    expect(mod.searchLocalEverythingSync('deleted').map((hit) => hit.id)).toEqual([])
    expect(mod.searchLocalEverythingSync('alpha').map((hit) => hit.kind).sort()).toEqual([
      'totp',
      'vault',
    ])
    expect(mod.searchLocalEverythingSync('vault local dup')[0]).toMatchObject({
      id: 'v-local-dup',
      title: 'Vault Local Dup',
      localOnly: true,
    })
    expect(mod.searchLocalEverythingSync('goal deleted')).toEqual([])
    expect(mod.searchLocalEverythingSync('goal')).toEqual([])
  })

  it('indexes cached users, merges current users, and normalizes handles and fallbacks', () => {
    setCache('search_users', [
      null,
      'not-object',
      {},
      { id: '' },
      { id: 123, name: 'number id' },
      {
        id: 'u1',
        name: 'Cached Alice',
        username: '@Alice',
        email: 'alice@old.example',
        image: 'img1',
        workspaceNames: ['WS One', 'WS Two', 'WS Three', '', 42],
        workspaceIds: ['w1', 'w2'],
        updatedAt: '2026-02-01',
        isSelf: false,
      },
      { id: 'u2', name: '', username: null, workspaceNames: 'bad', updatedAt: null },
      { id: 'u3', username: 'bob' },
      { id: 'u4', name: '   ', username: '  @bob  ' },
      { id: 'u5' },
    ])

    const merged = mod.searchLocalEverythingSync('alice', {
      currentUser: {
        id: 'u1',
        name: 'Cached Alice',
        username: 'alice',
        email: 'alice@new.example',
        image: 'img2',
      },
    })
    const self = merged.find((hit) => hit.id === 'u1')
    expect(self).toMatchObject({
      kind: 'user',
      title: 'Cached Alice',
      snippet: '…@alice · You · WS One, WS Two',
      username: 'alice',
      image: 'img2',
      isSelf: true,
      localOnly: true,
      cachedOnly: false,
      workspaceIds: ['w1', 'w2'],
      ownerId: 'u1',
      workspaceId: null,
    })

    const currentOnly = mod.searchLocalEverythingSync('me name', {
      currentUser: { id: 'me', name: 'Me Name' },
    })
    expect(currentOnly[0]).toMatchObject({
      id: 'me',
      kind: 'user',
      title: 'Me Name',
      snippet: 'You',
      isSelf: true,
    })
    expect(currentOnly[0].username).toBeUndefined()
    expect(currentOnly[0].image).toBeUndefined()
    expect(currentOnly[0].workspaceIds).toBeUndefined()

    const usernameOnly = mod.searchLocalEverythingSync('bob', {
      currentUser: { id: 'bob2', username: 'bob' },
    })
    expect(usernameOnly.find((hit) => hit.id === 'bob2')).toMatchObject({
      id: 'bob2',
      title: 'bob',
      snippet: '…@bob · You',
      username: 'bob',
    })

    const youOnly = mod.searchLocalEverythingSync('you', {
      currentUser: { id: 'you' },
    })
    expect(youOnly[0]).toMatchObject({
      id: 'you',
      title: 'You',
      snippet: 'You',
    })

    const fallbackUser = mod.searchLocalEverythingSync('kylrix user')
    const u5 = fallbackUser.find((hit) => hit.id === 'u5')
    expect(u5).toMatchObject({
      id: 'u5',
      title: 'Kylrix user',
      snippet: 'Kylrix user',
    })
    expect(u5?.username).toBeUndefined()
    expect(u5?.workspaceIds).toBeUndefined()
    expect(u5?.isSelf).toBeUndefined()

    // Existing cached row metadata is preserved when the current user matches it.
    mod.invalidateLocalSearchIndex()
    const minimalMerge = mod.searchLocalEverythingSync('cached alice', {
      currentUser: { id: 'u1' },
    })
    expect(minimalMerge.find((hit) => hit.id === 'u1')).toMatchObject({
      title: 'Cached Alice',
      snippet: '…@Alice · You · WS One, WS Two',
      username: 'Alice',
      image: 'img1',
      workspaceIds: ['w1', 'w2'],
    })

    expect(
      mod.searchLocalEverythingSync('anything', { currentUser: { id: '' } })[0],
    ).toBeUndefined()
    expect(mod.searchLocalEverythingSync('anything', { currentUser: null })).toEqual([])
  })

  it('skips prefixed cache entries whose items are not arrays', () => {
    setCache('vault_credentials_broken', { items: 'bad' })
    setCache('vault_totp_broken', { items: null })
    expect(mod.searchLocalEverythingSync('anything')).toEqual([])
    expect(mocks.listCacheSync).toHaveBeenCalledWith('vault_credentials_')
    expect(mocks.listCacheSync).toHaveBeenCalledWith('vault_totp_')
  })
})

describe('workspace filtering', () => {
  function seedWorkspaceDocs() {
    setLocal('ideas', [
      {
        id: 'w-match',
        title: 'scope match',
        workspaceId: 'ws-A',
        userId: 'owner-x',
      },
      {
        id: 'w-other',
        title: 'scope other',
        workspaceId: 'ws-B',
        userId: 'ws-A',
      },
      {
        id: 'w-null-owner',
        title: 'scope owner personal',
        workspaceId: null,
        userId: 'ws-A',
      },
      {
        id: 'w-null-owner-other',
        title: 'scope owner other',
        workspaceId: null,
        userId: 'other',
      },
      { id: 'w-null-none', title: 'scope none', workspaceId: null },
    ])
    setLocal('vault', [
      {
        id: 'v-wsids',
        name: 'scope vault wsids',
        workspaceId: null,
        workspaceIds: ['ws-A'],
        userId: 'u1',
      },
      {
        id: 'v-wsids-other',
        name: 'scope vault wsids other',
        workspaceId: null,
        workspaceIds: ['ws-B'],
        userId: 'u1',
      },
    ])
    setCache('search_users', [
      { id: 'user-ws', name: 'scope user', workspaceIds: ['ws-A'] },
      { id: 'user-other', name: 'scope user other', workspaceIds: ['ws-B'] },
      { id: 'user-none', name: 'scope user none' },
    ])
  }

  const currentUser = { id: 'me', name: 'scope self' }

  it('returns all matching docs without a workspace filter', () => {
    seedWorkspaceDocs()
    const ids = mod
      .searchLocalEverythingSync('scope', { currentUser })
      .map((hit) => hit.id)
      .sort()
    expect(ids).toEqual([
      'me',
      'user-none',
      'user-other',
      'user-ws',
      'v-wsids',
      'v-wsids-other',
      'w-match',
      'w-null-none',
      'w-null-owner',
      'w-null-owner-other',
      'w-other',
    ])
  })

  it('filters personal workspaces by workspace id, workspace ids, owner, and ownership role', () => {
    seedWorkspaceDocs()
    const memberIds = mod
      .searchLocalEverythingSync('scope', {
        currentUser,
        workspace: { id: 'ws-A', isPersonal: true, role: 'member' },
      })
      .map((hit) => hit.id)
      .sort()
    expect(memberIds).toEqual(['me', 'user-ws', 'v-wsids', 'w-match', 'w-null-owner'])

    const ownerIds = mod
      .searchLocalEverythingSync('scope', {
        currentUser,
        workspace: { id: 'ws-A', isPersonal: true, role: 'owner' },
      })
      .map((hit) => hit.id)
      .sort()
    expect(ownerIds).toEqual([
      'me',
      'user-ws',
      'v-wsids',
      'w-match',
      'w-null-none',
      'w-null-owner',
    ])
  })

  it('filters shared workspaces by workspace id or workspace ids, keeping self users', () => {
    const seedIds = mod
      .searchLocalEverythingSync('scope', {
        currentUser: null,
        workspace: { id: 'ws-B', isPersonal: false, role: 'member' },
      })
      .map((hit) => hit.id)
      .sort()
    expect(seedIds).toEqual([])

    seedWorkspaceDocs()
    const ids = mod
      .searchLocalEverythingSync('scope', {
        currentUser,
        workspace: { id: 'ws-A', isPersonal: false, role: 'member' },
      })
      .map((hit) => hit.id)
      .sort()
    expect(ids).toEqual(['me', 'user-ws', 'v-wsids', 'w-match'])
  })

  it('excludes matching docs when the only workspace match differs', () => {
    seedWorkspaceDocs()
    const ids = mod
      .searchLocalEverythingSync('scope', {
        currentUser: null,
        workspace: { id: 'ws-C', isPersonal: false, role: 'member' },
      })
      .map((hit) => hit.id)
    expect(ids).toEqual([])
  })
})

describe('scoring, fuzzy matching, snippets, and sorting', () => {
  it('scores exact, prefix, substring, tag, and body matches with multi-token bonuses', () => {
    setLocal('ideas', [
      { id: 'exact', title: 'Hello World', content: 'body', tags: ['tag'], updatedAt: '2026-01-01' },
      { id: 'prefix', title: 'Hello World Extra', updatedAt: '2026-01-02' },
      { id: 'reversed', title: 'beta alpha', updatedAt: '2026-01-03' },
      { id: 'tags-bonus', title: 'other', tags: ['alpha beta'], updatedAt: '2026-01-04' },
      { id: 'tag-word', title: 'Unrelated', tags: ['alpha'], updatedAt: '2026-01-05' },
      { id: 'tag-prefix', title: 'Unrelated', tags: ['alphabet'], updatedAt: '2026-01-06' },
      { id: 'tag-substr', title: 'Unrelated', tags: ['myalpha'], updatedAt: '2026-01-07' },
      { id: 'body-word', title: 'Unrelated', content: 'beta', updatedAt: '2026-01-08' },
      { id: 'body-prefix', title: 'Unrelated', content: 'betamax', updatedAt: '2026-01-09' },
      { id: 'body-substr', title: 'Unrelated', content: 'xxbeta', updatedAt: '2026-01-10' },
      { id: 'title-word-substr', title: 'xalpha', updatedAt: '2026-01-11' },
    ])

    const helloWorld = mod.searchLocalEverythingSync('hello world')
    expect(helloWorld.find((hit) => hit.id === 'exact')?.score).toBe(530)
    expect(helloWorld.find((hit) => hit.id === 'prefix')?.score).toBe(440)

    const prefixHit = mod.searchLocalEverythingSync('hel')
    expect(prefixHit.find((hit) => hit.id === 'prefix')?.score).toBe(264)

    const normalizedIncludes = mod.searchLocalEverythingSync('world')
    expect(normalizedIncludes.find((hit) => hit.id === 'prefix')?.score).toBe(210)

    expect(mod.searchLocalEverythingSync('alpha').find((hit) => hit.id === 'tag-word')?.score).toBe(
      72,
    )
    expect(
      mod.searchLocalEverythingSync('alpha').find((hit) => hit.id === 'tag-prefix')?.score,
    ).toBe(56)
    expect(
      mod.searchLocalEverythingSync('alpha').find((hit) => hit.id === 'tag-substr')?.score,
    ).toBe(42)

    expect(
      mod.searchLocalEverythingSync('beta').find((hit) => hit.id === 'body-word')?.score,
    ).toBe(42)
    expect(
      mod.searchLocalEverythingSync('beta').find((hit) => hit.id === 'body-prefix')?.score,
    ).toBe(33)
    expect(
      mod.searchLocalEverythingSync('beta').find((hit) => hit.id === 'body-substr')?.score,
    ).toBe(24)

    expect(
      mod.searchLocalEverythingSync('alpha').find((hit) => hit.id === 'title-word-substr')
        ?.score,
    ).toBe(160)

    const multiToken = mod.searchLocalEverythingSync('alpha beta')
    expect(multiToken.find((hit) => hit.id === 'reversed')?.score).toBe(240)
    expect(multiToken.find((hit) => hit.id === 'tags-bonus')?.score).toBe(214)
    expect(multiToken.find((hit) => hit.id === 'exact')?.score).toBeUndefined()
  })

  it('computes fuzzy title, tag, and body matches and rejects incomplete multi-token matches', () => {
    setLocal('ideas', [
      { id: 'fuzzy-title-short', title: 'abcx', updatedAt: '2026-01-01' },
      { id: 'fuzzy-title-long', title: 'abcdef', updatedAt: '2026-01-02' },
      {
        id: 'fuzzy-dup-words',
        title: 'ab ab abc abc zz',
        updatedAt: '2026-01-03',
      },
      { id: 'fuzzy-equal', title: 'abcx abcz', updatedAt: '2026-01-03' },
      {
        id: 'fuzzy-skip-long-delta',
        title: 'abc abcd abcdef zzzzzz qwerty',
        updatedAt: '2026-01-04',
      },
      {
        id: 'fuzzy-distant',
        title: 'zzzzzz qwerty abcdeg',
        updatedAt: '2026-01-05',
      },
      {
        id: 'fuzzy-tags',
        title: 'Unrelated',
        tags: ['abcx'],
        updatedAt: '2026-01-06',
      },
      {
        id: 'fuzzy-body',
        title: 'Unrelated',
        content: 'abcx',
        updatedAt: '2026-01-07',
      },
      { id: 'partial', title: 'hello', updatedAt: '2026-01-08' },
    ])

    expect(
      mod
        .searchLocalEverythingSync('abcy')
        .find((hit) => hit.id === 'fuzzy-title-short')?.score,
    ).toBe(28)
    expect(
      mod.searchLocalEverythingSync('abcy').find((hit) => hit.id === 'fuzzy-equal')?.score,
    ).toBe(28)
    expect(
      mod.searchLocalEverythingSync('abcdxx').find((hit) => hit.id === 'fuzzy-title-long')
        ?.score,
    ).toBe(20)
    expect(
      mod.searchLocalEverythingSync('abcy').find((hit) => hit.id === 'fuzzy-dup-words')?.score,
    ).toBe(26)
    expect(
      mod
        .searchLocalEverythingSync('abcdefgh')
        .find((hit) => hit.id === 'fuzzy-skip-long-delta')?.score,
    ).toBe(16)
    expect(
      mod.searchLocalEverythingSync('abcdef').find((hit) => hit.id === 'fuzzy-distant')?.score,
    ).toBe(28)
    expect(
      mod.searchLocalEverythingSync('abcy').find((hit) => hit.id === 'fuzzy-tags')?.score,
    ).toBe(22)
    expect(
      mod.searchLocalEverythingSync('abcy').find((hit) => hit.id === 'fuzzy-body')?.score,
    ).toBe(20)
    expect(mod.searchLocalEverythingSync('qx')).toEqual([])
    expect(mod.searchLocalEverythingSync('hello zzzz')).toEqual([])
  })

  it('builds snippets with context, leading matches, truncation, and whitespace cleanup', () => {
    setLocal('ideas', [
      {
        id: 'context',
        title: 'Context',
        content: '  intro   needle   tail  ',
        updatedAt: '2026-01-01',
      },
      { id: 'leading', title: 'Leading', content: 'needle at start', updatedAt: '2026-01-02' },
      { id: 'multiple', title: 'Multiple', content: 'beta alpha', updatedAt: '2026-01-03' },
      { id: 'fuzzy-miss', title: 'Fuzzy', content: 'abcy stuff', updatedAt: '2026-01-04' },
      {
        id: 'truncate',
        title: 'Truncate',
        content: 'z'.repeat(20) + 'needle' + 'y'.repeat(120),
        updatedAt: '2026-01-05',
      },
    ])

    expect(
      mod.searchLocalEverythingSync('needle').find((hit) => hit.id === 'context')?.snippet,
    ).toBe('…intro needle tail')
    expect(
      mod.searchLocalEverythingSync('start').find((hit) => hit.id === 'leading')?.snippet,
    ).toBe('…needle at start')
    expect(
      mod.searchLocalEverythingSync('needle').find((hit) => hit.id === 'leading')?.snippet,
    ).toBe('needle at start')
    expect(mod.searchLocalEverythingSync('alpha beta')[0].snippet).toBe('beta alpha')
    expect(
      mod.searchLocalEverythingSync('abcy').find((hit) => hit.id === 'fuzzy-miss')?.snippet,
    ).toBe('abcy stuff')
    const truncated = mod
      .searchLocalEverythingSync('needle')
      .find((hit) => hit.id === 'truncate')?.snippet
    expect(truncated).toBe(`…${'z'.repeat(20)}needle${'y'.repeat(78)}`)
  })

  it('sorts by score, updated time, title, and clamps limits', () => {
    setLocal('ideas', [
      { id: 'newer', title: 'rank beta', updatedAt: '2026-03-01' },
      { id: 'older', title: 'rank alpha', updatedAt: '2026-01-01' },
      { id: 'same-b', title: 'rank delta', updatedAt: '2026-02-01' },
      { id: 'same-a', title: 'rank charlie', updatedAt: '2026-02-01' },
      { id: 'invalid-date', title: 'rank echo', updatedAt: 'not-a-date' },
    ])

    expect(mod.searchLocalEverythingSync('rank').map((hit) => hit.id)).toEqual([
      'newer',
      'same-a',
      'same-b',
      'older',
      'invalid-date',
    ])
    expect(mod.searchLocalEverythingSync('rank', { limit: 1 }).map((hit) => hit.id)).toEqual([
      'newer',
    ])
    expect(mod.searchLocalEverythingSync('rank', { limit: 0 })).toHaveLength(1)
    expect(mod.searchLocalEverythingSync('rank', { limit: 2.9 })).toHaveLength(2)
    expect(mod.searchLocalEverythingSync('rank', { limit: 500 })).toHaveLength(5)
    expect(mod.searchLocalEverythingSync('   ')).toEqual([])
    expect(mod.searchLocalEverythingSync('!!!')).toEqual([])
  })

  it('caps large result sets at the maximum limit', () => {
    setLocal(
      'ideas',
      Array.from({ length: 205 }, (_, index) => ({
        id: `bulk-${index}`,
        title: `bulk result ${index}`,
        updatedAt: `2026-01-01T00:00:${String(index % 60).padStart(2, '0')}`,
      })),
    )
    expect(mod.searchLocalEverythingSync('bulk', { limit: 1000 })).toHaveLength(200)
  })
})

describe('search caching and invalidation', () => {
  it('caches docs per user, rebuilds on local and remote changes, and unsubscribes cleanly', () => {
    setLocal('ideas', [{ id: 'i1', title: 'Cache Before', updatedAt: '2026-01-01' }])

    expect(mod.searchLocalEverythingSync('before')).toHaveLength(1)
    expect(mod.searchLocalEverythingSync('before')).toHaveLength(1)
    expect(mocks.subscribeLocalChanges).toHaveBeenCalledTimes(1)
    expect(mocks.localListeners.size).toBe(1)

    setLocal('ideas', [{ id: 'i1', title: 'Cache After Local', updatedAt: '2026-01-01' }])
    expect(mod.searchLocalEverythingSync('after')).toEqual([])

    triggerLocalChange()
    expect(mod.searchLocalEverythingSync('after')).toHaveLength(1)

    setCache('ideas', [{ id: 'i2', title: 'Remote Added', updatedAt: '2026-01-02' }])
    expect(mod.searchLocalEverythingSync('remote')).toEqual([])

    dispatchRemoteChange()
    const remoteHit = mod.searchLocalEverythingSync('remote')[0]
    expect(remoteHit).toMatchObject({ id: 'i2', cachedOnly: true, localOnly: false })

    mod.invalidateLocalSearchIndex()
    setLocal('ideas', [{ id: 'i1', title: 'Cache After Local', updatedAt: '2026-01-01' }])
    expect(mod.searchLocalEverythingSync('after')).toHaveLength(1)
  })

  it('rebuilds docs when the current user changes but reuses docs for the same user', () => {
    setLocal('ideas', [{ id: 'i1', title: 'Self Switch', updatedAt: '2026-01-01' }])
    const first = mod.searchLocalEverythingSync('self', {
      currentUser: { id: 'u1', name: 'Self One' },
    })
    expect(first.find((hit) => hit.kind === 'user')).toMatchObject({
      id: 'u1',
      title: 'Self One',
    })
    const same = mod.searchLocalEverythingSync('self', {
      currentUser: { id: 'u1', name: 'Self One' },
    })
    expect(same.find((hit) => hit.kind === 'user')).toMatchObject({ id: 'u1' })

    const switched = mod.searchLocalEverythingSync('self', {
      currentUser: { id: 'u2', name: 'Self Two' },
    })
    expect(switched.find((hit) => hit.kind === 'user')).toMatchObject({
      id: 'u2',
      title: 'Self Two',
    })
  })

  it('returns an empty list when local indexing throws', () => {
    mocks.failLocalStores.add('ideas')
    expect(mod.searchLocalEverythingSync('anything')).toEqual([])
  })

  it('does not subscribe to changes when window is unavailable', async () => {
    vi.resetModules()
    mocks.localListeners.clear()
    vi.stubGlobal('window', undefined)
    const nodeMod = (await import('./quick-search')) as QuickSearchModule
    setLocal('ideas', [{ id: 'i1', title: 'No Window Search' }])
    expect(nodeMod.searchLocalEverythingSync('window')).toHaveLength(1)
    expect(mocks.subscribeLocalChanges).not.toHaveBeenCalled()
  })
})
