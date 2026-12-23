import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      {},
      {
        get: (_target, column) => ({ col: `${name}.${String(column)}` }),
      },
    )

  const state = {
    selectQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: unknown }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deletes: [] as unknown[],
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry)
  }

  const makeChain = (getEntry: () => unknown) => {
    const chain = {
      from: () => chain,
      where: () => chain,
      limit: () => chain,
      orderBy: () => chain,
      set: () => chain,
      values: (values: unknown) => {
        state.inserts.push({ table: chain.table, values })
        return chain
      },
      onConflictDoNothing: () => chain,
      onConflictDoUpdate: () => chain,
      returning: () => chain,
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        resolveEntry(getEntry()).then(resolve, reject),
      catch: (onRejected: (reason: unknown) => unknown) =>
        resolveEntry(getEntry()).catch(onRejected),
    }
    return chain
  }

  const select = vi.fn(() => makeChain(() => state.selectQueue.shift() ?? []))
  const del = vi.fn(() => {
    const chain = makeChain(() => state.deleteQueue.shift())
    chain.where = (condition?: unknown) => {
      state.deletes.push(condition)
      return chain
    }
    return chain
  })
  const insert = vi.fn((table: unknown) => {
    const chain = makeChain(() => state.insertQueue.shift())
    Object.assign(chain, { table })
    return chain
  })
  const update = vi.fn((table: unknown) => {
    const chain = makeChain(() => state.updateQueue.shift())
    chain.set = (values: Record<string, unknown>) => {
      state.updates.push({ table, values })
      return chain
    }
    return chain
  })

  const schema = { verification: table('verification') }

  return {
    state,
    select,
    del,
    insert,
    update,
    schema,
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    like: vi.fn((left: unknown, right: unknown) => ({ op: 'like', left, right })),
    ulid: vi.fn(() => 'pair-id'),
    apiBillingStatus: vi.fn(),
    isUserLocked: vi.fn(),
    isAuthorizeGateFresh: vi.fn(),
    normalizeScopes: vi.fn(),
    createTokenForUser: vi.fn(),
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({ getRequestHeaders: mocks.getRequestHeaders }))
vi.mock('drizzle-orm', () => ({
  eq: mocks.eq,
  inArray: mocks.inArray,
  like: mocks.like,
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, delete: mocks.del, insert: mocks.insert, update: mocks.update },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./api-v1', () => ({ apiBillingStatus: mocks.apiBillingStatus }))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./pats', () => ({
  createTokenForUser: mocks.createTokenForUser,
  normalizeScopes: mocks.normalizeScopes,
}))
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))
vi.mock('./authorize-gate-store', () => ({ isAuthorizeGateFresh: mocks.isAuthorizeGateFresh }))

import {
  approvePairing,
  decidePairing,
  exchangePairingDeviceCode,
  invalidatePairingsForUser,
  lookupPairingByUserCode,
  normalizeUserCode,
  peekPairingStatus,
  requestPairing,
  verifyPairing,
} from './pairing'

const reject = (error: unknown) => ({ __reject: error })
const storeKey = '__kylrix_tanstack_pairing_store__'
const pairingStore = () =>
  (globalThis as unknown as Record<string, { byUserCode: Map<string, unknown>; byDeviceCode: Map<string, unknown> }>)[
    storeKey
  ]
const clearStore = () => {
  const store = pairingStore()
  store?.byUserCode.clear()
  store?.byDeviceCode.clear()
}

const record = (overrides: Record<string, unknown> = {}) => ({
  id: 'rec1',
  deviceCode: 'dev_1',
  userCode: 'ABCD-EFGH',
  requestedScopes: ['ideas:read', 'ideas:write'],
  status: 'pending',
  clientName: 'CLI',
  clientType: 'cli',
  pairingMetadata: null,
  statusMeta: {},
  createdAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2099-01-01T00:00:00.000Z',
  ...overrides,
})

const persistedRow = (rec: Record<string, unknown>, expiresAt = new Date('2099-01-01T00:00:00.000Z')) => ({
  value: JSON.stringify(rec),
  expiresAt,
})

