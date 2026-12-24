import { describe, expect, it } from 'vitest'
import {
  bytesToBase64,
  createMekForPassword,
  decodeDekFragment,
  decryptWithDek,
  deriveMekFromMasterPassword,
  encodeDekFragment,
  encryptWithDek,
  looksEncrypted,
  parseKeyToBytes,
  rewrapDekBase64,
  sealFields,
  TOTP_FIELDS,
  unsealFields,
  unsealFieldsStrict,
  unsealVaultRow,
  unwrapDekBase64,
  unwrapMekWithPasskeySeed,
  VAULT_ENCRYPTED_FIELDS,
  wrapMekWithPasskeySeed,
} from './vault-crypto'

const MEK = new Uint8Array(32).fill(7)

describe('looksEncrypted', () => {
  it('detects encrypted prefixes, base64 ciphertext and rejects plaintext', () => {
    expect(looksEncrypted(null)).toBe(false)
    expect(looksEncrypted(42)).toBe(false)
    expect(looksEncrypted('  ')).toBe(false)
    expect(looksEncrypted('aes-gcm:abc')).toBe(true)
    expect(looksEncrypted('{"iv":"x"}')).toBe(true)
    expect(looksEncrypted('{"ct":"x"}')).toBe(true)
    expect(looksEncrypted('id::secret')).toBe(true)
    expect(looksEncrypted('[DECRYPTION_FAILED]')).toBe(true)
    expect(looksEncrypted('plain text')).toBe(false)
    expect(looksEncrypted('A'.repeat(43))).toBe(false)
    expect(looksEncrypted('A'.repeat(44))).toBe(true)
    expect(looksEncrypted(btoa('hello this is readable text for a public post'))).toBe(false)
    expect(looksEncrypted(btoa('\x00\x01' + 'x'.repeat(40)))).toBe(true)
    expect(looksEncrypted(btoa('x'.repeat(31)))).toBe(false)
    expect(looksEncrypted('A'.repeat(45))).toBe(false)
  })
})

describe('key encoding helpers', () => {
  it('parses hex, base64 and uri-encoded keys', () => {
    const hex = 'ab'.repeat(32)
    expect(parseKeyToBytes(hex)).toEqual(new Uint8Array(32).fill(0xab))
    const b64 = bytesToBase64(MEK)
    expect(parseKeyToBytes(b64)).toEqual(MEK)
    expect(parseKeyToBytes(encodeURIComponent(b64))).toEqual(MEK)
    expect(parseKeyToBytes(encodeURIComponent('ab+/cd=='))).toEqual(
      parseKeyToBytes('ab+/cd=='),
    )
  })

  it('encodes and decodes URL fragments', () => {
    expect(encodeDekFragment('ab+/cd==')).toBe('ab-_cd')
    expect(decodeDekFragment('ab-_cd')).toBe('ab+/cd==')
    expect(decodeDekFragment(' ab-_cd ')).toBe('ab+/cd==')
    expect(decodeDekFragment('%ZZ')).toBe('%ZZ=')
  })
})

