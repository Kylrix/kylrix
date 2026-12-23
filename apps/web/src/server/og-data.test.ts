import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    selectQueue: [] as unknown[],
    selectCalls: [] as unknown[],
  }

  const toPromise = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry === undefined ? [] : entry)
  }

  const makeChain = (entry: unknown) => {
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        toPromise(entry).then(resolve, reject),
    }
    return chain
  }

  const select = vi.fn((fields: unknown) => {
    state.selectCalls.push(fields)
    return makeChain(state.selectQueue.shift())
  })

  const table = (name: string) =>
    new Proxy(
      {},
      {
        get: (_target, column) => ({ col: `${name}.${String(column)}` }),
      },
    )

  const schema = {
    ideas: table('ideas'),
    goals: table('goals'),
    forms: table('forms'),
    workflows: table('workflows'),
    events: table('events'),
    totpSecrets: table('totpSecrets'),
    vaultItems: table('vaultItems'),
    workspaces: table('workspaces'),
    agenticSessions: table('agenticSessions'),
    agenticSessionMessages: table('agenticSessionMessages'),
  }

  return {
    state,
    select,
    schema,
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    asc: vi.fn((column: unknown) => ({ op: 'asc', column })),
    parseFields: vi.fn(),
    getPublicProfile: vi.fn(),
    getPublicVaultSuspensionState: vi.fn(),
  }
})

vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  or: mocks.or,
  eq: mocks.eq,
  asc: mocks.asc,
}))
vi.mock('./db/client', () => ({ db: { select: mocks.select } }))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./forms', () => ({ parseFields: mocks.parseFields }))
vi.mock('./profiles', () => ({ getPublicProfile: mocks.getPublicProfile }))
vi.mock('./public-vault-safety', () => ({
  getPublicVaultSuspensionState: mocks.getPublicVaultSuspensionState,
}))

import { OG_PAGES } from '../lib/og-pages'
import { brandCard, pageCard, resolveOgCard } from './og-data'

const reject = (error: unknown) => ({ __reject: error })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.selectCalls.length = 0
  mocks.parseFields.mockReturnValue([])
  mocks.getPublicProfile.mockResolvedValue(null)
  mocks.getPublicVaultSuspensionState.mockResolvedValue({
    suspended: false,
    suspendedAt: null,
    reportCount: 0,
  })
})

const ideaRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'idea1',
  title: 'Idea title',
  content: 'Idea **content**',
  tags: '["one","two","three","four","five"]',
  isEncrypted: false,
  isPublished: true,
  isPublic: false,
  ...overrides,
})

const goalRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'goal1',
  title: 'Goal title',
  description: 'Goal description',
  status: 'in_progress',
  priority: 'high',
  dueDate: '2026-01-01',
  tags: '["a","b","c","d"]',
  metadata: '{"isPublic":true}',
  ...overrides,
})

const formRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'form1',
  title: 'Form title',
  description: 'Form description',
  fields: '[]',
  schemaJson: null,
  isPublic: true,
  isPublished: false,
  isClosed: false,
  ...overrides,
})

const flowRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'flow1',
  workflowId: 'wf1',
  name: 'Flow name',
  description: 'Flow description',
  flowKind: 'automation',
  steps: '[{"name":"Step A"},{"title":"Step B"},{"type":"Step C"},{"tool":"Step D"},{},"plain",null,3]',
  triggers: '[{"name":"Trigger A"},{"name":"Trigger B"},{"name":"Trigger C"}]',
  installCount: 2,
  isPublic: true,
  isTrash: false,
  ...overrides,
})

const eventRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'event1',
  title: 'Event title',
  description: 'Event description',
  startTime: '2026-03-14T10:05:00.000Z',
  location: 'Room A',
  isAllDay: false,
  isPublic: true,
  ...overrides,
})

const codeRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'code1',
  account: 'user@example.com',
  metadata: '{"isPublic":true,"issuer":"GitHub","accountName":"octocat","digits":8,"period":60}',
  ...overrides,
})

const vaultRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'vault1',
  title: 'Vault item',
  type: 'credential',
  storageVersion: 2,
  metadata: '{"isPublic":true,"itemType":"api_key"}',
  ...overrides,
})

const workspaceRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'ws1',
  name: 'Workspace name',
  description: 'Workspace description',
  isPublic: true,
  ...overrides,
})

const sessionRow = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  sessionTitle: 'Session title',
  chatHistory: null,
  isPublic: true,
  isGuest: false,
  harness: 'claude',
  ...overrides,
})

describe('pageCard and brandCard', () => {
  it('returns cards for every documented OG page and falls back to app', () => {
    for (const slug of Object.keys(OG_PAGES)) {
      const card = pageCard(slug)
      expect(card.kind).toBe('page')
      expect(card.title).toBe(OG_PAGES[slug as keyof typeof OG_PAGES].headline)
      expect(card.chips).toEqual(OG_PAGES[slug as keyof typeof OG_PAGES].chips)
      expect(card.accent).toEqual(OG_PAGES[slug as keyof typeof OG_PAGES].accent)
      expect(card.visual).toBe(OG_PAGES[slug as keyof typeof OG_PAGES].visual)
    }
    expect(pageCard('not-a-page').kind).toBe('page')
    expect(pageCard('not-a-page').title).toBe(OG_PAGES.app.headline)
  })

  it('returns the brand card', () => {
    const card = brandCard()
    expect(card.kind).toBe('brand')
    expect(card.visual).toBe('vault')
    expect(card.data).toMatchObject({ itemType: 'credential' })
  })
})

describe('resolveOgCard routing', () => {
  it('routes page, brand, unknown, and empty kinds', async () => {
    expect((await resolveOgCard({ kind: ' page ', id: '', slug: 'ideas' })).title).toBe(
      OG_PAGES.ideas.headline,
    )
    expect((await resolveOgCard({ kind: 'brand', id: '', slug: '' })).kind).toBe('brand')
    expect((await resolveOgCard({ kind: '   ', id: '', slug: '' })).kind).toBe('brand')
    expect((await resolveOgCard({ kind: 'unknown', id: '', slug: '' })).kind).toBe('brand')
  })

  it('returns kind fallback when id is blank, row missing, or resolver throws', async () => {
    expect((await resolveOgCard({ kind: 'idea', id: '   ', slug: '' })).data).toEqual({
      unavailable: true,
    })
    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'idea', id: 'missing', slug: '' })).kind).toBe('idea')
    mocks.state.selectQueue = [reject(new Error('boom'))]
    expect((await resolveOgCard({ kind: 'goal', id: 'g1', slug: '' })).kind).toBe('goal')
  })
})

