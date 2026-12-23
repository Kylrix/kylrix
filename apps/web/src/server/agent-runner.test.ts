import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiCreateIdea: vi.fn(),
  assertProFeature: vi.fn(),
  resolveUserPlanContext: vi.fn(),
  planAgentTurn: vi.fn(),
  compactToolCatalog: vi.fn(),
  describeToolResult: vi.fn(),
  runAgentToolCall: vi.fn(),
  sanitizeAgentToolArguments: vi.fn(),
  searchAgentTools: vi.fn(),
}))

vi.mock('./api-v1', () => ({ apiCreateIdea: mocks.apiCreateIdea }))
vi.mock('./billing/entitlements', () => ({
  assertProFeature: mocks.assertProFeature,
  resolveUserPlanContext: mocks.resolveUserPlanContext,
}))
vi.mock('./agent-planner', () => ({ planAgentTurn: mocks.planAgentTurn }))
vi.mock('./agent-tools', () => ({
  compactToolCatalog: mocks.compactToolCatalog,
  describeToolResult: mocks.describeToolResult,
  runAgentToolCall: mocks.runAgentToolCall,
  sanitizeAgentToolArguments: mocks.sanitizeAgentToolArguments,
  searchAgentTools: mocks.searchAgentTools,
}))

import { runAgentCompletion, runAgentTask, runWorkspaceAgent } from './agent-runner'

const ENV_KEYS = [
  'CLOUDFLARE_ACCOUNT_ID',
  'CF_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CF_API_TOKEN',
  'CLOUDFLARE_D1_TOKEN',
  'CLOUDFLARE_API',
  'GOOGLE_API_KEY',
  'OPENAI_API_KEY',
  'OPENROUTER_API_KEY',
  'OPENAI_BASE_URL',
]
const savedEnv: Record<string, string | undefined> = {}

const jsonResponse = (payload: unknown, ok = true) => ({
  ok,
  json: vi.fn().mockResolvedValue(payload),
})

const toolResult = (overrides: Record<string, unknown> = {}) => ({
  ok: true,
  result: { id: 'r1' },
  resultText: 'result text',
  record: { name: 'search', arguments: {}, status: 'ok' },
  error: null,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key]
    delete process.env[key]
  }
  mocks.assertProFeature.mockResolvedValue(undefined)
  mocks.resolveUserPlanContext.mockResolvedValue({ plan: 'pro' })
  mocks.planAgentTurn.mockReturnValue(null)
  mocks.compactToolCatalog.mockReturnValue('catalog')
  mocks.describeToolResult.mockReturnValue('described result')
  mocks.sanitizeAgentToolArguments.mockImplementation((args: Record<string, unknown>) => args)
  mocks.searchAgentTools.mockReturnValue([])
  mocks.runAgentToolCall.mockResolvedValue(toolResult())
  mocks.apiCreateIdea.mockResolvedValue({ id: 'idea1' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
})