beforeEach(() => {
  vi.clearAllMocks()
  clearStore()
  mocks.state.selectQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.deletes.length = 0
  mocks.apiBillingStatus.mockResolvedValue({ active: true })
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.isAuthorizeGateFresh.mockResolvedValue(true)
  mocks.normalizeScopes.mockImplementation((raw: unknown) =>
    Array.isArray(raw) ? raw.filter((scope): scope is string => typeof scope === 'string') : [],
  )
  mocks.createTokenForUser.mockResolvedValue({ token: 'pat-token', view: { id: 'pat1' } })
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' }, session: { id: 'sess1' } })
  mocks.getRequestHeaders.mockReturnValue(new Headers())
})

describe('normalizeUserCode', () => {
  it('normalizes whitespace, case, and groups eight-character codes', () => {
    expect(normalizeUserCode(' abcd efgh ')).toBe('ABCD-EFGH')
    expect(normalizeUserCode('abcd-efgh')).toBe('ABCD-EFGH')
    expect(normalizeUserCode('  short ')).toBe('SHORT')
    expect(normalizeUserCode('ABCDEFGH')).toBe('ABCD-EFGH')
    expect(normalizeUserCode('ABCD-EFGH')).toBe('ABCD-EFGH')
  })
})

describe('requestPairing', () => {
  it('creates a pending pairing with defaults, sanitized scopes, and metadata', async () => {
    const result = await requestPairing(
      {
        requestedScopes: ['ideas:read', 'pats:write', 'billing:write', 'goals:read', 42],
        pairingMetadata: { app: 'cli', version: 2, flag: true, empty: null, bad: {}, extra: [] },
      },
      'https://kylrix.test',
    )
    expect(result).toMatchObject({
      id: 'pair-id',
      userCode: expect.stringMatching(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/),
      verificationUri: 'https://kylrix.test/pair',
      verificationUriComplete: `https://kylrix.test/pair?code=${encodeURIComponent(result.userCode)}`,
      expiresIn: 900,
      interval: 5,
      clientName: 'Kylrix Client',
      clientType: 'cli',
      requestedScopes: ['ideas:read', 'goals:read'],
      status: 'pending',
    })
    expect(result.deviceCode.startsWith('dev_')).toBe(true)
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.deletes).toHaveLength(1)

    const row = mocks.state.inserts[0]!.values as Array<Record<string, unknown>>
    expect(row).toHaveLength(2)
    expect(row[0]!.identifier).toBe(`pairing:user:${result.userCode}`)
    expect(row[1]!.identifier).toBe(`pairing:device:${result.deviceCode}`)
    expect(JSON.parse(String(row[0]!.value))).toMatchObject({
      clientName: 'Kylrix Client',
      pairingMetadata: { app: 'cli', version: 2, flag: true, empty: null },
    })
  })

  it('trims explicit client values and returns null metadata for invalid shapes', async () => {
    const empty = await requestPairing({ clientName: '   ', clientType: '  ', pairingMetadata: [] }, 'https://x')
    expect(empty).toMatchObject({ clientName: 'Kylrix Client', clientType: 'cli' })

    const explicit = await requestPairing(
      { clientName: `  ${'n'.repeat(150)}  `, clientType: ' t '.repeat(50), pairingMetadata: 'text' },
      'https://x',
    )
    expect(explicit.clientName).toHaveLength(120)
    expect(explicit.clientType.length).toBeLessThanOrEqual(40)

    const emptyMeta = await requestPairing({ pairingMetadata: { bad: {} } }, 'https://x')
    expect(emptyMeta.status).toBe('pending')
    expect(mocks.state.inserts).toHaveLength(3)
    expect((mocks.state.inserts[2]!.values as Array<Record<string, unknown>>)[0]!.value).toContain(
      '"pairingMetadata":null',
    )
  })

  it('keeps the in-memory mirror when persistence fails', async () => {
    mocks.state.deleteQueue = [reject(new Error('db down'))]
    const result = await requestPairing({}, 'https://x')
    const found = await lookupPairingByUserCode(result.userCode)
    expect(found?.id).toBe(result.id)
  })
})