describe('entity resolvers', () => {
  it('resolves ideas with tags, fallbacks, and privacy checks', async () => {
    mocks.state.selectQueue = [[ideaRow()]]
    const card = await resolveOgCard({ kind: 'idea', id: ' idea1 ', slug: '' })
    expect(card).toMatchObject({
      kind: 'idea',
      title: 'Idea title',
      chips: ['one', 'two', 'three', 'four'],
      description: 'Idea content',
      data: { tags: ['one', 'two', 'three', 'four'], counts: ['Public share link'] },
    })

    mocks.state.selectQueue = [[ideaRow({ title: '', tags: 'not-json', isPublished: false, isPublic: true })]]
    const fallback = await resolveOgCard({ kind: 'idea', id: 'idea1', slug: '' })
    expect(fallback.title).toBe('Untitled idea')
    expect(fallback.chips).toEqual(['Shared idea', 'Kylrix', 'Local-first'])
    expect(fallback.description).toBe('Idea content')

    mocks.state.selectQueue = [[ideaRow({ tags: '["", 1, "ok"]' })]]
    expect((await resolveOgCard({ kind: 'idea', id: 'idea1', slug: '' })).chips).toEqual(['ok'])

    mocks.state.selectQueue = [[ideaRow({ tags: '{}' })]]
    expect((await resolveOgCard({ kind: 'idea', id: 'idea1', slug: '' })).chips).toEqual([
      'Shared idea',
      'Kylrix',
      'Local-first',
    ])

    mocks.state.selectQueue = [[ideaRow({ tags: null })]]
    expect((await resolveOgCard({ kind: 'idea', id: 'idea1', slug: '' })).chips).toHaveLength(3)

    mocks.state.selectQueue = [[ideaRow({ isEncrypted: true })]]
    expect((await resolveOgCard({ kind: 'idea', id: 'idea1', slug: '' })).data).toMatchObject({
      unavailable: true,
    })

    mocks.state.selectQueue = [[ideaRow({ isPublished: false })]]
    expect((await resolveOgCard({ kind: 'idea', id: 'idea1', slug: '' })).data).toMatchObject({
      unavailable: true,
    })
  })

  it('resolves goals with status labels, defaults, and metadata validation', async () => {
    mocks.state.selectQueue = [[goalRow()]]
    const card = await resolveOgCard({ kind: 'goal', id: 'goal1', slug: '' })
    expect(card).toMatchObject({
      kind: 'goal',
      eyebrow: 'GOAL · IN PROGRESS',
      title: 'Goal title',
      chips: ['In progress', 'high priority', 'a'],
      data: { status: 'in_progress', priority: 'high', dueDate: '2026-01-01', tags: ['a', 'b', 'c'] },
    })

    for (const [status, label] of [
      ['done', 'Done'],
      ['blocked', 'Blocked'],
      ['todo', 'To do'],
      ['weird', 'To do'],
    ] as const) {
      mocks.state.selectQueue = [
        [goalRow({ status, title: '', metadata: '{"isPublic":true}', priority: null, dueDate: null })],
      ]
      const item = await resolveOgCard({ kind: 'goal', id: 'goal1', slug: '' })
      expect(item.eyebrow).toBe(`GOAL · ${label.toUpperCase()}`)
      expect(item.title).toBe('Untitled goal')
      expect(item.chips).toEqual([label, 'Goal', 'a'])
      expect(item.data).toMatchObject({ priority: 'medium', dueDate: undefined })
    }

    mocks.state.selectQueue = [[goalRow({ metadata: 'not-json' })]]
    expect((await resolveOgCard({ kind: 'goal', id: 'goal1', slug: '' })).data).toEqual({
      unavailable: true,
    })
    mocks.state.selectQueue = [[goalRow({ metadata: null })]]
    expect((await resolveOgCard({ kind: 'goal', id: 'goal1', slug: '' })).data).toEqual({
      unavailable: true,
    })
    mocks.state.selectQueue = [[goalRow({ metadata: '[]' })]]
    expect((await resolveOgCard({ kind: 'goal', id: 'goal1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves forms with singular/plural fields and open/closed copy', async () => {
    mocks.parseFields.mockReturnValue([
      { id: 'f1', label: 'Name', type: 'text', required: true, options: [] },
    ])
    mocks.state.selectQueue = [[formRow()]]
    const one = await resolveOgCard({ kind: 'form', id: 'form1', slug: '' })
    expect(one).toMatchObject({
      eyebrow: 'FORM · 1 FIELD',
      chips: ['1 field', 'Accepting responses', 'Public form'],
      data: { fields: [{ label: 'Name', type: 'text', required: true }] },
    })

    mocks.parseFields.mockReturnValue([
      { id: 'f1', label: 'Name', type: 'text', required: false, options: [] },
      { id: 'f2', label: 'Email', type: 'email', required: true, options: [] },
      { id: 'f3', label: 'C', type: 'text', required: false, options: [] },
      { id: 'f4', label: 'D', type: 'text', required: false, options: [] },
      { id: 'f5', label: 'E', type: 'text', required: false, options: [] },
    ])
    mocks.state.selectQueue = [
      [formRow({ title: '', description: '', isPublic: false, isPublished: true, isClosed: true })],
    ]
    const many = await resolveOgCard({ kind: 'form', id: 'form1', slug: '' })
    expect(many).toMatchObject({
      eyebrow: 'FORM · 5 FIELDS',
      title: 'Untitled form',
      description: 'This form is closed to new responses.',
      chips: ['5 fields', 'Closed', 'Public form'],
    })
    expect(many.data?.fields).toHaveLength(4)

    mocks.state.selectQueue = [[formRow({ description: '', isOpen: true, isClosed: false })]]
    const open = await resolveOgCard({ kind: 'form', id: 'form1', slug: '' })
    expect(open.description).toBe('Open this form to respond on Kylrix.')

    mocks.state.selectQueue = [[formRow({ isPublic: false, isPublished: false })]]
    expect((await resolveOgCard({ kind: 'form', id: 'form1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves flows with step/trigger parsing and count labels', async () => {
    mocks.state.selectQueue = [[flowRow()]]
    const card = await resolveOgCard({ kind: 'flow', id: 'wf1', slug: '' })
    expect(card).toMatchObject({
      kind: 'flow',
      eyebrow: 'FLOW · AUTOMATION',
      title: 'Flow name',
      chips: ['8 steps', '3 triggers', '2 installs'],
      data: {
        steps: ['Step A', 'Step B', 'Step C', 'Step D'],
        triggers: ['Trigger A', 'Trigger B'],
        installs: 2,
      },
    })

    mocks.state.selectQueue = [
      [
        flowRow({
          name: '',
          description: '',
          flowKind: null,
          steps: 'not-json',
          triggers: '[{"name":"Only"}]',
          installCount: 1,
        }),
      ],
    ]
    const singular = await resolveOgCard({ kind: 'flow', id: 'wf1', slug: '' })
    expect(singular).toMatchObject({
      eyebrow: 'FLOW · AUTOMATION',
      title: 'Untitled flow',
      description: 'A public automation flow on Kylrix.',
      chips: ['0 steps', '1 trigger', '1 install'],
      data: { steps: [], triggers: ['Only'], installs: 1 },
    })

    mocks.state.selectQueue = [[flowRow({ steps: '{}', triggers: null, installCount: null })]]
    const missing = await resolveOgCard({ kind: 'flow', id: 'wf1', slug: '' })
    expect(missing.chips).toEqual(['0 steps', '0 triggers', '0 installs'])
    expect(missing.data?.installs).toBe(0)

    mocks.state.selectQueue = [
      [flowRow({ steps: '[{"name":"Only step"}]', triggers: '[{"name":"Only trigger"}]', installCount: 0 })],
    ]
    const oneStep = await resolveOgCard({ kind: 'flow', id: 'wf1', slug: '' })
    expect(oneStep.chips).toEqual(['1 step', '1 trigger', '0 installs'])

    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'flow', id: 'wf1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves events with date formatting and location safety', async () => {
    mocks.state.selectQueue = [[eventRow()]]
    const timed = await resolveOgCard({ kind: 'event', id: 'event1', slug: '' })
    expect(timed).toMatchObject({
      kind: 'event',
      eyebrow: 'EVENT · SHARED',
      title: 'Event title',
      description: 'Event description',
      chips: ['10:05 AM UTC', 'Room A', 'Kylrix'],
      data: {
        dateMonth: 'MAR',
        dateDay: '14',
        dateTime: '10:05 AM UTC',
        location: 'Room A',
      },
    })

    mocks.state.selectQueue = [
      [eventRow({ startTime: '2026-03-14T00:00:00.000Z', isAllDay: true, location: null, description: '' })],
    ]
    const midnight = await resolveOgCard({ kind: 'event', id: 'event1', slug: '' })
    expect(midnight).toMatchObject({
      description: 'Open this event on Kylrix.',
      chips: ['All day', 'Public event', 'Kylrix'],
      data: { dateTime: 'All day', location: undefined },
    })

    mocks.state.selectQueue = [
      [eventRow({ startTime: '2026-03-14T12:00:00.000Z', location: 'enc:aes-gcm:secret', description: '' })],
    ]
    const noon = await resolveOgCard({ kind: 'event', id: 'event1', slug: '' })
    expect(noon.description).toBe('Open this event on Kylrix.')
    expect(noon.chips).toEqual(['12:00 PM UTC', 'Public event', 'Kylrix'])

    mocks.state.selectQueue = [[eventRow({ startTime: 'invalid' })]]
    const invalid = await resolveOgCard({ kind: 'event', id: 'event1', slug: '' })
    expect(invalid.data).toMatchObject({
      dateMonth: 'EVENT',
      dateDay: '--',
      dateTime: '',
    })

    mocks.state.selectQueue = [[eventRow({ title: '' })]]
    expect((await resolveOgCard({ kind: 'event', id: 'event1', slug: '' })).title).toBe(
      'Untitled event',
    )
    mocks.state.selectQueue = [[eventRow({ isPublic: false })]]
    expect((await resolveOgCard({ kind: 'event', id: 'event1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves auth codes with metadata and fallback fields', async () => {
    mocks.state.selectQueue = [[codeRow()]]
    const full = await resolveOgCard({ kind: 'code', id: 'code1', slug: '' })
    expect(full).toMatchObject({
      kind: 'code',
      title: 'GitHub',
      description: 'octocat · a live one-time code shared through Kylrix.',
      chips: ['8 digits', '60s refresh', 'Secure share'],
      data: { codeDigits: 8, codePeriod: 60 },
    })

    mocks.state.selectQueue = [
      [codeRow({ metadata: '{"isGuest":true,"accountName":"","issuer":"","digits":0,"period":-1}' })],
    ]
    const accountTitle = await resolveOgCard({ kind: 'code', id: 'code1', slug: '' })
    expect(accountTitle).toMatchObject({
      title: 'user@example.com',
      description: 'A live one-time code shared through Kylrix.',
      chips: ['6 digits', '30s refresh', 'Secure share'],
      data: { codeDigits: 6, codePeriod: 30 },
    })

    mocks.state.selectQueue = [[codeRow({ account: '', metadata: '{"isShared":true,"accountName":"only"}' })]]
    const accountName = await resolveOgCard({ kind: 'code', id: 'code1', slug: '' })
    expect(accountName.title).toBe('only')
    expect(accountName.description).toBe('A live one-time code shared through Kylrix.')

    mocks.state.selectQueue = [[codeRow({ account: '', metadata: '{"isShared":true}' })]]
    expect((await resolveOgCard({ kind: 'code', id: 'code1', slug: '' })).title).toBe(
      'Shared authenticator',
    )

    mocks.state.selectQueue = [[codeRow({ metadata: 'not-json' })]]
    expect((await resolveOgCard({ kind: 'code', id: 'code1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'code', id: 'code1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves vault items with storage versions, suspension, and item types', async () => {
    mocks.state.selectQueue = [[vaultRow()]]
    const v2 = await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })
    expect(v2).toMatchObject({
      kind: 'vault',
      title: 'Vault item',
      chips: ['api_key', 'Encrypted share', 'Unlock on device'],
      data: { itemType: 'api_key' },
    })

    mocks.state.selectQueue = [
      [
        vaultRow({
          storageVersion: 1,
          title: 'row title',
          metadata: '{"isPublic":true,"name":"meta name","type":"login"}',
        }),
      ],
    ]
    const v1 = await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })
    expect(v1.title).toBe('meta name')
    expect(v1.data?.itemType).toBe('login')

    mocks.state.selectQueue = [
      [vaultRow({ storageVersion: 1, title: 'row title', metadata: '{"isPublic":true}' })],
    ]
    const v1Row = await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })
    expect(v1Row.title).toBe('row title')
    expect(v1Row.data?.itemType).toBe('credential')

    mocks.state.selectQueue = [
      [vaultRow({ storageVersion: 1, title: '', metadata: '{"isShared":true}' })],
    ]
    const unnamed = await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })
    expect(unnamed.title).toBe('Shared vault item')

    mocks.state.selectQueue = [
      [vaultRow({ storageVersion: 2, title: 'aes-gcm:encrypted', metadata: '{"isGuest":true}' })],
    ]
    expect((await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })).title).toBe(
      'Shared vault item',
    )

    mocks.state.selectQueue = [
      [vaultRow({ type: '', metadata: '{"isPublic":true}' })],
    ]
    const noType = await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })
    expect(noType.data?.itemType).toBe('credential')

    mocks.state.selectQueue = [[vaultRow()]]
    mocks.getPublicVaultSuspensionState.mockResolvedValue({
      suspended: true,
      suspendedAt: '2026-01-01',
      reportCount: 3,
    })
    expect((await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[vaultRow({ metadata: '{"isPublic":false}' })]]
    expect((await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'vault', id: 'vault1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves profiles with website, social links, and fallbacks', async () => {
    mocks.getPublicProfile.mockResolvedValue({
      username: 'alice',
      displayName: 'Alice',
      bio: 'Builder bio',
      website: 'https://www.example.com/path',
      socialLinks: { x: 'https://x.com/alice', gh: 'https://github.com/alice' },
    })
    const full = await resolveOgCard({ kind: 'profile', id: 'alice', slug: '' })
    expect(full).toMatchObject({
      kind: 'profile',
      title: 'Alice',
      description: 'Builder bio',
      chips: ['@alice', 'example.com', '2 links'],
      data: {
        displayName: 'Alice',
        username: 'alice',
        bio: 'Builder bio',
        website: 'example.com',
      },
    })

    mocks.getPublicProfile.mockResolvedValue({
      username: 'bob',
      displayName: '',
      bio: null,
      website: 'not a url',
      socialLinks: {},
    })
    const minimal = await resolveOgCard({ kind: 'profile', id: 'bob', slug: '' })
    expect(minimal).toMatchObject({
      title: '@bob',
      description: '@bob builds and shares in public on Kylrix.',
      chips: ['@bob', 'Kylrix profile'],
      data: { displayName: '@bob', bio: undefined, website: undefined },
    })

    mocks.getPublicProfile.mockResolvedValue({
      username: 'carol',
      displayName: 'Carol',
      bio: null,
      website: null,
      socialLinks: null,
    })
    const noWebsite = await resolveOgCard({ kind: 'profile', id: 'carol', slug: '' })
    expect(noWebsite.chips).toEqual(['@carol', 'Kylrix profile'])

    mocks.getPublicProfile.mockResolvedValue({
      username: 'dave',
      displayName: 'Dave',
      bio: 'Bio',
      website: 'https://example.org',
      socialLinks: {},
    })
    const websiteOnly = await resolveOgCard({ kind: 'profile', id: 'dave', slug: '' })
    expect(websiteOnly.chips).toEqual(['@dave', 'example.org'])

    mocks.getPublicProfile.mockResolvedValue(null)
    expect((await resolveOgCard({ kind: 'profile', id: 'missing', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves workspace and invite cards', async () => {
    mocks.state.selectQueue = [[workspaceRow()]]
    const workspace = await resolveOgCard({ kind: 'workspace', id: 'ws1', slug: '' })
    expect(workspace).toMatchObject({
      kind: 'workspace',
      eyebrow: 'SHARED WORKSPACE',
      title: 'Workspace name',
      description: 'Workspace description',
      chips: ['Shared workspace', 'Ideas', 'Goals'],
      data: { description: 'Workspace description', counts: ['Ideas', 'Goals', 'Flows'] },
    })

    mocks.state.selectQueue = [
      [workspaceRow({ name: '', description: '', isPublic: false })],
    ]
    const invite = await resolveOgCard({ kind: 'workspace-invite', id: 'invite1', slug: '' })
    expect(invite).toMatchObject({
      kind: 'workspace-invite',
      eyebrow: 'WORKSPACE INVITE',
      title: 'Shared workspace',
      description: 'Open this invite to join the workspace on Kylrix.',
      chips: ['Invite link', 'Ideas', 'Goals'],
      data: { description: undefined },
    })

    mocks.state.selectQueue = [[workspaceRow({ isPublic: false })]]
    expect((await resolveOgCard({ kind: 'workspace', id: 'ws1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'workspace', id: 'ws1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves agent sessions from message rows and chat history fallback', async () => {
    mocks.state.selectQueue = [
      [sessionRow({ harness: '' })],
      [
        { role: 'system', content: 'ignored' },
        { role: 'user', content: 'Hello there' },
        { role: 'assistant', content: 'Hi back' },
      ],
    ]
    const fromRows = await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })
    expect(fromRows).toMatchObject({
      kind: 'agent-session',
      title: 'Hello there',
      description: 'Hi back',
      chips: ['2 messages', 'Kylie', 'Shared chat'],
      data: { chatUser: 'Hello there', chatAssistant: 'Hi back', messageCount: 2 },
    })

    mocks.state.selectQueue = [
      [sessionRow({ isPublic: false, isGuest: true, sessionTitle: 'Fallback title' })],
      [{ role: 'user', content: '' }],
    ]
    const guest = await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })
    expect(guest).toMatchObject({
      title: 'Fallback title',
      description: 'A shared conversation with Kylie on Kylrix.',
      chips: ['1 message', 'claude', 'Shared chat'],
      data: {
        chatUser: 'Fallback title',
        chatAssistant: 'A shared conversation with Kylie on Kylrix.',
        messageCount: 1,
      },
    })

    mocks.state.selectQueue = [
      [
        sessionRow({
          chatHistory: JSON.stringify([
            null,
            'string',
            { role: 'assistant', content: 'Assistant only' },
            { content: 'Defaulted role user' },
            { role: 'assistant', content: 42 },
            { role: 'system', content: 'ignored' },
          ]),
        }),
      ],
      [],
    ]
    const history = await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })
    expect(history).toMatchObject({
      title: 'Defaulted role user',
      description: 'Assistant only',
      chips: ['3 messages', 'claude', 'Shared chat'],
      data: { messageCount: 3 },
    })

    mocks.state.selectQueue = [
      [sessionRow({ chatHistory: JSON.stringify({ role: 'user', content: 'not array' }) })],
      [],
    ]
    const nonArray = await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })
    expect(nonArray.title).toBe('Session title')
    expect(nonArray.chips[0]).toBe('0 messages')

    mocks.state.selectQueue = [[sessionRow({ chatHistory: 'not-json', sessionTitle: '' })], []]
    const badJson = await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })
    expect(badJson.title).toBe('Shared chat with Kylie')

    mocks.state.selectQueue = [[sessionRow({ isPublic: false, isGuest: false })]]
    expect((await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'agent-session', id: 's1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })

  it('resolves agent messages by composite id and sharing rules', async () => {
    mocks.state.selectQueue = [
      [sessionRow()],
      [{ role: 'user', content: 'Message **content**', metadata: null }],
    ]
    const userMessage = await resolveOgCard({ kind: 'agent-message', id: 's1__m1', slug: '' })
    expect(userMessage).toMatchObject({
      kind: 'agent-message',
      title: 'Session title',
      description: 'Message content',
      chips: ['User message', 'Shared message', 'Agent Inbox'],
      data: { chatUser: 'Message content', chatAssistant: '', messageCount: 1 },
    })

    mocks.state.selectQueue = [
      [sessionRow({ isPublic: false, isGuest: false, sessionTitle: '' })],
      [{ role: 'assistant', content: 'Assistant reply', metadata: '{"isPublic":true}' }],
    ]
    const sharedMessage = await resolveOgCard({ kind: 'agent-message', id: 's1__m2', slug: '' })
    expect(sharedMessage).toMatchObject({
      title: 'Assistant reply',
      description: 'Assistant reply',
      chips: ['Kylie', 'Shared message', 'Agent Inbox'],
      data: { chatUser: 'Assistant reply', chatAssistant: 'Assistant reply', messageCount: 1 },
    })

    mocks.state.selectQueue = [
      [sessionRow({ isPublic: false, isGuest: false })],
      [{ role: 'assistant', content: '', metadata: '{"isGuest":true}' }],
    ]
    const fallback = await resolveOgCard({ kind: 'agent-message', id: 's1__m3', slug: '' })
    expect(fallback).toMatchObject({
      title: 'Session title',
      description: 'A message shared from Kylrix.',
    })

    expect((await resolveOgCard({ kind: 'agent-message', id: 'bad', slug: '' })).data).toEqual({
      unavailable: true,
    })
    expect((await resolveOgCard({ kind: 'agent-message', id: '__bad', slug: '' })).data).toEqual({
      unavailable: true,
    })
    expect((await resolveOgCard({ kind: 'agent-message', id: 's1__', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[]]
    expect((await resolveOgCard({ kind: 'agent-message', id: 's1__m1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [[sessionRow()], []]
    expect((await resolveOgCard({ kind: 'agent-message', id: 's1__m1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [
      [sessionRow()],
      [{ role: 'system', content: 'no', metadata: null }],
    ]
    expect((await resolveOgCard({ kind: 'agent-message', id: 's1__m1', slug: '' })).data).toEqual({
      unavailable: true,
    })

    mocks.state.selectQueue = [
      [sessionRow({ isPublic: false, isGuest: false })],
      [{ role: 'user', content: 'content', metadata: 'not-json' }],
    ]
    expect((await resolveOgCard({ kind: 'agent-message', id: 's1__m1', slug: '' })).data).toEqual({
      unavailable: true,
    })
  })
})