describe('runAgentCompletion', () => {
  it('uses Workers AI with env fallbacks, model validation, and result variants', async () => {
    process.env.CF_ACCOUNT_ID = 'acct'
    process.env.CF_API_TOKEN = 'tok'
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ result: { response: '  hello  ' } }))
      .mockResolvedValueOnce(jsonResponse({ result: { text: 'text result' } }))
      .mockResolvedValueOnce(jsonResponse({ result: 'plain result' }))
      .mockResolvedValueOnce(jsonResponse({ result: {} }))
      .mockResolvedValueOnce(jsonResponse({ result: { response: '   ' } }))
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockRejectedValueOnce(new Error('network'))
    vi.stubGlobal('fetch', fetchMock)

    const input = { system: 'sys', prompt: 'user' }
    expect(await runAgentCompletion(input)).toEqual({ text: 'hello', provider: 'workers-ai' })
    expect(await runAgentCompletion(input)).toEqual({ text: 'text result', provider: 'workers-ai' })
    expect(await runAgentCompletion(input)).toEqual({ text: 'plain result', provider: 'workers-ai' })
    expect(await runAgentCompletion(input)).toBeNull()
    expect(await runAgentCompletion(input)).toBeNull()
    expect(await runAgentCompletion(input)).toBeNull()
    expect(await runAgentCompletion(input)).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.cloudflare.com/client/v4/accounts/acct/ai/run/@cf/meta/llama-3.1-8b-instruct',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer tok',
        },
      }),
    )
  })

  it('validates Workers AI model names and handles misses', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acct'
    process.env.CLOUDFLARE_API_TOKEN = 'tok'
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ result: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)
    for (const model of [
      'valid-model',
      '@cf/meta/model',
      '',
      '../bad',
      'a//b',
      'bad model',
    ]) {
      await runAgentCompletion({ system: 's', prompt: 'p', model })
    }
    const urls = fetchMock.mock.calls.map((call) => call[0] as string)
    expect(urls[0]).toContain('/ai/run/valid-model')
    expect(urls[1]).toContain('/ai/run/@cf/meta/model')
    expect(urls[2]).toContain('/ai/run/@cf/meta/llama-3.1-8b-instruct')
    expect(urls[3]).toContain('/ai/run/@cf/meta/llama-3.1-8b-instruct')
    expect(urls[4]).toContain('/ai/run/@cf/meta/llama-3.1-8b-instruct')
    expect(urls[5]).toContain('/ai/run/@cf/meta/llama-3.1-8b-instruct')

    const empty = vi.fn().mockRejectedValue(new Error('bad'))
    vi.stubGlobal('fetch', empty)
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()
  })

  it('falls back to Google AI and OpenAI providers', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    const googleFetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [{ content: { parts: [{ text: 'Hello' }, { text: '' }, { text: ' world' }] } }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ candidates: [] }))
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockRejectedValueOnce(new Error('google down'))
    vi.stubGlobal('fetch', googleFetch)
    expect(await runAgentCompletion({ system: 'sys', prompt: 'prompt' })).toEqual({
      text: 'Hello world',
      provider: 'google-ai',
    })
    expect(googleFetch.mock.calls[0][0]).toContain('key=gkey')
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()

    delete process.env.GOOGLE_API_KEY
    process.env.OPENAI_API_KEY = 'okey'
    const openaiFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: '  hi  ' } }] }))
      .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: '   ' } }] }))
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockRejectedValueOnce(new Error('openai down'))
    vi.stubGlobal('fetch', openaiFetch)
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toEqual({
      text: 'hi',
      provider: 'openai',
    })
    expect(openaiFetch.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions')
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()
    expect(await runAgentCompletion({ system: 's', prompt: 'p' })).toBeNull()

    process.env.OPENAI_BASE_URL = 'https://custom.test/v1'
    const customFetch = vi.fn().mockResolvedValue(jsonResponse({ choices: [] }))
    vi.stubGlobal('fetch', customFetch)
    await runAgentCompletion({ system: 's', prompt: 'p' })
    expect(customFetch.mock.calls[0][0]).toBe('https://custom.test/v1/chat/completions')

    delete process.env.OPENAI_API_KEY
    process.env.OPENROUTER_API_KEY = 'rkey'
    const openrouterFetch = vi.fn().mockResolvedValue(jsonResponse({}))
    vi.stubGlobal('fetch', openrouterFetch)
    await runAgentCompletion({ system: 's', prompt: 'p' })
    expect(openrouterFetch.mock.calls[0][0]).toBe('https://openrouter.ai/api/v1/chat/completions')
    const body = JSON.parse(openrouterFetch.mock.calls[0][1].body as string)
    expect(body.model).toBe('meta-llama/llama-3.1-8b-instruct:free')
  })
})

