import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(),
  recordAuditEvent: vi.fn(),
  extractResourceId: vi.fn(),
  getAgentToolDescriptor: vi.fn(),
  listAgentToolDescriptors: vi.fn(),
  executeAgentToolAsUser: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('./audit', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
  extractResourceId: mocks.extractResourceId,
}))
vi.mock('./mcp', () => ({
  getAgentToolDescriptor: mocks.getAgentToolDescriptor,
  listAgentToolDescriptors: mocks.listAgentToolDescriptors,
  executeAgentToolAsUser: mocks.executeAgentToolAsUser,
}))

import {
  compactToolCatalog,
  describeToolResult,
  previewToolResult,
  runAgentToolCall,
  sanitizeAgentToolArguments,
  searchAgentTools,
} from './agent-tools'

const descriptor = (overrides: Record<string, unknown> = {}) => ({
  name: 'list_ideas',
  description: 'List ideas with many   spaces\nand lines',
  resource: 'ideas',
  field: 'title',
  inputSchema: {
    properties: { workspaceId: { type: 'string' }, other: { type: 'string' } },
    required: ['workspaceId', 1, 'other'],
  },
  ...overrides,
})

let idCounter = 0
beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  idCounter = 0
  mocks.ulid.mockImplementation(() => `id-${++idCounter}`)
  mocks.recordAuditEvent.mockResolvedValue(undefined)
  mocks.extractResourceId.mockReturnValue(null)
  mocks.listAgentToolDescriptors.mockReturnValue([])
  mocks.getAgentToolDescriptor.mockReturnValue(null)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('sanitizeAgentToolArguments', () => {
  it('redacts sensitive keys, truncates nested structures, and preserves primitives', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const result = sanitizeAgentToolArguments({
      cyclic,
      deep: { a: { b: { c: { d: { e: 1 } } } } },
      password: 'p',
      value: 'v',
      a: null,
      b: undefined,
      short: 'ok',
      long: 'x'.repeat(241),
      num: 4,
      bool: false,
      big: 10n,
      fn: () => 1,
      arr: Array.from({ length: 25 }, (_, index) => index),
      obj: Object.fromEntries(
        Array.from({ length: 35 }, (_, index) => [`k${index}`, index]),
      ),
    }) as any

    expect(result.password).toBe('[redacted]')
    expect(result.value).toBe('[redacted]')
    expect(result.a).toBeNull()
    expect(result.b).toBeUndefined()
    expect(result.short).toBe('ok')
    expect(result.long).toBe(`${'x'.repeat(240)}…`)
    expect(result.num).toBe(4)
    expect(result.bool).toBe(false)
    expect(result.big).toBe('10')
    expect(result.fn).toContain('=> 1')
    expect(result.arr).toHaveLength(20)
    expect(result.arr[19]).toBe(19)
    expect(Object.keys(result.obj)).toHaveLength(30)
    expect(result.obj.k29).toBe(29)
    expect(result.deep).toEqual({ a: { b: { c: { d: '[…]' } } } })
    expect(result.cyclic.self.self.self.self).toBe('[…]')
    expect(sanitizeAgentToolArguments({ date: new Date(0) })).toEqual({ date: {} })
    const wide = sanitizeAgentToolArguments(
      Object.fromEntries(Array.from({ length: 35 }, (_, i) => [`k${i}`, i])),
    )
    expect(Object.keys(wide)).toHaveLength(30)
  })
})

describe('previewToolResult', () => {
  it('special-cases public vault resolution and safely previews other values', () => {
    expect(previewToolResult('secret-value', 'resolve_public_vault_secret')).toBe(
      'Resolved the shared vault item.',
    )
    expect(previewToolResult('secret-value', 'other')).toBe('secret-value')
    expect(previewToolResult({ password: 'hidden', text: 'x'.repeat(1300) })).toContain(
      '[redacted]',
    )
    expect(previewToolResult(undefined)).toBe('undefined')
    expect(previewToolResult(123)).toBe('123')
    expect(previewToolResult('x'.repeat(1300))).toMatch(/…$/)
  })
})

