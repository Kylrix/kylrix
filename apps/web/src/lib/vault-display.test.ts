import { describe, expect, it } from 'vitest'
import {
  customFieldPairs,
  normalizeCustomFields,
  vaultTypeLabel,
} from './vault-display'

describe('vaultTypeLabel', () => {
  it('returns labels for known types and formats unknown types', () => {
    expect(vaultTypeLabel({ itemType: 'login' })).toBe('Login')
    expect(vaultTypeLabel({ type: 'api_key' })).toBe('API key')
    expect(vaultTypeLabel({ type: 'env' })).toBe('Environment bundle')
    expect(vaultTypeLabel({ itemType: 'custom-type' })).toBe('custom type')
    expect(vaultTypeLabel({})).toBe('Item')
  })
})

describe('normalizeCustomFields', () => {
  it('handles nullish, empty and primitive input', () => {
    expect(normalizeCustomFields(null)).toEqual([])
    expect(normalizeCustomFields(undefined)).toEqual([])
    expect(normalizeCustomFields('   ')).toEqual([])
    expect(normalizeCustomFields(123)).toEqual([])
    expect(normalizeCustomFields({})).toEqual([])
    expect(normalizeCustomFields('42')).toEqual([])
  })

  it('normalizes JSON arrays and objects', () => {
    expect(
      normalizeCustomFields([
        { id: 'a', label: 'Label', value: 'Value' },
        { key: 'KeyOnly', value: 3 },
        null,
        { label: '', value: '' },
      ]),
    ).toEqual([
      { id: 'a', label: 'Label', value: 'Value' },
      { id: 'cf-1', label: 'KeyOnly', value: '3' },
      { id: 'cf-2', label: '', value: '' },
    ].filter((field) => field.label.trim() || field.value.trim()))
    expect(normalizeCustomFields({ first: 'one', second: 2, empty: null })).toEqual([
      { id: 'cf-0', label: 'first', value: 'one' },
      { id: 'cf-1', label: 'second', value: '2' },
      { id: 'cf-2', label: 'empty', value: '' },
    ])
  })

  it('parses JSON strings and falls back to env parsing', () => {
    expect(normalizeCustomFields('[{"label":"A","value":"B"}]')).toEqual([
      { id: 'cf-0', label: 'A', value: 'B' },
    ])
    expect(normalizeCustomFields('{"A":"B"}')).toEqual([{ id: 'cf-0', label: 'A', value: 'B' }])
  })

  it('parses env text lines with export, quotes, comments, duplicates and filters', () => {
    const raw = [
      '# comment',
      '',
      'export FOO=bar',
      'QUOTED="hello world"',
      "SINGLE='quoted'",
      'FOO=duplicate',
      'SECRETS_ID=skip',
      'NO_EQUALS',
      '=empty',
      'BAD KEY=value',
      'EMPTY=',
    ].join('\n')
    expect(normalizeCustomFields(raw)).toEqual([
      { id: 'env-0', label: 'FOO', value: 'bar' },
      { id: 'env-1', label: 'QUOTED', value: 'hello world' },
      { id: 'env-2', label: 'SINGLE', value: 'quoted' },
      { id: 'env-3', label: 'EMPTY', value: '' },
    ])
  })

  it('returns a raw fallback for non-env free text and nothing for comments only', () => {
    expect(normalizeCustomFields('just some free text\nsecond line')).toEqual([
      { id: 'raw-0', label: 'Custom fields', value: 'just some free text\nsecond line' },
    ])
    expect(normalizeCustomFields('# only a comment\n\n')).toEqual([])
  })
})

describe('customFieldPairs', () => {
  it('maps normalized fields with fallback labels', () => {
    expect(customFieldPairs(null)).toEqual([])
    expect(customFieldPairs('[{"label":"","value":"x"}]')).toEqual([{ label: 'Field', value: 'x' }])
    expect(customFieldPairs('A=1\nB=2')).toEqual([
      { label: 'A', value: '1' },
      { label: 'B', value: '2' },
    ])
  })
})
