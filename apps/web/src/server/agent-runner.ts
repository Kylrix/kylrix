import { ulid } from '@kylrix/protocol'
import { eq } from 'drizzle-orm'
import { apiCreateIdea } from './api-v1'
import { db } from './db/client'
import { agenticSessions, workspaceObjects } from './db/schema'
import { broadcastRealtimeEvent } from './realtime'
import { createCheckpoint } from './agent-checkpoints'
import {
  appendObjectSessionMessage,
  loadSessionHistory,
} from './object-agent-sessions.server'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'
import { planAgentTurn } from './agent-planner'
import {
  compactToolCatalog,
  describeToolResult,
  runAgentToolCall,
  sanitizeAgentToolArguments,
  searchAgentTools,
} from './agent-tools'
import type { AgentToolRunResult } from './agent-tools'
import type { AgentToolCall } from './agent-tool-types'

const BRAND = 'Kylrix'
const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-3.1-8b-instruct'
const DEFAULT_GOOGLE_MODEL = 'gemini-2.5-flash-lite'
const DEFAULT_OPENROUTER_MODEL = 'openrouter/free'
const PROVIDER_TIMEOUT_MS = 15_000
const DEFAULT_MAX_TOKENS = 1_536
const MIN_MAX_TOKENS = 256
const MAX_MAX_TOKENS = 4_096

function resolveMaxTokens(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MAX_TOKENS
  return Math.min(MAX_MAX_TOKENS, Math.max(MIN_MAX_TOKENS, Math.round(value)))
}

export type AgentProvider = 'google-ai' | 'openrouter' | 'workers-ai'

export type AgentProviderAttempt = {
  provider: AgentProvider
  status: 'ok' | 'not_configured' | 'failed'
  reason?: string
}

type ProviderRun =
  | { state: 'ok'; completion: AgentCompletionResult }
  | { state: 'not_configured' }
  | { state: 'failed'; reason: string }

function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return 'network error'
  const code = (error as Error & { code?: string }).code
  if (code) return code
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'timed out'
  return 'network error'
}

export type AgentTaskRequest = {
  userId: string
  prompt: string
  sessionId?: string | null
  workspaceId?: string | null
  workspaceName?: string | null
  context?: string
  createIdeaOnComplete?: boolean
  model?: string
}

export type AgentTaskResult = {
  success: boolean
  output: string
  summary: string
  provider: AgentProvider | 'fallback'
  sessionId?: string
  createdItems?: {
    ideaId?: string
  }
  error?: string
}

function workersAiConfig(): { accountId: string; token: string } | null {
  const accountId = (
    process.env.CLOUDFLARE_ACCOUNT_ID ||
    process.env.CF_ACCOUNT_ID ||
    ''
  ).trim()
  const token = (
    process.env.CLOUDFLARE_API_TOKEN ||
    process.env.CF_API_TOKEN ||
    process.env.CF_AI_API_TOKEN ||
    process.env.CLOUDFLARE_AI_API_TOKEN ||
    process.env.CLOUDFLARE_D1_TOKEN ||
    process.env.CLOUDFLARE_API ||
    ''
  ).trim()
  return accountId && token ? { accountId, token } : null
}