describe('compactToolCatalog', () => {
  it('formats required fields and descriptions while respecting the character budget', () => {
    mocks.listAgentToolDescriptors.mockReturnValue([
      descriptor({ name: 'one', inputSchema: { required: ['a', 2, 'b'] } }),
      descriptor({ name: 'two', inputSchema: {} }),
      descriptor({ name: 'three', inputSchema: { required: 'bad' } }),
    ])
    const full = compactToolCatalog()
    const lines = full.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toBe(
      '- one(a, b) [ideas:title]: List ideas with many spaces and lines',
    )
    expect(lines[1]).toContain('- two() [ideas:title]')
    expect(lines[2]).toContain('- three() [ideas:title]')

    expect(compactToolCatalog(10)).toBe('')
    const exact = compactToolCatalog(lines[0]!.length)
    expect(exact).toBe(lines[0])
    expect(compactToolCatalog(lines[0]!.length + 1)).toBe(lines[0])
  })
})

describe('searchAgentTools', () => {
  const tools = [
    descriptor({ name: 'list_ideas', description: 'Ideas listing', resource: 'ideas' }),
    descriptor({ name: 'list_goals', description: 'Goals listing', resource: 'goals' }),
    descriptor({ name: 'idea_create', description: 'Create ideas', resource: 'ideas' }),
    descriptor({ name: 'other', description: 'Something', resource: 'other' }),
  ]

  beforeEach(() => {
    mocks.listAgentToolDescriptors.mockReturnValue(tools)
  })

  it('returns limited descriptors for empty queries', () => {
    expect(searchAgentTools('')).toEqual(tools)
    expect(searchAgentTools('   ', 2)).toEqual(tools.slice(0, 2))
  })

  it('scores exact, name, and term matches and sorts by score then name', () => {
    expect(searchAgentTools('list_ideas').map((tool) => tool.name)).toEqual([
      'list_ideas',
    ])
    expect(searchAgentTools('list').map((tool) => tool.name)).toEqual([
      'list_goals',
      'list_ideas',
    ])
    expect(searchAgentTools('ideas').map((tool) => tool.name)).toEqual([
      'list_ideas',
      'idea_create',
    ])
    expect(searchAgentTools('listing')).toEqual([tools[1], tools[0]])
    expect(searchAgentTools('nothing')).toEqual([])
    expect(searchAgentTools('ideas create')).toEqual([tools[2], tools[0]])
    expect(searchAgentTools('ideas', 1)).toEqual([tools[0]])
  })
})

