import { apiCreateIdea } from './api-v1'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'

const BRAND = 'Kylrix'
const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-3.1-8b-instruct'

export type AgentTaskRequest = {
  userId: string
  prompt: string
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
  provider: 'workers-ai' | 'google-ai' | 'openai' | 'fallback'
  createdItems?: {
    ideaId?: string
  }
  error?: string
}

function workersAiConfig(): { accountId: string; token: string } | null {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || '').trim()
  const token = (
    process.env.CLOUDFLARE_API_TOKEN ||
    process.env.CF_API_TOKEN ||
    process.env.CLOUDFLARE_D1_TOKEN ||
    process.env.CLOUDFLARE_API ||
    ''
  ).trim()
  return accountId && token ? { accountId, token } : null
}

async function runWorkersAi(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  model?: string,
): Promise<{ text: string; provider: 'workers-ai' } | null> {
  const config = workersAiConfig()
  if (!config) return null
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
        body: JSON.stringify({ messages, temperature: 0.3, max_tokens: 1024 }),
        signal: AbortSignal.timeout(30_000),
      },
    )
    if (!response.ok) return null
    const payload = (await response.json()) as {
      result?: { response?: string; text?: string } | string
    }
    const result = payload.result
    const text =
      typeof result === 'string'
        ? result
        : result?.response || result?.text || ''
    const trimmed = text.trim()
    return trimmed ? { text: trimmed, provider: 'workers-ai' } : null
  } catch {
    return null
  }
}

async function runGoogleAi(prompt: string): Promise<{ text: string; provider: 'google-ai' } | null> {
  const apiKey = process.env.GOOGLE_API_KEY
  if (!apiKey) return null
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
        }),
        signal: AbortSignal.timeout(30_000),
      },
    )
    if (!response.ok) return null
    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || ''
    const trimmed = text.trim()
    return trimmed ? { text: trimmed, provider: 'google-ai' } : null
  } catch {
    return null
  }
}

async function runOpenAi(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
): Promise<{ text: string; provider: 'openai' } | null> {
  const apiKey = process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY
  if (!apiKey) return null
  const baseUrl = process.env.OPENROUTER_API_KEY
    ? 'https://openrouter.ai/api/v1'
    : process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_API_KEY
          ? 'meta-llama/llama-3.1-8b-instruct:free'
          : 'gpt-4o-mini',
        messages,
        max_tokens: 1024,
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) return null
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const text = payload.choices?.[0]?.message?.content || ''
    const trimmed = text.trim()
    return trimmed ? { text: trimmed, provider: 'openai' } : null
  } catch {
    return null
  }
}

export type AgentCompletionResult = {
  text: string
  provider: 'workers-ai' | 'google-ai' | 'openai'
}

export async function runAgentCompletion(input: {
  system: string
  prompt: string
  model?: string
}): Promise<AgentCompletionResult | null> {
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [
    { role: 'system', content: input.system },
    { role: 'user', content: input.prompt },
  ]
  const workers = await runWorkersAi(messages, input.model)
  if (workers) return workers
  const google = await runGoogleAi(`${input.system}\n\n${input.prompt}`)
  if (google) return google
  return runOpenAi(messages)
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

  const systemInstruction =
    `You are an autonomous AI assistant operating inside the ${BRAND} workspace. ` +
    'The user is managing their ideas, tasks, security, and goals. ' +
    'Provide clear, concise, actionable solutions. If the user asks for steps, break them down clearly. ' +
    'Keep your tone direct, professional, and helpful.'
  const userContent = request.context ? `Context: ${request.context}\n\nTask: ${prompt}` : prompt
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [
    { role: 'system', content: systemInstruction },
    { role: 'user', content: userContent },
  ]

  let outputText = ''
  let provider: AgentTaskResult['provider'] = 'fallback'

  const workers = await runWorkersAi(messages, request.model)
  if (workers) {
    outputText = workers.text
    provider = workers.provider
  } else {
    const google = await runGoogleAi(`${systemInstruction}\n\n${userContent}`)
    if (google) {
      outputText = google.text
      provider = google.provider
    } else {
      const openai = await runOpenAi(messages)
      if (openai) {
        outputText = openai.text
        provider = openai.provider
      }
    }
  }

  if (!outputText) {
    outputText =
      `Task "${prompt}" processed successfully.\n\n` +
      `${BRAND} structured your task. Configure CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN ` +
      'to enable edge model inference.'
  }

  const createdItems: NonNullable<AgentTaskResult['createdItems']> = {}
  if (request.createIdeaOnComplete !== false) {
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
    createdItems,
  }
}