describe('sealFields and unsealFields', () => {
  it('round-trips fields with a fresh DEK and handles empty values', async () => {
    const sealed = await sealFields(
      { name: 'Secret', password: '', notes: null, extra: 'ignored' },
      VAULT_ENCRYPTED_FIELDS,
      MEK,
    )
    expect(sealed.encryptedFields.name).toBeTruthy()
    expect(sealed.encryptedFields.password).toBeNull()
    expect(sealed.encryptedFields.notes).toBeNull()
    expect(sealed.encryptedFields.url).toBeUndefined()
    expect(sealed.wrappedDek).toBeTruthy()

    const unsealed = await unsealFields(
      { ...sealed.encryptedFields, dek: sealed.wrappedDek },
      VAULT_ENCRYPTED_FIELDS,
      MEK,
    )
    expect(unsealed.name).toBe('Secret')
    expect(unsealed.password).toBeNull()
  })

  it('reuses an existing wrapped DEK and supports AAD', async () => {
    const first = await sealFields({ name: 'one' }, ['name'], MEK, null, 'data', 'data')
    const second = await sealFields({ name: 'two' }, ['name'], MEK, first.wrappedDek, 'data', 'data')
    expect(second.wrappedDek).toBe(first.wrappedDek)
    expect(await decryptWithDek(second.encryptedFields.name as string, 'invalid', 'data')).toBeNull()
    const unsealed = await unsealFields(
      { ...second.encryptedFields, dek: second.wrappedDek },
      ['name'],
      MEK,
      'data',
      'data',
    )
    expect(unsealed.name).toBe('two')
  })

  it('throws when an existing DEK cannot be unlocked', async () => {
    await expect(
      sealFields({ name: 'x' }, ['name'], MEK, 'aes-gcm:not-valid'),
    ).rejects.toThrow('Could not unlock the existing item key')
    await expect(
      sealFields({ name: 'x' }, ['name'], MEK, 'not-base64!'),
    ).rejects.toThrow('Could not unlock the existing item key')
  })

  it('normalizes quoted, unquoted and malformed legacy wrapped DEKs', async () => {
    const base64Dek = bytesToBase64(new Uint8Array(32).fill(11))
    const mekBase64 = bytesToBase64(MEK)
    for (const variant of [JSON.stringify(base64Dek), `'${base64Dek}'`, base64Dek]) {
      const wrapped = await encryptWithDek(variant, mekBase64)
      const sealed = await sealFields({ name: 'variant' }, ['name'], MEK, wrapped)
      expect(sealed.wrappedDek).toBe(wrapped)
      const unsealed = await unsealFields(
        { ...sealed.encryptedFields, dek: sealed.wrappedDek },
        ['name'],
        MEK,
      )
      expect(unsealed.name).toBe('variant')
    }
    for (const variant of ['   ', bytesToBase64(new Uint8Array(16))]) {
      const wrapped = await encryptWithDek(variant, mekBase64)
      await expect(
        sealFields({ name: 'bad' }, ['name'], MEK, wrapped),
      ).rejects.toThrow('Could not unlock the existing item key')
    }
  })

  it('falls back to legacy plaintext and unwraps base64-wrapped DEKs', async () => {
    const unsealed = await unsealFields(
      { name: 'plain', url: ' ', dek: 'bad-dek' },
      ['name', 'url'],
      MEK,
    )
    expect(unsealed).toEqual({ name: 'plain', url: null })
  })

  it('decrypts legacy MEK-wrapped values and JSON string legacy values', async () => {
    const ciphertext = await legacyEncrypt('legacy', MEK)
    const unsealed = await unsealFields({ name: ciphertext }, ['name'], MEK)
    expect(unsealed.name).toBe('legacy')
    const quoted = await legacyEncrypt(JSON.stringify('quoted legacy'), MEK)
    const decoded = await unsealFields({ name: quoted }, ['name'], MEK)
    expect(decoded.name).toBe('quoted legacy')
    const malformed = await legacyEncrypt('"bad"json"', MEK)
    expect((await unsealFields({ name: malformed }, ['name'], MEK)).name).toBe('"bad"json"')
  })

  it('unseals full vault rows through unsealVaultRow', async () => {
    const sealed = await sealFields(
      { name: 'Row', password: 'pw', notes: null },
      VAULT_ENCRYPTED_FIELDS,
      MEK,
    )
    const unsealed = await unsealVaultRow(
      { ...sealed.encryptedFields, dek: sealed.wrappedDek },
      MEK,
    )
    expect(unsealed.name).toBe('Row')
    expect(unsealed.password).toBe('pw')
    expect(unsealed.notes).toBeNull()
  })

  it('strict unseal rejects invalid DEKs and undecryptable values', async () => {
    await expect(
      unsealFieldsStrict({ name: 'x', dek: 'aes-gcm:invalid' }, ['name'], MEK),
    ).rejects.toThrow('Could not unlock the existing item key')
    await expect(
      unsealFieldsStrict({ name: 'not-encrypted' }, ['name'], MEK),
    ).rejects.toThrow('Could not decrypt the item before moving it')
    await expect(
      unsealFieldsStrict({ name: '', dek: null }, ['name'], MEK),
    ).resolves.toEqual({ name: null })
  })

  it('strict unseal decrypts both DEK-wrapped and legacy values', async () => {
    const withDek = await sealFields({ name: 'with-dek' }, ['name'], MEK)
    expect(
      await unsealFieldsStrict(
        { name: withDek.encryptedFields.name, dek: withDek.wrappedDek },
        ['name'],
        MEK,
      ),
    ).toEqual({ name: 'with-dek' })
    const legacyValue = await legacyEncrypt('legacy', MEK)
    expect(await unsealFieldsStrict({ name: legacyValue }, ['name'], MEK)).toEqual({
      name: 'legacy',
    })
  })

  it('strict unseal falls back to base key when DEK is wrong and unwraps quoted JSON', async () => {
    const legacyValue = await legacyEncrypt('"quoted"', MEK)
    const wrongDek = await sealFields({ name: 'other' }, ['name'], MEK)
    expect(
      await unsealFieldsStrict(
        { name: legacyValue, dek: wrongDek.wrappedDek },
        ['name'],
        MEK,
      ),
    ).toEqual({ name: 'quoted' })
  })
})