describe('describeToolResult', () => {
  it('describes failures and success primitives', () => {
    expect(describeToolResult('x', false, null)).toBe(
      "I couldn't run **x**: the tool returned an error.",
    )
    expect(describeToolResult('x', false, null, 'boom')).toBe(
      "I couldn't run **x**: boom",
    )
    expect(describeToolResult('x', true, '  hello  ')).toBe('hello')
    expect(describeToolResult('x', true, '   ')).toBe('Done.')
    expect(describeToolResult('x', true, 'a'.repeat(1700))).toBe(
      `${'a'.repeat(1600)}…`,
    )
    expect(describeToolResult('resolve_public_vault_secret', true, 'secret')).toBe(
      'Resolved the shared vault item. Secret values stay out of chat metadata.',
    )
    expect(describeToolResult('x', true, null)).toBe('Done.')
    expect(describeToolResult('x', true, 5)).toBe('Done.')
  })

  it('formats search results with sections and fallbacks', () => {
    expect(
      describeToolResult('search', true, {
        ideas: [{ id: 'i1', title: 'Idea' }, { id: 'i2' }],
        goals: [{ id: 'g1', title: 'Goal', status: 'done' }, { id: 'g2' }],
        events: [
          { id: 'e1', title: 'Event', startTime: '2026-01-01' },
          { id: 'e2' },
        ],
      }),
    ).toBe(
      [
        '**Ideas (2)**\n- Idea (`i1`)\n- Untitled idea (`i2`)',
        '**Goals (2)**\n- Goal — done (`g1`)\n- Untitled goal (`g2`)',
        '**Events (2)**\n- Event — 2026-01-01 (`e1`)\n- Untitled event (`e2`)',
      ].join('\n\n'),
    )
    expect(describeToolResult('search', true, { ideas: 'bad', goals: null, events: [] })).toBe(
      'No matches found.',
    )
    expect(describeToolResult('search', true, {})).toBe('No matches found.')
    expect(describeToolResult('search', true, [])).toBe('No items found.')
    expect(describeToolResult('search', true, 'text')).toBe('text')
  })

  it('formats arrays with primitive, titled, extra, and long lists', () => {
    expect(describeToolResult('x', true, [])).toBe('No items found.')
    expect(describeToolResult('x', true, [null, 'str', 3])).toBe(
      'Found 3 items:\n- null\n- str\n- 3',
    )
    expect(
      describeToolResult('x', true, [
        { id: '1', title: 'Title', status: 'open', dueDate: 'today' },
        { name: 'Name', startTime: 'now', updatedAt: 'later' },
        { label: 'Label' },
        { sessionTitle: 'Session' },
        { account: 'Acct' },
        { id: 'only-id' },
        {},
      ]),
    ).toBe(
      [
        'Found 7 items:',
        '- Title — open · due today (`1`)',
        '- Name — now · updated later',
        '- Label',
        '- Session',
        '- Acct',
        '- only-id (`only-id`)',
        '- Item',
      ].join('\n'),
    )

    const many = Array.from({ length: 22 }, (_, index) => ({ id: `i${index}`, title: `T${index}` }))
    expect(describeToolResult('x', true, many)).toContain('\n…and 2 more.')
    expect(describeToolResult('x', true, [{ id: 'single', title: 'One' }])).toContain(
      'Found 1 item:',
    )
  })

  it('formats object results with titles, ids, or safe serialized fallbacks', () => {
    expect(describeToolResult('x', true, { title: 'Idea', id: 'i1' })).toBe(
      'Done: **Idea** (`i1`).',
    )
    expect(describeToolResult('x', true, { name: 'Name' })).toBe('Done: **Name**.')
    expect(describeToolResult('x', true, { label: 'Label', id: 5 })).toBe(
      'Done: **Label**.',
    )
    expect(describeToolResult('x', true, { password: 'p', nested: { a: 1 } })).toContain(
      '[redacted]',
    )
    expect(
      describeToolResult('x', true, Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i}`, 'y'.repeat(240)]))),
    ).toMatch(/…$/)
  })
})

describe('runAgentToolCall', () => {
  it('returns an error record for unknown tools', async () => {
    const result = await runAgentToolCall('u1', 'missing', { password: 'secret' })
    expect(result).toEqual({
      ok: false,
      record: {
        id: 'id-1',
        name: 'missing',
        arguments: { password: '[redacted]' },
        status: 'error',
        resultPreview: '',
        error: 'Unknown tool: missing',
        durationMs: 0,
      },
      resultText: 'Unknown tool: missing',
      error: 'Unknown tool: missing',
    })
    expect(mocks.executeAgentToolAsUser).not.toHaveBeenCalled()
  })

  it('injects workspace ids only when supported and missing', async () => {
    mocks.getAgentToolDescriptor.mockReturnValue(descriptor())
    mocks.executeAgentToolAsUser.mockResolvedValue({ id: 'idea-1', title: 'Idea' })
    mocks.extractResourceId.mockReturnValueOnce('arg-id').mockReturnValueOnce('result-id')

    const started = await runAgentToolCall('u1', 'list_ideas', { q: 'x' }, { workspaceId: 'ws1' })
    expect(mocks.executeAgentToolAsUser).toHaveBeenCalledWith('u1', 'list_ideas', {
      q: 'x',
      workspaceId: 'ws1',
    })
    expect(started.ok).toBe(true)
    expect(started.record.resultPreview).toBe(JSON.stringify({ id: 'idea-1', title: 'Idea' }, null, 2))
    expect(mocks.extractResourceId).toHaveBeenCalledWith({ q: 'x', workspaceId: 'ws1' })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', resourceId: 'arg-id', status: 'success' }),
    )

    mocks.extractResourceId.mockReset()
    mocks.extractResourceId.mockReturnValueOnce(null).mockReturnValueOnce('result-id')
    await runAgentToolCall(
      'u1',
      'list_ideas',
      { workspaceId: 'existing' },
      { workspaceId: 'ws2' },
    )
    expect(mocks.executeAgentToolAsUser).toHaveBeenLastCalledWith('u1', 'list_ideas', {
      workspaceId: 'existing',
    })
    expect(mocks.extractResourceId).toHaveBeenLastCalledWith({ id: 'idea-1', title: 'Idea' })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'ws2', resourceId: 'result-id' }),
    )

    mocks.getAgentToolDescriptor.mockReturnValue({
      ...descriptor(),
      inputSchema: { properties: { other: {} } },
    })
    mocks.extractResourceId.mockReturnValue(null)
    mocks.executeAgentToolAsUser.mockResolvedValue('plain')
    await runAgentToolCall('u1', 'list_ideas', {}, { workspaceId: 'ws3' })
    expect(mocks.executeAgentToolAsUser).toHaveBeenLastCalledWith('u1', 'list_ideas', {})
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'ws3', resourceId: null }),
    )
  })

  it('handles schema-less descriptors and non-object results', async () => {
    const cases = [
      null,
      { ...descriptor(), inputSchema: 'bad' },
      { ...descriptor(), inputSchema: {} },
      { ...descriptor(), inputSchema: { properties: 'bad' } },
      { ...descriptor(), inputSchema: { properties: null } },
    ]
    mocks.executeAgentToolAsUser.mockResolvedValue(undefined)
    for (const schema of cases) {
      mocks.getAgentToolDescriptor.mockReturnValue(
        { ...descriptor(), ...(schema ? schema : { inputSchema: null }) },
      )
      const result = await runAgentToolCall('u1', 'list_ideas', {}, { workspaceId: 'ws' })
      expect(result.ok).toBe(true)
    }

    mocks.getAgentToolDescriptor.mockReturnValue(descriptor())
    mocks.extractResourceId.mockReturnValue(null)
    mocks.executeAgentToolAsUser.mockResolvedValue(null)
    await runAgentToolCall('u1', 'list_ideas', {})
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: null, resourceId: null }),
    )
  })

  it('captures tool errors, truncates long messages, and computes durations', async () => {
    mocks.getAgentToolDescriptor.mockReturnValue(descriptor())
    mocks.executeAgentToolAsUser.mockRejectedValue(new Error('e'.repeat(500)))
    mocks.extractResourceId.mockReturnValue('arg-id')
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValueOnce(100).mockReturnValueOnce(90)
    const result = await runAgentToolCall('u1', 'list_ideas', {}, { workspaceId: 'ws1' })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('e'.repeat(500))
    expect(result.resultText).toBe(`Tool list_ideas failed: ${'e'.repeat(500)}`)
    expect(result.record.durationMs).toBe(0)
    expect(result.record.error).toBe(`${'e'.repeat(400)}…`)
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        resourceId: 'arg-id',
        status: 'error',
        metadata: {
          tool: 'list_ideas',
          durationMs: 0,
          error: `${'e'.repeat(240)}…`,
        },
      }),
    )

    now.mockReturnValue(200)
    mocks.executeAgentToolAsUser.mockRejectedValueOnce('plain error')
    const plain = await runAgentToolCall('u1', 'list_ideas', {})
    expect(plain.error).toBe('plain error')
    expect(plain.record.durationMs).toBe(0)

    now.mockRestore()
  })

  it('previews public vault resolution specially and computes positive durations', async () => {
    mocks.getAgentToolDescriptor.mockReturnValue(
      descriptor({ name: 'resolve_public_vault_secret', resource: 'vault', field: 'name' }),
    )
    mocks.executeAgentToolAsUser.mockResolvedValue('top-secret')
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValueOnce(1000).mockReturnValueOnce(1234)
    const result = await runAgentToolCall('u1', 'resolve_public_vault_secret', {})
    expect(result.ok).toBe(true)
    expect(result.record.durationMs).toBe(234)
    expect(result.record.resultPreview).toBe('Resolved the shared vault item.')
    expect(result.resultText).toBe(
      'Resolved the shared vault item. Secret values stay out of chat metadata.',
    )
    now.mockRestore()
  })
})
