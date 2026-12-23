import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  argon2idAsync: vi.fn(),
}))

vi.mock('@noble/hashes/argon2.js', () => ({
  argon2idAsync: mocks.argon2idAsync,
}))

import { bytesToBase64, deriveMekFromMasterPassword, encryptWithDek } from './vault-crypto'

const MEK = new Uint8Array(32).fill(7)
const ARGON_SALT = bytesToBase64(new Uint8Array(32).fill(2))

beforeEach(() => {
  mocks.argon2idAsync.mockReset()
})

describe('deriveMekFromMasterPassword Argon2 path', () => {
  it('derives the MEK from a legacy base64 payload using Argon2', async () => {
    const derived = new Uint8Array(32).fill(5)
    mocks.argon2idAsync.mockResolvedValue(derived)
    const wrappedKey = await encryptWithDek(bytesToBase64(MEK), bytesToBase64(derived))
    await expect(
      deriveMekFromMasterPassword({
        password: 'pw',
        salt: ARGON_SALT,
        wrappedKey,
      }),
    ).resolves.toEqual(MEK)
    expect(mocks.argon2idAsync).toHaveBeenCalledWith('pw', expect.any(Uint8Array), {
      t: 3,
      m: 65_536,
      p: 4,
      dkLen: 32,
    })
  })

  it('rejects decoded keys with the wrong length and falls back to PBKDF2', async () => {
    const derived = new Uint8Array(32).fill(5)
    mocks.argon2idAsync.mockResolvedValue(derived)
    const wrappedKey = await encryptWithDek(
      bytesToBase64(new Uint8Array(16)),
      bytesToBase64(derived),
    )
    const deriveBits = vi
      .spyOn(crypto.subtle, 'deriveBits')
      .mockRejectedValue(new Error('pbkdf2 disabled'))
    try {
      await expect(
        deriveMekFromMasterPassword({
          password: 'pw',
          salt: ARGON_SALT,
          wrappedKey,
        }),
      ).resolves.toBeNull()
    } finally {
      deriveBits.mockRestore()
    }
  })

  it('rejects undecodable payloads and failed Argon derivations', async () => {
    const derived = new Uint8Array(32).fill(5)
    const undecodable = await encryptWithDek('not-base64!', bytesToBase64(derived))
    mocks.argon2idAsync.mockResolvedValueOnce(derived)
    const deriveBits = vi
      .spyOn(crypto.subtle, 'deriveBits')
      .mockRejectedValue(new Error('pbkdf2 disabled'))
    try {
      await expect(
        deriveMekFromMasterPassword({
          password: 'pw',
          salt: ARGON_SALT,
          wrappedKey: undecodable,
        }),
      ).resolves.toBeNull()
      mocks.argon2idAsync.mockRejectedValueOnce(new Error('argon failed'))
      await expect(
        deriveMekFromMasterPassword({
          password: 'pw',
          salt: ARGON_SALT,
          wrappedKey: bytesToBase64(new Uint8Array(20)),
        }),
      ).resolves.toBeNull()
    } finally {
      deriveBits.mockRestore()
    }
  })
})
