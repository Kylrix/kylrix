import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getVaultSecrets: vi.fn(),
  createVaultSecret: vi.fn(),
  updateVaultSecret: vi.fn(),
  sealFields: vi.fn(),
  unsealFields: vi.fn(),
}))

vi.mock('../server/vault', () => ({
  getVaultSecrets: mocks.getVaultSecrets,
  createVaultSecret: mocks.createVaultSecret,
  updateVaultSecret: mocks.updateVaultSecret,
}))
vi.mock('./vault-crypto', () => ({
  sealFields: mocks.sealFields,
  unsealFields: mocks.unsealFields,
}))

import { loadMfaRecoveryCodes, persistMfaRecoveryCodes } from './mfa-recovery'

const mek = new Uint8Array(32)
const sealed = {
  encryptedFields: { username: 'enc-user', password: 'enc-pass', notes: 'enc-notes' },
  wrappedDek: 'wrapped-dek',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getVaultSecrets.mockResolvedValue([])
  mocks.sealFields.mockResolvedValue(sealed)
  mocks.unsealFields.mockResolvedValue({ notes: 'AAAA BBBB' })
})

describe('persistMfaRecoveryCodes', () => {
  it('creates a new encrypted recovery vault item', async () => {
    await persistMfaRecoveryCodes(['AAAA', 'BBBB'], mek)
    expect(mocks.sealFields).toHaveBeenCalledWith(
      {
        username: 'Recovery codes',
        password: 'AAAA BBBB',
        notes: 'AAAA\nBBBB',
      },
      ['username', 'password', 'notes'],
      mek,
      undefined,
    )
    expect(mocks.createVaultSecret).toHaveBeenCalledWith({
      data: {
        title: 'Kylrix recovery codes',
        type: 'note',
        metadata: {
          itemType: 'note',
          system: 'mfa-recovery',
          tags: ['system:mfa-recovery', 'system:mfa'],
          dek: 'wrapped-dek',
        },
        fields: sealed.encryptedFields,
      },
    })
    expect(mocks.updateVaultSecret).not.toHaveBeenCalled()
  })

  it('updates an existing recovery item and preserves metadata', async () => {
    mocks.getVaultSecrets.mockResolvedValue([
      {
        id: 'rec-1',
        name: 'Other',
        metadata: JSON.stringify({ tags: ['system:mfa-recovery'], custom: true }),
        dek: 'existing-dek',
      },
    ])
    await persistMfaRecoveryCodes(['CCCC'], mek)
    expect(mocks.sealFields).toHaveBeenCalledWith(expect.any(Object), expect.any(Array), mek, 'existing-dek')
    expect(mocks.updateVaultSecret).toHaveBeenCalledWith({
      data: {
        id: 'rec-1',
        title: 'Kylrix recovery codes',
        type: 'note',
        metadata: {
          tags: ['system:mfa-recovery', 'system:mfa'],
          custom: true,
          itemType: 'note',
          system: 'mfa-recovery',
          dek: 'wrapped-dek',
        },
        fields: sealed.encryptedFields,
      },
    })
    expect(mocks.createVaultSecret).not.toHaveBeenCalled()
  })

  it('matches recovery rows by title or metadata and skips empty codes', async () => {
    mocks.getVaultSecrets.mockResolvedValue([
      { id: 'by-title', name: 'Kylrix recovery codes', metadata: null },
    ])
    await persistMfaRecoveryCodes(['X'], mek)
    expect(mocks.updateVaultSecret).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ id: 'by-title' }) }),
    )

    mocks.updateVaultSecret.mockClear()
    mocks.getVaultSecrets.mockResolvedValue([
      { id: 'by-system', name: 'x', metadata: JSON.stringify({ system: 'mfa-recovery' }) },
    ])
    await persistMfaRecoveryCodes(['X'], mek)
    expect(mocks.updateVaultSecret).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ id: 'by-system' }) }),
    )

    mocks.updateVaultSecret.mockClear()
    mocks.sealFields.mockClear()
    mocks.getVaultSecrets.mockClear()
    await persistMfaRecoveryCodes([], mek)
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    expect(mocks.sealFields).not.toHaveBeenCalled()
  })
})

describe('loadMfaRecoveryCodes', () => {
  it('returns null without a recovery row', async () => {
    expect(await loadMfaRecoveryCodes(mek)).toBeNull()
    mocks.getVaultSecrets.mockResolvedValue([{ id: 'other', name: 'Other', metadata: '[]' }])
    expect(await loadMfaRecoveryCodes(mek)).toBeNull()
    mocks.getVaultSecrets.mockResolvedValue([{ id: 'other', name: 'Other', metadata: 'null' }])
    expect(await loadMfaRecoveryCodes(mek)).toBeNull()
  })

  it('unseals notes first and falls back to password', async () => {
    mocks.getVaultSecrets.mockResolvedValue([
      { id: 'rec-1', name: 'Kylrix recovery codes', metadata: '{bad-json' },
    ])
    expect(await loadMfaRecoveryCodes(mek)).toEqual(['AAAA', 'BBBB'])
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rec-1' }),
      ['username', 'password', 'notes'],
      mek,
    )

    mocks.unsealFields.mockResolvedValueOnce({ notes: '', password: ' CC-DD ' })
    expect(await loadMfaRecoveryCodes(mek)).toEqual(['CC-DD'])

    mocks.unsealFields.mockResolvedValueOnce({ notes: '', password: '' })
    expect(await loadMfaRecoveryCodes(mek)).toBeNull()
  })
})