async function runWorkersAi(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  model?: string,
  maxTokens?: number,
): Promise<ProviderRun> {
  const config = workersAiConfig()
  if (!config) return { state: 'not_configured' }
  const requested = (model ?? '').trim()
  const resolvedModel =
    requested &&
    /^@?[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(requested) &&
    !requested.includes('..') &&
    !requested.includes('//')
      ? requested
      : DEFAULT_WORKERS_MODEL
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/ai/run/${resolvedModel}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.token}`,
        },
        body: JSON.stringify({
          messages,
          temperature: 0.3,
          max_tokens: resolveMaxTokens(maxTokens),
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    )
    if (!response.ok) return { state: 'failed', reason: `HTTP ${response.status}` }
    const payload = (await response.json()) as {
      result?: { response?: string; text?: string } | string
    }
    const result = payload.result
    const text =
      typeof result === 'string'
        ? result
        : result?.response || result?.text || ''
    const trimmed = text.trim()
    return trimmed
      ? { state: 'ok', completion: { text: trimmed, provider: 'workers-ai' } }
      : { state: 'failed', reason: 'empty response' }
  } catch (error) {
    return { state: 'failed', reason: failureReason(error) }
  }
}

async function runGoogleAi(
  system: string,
  prompt: string,
  maxTokens?: number,
): Promise<ProviderRun> {
  const apiKey = (
    process.env.GOOGLE_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    ''
  ).trim()
  if (!apiKey) return { state: 'not_configured' }
  const model =
    (process.env.GOOGLE_AI_MODEL || '').trim() || DEFAULT_GOOGLE_MODEL
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: resolveMaxTokens(maxTokens),
          },
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    )
    if (!response.ok) return { state: 'failed', reason: `HTTP ${response.status}` }
    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || ''
    const trimmed = text.trim()
    return trimmed
      ? { state: 'ok', completion: { text: trimmed, provider: 'google-ai' } }
      : { state: 'failed', reason: 'empty response' }
  } catch (error) {
    return { state: 'failed', reason: failureReason(error) }
  }
}

async function runOpenRouter(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  maxTokens?: number,
): Promise<ProviderRun> {
  const apiKey = (
    process.env.OPENROUTER_API ||
    process.env.OPENROUTER_API_KEY ||
    process.env.OPENROUTER_KEY ||
    ''
  ).trim()
  if (!apiKey) return { state: 'not_configured' }
  const model =
    (process.env.OPENROUTER_MODEL || '').trim() || DEFAULT_OPENROUTER_MODEL
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
        'http-referer': 'https://kylrix.tech',
        'x-title': BRAND,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: resolveMaxTokens(maxTokens),
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    })
    if (!response.ok) return { state: 'failed', reason: `HTTP ${response.status}` }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const text = payload.choices?.[0]?.message?.content || ''
    const trimmed = text.trim()
    return trimmed
      ? { state: 'ok', completion: { text: trimmed, provider: 'openrouter' } }
      : { state: 'failed', reason: 'empty response' }
  } catch (error) {
    return { state: 'failed', reason: failureReason(error) }
  }
}

export type AgentCompletionResult = {
  text: string
  provider: AgentProvider
}

export type WorkspaceAgentInput = {
  userId: string
  sessionId?: string
  workspaceId?: string | null
  prompt: string
  history?: Array<{ role: string; content: string }>
  context?: string
  model?: string
}

export type WorkspaceAgentResult = {
  reply: string
  toolCalls: AgentToolCall[]
  provider: AgentProvider | 'planner' | 'fallback'
  steps: number
}

type AgentDirective =
  | { tool: string; arguments: Record<string, unknown> }
  | { reply: string }

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const candidates: string[] = [withoutFence, trimmed]
  const start = withoutFence.indexOf('{')
  const end = withoutFence.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(withoutFence.slice(start, end + 1))
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      /* try next candidate */
    }
  }
  return null
}

function parseAgentDirective(text: string): AgentDirective | null {
  const parsed = extractJsonObject(text)
  if (!parsed) return null
  if (typeof parsed.tool === 'string' && parsed.tool.trim()) {
    const rawArgs: unknown = parsed.arguments ?? parsed.args ?? parsed.input
    const args =
      rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {}
    return { tool: parsed.tool.trim(), arguments: args }
  }
  if (typeof parsed.reply === 'string') return { reply: parsed.reply }
  if (typeof parsed.message === 'string') return { reply: parsed.message }
  return null
}

const WORKSPACE_AGENT_SYSTEM =
  `You are Sidekick, the workspace agent inside ${BRAND}. ` +
  'Every object and action in the workspace is exposed as a tool: ideas, goals, events, forms, flows, chats, workspaces, tags, vault items, authenticators, agent sessions, collaborators, billing, and more. ' +
  'Use the tool catalog to accomplish the user request. Never invent ids: list or search first when you need an id. ' +
  'Always reply with a single JSON object and nothing else. ' +
  'To call one tool respond exactly like {"tool":"tool_name","arguments":{...}}. ' +
  'When you are finished respond exactly like {"reply":"markdown answer for the user"}. ' +
  'Call at most one tool per message. Keep replies concise and use simple, friendly language.'

function historyExcerpt(history: WorkspaceAgentInput['history']): string {
  if (!history || history.length === 0) return '(no earlier messages)'
  return history
    .slice(-12)
    .map((entry) => {
      const role = entry.role === 'assistant' ? 'Assistant' : entry.role === 'user' ? 'User' : entry.role
      return `${role}: ${entry.content.replace(/\s+/g, ' ').trim().slice(0, 1500)}`
    })
    .join('\n')
}

function buildAgentPrompt(input: WorkspaceAgentInput, trace: string[]): string {
  const workspaceNote = input.workspaceId
    ? `Active workspace id: ${input.workspaceId}. Tools that accept workspaceId default to this workspace unless you pass another.`
    : "No workspace is selected: tools default to the user's personal space unless you pass a workspaceId."
  const contextBlock = input.context ? `\nExtra context:\n${input.context.slice(0, 4000)}\n` : ''
  return [
    `User request:\n${input.prompt}`,
    `Recent conversation:\n${historyExcerpt(input.history)}`,
    `Context:\n${workspaceNote}${contextBlock}`,
    `Tool catalog:\n${compactToolCatalog()}`,
    `Tool trace so far:\n${trace.length > 0 ? trace.join('\n') : '(none)'}`,
    'Respond with one JSON object only: either a tool call or the final reply.',
  ].join('\n\n')
}

export async function runWorkspaceAgent(
  input: WorkspaceAgentInput,
): Promise<WorkspaceAgentResult> {
  const prompt = input.prompt.trim()
  if (!prompt) {
    return {
      reply: 'Tell me what you would like to do in your workspace.',
      toolCalls: [],
      provider: 'planner',
      steps: 0,
    }
  }

  const workspaceId = input.workspaceId ?? null
  const plan = planAgentTurn(prompt)
  if (plan?.type === 'reply') {
    return { reply: plan.reply, toolCalls: [], provider: 'planner', steps: 0 }
  }
  if (plan?.type === 'tools') {
    const tools = searchAgentTools(plan.query, plan.query ? 25 : 40)
    if (tools.length === 0) {
      return {
        reply: plan.query
          ? `No tools matched “${plan.query}”. Try \`/help\` or \`/tools\` without a query.`
          : 'No tools are registered yet.',
        toolCalls: [],
        provider: 'planner',
        steps: 0,
      }
    }
    const lines = tools.map(
      (tool) =>
        `- \`${tool.name}\` — ${tool.description} (${tool.resource}, ${tool.field})`,
    )
    return {
      reply: `**Available tools (${tools.length})**\n${lines.join('\n')}`,
      toolCalls: [],
      provider: 'planner',
      steps: 0,
    }
  }
  if (plan?.type === 'tool') {
    const run = await runAgentToolCall(input.userId, plan.tool, plan.args, { workspaceId })
    return {
      reply: describeToolResult(plan.tool, run.ok, run.result, run.error),
      toolCalls: [run.record],
      provider: 'planner',
      steps: 1,
    }
  }

  const toolCalls: AgentToolCall[] = []
  const trace: string[] = []
  let provider: WorkspaceAgentResult['provider'] = 'fallback'
  let usedModel = false
  let lastRun: AgentToolRunResult | null = null
  let attempts: AgentProviderAttempt[] = []

  for (let step = 0; step < 4; step += 1) {
    const detailed = await runAgentCompletionWithDiagnostics({
      system: WORKSPACE_AGENT_SYSTEM,
      prompt: buildAgentPrompt(input, trace),
      model: input.model,
      maxTokens: 2_048,
    })
    attempts = detailed.attempts
    const completion = detailed.completion
    if (!completion) break
    usedModel = true
    provider = completion.provider
    const directive = parseAgentDirective(completion.text)
    if (!directive) {
      return {
        reply: completion.text.trim(),
        toolCalls,
        provider,
        steps: toolCalls.length + 1,
      }
    }
    if ('reply' in directive) {
      return {
        reply: directive.reply.trim() || (lastRun ? lastRun.resultText : 'Done.'),
        toolCalls,
        provider,
        steps: toolCalls.length + 1,
      }
    }

    const directiveArgs = sanitizeAgentToolArguments(directive.arguments)
    const duplicate = toolCalls.some(
      (call) =>
        call.name === directive.tool &&
        JSON.stringify(call.arguments) === JSON.stringify(directiveArgs),
    )
    if (duplicate && step >= 1) {
      trace.push(`Skipped repeated call to ${directive.tool}. Choose a different tool or reply.`)
      continue
    }

    const run = await runAgentToolCall(input.userId, directive.tool, directive.arguments, {
      workspaceId,
    })
    lastRun = run
    toolCalls.push(run.record)
    trace.push(
      `Called ${run.record.name} with ${JSON.stringify(run.record.arguments)} -> ${
        run.ok ? run.resultText.replace(/\s+/g, ' ').slice(0, 1200) : `ERROR: ${run.error ?? 'failed'}`
      }`,
    )
  }

  if (usedModel) {
    return {
      reply: lastRun?.resultText || 'I completed the request but did not get a final summary.',
      toolCalls,
      provider,
      steps: toolCalls.length + 1,
    }
  }

  const query = prompt
    .replace(/[^A-Za-z0-9\s_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join(' ')
  if (query) {
    const run = await runAgentToolCall(input.userId, 'search', { q: query }, { workspaceId })
    return {
      reply:
        `I couldn't use a language model (${describeProviderAttempts(attempts)}), so I ran a quick search for “${query}”.\n\n` +
        `${run.resultText}\n\n` +
        'Try commands like `/help`, `/idea Title | details`, `/list goals`, or `/search words`, or configure a model provider for free-form requests.',
      toolCalls: [run.record],
      provider: 'fallback',
      steps: 1,
    }
  }

  return {
    reply:
      attempts.some((attempt) => attempt.status !== 'not_configured')
        ? `I couldn't use a language model: ${describeProviderAttempts(attempts)}. Try \`/help\` to see commands that work without a model.`
        : 'No language model provider is configured yet. Try `/help` to see commands that work without a model.',
    toolCalls,
    provider: 'fallback',
    steps: 1,
  }
}

export type AgentCompletionDiagnostics = {
  completion: AgentCompletionResult | null
  attempts: AgentProviderAttempt[]
}

export async function runAgentCompletionWithDiagnostics(input: {
  system: string
  prompt: string
  model?: string
  maxTokens?: number
}): Promise<AgentCompletionDiagnostics> {
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [
    { role: 'system', content: input.system },
    { role: 'user', content: input.prompt },
  ]
  const attempts: AgentProviderAttempt[] = []
  const maxTokens = resolveMaxTokens(input.maxTokens)
  const runs: Array<[AgentProvider, () => Promise<ProviderRun>]> = [
    ['google-ai', () => runGoogleAi(input.system, input.prompt, maxTokens)],
    ['openrouter', () => runOpenRouter(messages, maxTokens)],
    ['workers-ai', () => runWorkersAi(messages, input.model, maxTokens)],
  ]
  const pending = runs.map(([provider, run]) =>
    run().then((outcome) => ({ provider, outcome })),
  )
  while (pending.length > 0) {
    const settled = await Promise.race(
      pending.map((promise, index) => promise.then((value) => ({ value, index }))),
    )
    pending.splice(settled.index, 1)
    const { provider, outcome } = settled.value
    if (outcome.state === 'ok') {
      attempts.push({ provider, status: 'ok' })
      return { completion: outcome.completion, attempts }
    }
    attempts.push(
      outcome.state === 'not_configured'
        ? { provider, status: 'not_configured' }
        : { provider, status: 'failed', reason: outcome.reason },
    )
  }
  return { completion: null, attempts }
}

export async function runAgentCompletion(input: {
  system: string
  prompt: string
  model?: string
  maxTokens?: number
}): Promise<AgentCompletionResult | null> {
  return (await runAgentCompletionWithDiagnostics(input)).completion
}

export function describeProviderAttempts(attempts: AgentProviderAttempt[]): string {
  if (attempts.length === 0) return 'no providers were tried'
  const configured = attempts.filter((attempt) => attempt.status !== 'not_configured')
  if (configured.length === 0) return 'no AI provider is configured'
  const parts = configured.map((attempt) =>
    attempt.status === 'ok'
      ? `${attempt.provider} ok`
      : `${attempt.provider} ${attempt.reason ?? 'failed'}`,
  )
  return `configured providers failed (${parts.join(', ')})`
}

async function ensureAgentTaskSession(
  request: AgentTaskRequest,
  prompt: string,
): Promise<{ id: string; workspaceId: string | null }> {
  const workspaceId = request.workspaceId ?? null
  const requestedId = request.sessionId?.trim().slice(0, 64) || ''
  if (requestedId) {
    const existing = (
      await db
        .select({
          id: agenticSessions.id,
          userId: agenticSessions.userId,
          workspaceId: agenticSessions.workspaceId,
          isTrash: agenticSessions.isTrash,
        })
        .from(agenticSessions)
        .where(eq(agenticSessions.id, requestedId))
        .limit(1)
    ).at(0)
    if (existing) {
      if (existing.userId !== request.userId) {
        throw new Error('That session id already belongs to another account')
      }
      if (existing.isTrash) throw new Error('That agent session is in trash')
      return {
        id: existing.id,
        workspaceId: workspaceId ?? existing.workspaceId ?? null,
      }
    }
  }

  const id = requestedId || ulid()
  const now = new Date().toISOString()
  const title = `Agent: ${prompt.replace(/\s+/g, ' ').trim().slice(0, 80)}`
  await db
    .insert(agenticSessions)
    .values({
      id,
      userId: request.userId,
      chatHistory: '[]',
      sessionTitle: title,
      harness: 'kylrix',
      status: 'active',
      isPinned: false,
      isPublic: false,
      isGuest: false,
      isWorkspace: Boolean(workspaceId),
      workspaceId,
      projectId: workspaceId,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  if (workspaceId) {
    await db
      .insert(workspaceObjects)
      .values({
        id: ulid(),
        workspaceId,
        entityKind: 'agent_session',
        entityId: id,
        userId: request.userId,
        createdAt: now,
      })
      .onConflictDoNothing()
  }
  await broadcastRealtimeEvent({
    userId: request.userId,
    kind: 'agent',
    rowId: id,
    action: 'create',
    tableId: 'agentic_sessions',
    payload: {
      id,
      title,
      harness: 'kylrix',
      status: 'active',
      isPinned: false,
      isPublic: false,
      workspaceId,
      createdAt: now,
      updatedAt: now,
    },
  })
  return { id, workspaceId }
}

export async function runAgentTask(request: AgentTaskRequest): Promise<AgentTaskResult> {
  assertProFeature(await resolveUserPlanContext(request.userId), 'Managed AI agents')
  const prompt = request.prompt.trim()
  if (!prompt) {
    return {
      success: false,
      output: '',
      summary: 'Prompt was empty.',
      provider: 'fallback',
      error: 'Empty prompt provided.',
    }
  }

  let session: { id: string; workspaceId: string | null }
  try {
    session = await ensureAgentTaskSession(request, prompt)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not open an agent session.'
    return {
      success: false,
      output: '',
      summary: 'Could not open an agent session.',
      provider: 'fallback',
      error: message,
    }
  }

  let history: Array<{ role: string; content: string }> = []
  try {
    history = await loadSessionHistory(session.id, 12)
    await appendObjectSessionMessage({
      userId: request.userId,
      sessionId: session.id,
      role: 'user',
      content: prompt,
      source: 'kylrix-agent-task',
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not record the agent session message.'
    return {
      success: false,
      output: '',
      summary: 'Could not record the agent session message.',
      provider: 'fallback',
      sessionId: session.id,
      error: message,
    }
  }

  const agent = await runWorkspaceAgent({
    userId: request.userId,
    sessionId: session.id,
    workspaceId: session.workspaceId,
    prompt,
    history,
    context: request.context,
    model: request.model,
  })
  const outputText = agent.reply
  try {
    await appendObjectSessionMessage({
      userId: request.userId,
      sessionId: session.id,
      role: 'assistant',
      content: outputText,
      source: 'kylrix-agent-task',
      metadata: { provider: agent.provider, steps: agent.steps },
    })
    await createCheckpoint({
      sessionId: session.id,
      userId: request.userId,
      workspaceId: session.workspaceId,
      kind: 'progress',
      title: 'Agent task completed',
      summary: `Prompt: ${prompt}\nResult: ${outputText.slice(0, 1_200)}`.slice(0, 4_000),
      state: {
        status: 'done',
        decisions: [outputText.slice(0, 240)],
      },
      harness: 'kylrix',
    })
  } catch (error) {
    console.warn(
      '[agent-runner] Failed to persist task session memory:',
      error instanceof Error ? error.message : error,
    )
  }
  const provider: AgentTaskResult['provider'] =
    agent.provider === 'workers-ai' ||
    agent.provider === 'google-ai' ||
    agent.provider === 'openrouter'
      ? agent.provider
      : 'fallback'

  const createdItems: NonNullable<AgentTaskResult['createdItems']> = {}
  const createdIdeaViaTool = agent.toolCalls.some(
    (call) => call.name === 'create_idea' && call.status === 'ok',
  )
  if (request.createIdeaOnComplete !== false && !createdIdeaViaTool) {
    try {
      const idea = await apiCreateIdea(request.userId, {
        title: `Agent: ${prompt.slice(0, 45)}`,
        content: outputText,
        ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}),
      })
      createdItems.ideaId = idea.id
    } catch (error) {
      console.warn('[agent-runner] Failed to save idea:', error instanceof Error ? error.message : error)
    }
  }

  return {
    success: true,
    output: outputText,
    summary: outputText.slice(0, 200) + (outputText.length > 200 ? '...' : ''),
    provider,
    sessionId: session.id,
    createdItems,
  }
}