describe('lookupPairingByUserCode', () => {
  it('returns a stored pending record and falls back to memory', async () => {
    mocks.state.selectQueue = [[persistedRow(record())]]
    const found = await lookupPairingByUserCode('abcd efgh')
    expect(found).toMatchObject({
      id: 'rec1',
      clientName: 'CLI',
      requestedScopes: ['ideas:read', 'ideas:write'],
      status: 'pending',
    })

    mocks.state.selectQueue = [[]]
    const created = await requestPairing({}, 'https://x')
    mocks.state.selectQueue = [[]]
    const memory = await lookupPairingByUserCode(created.userCode)
    expect(memory?.id).toBe(created.id)
  })

  it('handles missing, invalid, expired, and failed rows', async () => {
    mocks.state.selectQueue = [[]]
    expect(await lookupPairingByUserCode('NOPE-NOPE')).toBeNull()

    mocks.state.selectQueue = [[{ value: 'not-json', expiresAt: new Date('2099-01-01') }]]
    expect(await lookupPairingByUserCode('NOPE-NOPE')).toBeNull()

    mocks.state.selectQueue = [[{ value: '[]', expiresAt: new Date('2099-01-01') }]]
    expect(await lookupPairingByUserCode('NOPE-NOPE')).toBeNull()

    mocks.state.selectQueue = [[{ value: 'null', expiresAt: new Date('2099-01-01') }]]
    expect(await lookupPairingByUserCode('NOPE-NOPE')).toBeNull()

    mocks.state.selectQueue = [
      [{ value: JSON.stringify(record()), expiresAt: new Date('2000-01-01') }],
    ]
    mocks.state.deleteQueue = [undefined]
    expect(await lookupPairingByUserCode('ABCD-EFGH')).toBeNull()
    expect(mocks.state.deletes).toHaveLength(1)

    mocks.state.selectQueue = [reject(new Error('select failed'))]
    expect(await lookupPairingByUserCode('missing')).toBeNull()

    mocks.state.selectQueue = [
      [{ value: JSON.stringify(record()), expiresAt: new Date('2000-01-01') }],
    ]
    mocks.state.deleteQueue = [reject(new Error('delete failed'))]
    expect(await lookupPairingByUserCode('ABCD-EFGH')).toBeNull()

    mocks.state.selectQueue = [[]]
    const created = await requestPairing({}, 'https://x')
    const internal = pairingStore().byUserCode.get(created.userCode) as Record<string, unknown>
    internal.expiresAt = '2000-01-01T00:00:00.000Z'
    mocks.state.selectQueue = [[]]
    mocks.state.deleteQueue = [undefined]
    expect(await lookupPairingByUserCode(created.userCode)).toBeNull()
    expect(internal.status).toBe('expired')
  })
})

