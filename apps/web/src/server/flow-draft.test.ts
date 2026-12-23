import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  runAgentCompletion: vi.fn(),
  assertProFeature: vi.fn(),
  resolveUserPlanContext: vi.fn(async () => ({ plan: 'pro' })),
  canWriteToWorkspace: vi.fn(async () => true),
  catalogForPrompt: vi.fn(() => 'CATALOG'),
  draftFlowFromRules: vi.fn((prompt: string) => ({
    name: 'Rule flow',
    description: prompt,
    triggers: [{ type: 'manual' }],
    steps: [{ actionId: 'notify', params: { message: 'hi' } }],
    matchedTemplateId: 'tpl-1',
  })),
  sanitizeFlowStep: vi.fn(),
  sanitizeFlowTrigger: vi.fn(),
  validateFlowDraft: vi.fn(() => ['draft issue']),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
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
  createServerOnlyFn: (fn: unknown) => fn,
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./agent-runner', () => ({
  runAgentCompletion: mocks.runAgentCompletion,
}))
vi.mock('./billing/entitlements', () => ({
  assertProFeature: mocks.assertProFeature,
  resolveUserPlanContext: mocks.resolveUserPlanContext,
}))
vi.mock('./workspaces', () => ({
  canWriteToWorkspace: mocks.canWriteToWorkspace,
}))
vi.mock('../lib/flows/flow-catalog', () => ({
  catalogForPrompt: mocks.catalogForPrompt,
  draftFlowFromRules: mocks.draftFlowFromRules,
  sanitizeFlowStep: mocks.sanitizeFlowStep,
  sanitizeFlowTrigger: mocks.sanitizeFlowTrigger,
  validateFlowDraft: mocks.validateFlowDraft,
}))

import { draftFlowFromPrompt, draftFlowForUser } from './flow-draft'

const userFn = draftFlowForUser as unknown as (
  userId: string,
  input: unknown,
  options?: { source?: string },
) => Promise<{
  draft: unknown
  provider: string
  configured: boolean
  note: string
  matchedTemplateId: string | null
  issues: string[]
}>

const call = (input?: unknown) =>
  (draftFlowFromPrompt as unknown as (options?: { data?: unknown }) => Promise<unknown>)({
    data: input,
  })

function rawStep(entry: unknown): unknown {
  if (!entry || typeof entry !== 'object') return null
  const record = entry as Record<string, unknown>
  if (typeof record.actionId === 'string' && record.actionId) {
    return { actionId: record.actionId, params: record.params ?? {} }
  }
  if (typeof record.flowId === 'string' && record.flowId) return { flowId: record.flowId }
  if (typeof record.title === 'string' && record.title) return { title: record.title }
  return null
}

function rawTrigger(entry: unknown): unknown {
  if (!entry || typeof entry !== 'object') return null
  const record = entry as Record<string, unknown>
  if (typeof record.type === 'string' && record.type) return { type: record.type }
  if (typeof record.title === 'string' && record.title) return { title: record.title }
  return null
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.runAgentCompletion.mockResolvedValue(null)
  mocks.assertProFeature.mockImplementation(() => undefined)
  mocks.resolveUserPlanContext.mockResolvedValue({ plan: 'pro' })
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.validateFlowDraft.mockReturnValue(['draft issue'])
  mocks.sanitizeFlowStep.mockImplementation(rawStep)
  mocks.sanitizeFlowTrigger.mockImplementation(rawTrigger)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('draftFlowFromPrompt server function', () => {
  it('requires a signed-in user and clamps validator input', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call({ prompt: 'Build something' })).rejects.toThrow('Sign in to draft a flow')

    mocks.getSession.mockResolvedValue({ user: { id: 'user-limit' } })
    const longPrompt = `  ${'p'.repeat(1500)}  `
    const result = await call({ prompt: longPrompt, workspaceId: `  ${'w'.repeat(100)}  ` })
    expect(mocks.draftFlowFromRules).toHaveBeenCalledWith('p'.repeat(1200))
    expect(mocks.canWriteToWorkspace).toHaveBeenCalledWith('user-limit', 'w'.repeat(64))
    expect(result).toMatchObject({ provider: 'rules', matchedTemplateId: 'tpl-1', issues: ['draft issue'] })
  })

  it('normalizes omitted workspace and non-string fields', async () => {
    await call({ prompt: '  Flow  ', workspaceId: 123 })
    expect(mocks.draftFlowFromRules).toHaveBeenCalledWith('Flow')
    expect(mocks.canWriteToWorkspace).not.toHaveBeenCalled()
    expect(mocks.runAgentCompletion).toHaveBeenCalledWith({
      system: expect.stringContaining('Return ONLY a single JSON object'),
      prompt: 'Catalog:\nCATALOG\n\nUser request:\nFlow',
    })
  })
})

