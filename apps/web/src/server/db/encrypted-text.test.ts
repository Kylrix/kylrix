import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  encryptAtRestValue: vi.fn((value: string) => `enc:${value}`),
  decryptAtRestValue: vi.fn((value: string) => `dec:${value}`),
}))

vi.mock('../at-rest', () => ({
  encryptAtRestValue: mocks.encryptAtRestValue,
  decryptAtRestValue: mocks.decryptAtRestValue,
}))

import { sqliteTable } from 'drizzle-orm/sqlite-core'
import { encryptedText } from './encrypted-text'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('encryptedText', () => {
  it('declares text storage and encrypts/decrypts through at-rest helpers', () => {
    const table = sqliteTable('test', { value: encryptedText('value') })
    const column = table.value as unknown as {
      getSQLType: () => string
      mapToDriverValue: (value: string) => string
      mapFromDriverValue: (value: string) => string
    }
    expect(column.getSQLType()).toBe('text')
    expect(column.mapToDriverValue('secret')).toBe('enc:secret')
    expect(column.mapFromDriverValue('cipher')).toBe('dec:cipher')
    expect(mocks.encryptAtRestValue).toHaveBeenCalledWith('secret')
    expect(mocks.decryptAtRestValue).toHaveBeenCalledWith('cipher')
  })
})
