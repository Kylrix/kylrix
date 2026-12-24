import { describe, expect, it } from 'vitest'
import { getTableConfig  } from 'drizzle-orm/sqlite-core'
import type {SQLiteTable} from 'drizzle-orm/sqlite-core';
import * as schema from './schema'

const isTable = (value: unknown): value is SQLiteTable =>
  Boolean(value && typeof value === 'object' && Symbol.for('drizzle:IsDrizzleTable') in value)

describe('database schema', () => {
  it('exports all canonical tables with valid configs and references', () => {
    const tables = Object.entries(schema).filter(([, value]) => isTable(value))
    const names = tables.map(([key]) => key)
    expect(names).toContain('user')
    expect(names).toContain('ideas')
    expect(names.length).toBeGreaterThan(20)

    for (const [, table] of tables) {
      const config = getTableConfig(table)
      expect(config.name).toBeTruthy()
      for (const foreignKey of config.foreignKeys) {
        expect(foreignKey.reference()).toBeTruthy()
      }
    }
  })

  it('maps flexible timestamps from and to driver values', () => {
    const column = schema.apiKeys.createdAt as unknown as {
      mapToDriverValue: (value: Date) => number
      mapFromDriverValue: (value: string | number) => Date
    }
    expect(column.mapToDriverValue(new Date('2026-01-02T03:04:05.000Z'))).toBe(1767323045)
    expect(column.mapFromDriverValue('1767323045').toISOString()).toBe('2026-01-02T03:04:05.000Z')
    expect(column.mapFromDriverValue('1767323045.5').toISOString()).toBe('2026-01-02T03:04:05.500Z')
    expect(column.mapFromDriverValue('2026-01-02T03:04:05.000Z').toISOString()).toBe('2026-01-02T03:04:05.000Z')
    expect(column.mapFromDriverValue(1767323045).toISOString()).toBe('2026-01-02T03:04:05.000Z')
  })
})