describe('decidePairing', () => {
  it('handles missing, decided, expired, and denied sessions', async () => {
    mocks.state.selectQueue = [[]]
    expect(await decidePairing({ userCode: 'NOPE', userId: 'u1', action: 'approve' })).toEqual({
      ok: false,
      error: 'Pairing session not found or expired.',
    })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'approved' }))]]
    expect(await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve' })).toEqual({
      ok: false,
      error: 'Pairing session has already been approved.',
    })

    mocks.state.selectQueue = [[persistedRow(record({ expiresAt: '2000-01-01T00:00:00.000Z' }))]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve' })).toEqual({
      ok: false,
      error: 'Pairing session has expired.',
    })
    expect(mocks.state.inserts).toHaveLength(1)

    mocks.state.selectQueue = [[persistedRow(record())]]
    expect(await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'deny' })).toEqual({
      ok: true,
    })
    const denied = mocks.state.inserts.at(-1)!.values as Array<Record<string, unknown>>
    const saved = JSON.parse(String(denied[0]!.value))
    expect(saved.status).toBe('denied')
    expect(saved.decidedAt).toBeTruthy()
  })

  it('requires unlocked accounts, fresh sessions, billing, and acceptable scopes', async () => {
    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.isUserLocked.mockResolvedValue(true)
    expect(await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve', sessionId: 's' })).toEqual({
      ok: false,
      error: 'This account is locked. Unlock it before approving clients.',
    })

    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.isUserLocked.mockResolvedValue(false)
    expect(await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve' })).toEqual({
      ok: false,
      code: 'authorize_gate_required',
      error: 'Confirm your identity to authorize this client.',
    })

    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.isAuthorizeGateFresh.mockResolvedValue(false)
    expect(
      await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve', sessionId: 'sess' }),
    ).toMatchObject({ ok: false, code: 'authorize_gate_required' })

    mocks.state.selectQueue = [[persistedRow(record({ clientType: 'self_hosted_sync' }))]]
    mocks.isAuthorizeGateFresh.mockResolvedValue(true)
    mocks.apiBillingStatus.mockResolvedValue({ active: false })
    expect(
      await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve', sessionId: 'sess' }),
    ).toMatchObject({ ok: false, error: expect.stringContaining('Cloud Sync requires a paid cloud plan') })

    mocks.state.selectQueue = [[persistedRow(record({ requestedScopes: ['ideas:read'] }))]]
    expect(
      await decidePairing({
        userCode: 'ABCD-EFGH',
        userId: 'u1',
        action: 'approve',
        sessionId: 'sess',
        grantedScopes: ['goals:read', 'pats:write'],
      }),
    ).toEqual({ ok: false, error: 'No acceptable scopes were requested for this pairing session.' })

    mocks.state.selectQueue = [[persistedRow(record({ requestedScopes: ['pats:write'] }))]]
    expect(
      await decidePairing({ userCode: 'ABCD-EFGH', userId: 'u1', action: 'approve', sessionId: 'sess' }),
    ).toEqual({ ok: false, error: 'No acceptable scopes were requested for this pairing session.' })
  })

  it('approves with requested scopes or an allowed granted subset', async () => {
    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    const approved = await decidePairing({
      userCode: 'ABCD-EFGH',
      userId: 'u1',
      action: 'approve',
      sessionId: 'sess',
      grantedScopes: ['ideas:read', 'billing:write'],
    })
    expect(approved).toEqual({ ok: true })
    const row = mocks.state.inserts.at(-1)!.values as Array<Record<string, unknown>>
    const saved = JSON.parse(String(row[0]!.value))
    expect(saved).toMatchObject({ status: 'approved', userId: 'u1' })
    expect(saved.statusMeta.grantedScopes).toEqual(['ideas:read'])

    mocks.state.selectQueue = [[persistedRow(record({ clientType: 'self_hosted_sync' }))]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    const defaultScopes = await decidePairing({
      userCode: 'ABCD-EFGH',
      userId: 'u1',
      action: 'approve',
      sessionId: 'sess',
      grantedScopes: ['billing:write'],
    })
    expect(defaultScopes).toEqual({ ok: true })
    const row2 = mocks.state.inserts.at(-1)!.values as Array<Record<string, unknown>>
    expect(JSON.parse(String(row2[0]!.value)).statusMeta.grantedScopes).toEqual([
      'ideas:read',
      'ideas:write',
    ])
  })
})

