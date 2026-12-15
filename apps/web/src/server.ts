import serverEntry from '@tanstack/react-start/server-entry'
import { DurableObject } from 'cloudflare:workers'
import { runDueScheduledJobs } from './server/scheduler'

type RateLimitResult = { allowed: boolean; binding?: LimiterName }
type RateLimitCheck = {
  binding: LimiterName
  limit: number
  windowMs: number
}
type RateLimiterNamespace = {
  getByName: (name: string) => {
    check: (checks: RateLimitCheck[], now: number) => Promise<RateLimitResult>
    snapshot: (now: number) => Promise<Record<string, { count: number; elapsed: number }>>
  }
}
type QueueProducer = {
  send: (body: unknown, options?: { contentType?: string }) => Promise<void>
}
type WorkerEnv = {
  JOBS?: QueueProducer
}
type RateLimitDebug = {
  namespace?: boolean
  exportsKeys?: string[]
  ip?: string
  before?: Record<string, { count: number; elapsed: number }>
  result?: RateLimitResult
  after?: Record<string, { count: number; elapsed: number }>
  error?: string
}
type ExecutionContext = {
  waitUntil: (promise: Promise<unknown>) => void
  exports?: {
    StrictRateLimiter?: RateLimiterNamespace
  }
}
type QueueMessage = {
  body: unknown
  ack: () => void
  retry: (options?: { delaySeconds?: number }) => void
}
type QueueBatch = {
  queue: string
  messages: QueueMessage[]
}
type ScheduledController = {
  cron?: string
  scheduledTime?: number
}
type LimiterName = 'RL_AUTH' | 'RL_AUTH_STRICT' | 'RL_MCP' | 'RL_API' | 'RL_PUBLIC' | 'RL_PAGE'
type CacheStorageWithDefault = CacheStorage & { default?: Cache }

const RATE_LIMITS: Record<LimiterName, { limit: number; windowMs: number }> = {
  RL_AUTH_STRICT: { limit: 10, windowMs: 10_000 },
  RL_AUTH: { limit: 120, windowMs: 60_000 },
  RL_PUBLIC: { limit: 60, windowMs: 60_000 },
  RL_MCP: { limit: 300, windowMs: 60_000 },
  RL_API: { limit: 300, windowMs: 60_000 },
  RL_PAGE: { limit: 300, windowMs: 60_000 },
}

const JOB_MESSAGE_TYPE = 'run_scheduled_jobs'
const PUBLIC_METADATA_PATHS = new Set([
  '/robots.txt',
  '/sitemap.xml',
  '/.well-known/agent.json',
  '/.well-known/ai-plugin.json',
  '/.well-known/jwks.json',
  '/.well-known/oauth-authorization-server',
  '/.well-known/oauth-protected-resource',
  '/.well-known/openid-configuration',
])
const CACHEABLE_CONTENT_TYPES = ['application/json', 'application/xml', 'text/xml', 'text/plain']

function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields })
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return request.headers.get('cf-connecting-ip') || forwarded || 'unknown'
}

function isAuthPath(path: string): boolean {
  return (
    path === '/login' ||
    path.startsWith('/login/') ||
    path === '/sign-in' ||
    path.startsWith('/sign-in/') ||
    path.startsWith('/join/') ||
    path.startsWith('/api/auth/') ||
    path.startsWith('/api/v1/auth/') ||
    path === '/oauth/authorize' ||
    path === '/oauth/consent'
  )
}

function isAuthMutation(method: string, path: string): boolean {
  if (method !== 'POST') return false
  return (
    path.startsWith('/api/auth/sign-in') ||
    path.startsWith('/api/auth/sign-up') ||
    path.startsWith('/api/auth/email-otp') ||
    path.startsWith('/api/auth/request-password-reset') ||
    path.startsWith('/api/auth/reset-password') ||
    path.startsWith('/api/auth/change-password') ||
    path.startsWith('/api/auth/oauth2/register') ||
    path.startsWith('/api/auth/oauth2/consent') ||
    path === '/api/v1/auth/signin' ||
    path === '/api/v1/auth/login' ||
    path === '/api/v1/auth/signup' ||
    path === '/api/v1/auth/register'
  )
}

function isMcpPath(path: string): boolean {
  return (
    path === '/mcp' ||
    path === '/api/mcp' ||
    path === '/api/v1/mcp' ||
    path.startsWith('/api/v1/mcp/')
  )
}