describe('runWorkspaceAgent planner paths', () => {
  it('handles empty prompts and planner replies', async () => {
    expect(await runWorkspaceAgent({ userId: 'u1', prompt: '   ' })).toEqual({
      reply: 'Tell me what you would like to do in your workspace.',
      toolCalls: [],
      provider: 'planner',
      steps: 0,
    })
    mocks.planAgentTurn.mockReturnValue({ type: 'reply', reply: 'Hello there' })
    expect(await runWorkspaceAgent({ userId: 'u1', prompt: 'hi' })).toEqual({
      reply: 'Hello there',
      toolCalls: [],
      provider: 'planner',
      steps: 0,
    })
  })

  it('lists tools and reports empty catalogs', async () => {
    mocks.planAgentTurn.mockReturnValue({ type: 'tools', query: 'goal' })
    mocks.searchAgentTools.mockReturnValue([])
    expect(await runWorkspaceAgent({ userId: 'u1', prompt: '/tools goal' })).toEqual({
      reply: 'No tools matched “goal”. Try `/help` or `/tools` without a query.',
      toolCalls: [],
      provider: 'planner',
      steps: 0,
    })
    expect(mocks.searchAgentTools).toHaveBeenCalledWith('goal', 25)

    mocks.planAgentTurn.mockReturnValue({ type: 'tools', query: '' })
    expect(await runWorkspaceAgent({ userId: 'u1', prompt: '/tools' })).toEqual({
      reply: 'No tools are registered yet.',
      toolCalls: [],
      provider: 'planner',
      steps: 0,
    })
    expect(mocks.searchAgentTools).toHaveBeenCalledWith('', 40)

    mocks.searchAgentTools.mockReturnValue([
      { name: 'list_goals', description: 'List goals', resource: 'goal', field: 'title' },
      { name: 'create_goal', description: 'Create goal', resource: 'goal', field: 'title' },
    ])
    const listed = await runWorkspaceAgent({ userId: 'u1', prompt: '/tools goal' })
    expect(listed.reply).toContain('**Available tools (2)**')
    expect(listed.reply).toContain('`list_goals` — List goals (goal, title)')
    expect(listed.provider).toBe('planner')
  })

  it('runs a single planned tool call', async () => {
    mocks.planAgentTurn.mockReturnValue({ type: 'tool', tool: 'create_goal', args: { title: 'x' } })
    const record = { name: 'create_goal', arguments: { title: 'x' }, status: 'ok' }
    mocks.runAgentToolCall.mockResolvedValue(toolResult({ record, resultText: 'created' }))
    expect(
      await runWorkspaceAgent({ userId: 'u1', prompt: '/goal x', workspaceId: 'ws1' }),
    ).toEqual({
      reply: 'described result',
      toolCalls: [record],
      provider: 'planner',
      steps: 1,
    })
    expect(mocks.runAgentToolCall).toHaveBeenCalledWith(
      'u1',
      'create_goal',
      { title: 'x' },
      { workspaceId: 'ws1' },
    )
    expect(mocks.describeToolResult).toHaveBeenCalledWith(
      'create_goal',
      true,
      { id: 'r1' },
      null,
    )
  })
})