describe('exchangePairingDeviceCode', () => {
  it('rejects blank, missing, expired, denied, pending, already exchanged, and invalid grants', async () => {
    expect(await exchangePairingDeviceCode('  ')).toEqual({
      status: 'access_denied',
      error: 'device_code is required',
    })

    mocks.state.selectQueue = [[]]
    expect(await exchangePairingDeviceCode('missing')).toEqual({
      status: 'access_denied',
      error: 'Invalid pairing session state',
    })

    mocks.state.selectQueue = [[persistedRow(record({ expiresAt: '2000-01-01' }))]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'expired',
      error: 'Pairing code expired',
    })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'expired' }))]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'expired',
      error: 'Pairing code expired',
    })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'denied' }))]]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'access_denied',
      error: 'User denied authorization',
    })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'pending' }))]]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'authorization_pending',
    })

    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', statusMeta: { exchangedAt: 'x' } }))],
    ]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'access_denied',
      error: 'Pairing grant has already been exchanged',
    })

    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', statusMeta: { grantedScopes: ['pats:write'] } }))],
    ]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'access_denied',
      error: 'Pairing grant has no acceptable scopes',
    })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'approved' }))]]
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'access_denied',
      error: 'Pairing grant has no owner',
    })

    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', userId: 'u1' }))],
    ]
    mocks.isUserLocked.mockResolvedValue(true)
    expect(await exchangePairingDeviceCode('dev_1')).toEqual({
      status: 'access_denied',
      error: 'Account is locked',
    })
  })

  it('returns access denied when the exchange claim is lost or storage rejects', async () => {
    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', userId: 'u1', deviceCode: 'dev_lost' }))],
    ]
    mocks.state.insertQueue = [[]]
    expect(await exchangePairingDeviceCode('dev_lost')).toEqual({
      status: 'access_denied',
      error: 'Pairing grant has already been exchanged',
    })

    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', userId: 'u1', deviceCode: 'dev_degraded' }))],
    ]
    mocks.state.insertQueue = [reject(new Error('db down')), undefined]
    mocks.state.deleteQueue = [undefined]
    const result = await exchangePairingDeviceCode('dev_degraded')
    expect(result).toMatchObject({ status: 'approved', token: 'pat-token', userId: 'u1' })
  })

  it('mints tokens for cli and non-cli clients and records exchange metadata', async () => {
    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', userId: 'u1', deviceCode: 'dev_cli' }))],
    ]
    mocks.state.insertQueue = [[{ id: 'claim1' }], undefined]
    mocks.state.deleteQueue = [undefined]
    const cli = await exchangePairingDeviceCode(' dev_cli ')
    expect(cli).toEqual({
      status: 'approved',
      token: 'pat-token',
      userId: 'u1',
      scopes: ['ideas:read', 'ideas:write'],
    })
    expect(mocks.createTokenForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        name: 'CLI (Punch Grant)',
        keyCategory: 'punch_token',
        firstPartyClient: {
          kind: 'cli',
          clientType: 'cli',
          clientName: 'CLI',
          pairingId: 'rec1',
        },
      }),
    )

    mocks.state.selectQueue = [
      [
        persistedRow(
          record({
            status: 'approved',
            statusMeta: { grantedUserId: 'u2', grantedScopes: ['goals:read'] },
            clientType: 'Web App',
            deviceCode: 'dev_2',
          }),
        ),
      ],
    ]
    mocks.state.insertQueue = [[{ id: 'claim2' }], undefined]
    mocks.state.deleteQueue = [undefined]
    const web = await exchangePairingDeviceCode('dev_2')
    expect(web).toMatchObject({ status: 'approved', userId: 'u2', scopes: ['goals:read'] })
    expect(mocks.createTokenForUser).toHaveBeenLastCalledWith(
      'u2',
      expect.not.objectContaining({ firstPartyClient: expect.anything() }),
    )
    const saved = JSON.parse(
      String(
        (mocks.state.inserts.at(-1)!.values as Array<Record<string, unknown>>)[0]!.value,
      ),
    )
    expect(saved.statusMeta.exchangedAt).toBeTruthy()
    expect(saved.statusMeta.punchPatId).toBe('pat1')
  })

  it('blocks concurrent exchanges of the same in-memory grant', async () => {
    const first = persistedRow(
      record({ status: 'approved', userId: 'u1', deviceCode: 'dev_concurrent' }),
    )
    const second = persistedRow(
      record({ status: 'approved', userId: 'u1', deviceCode: 'dev_concurrent' }),
    )
    mocks.state.selectQueue = [[first], [second]]
    mocks.state.insertQueue = [[{ id: 'claim1' }], undefined]
    mocks.state.deleteQueue = [undefined]
    const results = await Promise.all([
      exchangePairingDeviceCode('dev_concurrent'),
      exchangePairingDeviceCode('dev_concurrent'),
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['access_denied', 'approved'])
  })
})

describe('peekPairingStatus', () => {
  it('reports statuses and expiry', async () => {
    expect(await peekPairingStatus('')).toEqual({ status: 'expired' })
    mocks.state.selectQueue = [[]]
    expect(await peekPairingStatus('missing')).toEqual({ status: 'expired' })

    mocks.state.selectQueue = [[persistedRow(record({ expiresAt: '2000-01-01' }))]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(await peekPairingStatus('dev_1')).toEqual({ status: 'expired' })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'denied' }))]]
    expect(await peekPairingStatus('dev_1')).toEqual({ status: 'denied' })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'pending' }))]]
    expect(await peekPairingStatus('dev_1')).toEqual({ status: 'pending' })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'approved', userId: 'u1' }))]]
    expect(await peekPairingStatus('dev_1')).toEqual({ status: 'approved', userId: 'u1' })

    mocks.state.selectQueue = [
      [persistedRow(record({ status: 'approved', statusMeta: { grantedUserId: 'u2' } }))],
    ]
    expect(await peekPairingStatus('dev_1')).toEqual({ status: 'approved', userId: 'u2' })

    mocks.state.selectQueue = [[persistedRow(record({ status: 'approved' }))]]
    expect(await peekPairingStatus('dev_1')).toEqual({ status: 'approved', userId: undefined })
  })
})

