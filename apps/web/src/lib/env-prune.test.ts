import { describe, expect, it } from 'vitest'
import {
  collectEnvPairs,
  filterEnvNotes,
  normalizeEnvSampleKeys,
  parseEnvSampleKeys,
  pruneEnvPairs,
} from './env-prune'

describe('parseEnvSampleKeys', () => {
  it('parses dotenv, bare key lists, export lines and comments', () => {
    expect(parseEnvSampleKeys('')).toEqual([])
    expect(parseEnvSampleKeys('# comment\nFOO=1\nexport BAR=2\n# BAZ\nQUX\nSECRETS_ID=1\n')).toEqual([
      'FOO',
      'BAR',
      'QUX',
    ])
    expect(parseEnvSampleKeys('FOO=1\nFOO=2')).toEqual(['FOO'])
  })

  it('parses JSON arrays and objects', () => {
    expect(
      parseEnvSampleKeys(
        JSON.stringify([
          'FOO=1',
          { label: 'BAR' },
          { key: 'BAZ' },
          { name: 'QUX' },
          'SECRETS_ID',
          null,
          {},
        ]),
      ),
    ).toEqual(['FOO', 'BAR', 'BAZ', 'QUX'])
    expect(
      parseEnvSampleKeys(JSON.stringify({ FOO: '1', BAR: '2', '#skip': 'x' })),
    ).toEqual(['FOO', 'BAR'])
  })

  it('falls back to text parsing for malformed JSON or non-object JSON', () => {
    expect(parseEnvSampleKeys('{"FOO":')).toEqual([])
    expect(parseEnvSampleKeys('"not-an-object"')).toEqual([])
  })
})

describe('normalizeEnvSampleKeys', () => {
  it('handles strings and arrays', () => {
    expect(normalizeEnvSampleKeys('FOO=1\n# BAR\nBAR')).toEqual(['FOO', 'BAR'])
    expect(normalizeEnvSampleKeys(null)).toEqual([])
    expect(normalizeEnvSampleKeys({})).toEqual([])
    expect(
      normalizeEnvSampleKeys(['FOO=1', 'SECRETS_ID', '#comment', 'FOO', '', null, ' BAR ']),
    ).toEqual(['FOO', 'BAR'])
  })
})

describe('collectEnvPairs', () => {
  it('uses password as a fallback when no other source exists', () => {
    const result = collectEnvPairs({ password: 'secret-value', name: 'my env' }, 'Ignored')
    expect(result.pairs).toEqual([{ label: 'IGNORED', value: 'secret-value' }])
    expect(result.sources).toEqual({ customFields: false, notes: false, password: true })
  })

  it('uses a sanitized fallback title and default SECRET', () => {
    expect(collectEnvPairs({ password: 'x' }).pairs[0]?.label).toBe('SECRET')
    expect(collectEnvPairs({ password: 'x' }, '---').pairs[0]?.label).toBe('SECRET')
    expect(collectEnvPairs({ password: 'x' }, 'my app!').pairs[0]?.label).toBe('MY_APP')
  })

  it('collects custom field JSON arrays and skips invalid rows and duplicates', () => {
    const customFields = JSON.stringify([
      { id: 'a', label: 'FOO', value: '1' },
      { key: 'BAR', value: '2' },
      { name: 'BAZ', value: 3 },
      null,
      { label: 'FOO', value: 'dup' },
      { label: 'SECRETS_ID', value: 'skip' },
      { label: 'NOVAL' },
      {},
    ])
    const result = collectEnvPairs({ customFields })
    expect(result.pairs).toEqual([
      { id: 'a', label: 'FOO', value: '1' },
      { id: 'cf-1', label: 'BAR', value: '2' },
      { id: 'cf-2', label: 'BAZ', value: '3' },
      { id: 'cf-6', label: 'NOVAL', value: '' },
    ])
    expect(result.sources).toEqual({ customFields: true, notes: false, password: false })
  })

  it('collects custom field JSON objects', () => {
    const result = collectEnvPairs({
      customFields: JSON.stringify({ FOO: 'one', BAR: 2, EMPTY: null }),
    })
    expect(result.pairs).toEqual([
      { id: 'cf-0', label: 'FOO', value: 'one' },
      { id: 'cf-1', label: 'BAR', value: '2' },
      { id: 'cf-2', label: 'EMPTY', value: '' },
    ])
  })

  it('collects dotenv custom fields and notes, preserving first value', () => {
    const result = collectEnvPairs({
      customFields:
        '# c\nFOO="quoted value"\nexport BAR=\'raw\'\nINVALID LINE\n=no\nBAD KEY=1\nSECRETS_ID=skip\nFOO=duplicate\n',
      notes: 'FOO=from-notes\nBAZ=3',
      password: 'ignored',
    })
    expect(result.pairs).toEqual([
      { label: 'FOO', value: 'quoted value' },
      { label: 'BAR', value: 'raw' },
      { label: 'BAZ', value: '3' },
    ])
    expect(result.sources).toEqual({ customFields: true, notes: true, password: false })
  })

  it('treats invalid JSON custom fields as dotenv text and ignores comment-only notes', () => {
    const result = collectEnvPairs({ customFields: '{bad', notes: '# only comments' })
    expect(result.pairs).toEqual([])
    expect(result.sources).toEqual({ customFields: true, notes: false, password: false })
  })
})

describe('pruneEnvPairs', () => {
  it('keeps allowed keys and SECRETS_ID, reporting removed labels', () => {
    const pairs = [
      { label: 'KEEP', value: '1' },
      { label: 'DROP', value: '2' },
      { label: 'SECRETS_ID', value: 'id' },
    ]
    expect(pruneEnvPairs(pairs, [' KEEP ', ''])).toEqual({
      kept: [pairs[0], pairs[2]],
      removed: ['DROP'],
    })
  })
})

describe('filterEnvNotes', () => {
  it('keeps comments, flags, allowed keys and trims trailing blank lines', () => {
    const raw = [
      '# comment',
      '',
      'KEEP=1',
      'export ALSO=2',
      'DROP=3',
      'FLAG_ONLY',
      'SECRETS_ID=abc',
      '',
      '',
    ].join('\n')
    expect(filterEnvNotes(raw, ['KEEP', '  ', '', 'ALSO'])).toBe(
      ['# comment', '', 'KEEP=1', 'export ALSO=2', 'FLAG_ONLY', 'SECRETS_ID=abc'].join('\n'),
    )
  })
})