function isPublicShareApiPath(path: string): boolean {
  return (
    path.startsWith('/api/v1/public/') ||
    path.startsWith('/api/v1/vault/public/') ||
    path.startsWith('/api/v1/pairing/') ||
    path.startsWith('/api/v1/notes/public/') ||
    path.startsWith('/api/v1/ideas/public/')
  )
}

export class StrictRateLimiter extends DurableObject {
  private windows = new Map<LimiterName, { start: number; count: number }>()

  snapshot(now: number): Record<string, { count: number; elapsed: number }> {
    const result: Record<string, { count: number; elapsed: number }> = {}
    for (const [name, window] of this.windows) {
      result[name] = { count: window.count, elapsed: now - window.start }
    }
    return result
  }

  check(checks: RateLimitCheck[], now: number): RateLimitResult {
    for (const check of checks) {
      const window = this.windows.get(check.binding)
      if (!window || now - window.start >= check.windowMs) continue
      if (window.count >= check.limit) return { allowed: false, binding: check.binding }
    }
    for (const check of checks) {
      const window = this.windows.get(check.binding)
      if (!window || now - window.start >= check.windowMs) {
        this.windows.set(check.binding, { start: now, count: 1 })
      } else {
        window.count += 1
      }
    }
    return { allowed: true }
  }
}

function rateLimitChecks(method: string, path: string): LimiterName[] {
  const checks: LimiterName[] = []
  if (isAuthMutation(method, path)) checks.push('RL_AUTH_STRICT')
  if (isAuthPath(path)) checks.push('RL_AUTH')
  if (isPublicShareApiPath(path)) checks.push('RL_PUBLIC')
  if (isMcpPath(path)) checks.push('RL_MCP')
  if (path.startsWith('/api/')) checks.push('RL_API')
  if (
    (method === 'GET' || method === 'HEAD') &&
    !path.startsWith('/api/') &&
    !path.startsWith('/.well-known/') &&
    !path.startsWith('/assets/') &&
    !path.startsWith('/brand/')
  ) {
    checks.push('RL_PAGE')
  }
  return checks
}

function rateLimitResponse(): Response {
  return new Response(
    JSON.stringify({ error: 'rate_limited', message: 'Too many requests. Try again shortly.' }),
    {
      status: 429,
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'retry-after': '60',
        'access-control-allow-origin': '*',
      },
    },
  )
}

async function enforceRateLimits(
  request: Request,
  method: string,
  path: string,
  ctx: ExecutionContext,
  debug?: RateLimitDebug,
): Promise<Response | null> {
  const bindings = rateLimitChecks(method, path)
  if (bindings.length === 0) return null
  const namespace = ctx.exports?.StrictRateLimiter
  if (debug) {
    debug.namespace = Boolean(namespace)
    debug.exportsKeys = ctx.exports ? Object.keys(ctx.exports) : []
  }
  if (!namespace) {
    logEvent('error', 'rate_limit.unavailable', { path, method })
    return null
  }
  const checks = bindings.map((binding) => ({ binding, ...RATE_LIMITS[binding] }))
  const ip = clientIp(request)
  const stub = namespace.getByName(ip)
  const now = Date.now()
  try {
    if (debug) {
      debug.ip = ip
      debug.before = await stub.snapshot(now)
    }
    const result = await stub.check(checks, now)
    if (debug) {
      debug.result = result
      debug.after = await stub.snapshot(Date.now())
    }
    if (!result.allowed) {
      logEvent('warn', 'rate_limit.blocked', {
        binding: result.binding ?? 'unknown',
        path,
        method,
      })
      return rateLimitResponse()
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (debug) debug.error = message
    logEvent('error', 'rate_limit.error', {
      path,
      method,
      message,
    })
  }
  return null
}

function isCacheableRequest(request: Request, path: string): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  if (request.headers.has('cookie') || request.headers.has('authorization')) return false
  if (request.headers.get('cache-control')?.includes('no-cache')) return false
  if (PUBLIC_METADATA_PATHS.has(path)) return true
  return path.startsWith('/.well-known/oauth-authorization-server/') ||
    path.startsWith('/.well-known/oauth-protected-resource/') ||
    path.startsWith('/.well-known/openid-configuration/')
}