describe('draftFlowForUser', () => {
  it('validates prompts, description fallback, and workspace access', async () => {
    await expect(userFn('u', null)).rejects.toThrow(
      'Describe the flow you want in a sentence or two.',
    )
    await expect(userFn('u', { prompt: '   ' })).rejects.toThrow(
      'Describe the flow you want in a sentence or two.',
    )
    await expect(userFn('u', 'not-object')).rejects.toThrow(
      'Describe the flow you want in a sentence or two.',
    )

    const result = await userFn('u', { description: '  fallback desc  ', workspaceId: '  ' })
    expect(mocks.draftFlowFromRules).toHaveBeenCalledWith('fallback desc')
    expect(result.provider).toBe('rules')
    expect(result.configured).toBe(false)
    expect(result.note).toContain('No AI provider is configured')
    expect(mocks.runAgentCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining('User request:\nfallback desc'),
      }),
    )

    mocks.assertProFeature.mockImplementationOnce(() => {
      throw new Error('Pro required')
    })
    await expect(userFn('u', { prompt: 'flow' })).rejects.toThrow('Pro required')
    expect(mocks.assertProFeature).toHaveBeenCalledWith({ plan: 'pro' }, 'Background flows')

    mocks.draftFlowFromRules.mockClear()
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(userFn('u', { prompt: 'flow', workspaceId: 'ws-locked' })).rejects.toMatchObject({
      message: 'You do not have access to that workspace',
      status: 403,
    })
    expect(mocks.draftFlowFromRules).not.toHaveBeenCalled()
  })

  it('uses a rules draft when AI returns nothing or fails', async () => {
    mocks.runAgentCompletion.mockResolvedValueOnce({ text: '' })
    const empty = await userFn('u-empty', { prompt: 'flow' })
    expect(empty).toMatchObject({
      provider: 'rules',
      configured: false,
      matchedTemplateId: 'tpl-1',
      draft: {
        name: 'Rule flow',
        description: 'flow',
        kind: 'automation',
        triggers: [{ type: 'manual' }],
        steps: [{ actionId: 'notify', params: { message: 'hi' } }],
      },
    })

    mocks.runAgentCompletion.mockRejectedValueOnce(new Error('provider down'))
    const failed = await userFn('u-fail', { prompt: 'flow' })
    expect(failed).toMatchObject({
      provider: 'rules',
      configured: false,
      note: 'AI drafting was unavailable, so a built-in recipe was used instead. Edit any field before saving.',
    })
  })

  it('uses validated AI drafts and strips markdown fences', async () => {
    mocks.runAgentCompletion.mockResolvedValueOnce({
      text: `\`\`\`json\nHere is the draft: ${JSON.stringify({
        name: '  AI Flow  ',
        description: '  AI desc  ',
        kind: 'agent',
        triggers: [],
        steps: [{ actionId: 'notify', params: { message: 'hi' } }, { title: 'note' }],
      })}\n\`\`\``,
    })
    const result = await userFn('u-ai', { prompt: 'When stuff happens' })
    expect(result).toEqual({
      draft: {
        name: 'AI Flow',
        description: 'AI desc',
        kind: 'agent',
        triggers: [{ type: 'manual' }],
        steps: [
          { actionId: 'notify', params: { message: 'hi' } },
          { title: 'note' },
        ],
      },
      provider: 'ai',
      configured: true,
      note: 'Drafted by AI from the primitive catalog. Review each step before saving.',
      matchedTemplateId: null,
      issues: ['draft issue'],
    })
  })

  it('falls back when AI JSON is malformed or has no executable steps', async () => {
    for (const [userId, text] of [
      ['u-bad-json', 'no json here'],
      ['u-broken-json', '{broken json}'],
      ['u-array', '[1,2,3]'],
      ['u-null', 'null'],
      ['u-no-steps', JSON.stringify({ name: 'x', steps: [{ title: 'note only' }] })],
      ['u-bad-steps', JSON.stringify({ name: 'x', steps: 'not-array' })],
    ] as const) {
      mocks.runAgentCompletion.mockResolvedValueOnce({ text })
      const result = await userFn(userId, { prompt: 'Build it' })
      expect(result.provider).toBe('rules')
      expect(result.configured).toBe(true)
      expect(result.matchedTemplateId).toBe('tpl-1')
      expect(result.note).toBe(
        'The AI response could not be validated, so a built-in recipe was used instead. Edit any field before saving.',
      )
    }
  })

  it('defaults non-array triggers to manual on AI drafts', async () => {
    mocks.runAgentCompletion.mockResolvedValueOnce({
      text: JSON.stringify({ name: 'x', triggers: 'nope', steps: [{ actionId: 'notify' }] }),
    })
    const result = await userFn('u-bad-triggers', { prompt: 'Build it' })
    expect(result.provider).toBe('ai')
    expect(result.draft).toMatchObject({ triggers: [{ type: 'manual' }] })
  })

  it('caps trigger and step arrays and applies default draft fields', async () => {
    const triggers = Array.from({ length: 12 }, (_, index) => ({ type: `t${index}` }))
    const steps = [
      ...Array.from({ length: 25 }, (_, index) => ({ actionId: `a${index}` })),
      { flowId: 'flow-1' },
    ]
    mocks.runAgentCompletion.mockResolvedValueOnce({
      text: JSON.stringify({
        name: '   ',
        description: '   ',
        kind: '   ',
        triggers,
        steps,
      }),
    })
    const result = await userFn('u-caps', { prompt: '  Prompt named flow  ' })
    expect(mocks.sanitizeFlowTrigger).toHaveBeenCalledTimes(8)
    expect(mocks.sanitizeFlowStep).toHaveBeenCalledTimes(20)
    expect(result.draft).toMatchObject({
      name: 'Prompt named flow',
      description: 'Prompt named flow',
      kind: 'automation',
    })
  })

  it('supports flow-only executable steps and clamps long names', async () => {
    mocks.runAgentCompletion.mockResolvedValueOnce({
      text: JSON.stringify({
        name: 'n'.repeat(200),
        description: 'd'.repeat(3000),
        kind: 'k'.repeat(60),
        triggers: [{ type: 'manual' }],
        steps: [{ flowId: 'flow-1' }],
      }),
    })
    const result = await userFn('u-flow-step', { prompt: 'Another flow' })
    expect(result.provider).toBe('ai')
    expect(result.draft).toMatchObject({
      name: 'n'.repeat(140),
      description: 'd'.repeat(2000),
      kind: 'k'.repeat(40),
      steps: [{ flowId: 'flow-1' }],
    })
  })

  it('falls back to a generic name when the prompt is whitespace-only after input normalization', async () => {
    const triggers: unknown[] = []
    for (let index = 0; index < 8; index += 1) triggers.push({ type: 'manual' })
    const steps = [{ flowId: 'flow-1' }]
    mocks.runAgentCompletion.mockResolvedValue({
      text: JSON.stringify({ name: '', description: '', triggers, steps }),
    })
    mocks.sanitizeFlowTrigger.mockImplementation(() => null)
    const noTriggers = await userFn('u-no-triggers', { prompt: 'flow prompt' })
    expect(noTriggers.provider).toBe('ai')
    expect(noTriggers.draft).toMatchObject({ triggers: [{ type: 'manual' }] })
  })

  it('rate limits users after twenty drafts per minute and resets afterward', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    mocks.runAgentCompletion.mockResolvedValue(null)
    for (let index = 0; index < 20; index += 1) {
      await userFn('u-rate', { prompt: `flow ${index}` })
    }
    await expect(userFn('u-rate', { prompt: 'flow 21' })).rejects.toMatchObject({
      message: 'Too many flow drafts. Please wait a minute and try again.',
      status: 429,
    })
    vi.setSystemTime(new Date('2026-03-01T00:01:01.000Z'))
    await expect(userFn('u-rate', { prompt: 'flow 22' })).resolves.toMatchObject({
      provider: 'rules',
    })
  })

  it('prunes expired rate-limit buckets when the map grows past capacity', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-01T00:00:00.000Z'))
    mocks.runAgentCompletion.mockResolvedValue(null)
    for (let index = 0; index < 2001; index += 1) {
      await userFn(`u-bucket-${index}`, { prompt: 'flow' })
    }
    vi.advanceTimersByTime(60_001)
    await userFn('u-bucket-new', { prompt: 'flow' })
    expect(mocks.draftFlowFromRules).toHaveBeenCalled()
  })
})