describe('runWorkspaceAgent model loop', () => {
  it('falls back to search when no model is configured', async () => {
    mocks.runAgentToolCall.mockResolvedValue(
      toolResult({ record: { name: 'search', arguments: { q: 'find goals' }, status: 'ok' } }),
    )
    const result = await runWorkspaceAgent({
      userId: 'u1',
      prompt: '  find goals!!! please  ',
    })
    expect(result.provider).toBe('fallback')
    expect(result.steps).toBe(1)
    expect(mocks.runAgentToolCall).toHaveBeenCalledWith(
      'u1',
      'search',
      { q: 'find goals please' },
      { workspaceId: null },
    )
    expect(result.reply).toContain('quick search for “find goals please”')
    expect(result.reply).toContain('result text')

    const noQuery = await runWorkspaceAgent({ userId: 'u1', prompt: '!!!' })
    expect(noQuery.reply).toContain('No language model provider is configured yet.')
    expect(noQuery.toolCalls).toEqual([])
  })

  it('returns plain replies when the model does not emit JSON', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse({ candidates: [{ content: { parts: [{ text: 'plain reply' }] } }] }),
      ),
    )
    const result = await runWorkspaceAgent({ userId: 'u1', prompt: 'do it' })
    expect(result).toMatchObject({
      reply: 'plain reply',
      provider: 'google-ai',
      steps: 1,
      toolCalls: [],
    })

  })

  it('executes tool directives, handles duplicates, and returns final replies', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    const responses = [
      { tool: 'list_ideas', args: { workspaceId: 'ws' } },
      { tool: 'list_ideas', arguments: { workspaceId: 'ws' } },
      { reply: '  All done  ' },
    ]
    const fetchMock = vi.fn().mockImplementation(async () => {
      const next = responses.shift()
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }],
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const record = { name: 'list_ideas', arguments: { workspaceId: 'ws' }, status: 'ok' }
    mocks.runAgentToolCall.mockResolvedValue(
      toolResult({ record, resultText: '  idea\nlist  ' }),
    )
    const result = await runWorkspaceAgent({
      userId: 'u1',
      prompt: 'list ideas',
      workspaceId: 'ws',
      context: 'extra',
      history: [
        { role: 'user', content: 'hello   world' },
        { role: 'assistant', content: 'hi' },
        { role: 'system', content: 'note' },
      ],
    })
    expect(result).toEqual({
      reply: 'All done',
      toolCalls: [record],
      provider: 'google-ai',
      steps: 2,
    })
    expect(mocks.runAgentToolCall).toHaveBeenCalledTimes(1)
    expect(mocks.runAgentToolCall).toHaveBeenCalledWith(
      'u1',
      'list_ideas',
      { workspaceId: 'ws' },
      { workspaceId: 'ws' },
    )
  })

  it('uses message directives and last tool output for empty replies', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    const responses = [
      { tool: 'search', input: { q: 'x' } },
      { message: 'message reply' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () =>
        jsonResponse({
          candidates: [{ content: { parts: [{ text: JSON.stringify(responses.shift()) }] } }],
        }),
      ),
    )
    const record = { name: 'search', arguments: { q: 'x' }, status: 'ok' }
    mocks.runAgentToolCall.mockResolvedValue(toolResult({ record, resultText: 'found' }))
    const result = await runWorkspaceAgent({ userId: 'u1', prompt: 'find x' })
    expect(result.reply).toBe('message reply')

    const emptyReply = [
      { tool: 'search', arguments: { q: 'y' } },
      { reply: '' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () =>
        jsonResponse({
          candidates: [{ content: { parts: [{ text: JSON.stringify(emptyReply.shift()) }] } }],
        }),
      ),
    )
    const last = await runWorkspaceAgent({ userId: 'u1', prompt: 'find y' })
    expect(last.reply).toBe('found')
  })

  it('handles empty reply with no prior tool result and invalid arguments', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ candidates: [{ content: { parts: [{ text: '{"reply":""}' }] } }] }),
      ),
    )
    const empty = await runWorkspaceAgent({ userId: 'u1', prompt: 'do nothing' })
    expect(empty.reply).toBe('Done.')

    const responses = [{ tool: 'search', arguments: [] }, { tool: 'list_ideas' }]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () =>
        jsonResponse({
          candidates: [{ content: { parts: [{ text: JSON.stringify(responses.shift()) }] } }],
        }),
      ),
    )
    let call = 0
    mocks.runAgentToolCall.mockImplementation(async (_userId, name, args) => {
      call += 1
      const record = { name, arguments: args, status: call === 1 ? 'error' : 'ok' }
      return toolResult({
        record,
        resultText: call === 1 ? '' : 'ok result',
        error: call === 1 ? null : 'ignored',
      })
    })
    const result = await runWorkspaceAgent({ userId: 'u1', prompt: 'tools' })
    expect(result.reply).toBe('ok result')
    expect(mocks.runAgentToolCall).toHaveBeenNthCalledWith(
      1,
      'u1',
      'search',
      {},
      { workspaceId: null },
    )
    expect(mocks.runAgentToolCall).toHaveBeenNthCalledWith(
      2,
      'u1',
      'list_ideas',
      {},
      { workspaceId: null },
    )
  })

  it('stops after six steps and returns the last tool output', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    let step = 0
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        step += 1
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({ tool: 'search', arguments: { q: `q${step}` } }),
                  },
                ],
              },
            },
          ],
        })
      }),
    )
    mocks.runAgentToolCall.mockImplementation(async (_userId, name, args) => ({
      ...toolResult(),
      record: { name, arguments: args, status: 'ok' },
      resultText: `result ${(args as { q: string }).q}`,
    }))
    const result = await runWorkspaceAgent({ userId: 'u1', prompt: 'loop' })
    expect(result.steps).toBe(7)
    expect(result.toolCalls).toHaveLength(6)
    expect(result.reply).toBe('result q6')

    // Empty result text after exhausting the loop falls back to the completion notice.
    let step2 = 0
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        step2 += 1
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({ tool: 'search', arguments: { q: `r${step2}` } }),
                  },
                ],
              },
            },
          ],
        })
      }),
    )
    mocks.runAgentToolCall.mockImplementation(async (_userId, name, args) => ({
      ...toolResult(),
      record: { name, arguments: args, status: 'ok' },
      resultText: '',
    }))
    const empty = await runWorkspaceAgent({ userId: 'u1', prompt: 'loop' })
    expect(empty.reply).toBe('I completed the request but did not get a final summary.')
  })

  it('handles model failures and non-directive JSON', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ candidates: [{ content: { parts: [{ text: '{"reply":""}' }] } }] }),
      ),
    )
    const response = await runWorkspaceAgent({ userId: 'u1', prompt: 'json only' })
    expect(response.reply).toBe('Done.')

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ candidates: [{ content: { parts: [{ text: '{"foo":1}' }] } }] }),
      ),
    )
    const plainJson = await runWorkspaceAgent({ userId: 'u1', prompt: 'json only' })
    expect(plainJson.reply).toBe('{"foo":1}')

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const fallback = await runWorkspaceAgent({ userId: 'u1', prompt: 'find something' })
    expect(fallback.provider).toBe('fallback')
  })

  it('records failed tool results including missing error text', async () => {
    process.env.GOOGLE_API_KEY = 'gkey'
    const responses = [
      { tool: 'search', arguments: { q: 'one' } },
      { tool: 'search', arguments: { q: 'two' } },
      { reply: 'finished' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () =>
        jsonResponse({
          candidates: [{ content: { parts: [{ text: JSON.stringify(responses.shift()) }] } }],
        }),
      ),
    )
    let call = 0
    mocks.runAgentToolCall.mockImplementation(async (_userId, name, args) => {
      call += 1
      return toolResult({
        ok: false,
        error: call === 1 ? 'boom' : null,
        record: { name, arguments: args, status: 'error' },
        resultText: '',
      })
    })
    const result = await runWorkspaceAgent({ userId: 'u1', prompt: 'fail twice' })
    expect(result.reply).toBe('finished')
    expect(result.toolCalls).toHaveLength(2)
  })
})

