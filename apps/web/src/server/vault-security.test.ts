import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getRequestHeaders: vi.fn(() => ({})),
  getSession: vi.fn(),
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  dbQueue: [] as unknown[][],
  select: vi.fn(),
  schema: {
    keychain: { id: { col: 'id' }, userId: { col: 'userId' }, type: { col: 'type' } },
    managedKeySeals: { keychainId: { col: 'keychainId' }, userId: { col: 'userId' } },
    userConvenienceSessions: { id: { col: 'id' }, userId: { col: 'userId' } },
  },
  ensureSealTables: vi.fn(async () => undefined),
  isConvenienceEnabled: vi.fn(),
  hasPersonalKeychain: vi.fn(),
  getOrCreateUserSealKey: vi.fn(async () => undefined),
  mintManagedKey: vi.fn(async () => undefined),
  provisionManagedVaultForUser: vi.fn(),
  resolveManagedMek: vi.fn(),
  setConvenienceEnabled: vi.fn(async () => undefined),
  disableManagedKeys: vi.fn(async () => undefined),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (ctx: { data: unknown }) => unknown) => (options?: { data?: unknown }) =>
        handler({
          data: validate(options && 'data' in options ? options.data : undefined),
        }),
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./seal-keys', () => ({
  disableManagedKeys: mocks.disableManagedKeys,
  ensureSealTables: mocks.ensureSealTables,
  getOrCreateUserSealKey: mocks.getOrCreateUserSealKey,
  hasPersonalKeychain: mocks.hasPersonalKeychain,
  isConvenienceEnabled: mocks.isConvenienceEnabled,
  mintManagedKey: mocks.mintManagedKey,
  provisionManagedVaultForUser: mocks.provisionManagedVaultForUser,
  resolveManagedMek: mocks.resolveManagedMek,
  setConvenienceEnabled: mocks.setConvenienceEnabled,
}))

let mod: typeof import('./vault-security.server')

function selectChain(rows: unknown[]) {
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => rows),
      })),
    })),
  }
}

function mekBase64(bytes: number[]) {
  return Buffer.from(bytes).toString('base64')
}

beforeEach(async () => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.dbQueue = []
  mocks.select.mockImplementation(() => selectChain(mocks.dbQueue.shift() ?? []))
  mocks.ensureSealTables.mockResolvedValue(undefined)
  mocks.isConvenienceEnabled.mockResolvedValue(false)
  mocks.hasPersonalKeychain.mockResolvedValue(false)
  mocks.getOrCreateUserSealKey.mockResolvedValue(undefined)
  mocks.mintManagedKey.mockResolvedValue(undefined)
  mocks.setConvenienceEnabled.mockResolvedValue(undefined)
  mocks.disableManagedKeys.mockResolvedValue(undefined)
  vi.resetModules()
  mod = await import('./vault-security.server')
})

describe('getVaultSecurityStatus', () => {
  it('returns empty status without a session', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: false,
      managed: false,
      legacy: false,
      needsMint: false,
      personalKeychain: false,
      managedAvailable: false,
      mode: 'none',
    })
    expect(mocks.ensureSealTables).not.toHaveBeenCalled()
  })

  it('reports all enabled/managed/personal combinations', async () => {
    mocks.dbQueue.push([], [], [])
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: false,
      managed: false,
      legacy: false,
      needsMint: false,
      personalKeychain: false,
      managedAvailable: false,
      mode: 'none',
    })

    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.dbQueue.push([], [], [])
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: true,
      managed: false,
      legacy: false,
      needsMint: true,
      personalKeychain: false,
      managedAvailable: true,
      mode: 'managed',
    })

    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.dbQueue.push([{ keychainId: 'kc-1' }], [], [])
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: true,
      managed: true,
      legacy: false,
      needsMint: false,
      personalKeychain: true,
      managedAvailable: true,
      mode: 'managed',
    })

    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.dbQueue.push([], [{ id: 'legacy-1' }], [])
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: true,
      managed: false,
      legacy: true,
      needsMint: false,
      personalKeychain: true,
      managedAvailable: true,
      mode: 'personal',
    })

    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.dbQueue.push([], [], [{ id: 'managed-kc' }])
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: true,
      managed: true,
      legacy: false,
      needsMint: false,
      personalKeychain: true,
      managedAvailable: true,
      mode: 'managed',
    })

    mocks.isConvenienceEnabled.mockResolvedValueOnce(false)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.dbQueue.push([], [], [])
    await expect(mod.getVaultSecurityStatus()).resolves.toEqual({
      enabled: false,
      managed: false,
      legacy: false,
      needsMint: false,
      personalKeychain: true,
      managedAvailable: false,
      mode: 'personal',
    })

    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.dbQueue.push([], [], [])
    await expect(mod.getVaultSecurityStatus()).resolves.toMatchObject({
      enabled: true,
      managed: false,
      needsMint: true,
      mode: 'personal',
    })
  })

  it('returns empty status when seal setup or queries fail', async () => {
    mocks.ensureSealTables.mockRejectedValueOnce(new Error('seal failed'))
    await expect(mod.getVaultSecurityStatus()).resolves.toMatchObject({
      enabled: false,
      mode: 'none',
    })

    mocks.select.mockImplementationOnce(() => {
      throw new Error('db failed')
    })
    await expect(mod.getVaultSecurityStatus()).resolves.toMatchObject({
      enabled: false,
      mode: 'none',
    })
  })
})