describe('server functions', () => {
  it('verifies pairings through lookupPairingByUserCode', async () => {
    mocks.state.selectQueue = [[persistedRow(record())]]
    expect(await verifyPairing({ data: { code: 'ABCD-EFGH' } })).toMatchObject({ id: 'rec1' })
  })

  it('approves and denies pairings for the current session', async () => {
    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(
      await approvePairing({ data: { code: 'ABCD-EFGH', action: 'deny', grantedScopes: ['ideas:read'] } }),
    ).toEqual({ ok: true, action: 'deny' })

    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(
      await approvePairing({ data: { code: 'ABCD-EFGH', action: 'other', grantedScopes: 'not-array' } }),
    ).toEqual({ ok: true, action: 'approve' })

    mocks.state.selectQueue = [[persistedRow(record())]]
    mocks.state.deleteQueue = [undefined]
    mocks.state.insertQueue = [undefined]
    expect(
      await approvePairing({ data: { code: 'ABCD-EFGH', action: 'approve', grantedScopes: ['ideas:read'] } }),
    ).toEqual({ ok: true, action: 'approve' })
  })

  it('requires a signed-in session and throws pairing errors', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(approvePairing({ data: { code: 'ABCD-EFGH', action: 'approve' } })).rejects.toThrow(
      'Sign in on this browser to authorize this client.',
    )

    mocks.getSession.mockRejectedValue(new Error('no session'))
    await expect(approvePairing({ data: { code: 'ABCD-EFGH', action: 'approve' } })).rejects.toThrow(
      'Sign in on this browser to authorize this client.',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' }, session: { id: 'sess1' } })
    mocks.state.selectQueue = [[]]
    await expect(approvePairing({ data: { code: 'NOPE', action: 'approve' } })).rejects.toThrow(
      'Pairing session not found or expired.',
    )
  })
})

describe('invalidatePairingsForUser', () => {
  it('ignores empty user ids', async () => {
    await invalidatePairingsForUser('')
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('denies matching records in memory and persisted storage', async () => {
    const created = await requestPairing({}, 'https://x')
    const internal = pairingStore().byDeviceCode.get(
      (await lookupPairingByUserCode(created.userCode)) ? created.deviceCode : '',
    ) as Record<string, unknown>
    expect(internal).toBeTruthy()
    internal.userId = 'u1'
    internal.status = 'approved'
    internal.statusMeta = { grantedScopes: ['ideas:read'] }

    const unmatched = await requestPairing({}, 'https://x')
    const unmatchedInternal = pairingStore().byDeviceCode.get(unmatched.deviceCode) as Record<
      string,
      unknown
    >
    unmatchedInternal.status = 'approved'
    unmatchedInternal.userId = 'someone-else'
    unmatchedInternal.statusMeta = {}

    mocks.state.deleteQueue = [undefined, undefined, undefined]
    mocks.state.insertQueue = [undefined, undefined, undefined, undefined]
    mocks.state.updateQueue = [undefined, undefined]
    mocks.state.selectQueue = [
      [
        { identifier: 'pairing:user:A', value: 'not-json' },
        { identifier: 'pairing:user:B', value: 'null' },
        { identifier: 'pairing:user:C', value: JSON.stringify(record({ userId: 'u1', status: 'approved', statusMeta: {} })) },
        { identifier: 'pairing:user:D', value: JSON.stringify(record({ userId: 'u1', status: 'approved', statusMeta: { grantedUserId: 'u1' } })) },
        { identifier: 'pairing:user:E', value: JSON.stringify(record({ userId: 'other', status: 'approved', statusMeta: {} })) },
      ],
    ]
    await invalidatePairingsForUser('u1')

    expect(internal.status).toBe('denied')
    expect(internal.decidedAt).toBeTruthy()
    expect(unmatchedInternal.status).toBe('approved')
    expect(mocks.state.updates).toHaveLength(2)
    expect(JSON.parse(String(mocks.state.updates[0]!.values.value)).status).toBe('denied')
  })

  it('swallows storage failures after memory invalidation', async () => {
    const created = await requestPairing({}, 'https://x')
    const internal = pairingStore().byDeviceCode.get(created.deviceCode) as Record<string, unknown>
    internal.userId = 'u1'
    mocks.state.selectQueue = [reject(new Error('db down'))]
    await invalidatePairingsForUser('u1')
    expect(internal.status).toBe('denied')
  })
})