describe('runAgentTask', () => {
  it('checks entitlements, rejects empty prompts, and saves an idea', async () => {
    mocks.planAgentTurn.mockReturnValue({ type: 'reply', reply: 'x'.repeat(250) })
    const result = await runAgentTask({ userId: 'u1', prompt: 'Build a report', workspaceId: 'ws1' })
    expect(mocks.resolveUserPlanContext).toHaveBeenCalledWith('u1')
    expect(mocks.assertProFeature).toHaveBeenCalledWith({ plan: 'pro' }, 'Managed AI agents')
    expect(mocks.apiCreateIdea).toHaveBeenCalledWith('u1', {
      title: 'Agent: Build a report',
      content: 'x'.repeat(250),
      workspaceId: 'ws1',
    })
    expect(result).toEqual({
      success: true,
      output: 'x'.repeat(250),
      summary: `${'x'.repeat(200)}...`,
      provider: 'fallback',
      createdItems: { ideaId: 'idea1' },
    })

    expect(await runAgentTask({ userId: 'u1', prompt: '  ' })).toEqual({
      success: false,
      output: '',
      summary: 'Prompt was empty.',
      provider: 'fallback',
      error: 'Empty prompt provided.',
    })
    expect(mocks.apiCreateIdea).toHaveBeenCalledTimes(1)
  })

  it('skips idea creation when disabled or already created by tool, and maps providers', async () => {
    mocks.planAgentTurn.mockReturnValue({ type: 'reply', reply: 'short' })
    const disabled = await runAgentTask({
      userId: 'u1',
      prompt: 'short prompt',
      createIdeaOnComplete: false,
    })
    expect(mocks.apiCreateIdea).not.toHaveBeenCalled()
    expect(disabled).toEqual({
      success: true,
      output: 'short',
      summary: 'short',
      provider: 'fallback',
      createdItems: {},
    })

    mocks.planAgentTurn.mockReturnValue({ type: 'tool', tool: 'create_idea', args: {} })
    mocks.runAgentToolCall.mockResolvedValue(
      toolResult({
        record: { name: 'create_idea', arguments: {}, status: 'ok' },
      }),
    )
    const viaTool = await runAgentTask({ userId: 'u1', prompt: 'create an idea' })
    expect(mocks.apiCreateIdea).not.toHaveBeenCalled()
    expect(viaTool.createdItems).toEqual({})
  })

  it('maps model providers to task result providers', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acct'
    process.env.CLOUDFLARE_API_TOKEN = 'tok'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ result: '{"reply":"ok"}' })),
    )
    const workers = await runAgentTask({
      userId: 'u1',
      prompt: 'hello',
      createIdeaOnComplete: false,
    })
    expect(workers.provider).toBe('workers-ai')

    delete process.env.CLOUDFLARE_ACCOUNT_ID
    delete process.env.CLOUDFLARE_API_TOKEN
    process.env.GOOGLE_API_KEY = 'gkey'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ candidates: [{ content: { parts: [{ text: '{"reply":"ok"}' }] } }] }),
      ),
    )
    const google = await runAgentTask({
      userId: 'u1',
      prompt: 'hello',
      createIdeaOnComplete: false,
    })
    expect(google.provider).toBe('google-ai')

    delete process.env.GOOGLE_API_KEY
    process.env.OPENAI_API_KEY = 'okey'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: { content: '{"reply":"ok"}' } }] })),
    )
    const openai = await runAgentTask({
      userId: 'u1',
      prompt: 'hello',
      createIdeaOnComplete: false,
    })
    expect(openai.provider).toBe('openai')
  })

  it('logs idea-save failures without failing the task', async () => {
    mocks.planAgentTurn.mockReturnValue({ type: 'reply', reply: 'output' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    mocks.apiCreateIdea.mockRejectedValueOnce(new Error('db down'))
    const first = await runAgentTask({ userId: 'u1', prompt: 'save me' })
    expect(first.success).toBe(true)
    expect(first.createdItems).toEqual({})
    expect(warn).toHaveBeenCalledWith('[agent-runner] Failed to save idea:', 'db down')

    mocks.apiCreateIdea.mockRejectedValueOnce('plain failure')
    await runAgentTask({ userId: 'u1', prompt: 'save me' })
    expect(warn).toHaveBeenLastCalledWith('[agent-runner] Failed to save idea:', 'plain failure')
    warn.mockRestore()
  })
})