describe('ensureManagedConvenience', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      mod.ensureManagedConvenience({ data: { rawUserMekBase64: '' } }),
    ).rejects.toThrow('Unauthorized')
  })

  it('skips when convenience is disabled and ignores seal-key errors', async () => {
    mocks.isConvenienceEnabled.mockResolvedValueOnce(false)
    mocks.getOrCreateUserSealKey.mockRejectedValueOnce(new Error('seal key'))
    await expect(
      mod.ensureManagedConvenience({ data: { rawUserMekBase64: 'ignored' } }),
    ).resolves.toEqual({ success: true, skipped: true })
    expect(mocks.ensureSealTables).toHaveBeenCalled()
  })

  it('returns existed when a managed key already exists', async () => {
    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.dbQueue.push([{ keychainId: 'kc-1' }])
    await expect(
      mod.ensureManagedConvenience({ data: { rawUserMekBase64: '' } }),
    ).resolves.toEqual({ success: true, existed: true })
    expect(mocks.mintManagedKey).not.toHaveBeenCalled()
  })

  it('validates MEK input and mints/zeros a valid 32-byte key', async () => {
    mocks.isConvenienceEnabled.mockResolvedValue(true)
    for (const rawUserMekBase64 of [undefined, '', '   ', 'not-base64', mekBase64([1, 2, 3])]) {
      mocks.dbQueue.push([])
      await expect(
        mod.ensureManagedConvenience({ data: { rawUserMekBase64 } }),
      ).resolves.toEqual({ success: false })
    }

    const bytes = Array.from({ length: 32 }, (_, index) => index + 1)
    mocks.dbQueue.push([])
    let captured: Buffer | null = null
    ;(mocks.mintManagedKey as any)?.mockImplementationOnce(async (_userId: unknown, mek: Buffer) => {
      captured = mek
    })
    await expect(
      mod.ensureManagedConvenience({ data: { rawUserMekBase64: mekBase64(bytes) } }),
    ).resolves.toEqual({ success: true, managed: true })
    expect(mocks.mintManagedKey).toHaveBeenCalledWith('user-1', expect.any(Buffer))
    expect(captured).not.toBeNull()
    expect(Array.from(captured as unknown as Uint8Array)).toEqual(new Array(32).fill(0))
  })

  it('normalizes non-string MEK input to empty and catches unexpected errors', async () => {
    mocks.isConvenienceEnabled.mockResolvedValueOnce(true)
    mocks.dbQueue.push([])
    await expect(
      mod.ensureManagedConvenience({ data: { rawUserMekBase64: 42 as never } }),
    ).resolves.toEqual({ success: false })

    mocks.ensureSealTables.mockRejectedValueOnce(new Error('seal down'))
    await expect(
      mod.ensureManagedConvenience({ data: { rawUserMekBase64: mekBase64(new Array(32).fill(1)) } }),
    ).resolves.toEqual({ success: false })
  })
})

describe('ensureVaultProvisioned', () => {
  it('returns inactive without a session', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(mod.ensureVaultProvisioned({ data: undefined })).resolves.toEqual({
      active: false,
    })
    expect(mocks.ensureSealTables).not.toHaveBeenCalled()
  })

  it('returns masterpass_required when provisioning declines', async () => {
    mocks.getOrCreateUserSealKey.mockRejectedValueOnce(new Error('seal'))
    mocks.provisionManagedVaultForUser.mockResolvedValueOnce(null)
    await expect(
      mod.ensureVaultProvisioned({ data: { replaceBroken: true } }),
    ).resolves.toEqual({ active: false, reason: 'masterpass_required' })
    expect(mocks.provisionManagedVaultForUser).toHaveBeenCalledWith('user-1', {
      replaceBroken: true,
    })
  })

  it('returns base64 MEK and zeroes the buffer on success', async () => {
    const raw = Buffer.from(new Array(32).fill(7))
    const mek = Buffer.from(raw)
    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({
      mek,
      source: 'managed',
      created: true,
    })
    const result = await mod.ensureVaultProvisioned({})
    expect(result).toEqual({
      active: true,
      rawUserMekBase64: raw.toString('base64'),
      source: 'managed',
      provisioned: true,
    })
    expect(mek.every((byte) => byte === 0)).toBe(true)

    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({
      mek: Buffer.from(raw),
      source: 'legacy',
      created: false,
    })
    await expect(mod.ensureVaultProvisioned({ data: {} })).resolves.toMatchObject({
      active: true,
      source: 'legacy',
      provisioned: false,
    })
  })

  it('returns inactive when provisioning throws', async () => {
    mocks.ensureSealTables.mockRejectedValueOnce(new Error('seal fail'))
    await expect(mod.ensureVaultProvisioned({ data: undefined })).resolves.toEqual({
      active: false,
    })
  })
})