function isCacheableResponse(response: Response): boolean {
  if (response.status !== 200) return false
  if (response.headers.has('set-cookie')) return false
  const cacheControl = response.headers.get('cache-control') ?? ''
  if (!/\bpublic\b/i.test(cacheControl)) return false
  if (/\b(no-store|private)\b/i.test(cacheControl)) return false
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  return CACHEABLE_CONTENT_TYPES.some((type) => contentType.includes(type))
}

function defaultCache(): Cache | null {
  try {
    if (typeof caches === 'undefined') return null
    return (caches as CacheStorageWithDefault).default ?? null
  } catch {
    return null
  }
}

async function handleFetch(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url)
  const method = request.method
  const path = url.pathname
  const started = Date.now()
  const debug = request.headers.get('x-kylrix-debug') === '1'
  const rateDebug: RateLimitDebug | undefined = debug ? {} : undefined

  try {
    const limited = await enforceRateLimits(request, method, path, ctx, rateDebug)
    if (limited) return limited

    const cache = defaultCache()
    const cacheable = Boolean(cache && isCacheableRequest(request, path))
    if (cacheable && cache) {
      const cached = await cache.match(request).catch(() => undefined)
      if (cached) return cached
    }

    let response = await serverEntry.fetch(request)
    if (debug) {
      const headers = new Headers(response.headers)
      headers.set('x-kylrix-debug', JSON.stringify(rateDebug))
      response = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
    }

    if (cacheable && cache && isCacheableResponse(response)) {
      const copy = response.clone()
      const persistence = cache.put(request, copy).catch((error) => {
        logEvent('warn', 'cache.put_failed', {
          path,
          message: error instanceof Error ? error.message : String(error),
        })
      })
      if (typeof ctx.waitUntil === 'function') ctx.waitUntil(persistence)
    }

    if (response.status >= 500) {
      logEvent('error', 'request.server_error', {
        method,
        path,
        status: response.status,
        durationMs: Date.now() - started,
      })
    }

    return response
  } catch (error) {
    logEvent('error', 'request.unhandled_error', {
      method,
      path,
      durationMs: Date.now() - started,
      message: error instanceof Error ? error.message : String(error),
    })
    return new Response(JSON.stringify({ error: 'internal_error' }), {
      status: 500,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    })
  }
}

function isJobMessage(body: unknown): body is { type: typeof JOB_MESSAGE_TYPE; requestedAt?: number } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false
  return (body as { type?: unknown }).type === JOB_MESSAGE_TYPE
}

async function handleScheduled(controller: ScheduledController, env: WorkerEnv): Promise<void> {
  const requestedAt = controller.scheduledTime ?? Date.now()
  const message = { type: JOB_MESSAGE_TYPE, requestedAt }
  try {
    if (env.JOBS) {
      await env.JOBS.send(message, { contentType: 'json' })
      logEvent('info', 'jobs.enqueued', { cron: controller.cron ?? null })
      return
    }
  } catch (error) {
    logEvent('error', 'jobs.enqueue_failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    const result = await runDueScheduledJobs({ limit: 10, budgetMs: 30_000 })
    logEvent('info', 'jobs.direct_run', { ...result })
  } catch (error) {
    logEvent('error', 'jobs.direct_run_failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

async function handleQueue(batch: QueueBatch, env: WorkerEnv): Promise<void> {
  const jobMessages: QueueMessage[] = []
  for (const message of batch.messages) {
    if (isJobMessage(message.body)) {
      jobMessages.push(message)
    } else {
      logEvent('warn', 'jobs.unknown_message', { queue: batch.queue })
      message.ack()
    }
  }
  if (jobMessages.length === 0) return

  try {
    const result = await runDueScheduledJobs({ limit: 25, budgetMs: 30_000 })
    logEvent('info', 'jobs.processed', {
      queue: batch.queue,
      messages: jobMessages.length,
      ...result,
    })
    for (const message of jobMessages) message.ack()
  } catch (error) {
    logEvent('error', 'jobs.process_failed', {
      queue: batch.queue,
      messages: jobMessages.length,
      message: error instanceof Error ? error.message : String(error),
    })
    for (const message of jobMessages) message.retry({ delaySeconds: 30 })
  }
}

export default {
  fetch: handleFetch,
  scheduled: handleScheduled,
  queue: handleQueue,
}