describe('DEK and fragment wrappers', () => {
  it('supports encrypt/decrypt with DEK and rewrap', async () => {
    const dek = bytesToBase64(new Uint8Array(32).fill(9))
    const encrypted = await encryptWithDek('hello', dek)
    expect(await decryptWithDek(encrypted, dek)).toBe('hello')
    expect(await decryptWithDek(encrypted, dek, 'other-aad')).toBeNull()
    expect(await decryptWithDek('', dek)).toBeNull()
    for (let index = 1; index <= 34; index += 1) {
      const cachedDek = bytesToBase64(new Uint8Array(32).fill(index))
      expect(await decryptWithDek('', cachedDek)).toBeNull()
    }

    const wrapped = await sealFields({ name: 'x' }, ['name'], MEK, null, 'from-aad', 'from-aad')
    const unwrapped = await unwrapDekBase64({ dek: wrapped.wrappedDek }, MEK, 'from-aad')
    expect(unwrapped).toBeTruthy()
    expect(await unwrapDekBase64({}, MEK)).toBeNull()
    expect(await unwrapDekBase64({ dek: 'invalid' }, MEK)).toBeNull()

    const nextMek = new Uint8Array(32).fill(3)
    const rewrapped = await rewrapDekBase64({
      wrappedDek: wrapped.wrappedDek,
      fromKey: MEK,
      toKey: nextMek,
      fromAad: 'from-aad',
      toAad: 'to-aad',
    })
    expect(await unwrapDekBase64({ dek: rewrapped }, nextMek, 'to-aad')).toBe(unwrapped)
    await expect(
      rewrapDekBase64({ wrappedDek: 'bad', fromKey: MEK, toKey: nextMek }),
    ).rejects.toThrow('Could not unlock the existing item key')
  })
})