describe('resolveConvenienceMek', () => {
  it('returns inactive without a session or resolved MEK', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(mod.resolveConvenienceMek({ data: undefined })).resolves.toEqual({
      active: false,
    })

    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    await expect(mod.resolveConvenienceMek({ data: {} })).resolves.toEqual({ active: false })
  })

  it('returns base64 MEK and zeroes the buffer', async () => {
    const raw = Buffer.from(new Array(32).fill(3))
    const mek = Buffer.from(raw)
    mocks.resolveManagedMek.mockResolvedValueOnce({ mek, source: 'managed' })
    await expect(mod.resolveConvenienceMek({ data: {} })).resolves.toEqual({
      active: true,
      rawUserMekBase64: raw.toString('base64'),
      expiresAt: null,
      source: 'managed',
    })
    expect(mek.every((byte) => byte === 0)).toBe(true)
  })

  it('returns inactive on unexpected errors', async () => {
    mocks.resolveManagedMek.mockRejectedValueOnce(new Error('resolve fail'))
    await expect(mod.resolveConvenienceMek({ data: {} })).resolves.toEqual({ active: false })
  })
})

describe('enableManagedConvenience', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      mod.enableManagedConvenience({ data: { rawUserMekBase64: '' } }),
    ).rejects.toThrow('Unauthorized')
  })

  it('enables convenience and reuses an existing seal', async () => {
    mocks.dbQueue.push([{ keychainId: 'kc-1' }])
    mocks.getOrCreateUserSealKey.mockRejectedValueOnce(new Error('seal key'))
    await expect(
      mod.enableManagedConvenience({ data: { rawUserMekBase64: '', durationSeconds: 60 } }),
    ).resolves.toEqual({ success: true, expiresAt: null })
    expect(mocks.setConvenienceEnabled).toHaveBeenCalledWith('user-1', true)
    expect(mocks.mintManagedKey).not.toHaveBeenCalled()
  })

  it('requires a valid MEK when no seal exists and mints one', async () => {
    mocks.dbQueue.push([])
    await expect(
      mod.enableManagedConvenience({ data: { rawUserMekBase64: 'bad' } }),
    ).rejects.toThrow('Unlock your vault first')

    const bytes = Array.from({ length: 32 }, (_, index) => index)
    mocks.dbQueue.push([])
    let captured: Buffer | null = null
    ;(mocks.mintManagedKey as any)?.mockImplementationOnce(async (_userId: unknown, mek: Buffer) => {
      captured = mek
    })
    await expect(
      mod.enableManagedConvenience({ data: { rawUserMekBase64: mekBase64(bytes) } }),
    ).resolves.toEqual({ success: true, expiresAt: null })
    expect(captured).not.toBeNull()
    expect(Array.from(captured as unknown as Uint8Array)).toEqual(new Array(32).fill(0))

    mocks.dbQueue.push([])
    const rawMek = mekBase64(bytes)
    const fromSpy = vi.spyOn(Buffer, 'from').mockImplementationOnce(() => {
      throw new Error('decode failed')
    })
    await expect(
      mod.enableManagedConvenience({ data: { rawUserMekBase64: rawMek } }),
    ).rejects.toThrow('Unlock your vault first')
    fromSpy.mockRestore()
  })

  it('normalizes validator input and propagates seal setup failures', async () => {
    mocks.dbQueue.push([])
    await expect(mod.enableManagedConvenience({ data: undefined })).rejects.toThrow(
      'Unlock your vault first',
    )
    mocks.dbQueue.push([])
    await expect(
      mod.enableManagedConvenience({
        data: { rawUserMekBase64: 42 as never, durationSeconds: '60' as never },
      }),
    ).rejects.toThrow('Unlock your vault first')

    mocks.ensureSealTables.mockRejectedValueOnce(new Error('seal down'))
    await expect(
      mod.enableManagedConvenience({ data: { rawUserMekBase64: '' } }),
    ).rejects.toThrow('seal down')
  })
})

describe('disableManagedConvenience', () => {
  it('requires a session and disables managed keys', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(mod.disableManagedConvenience({ data: {} })).rejects.toThrow('Unauthorized')

    await expect(mod.disableManagedConvenience({ data: undefined })).resolves.toEqual({
      success: true,
    })
    expect(mocks.disableManagedKeys).toHaveBeenCalledWith('user-1')
  })
})