describe('master password and passkey wrapping', () => {
  it('wraps and unwraps MEK with a passkey seed', async () => {
    const seed = crypto.getRandomValues(new Uint8Array(32))
    const wrapped = await wrapMekWithPasskeySeed(seed, MEK)
    expect(await unwrapMekWithPasskeySeed(seed, wrapped)).toEqual(MEK)
    expect(await unwrapMekWithPasskeySeed(seed.buffer, wrapped)).toEqual(MEK)
    expect(await unwrapMekWithPasskeySeed(new Uint8Array(32), wrapped)).toBeNull()
    expect(await unwrapMekWithPasskeySeed(seed, 'short')).toBeNull()
    expect(
      await unwrapMekWithPasskeySeed(seed, bytesToBase64(new Uint8Array(12))),
    ).toBeNull()
  })

  it('derives the MEK from a PBKDF2 password wrap', async () => {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const password = 'correct horse battery staple'
    const material = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    )
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
      material,
      256,
    )
    const kek = await crypto.subtle.importKey(
      'raw',
      bits,
      { name: 'AES-GCM' },
      false,
      ['encrypt'],
    )
    const iv = crypto.getRandomValues(new Uint8Array(16))
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, MEK),
    )
    const combined = new Uint8Array(16 + ciphertext.length)
    combined.set(iv, 0)
    combined.set(ciphertext, 16)
    const wrappedKey = bytesToBase64(combined)
    expect(
      await deriveMekFromMasterPassword({
        password,
        salt: bytesToBase64(salt),
        wrappedKey,
      }),
    ).toEqual(MEK)
    expect(
      await deriveMekFromMasterPassword({
        password: 'wrong',
        salt: bytesToBase64(salt),
        wrappedKey,
      }),
    ).toBeNull()
    expect(
      await deriveMekFromMasterPassword({ password: '', salt: 'x', wrappedKey }),
    ).toBeNull()
    expect(
      await deriveMekFromMasterPassword({
        password,
        salt: 'not-hex',
        wrappedKey: 'AAAA',
      }),
    ).toBeNull()
  })

  it('handles hex, text and invalid salts in password derivation', async () => {
    expect(
      await deriveMekFromMasterPassword({
        password: 'password',
        salt: 'ab'.repeat(16),
        wrappedKey: 'AAAA',
      }),
    ).toBeNull()
    expect(
      await deriveMekFromMasterPassword({
        password: 'password',
        salt: '   ',
        wrappedKey: 'AAAA',
      }),
    ).toBeNull()
    expect(
      await deriveMekFromMasterPassword({
        password: 'password',
        salt: '%ZZ',
        wrappedKey: 'AAAA',
      }),
    ).toBeNull()
  })

  it('detects Argon params across string and object formats', async () => {
    for (const params of [
      'Argon2id',
      'PBKDF2',
      { algo: 'Argon2id' },
      { algo: 'PBKDF2' },
      {},
      null,
      42,
    ]) {
      expect(
        await deriveMekFromMasterPassword({
          password: 'password',
          salt: 'not-hex',
          wrappedKey: 'AAAA',
          params,
        }),
      ).toBeNull()
    }
    expect(
      await deriveMekFromMasterPassword({
        password: 'password',
        salt: 'not-hex',
        wrappedKey: 'AAAA',
        isArgon: true,
      }),
    ).toBeNull()
  })

  it('creates a password-wrapped MEK', async () => {
    const created = await createMekForPassword('password')
    expect(created.mekBytes).toHaveLength(32)
    expect(created.wrappedKey).toBeTruthy()
    expect(created.salt).toBeTruthy()
    expect(JSON.parse(created.params).algo).toBe('Argon2id')
  }, 30_000)
})

describe('TOTP fields and strict empty fields', () => {
  it('seals and unseals TOTP rows', async () => {
    const sealed = await sealFields(
      { issuer: 'Kylrix', accountName: 'user', secretKey: 'ABC', url: undefined },
      TOTP_FIELDS,
      MEK,
    )
    expect(sealed.encryptedFields.url).toBeUndefined()
    expect(await unsealFieldsStrict({ ...sealed.encryptedFields, dek: sealed.wrappedDek }, TOTP_FIELDS, MEK)).toEqual({
      issuer: 'Kylrix',
      accountName: 'user',
      secretKey: 'ABC',
      url: null,
    })
  })

  it('returns empty results for empty strict rows', async () => {
    expect(await unsealFieldsStrict({}, [], MEK)).toEqual({})
  })
})

async function legacyEncrypt(plaintext: string, keyBytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
  ])
  const iv = crypto.getRandomValues(new Uint8Array(16))
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)),
  )
  const combined = new Uint8Array(16 + encrypted.length)
  combined.set(iv, 0)
  combined.set(encrypted, 16)
  return bytesToBase64(combined)
}
