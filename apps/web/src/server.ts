import serverEntry from '@tanstack/react-start/server-entry'
import { DurableObject } from 'cloudflare:workers'
import { isGoArchBackendPath, isGoArchEnabled, proxyToGo } from './server/go-arch'

type RateLimitResult = { allowed: boolean; binding?: LimiterName }
type RateLimitCheck = {
  binding: LimiterName
  limit: number
  windowMs: number
}
type RateLimiterNamespace = {
  getByName: (name: string) => {
    check: (checks: RateLimitCheck[], now: number) => Promise<RateLimitResult>
  }
}
type QueueProducer = {
  send: (body: unknown, options?: { contentType?: string }) => Promise<void>
}
type WorkerEnv = {
  JOBS?: QueueProducer
  MAINTENANCE_MODE?: string
  SELFHOSTED?: string
  SELFHOST_MODE?: string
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
type LimiterName =
  | 'RL_AUTH'
  | 'RL_AUTH_STRICT'
  | 'RL_MCP'
  | 'RL_API'
  | 'RL_PUBLIC'
  | 'RL_PAGE'
  | 'RL_SERVER_FN'
type CacheStorageWithDefault = CacheStorage & { default?: Cache }

const RATE_LIMITS: Record<LimiterName, { limit: number; windowMs: number }> = {
  RL_AUTH_STRICT: { limit: 10, windowMs: 60_000 },
  RL_AUTH: { limit: 120, windowMs: 60_000 },
  RL_PUBLIC: { limit: 60, windowMs: 60_000 },
  RL_MCP: { limit: 300, windowMs: 60_000 },
  RL_API: { limit: 300, windowMs: 60_000 },
  RL_PAGE: { limit: 300, windowMs: 60_000 },
  RL_SERVER_FN: { limit: 600, windowMs: 60_000 },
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
const CACHEABLE_CONTENT_TYPES = [
  'application/json',
  'application/xml',
  'text/xml',
  'text/plain',
  'image/png',
]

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

function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return ''
  let trimmed = raw.trim()
  if (!trimmed) return ''
  // Strip brackets/ports without mangling bare IPv6 literals.
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(trimmed)
  if (bracketed) {
    trimmed = bracketed[1]
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(trimmed)) {
    trimmed = trimmed.slice(0, trimmed.lastIndexOf(':'))
  }
  return trimmed.slice(0, 64)
}

function clientIp(request: Request): string {
  const cf = normalizeIp(request.headers.get('cf-connecting-ip'))
  if (cf) return cf
  const realIp = normalizeIp(request.headers.get('x-real-ip'))
  if (realIp) return realIp
  // The right-most X-Forwarded-For entry is the hop added by the trusted edge
  // proxy; left-most entries are client-controlled and trivially spoofable.
  const forwardedChain = request.headers.get('x-forwarded-for')
  if (forwardedChain) {
    const last = forwardedChain.split(',').map((part) => normalizeIp(part)).filter(Boolean).pop()
    if (last) return last
  }
  return 'unknown'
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
    path === '/api/v1/auth/register' ||
    path === '/api/v1/auth/bootstrap' ||
    path === '/api/v1/auth/recover' ||
    path === '/api/v1/auth/username' ||
    path === '/api/v1/auth/keys/password' ||
    path.startsWith('/api/v1/auth/email/')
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

class MemoryRateLimiter {
  private windows = new Map<LimiterName, { start: number; count: number }>()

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

  prune(now: number): void {
    for (const [binding, window] of this.windows) {
      if (now - window.start >= RATE_LIMITS[binding].windowMs) this.windows.delete(binding)
    }
  }
}

export class StrictRateLimiter extends DurableObject {
  private limiter = new MemoryRateLimiter()

  check(checks: RateLimitCheck[], now: number): RateLimitResult {
    return this.limiter.check(checks, now)
  }
}

const LOCAL_RATE_LIMITER_MAX_ENTRIES = 20_000
const localRateLimiters = new Map<string, { limiter: MemoryRateLimiter; seenAt: number }>()
let lastLocalRateLimitPrune = 0

function checkLocalRateLimit(ip: string, checks: RateLimitCheck[], now: number): RateLimitResult {
  if (now - lastLocalRateLimitPrune > 60_000 || localRateLimiters.size > LOCAL_RATE_LIMITER_MAX_ENTRIES) {
    lastLocalRateLimitPrune = now
    for (const [key, entry] of localRateLimiters) {
      if (now - entry.seenAt > 10 * 60_000) localRateLimiters.delete(key)
      else entry.limiter.prune(now)
    }
    if (localRateLimiters.size > LOCAL_RATE_LIMITER_MAX_ENTRIES) {
      localRateLimiters.clear()
    }
  }
  let entry = localRateLimiters.get(ip)
  if (!entry) {
    entry = { limiter: new MemoryRateLimiter(), seenAt: now }
    localRateLimiters.set(ip, entry)
  } else {
    entry.seenAt = now
  }
  return entry.limiter.check(checks, now)
}

function isMaintenanceReadOnly(env: WorkerEnv | undefined): boolean {
  let raw = ''
  try {
    raw = String(env?.MAINTENANCE_MODE ?? (typeof process !== 'undefined' ? process.env.MAINTENANCE_MODE : '') ?? '')
  } catch {
    raw = ''
  }
  const value = raw.trim().toLowerCase()
  return value === 'read_only' || value === 'read-only' || value === 'readonly' || value === 'on' || value === 'true'
}

function maintenanceResponse(): Response {
  return new Response(
    JSON.stringify({
      error: 'maintenance',
      message: 'The workspace is in read-only maintenance mode. Try again shortly.',
    }),
    {
      status: 503,
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'retry-after': '30',
      },
    },
  )
}

function isMaintenanceExempt(method: string, path: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true
  if (path === '/api/health') return true
  // Auth must stay reachable so operators can sign in and unlock a locked account.
  return isAuthPath(path)
}

function isServerFnPath(path: string): boolean {
  return path.startsWith('/_serverFn/')
}

function rateLimitChecks(method: string, path: string): LimiterName[] {
  const checks: LimiterName[] = []
  if (isAuthMutation(method, path)) checks.push('RL_AUTH_STRICT')
  if (isAuthPath(path)) checks.push('RL_AUTH')
  if (isPublicShareApiPath(path)) checks.push('RL_PUBLIC')
  if (isMcpPath(path)) checks.push('RL_MCP')
  if (path.startsWith('/api/')) checks.push('RL_API')
  if (isServerFnPath(path)) checks.push('RL_SERVER_FN')
  if (
    (method === 'GET' || method === 'HEAD') &&
    !path.startsWith('/api/') &&
    !isServerFnPath(path) &&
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

// High-volume page and serverFn traffic is limited in-isolate to avoid one
// Durable Object call per asset-like request. Sensitive/auth/API limits remain
// globally enforced through the Durable Object namespace.
const DISTRIBUTED_RATE_LIMIT_BINDINGS = new Set<LimiterName>([
  'RL_AUTH_STRICT',
  'RL_AUTH',
  'RL_PUBLIC',
  'RL_MCP',
  'RL_API',
])

async function enforceRateLimits(
  request: Request,
  method: string,
  path: string,
  ctx: ExecutionContext | undefined,
): Promise<Response | null> {
  const bindings = rateLimitChecks(method, path)
  if (bindings.length === 0) return null
  const checks = bindings.map((binding) => ({ binding, ...RATE_LIMITS[binding] }))
  const now = Date.now()
  const ip = clientIp(request)
  const namespace = bindings.some((binding) => DISTRIBUTED_RATE_LIMIT_BINDINGS.has(binding))
    ? ctx?.exports?.StrictRateLimiter
    : undefined
  try {
    const result = namespace
      ? await namespace.getByName(ip).check(checks, now)
      : checkLocalRateLimit(ip, checks, now)
    if (!result.allowed) {
      logEvent('warn', 'rate_limit.blocked', {
        binding: result.binding ?? 'unknown',
        path,
        method,
      })
      return rateLimitResponse()
    }
  } catch (error) {
    logEvent('error', 'rate_limit.error', {
      path,
      method,
      message: error instanceof Error ? error.message : String(error),
    })
  }
  return null
}

function isCacheableRequest(request: Request, path: string): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  if (request.headers.has('cookie') || request.headers.has('authorization')) return false
  if (request.headers.get('cache-control')?.includes('no-cache')) return false
  if (PUBLIC_METADATA_PATHS.has(path) || path === '/api/og') return true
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

const SECURITY_HEADERS: Array<[string, string]> = [
  ['x-content-type-options', 'nosniff'],
  ['referrer-policy', 'strict-origin-when-cross-origin'],
  ['x-frame-options', 'SAMEORIGIN'],
  ['cross-origin-opener-policy', 'same-origin-allow-popups'],
  ['cross-origin-resource-policy', 'same-origin'],
  ['x-dns-prefetch-control', 'off'],
  ['x-permitted-cross-domain-policies', 'none'],
  [
    'permissions-policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
  ],
]

function withSecurityHeaders(response: Response, url: URL, request?: Request): Response {
  const forwardedProto = request?.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  const isHttps = url.protocol === 'https:' || forwardedProto === 'https'
  if (response.status === 101) return response
  try {
    const secured = new Response(response.body, response)
    for (const [name, value] of SECURITY_HEADERS) {
      if (!secured.headers.has(name)) secured.headers.set(name, value)
    }
    if (isHttps && !secured.headers.has('strict-transport-security')) {
      secured.headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains')
    }
    return secured
  } catch {
    return response
  }
}

type StandardRuntime = {
  ensureDatabaseReady: () => Promise<unknown>
  ensureTrashSchema: () => Promise<unknown>
  ensureFeedSchema: () => Promise<unknown>
  ensureAtRestKeyReady: () => Promise<unknown>
  withBackgroundContext: <T>(waitUntil: ((promise: Promise<unknown>) => void) | undefined, fn: () => T) => T
}

let standardRuntimePromise: Promise<StandardRuntime> | undefined
let standardRuntimeValue: StandardRuntime | undefined
let standardRuntimeReady = false
let standardRuntimeInitPromise: Promise<void> | undefined

function loadStandardRuntime(): Promise<StandardRuntime> {
  if (!standardRuntimePromise) {
    standardRuntimePromise = Promise.all([
      import('./server/db/client'),
      import('./server/db/migrate-trash'),
      import('./server/db/migrate-feed'),
      import('./server/at-rest-init'),
      import('./server/realtime'),
    ]).then(([dbClient, migrateTrash, migrateFeed, atRestInit, realtime]) => {
      standardRuntimeValue = {
        ensureDatabaseReady: dbClient.ensureDatabaseReady,
        ensureTrashSchema: migrateTrash.ensureTrashSchema,
        ensureFeedSchema: migrateFeed.ensureFeedSchema,
        ensureAtRestKeyReady: atRestInit.ensureAtRestKeyReady,
        withBackgroundContext: realtime.withBackgroundContext,
      }
      return standardRuntimeValue
    })
  }
  return standardRuntimePromise
}

function logStartupFailure(event: string, error: unknown): void {
  logEvent('error', event, {
    message: error instanceof Error ? error.message : String(error),
  })
}

async function ensureStandardRuntimeReady(runtime: StandardRuntime): Promise<void> {
  if (standardRuntimeReady) return
  if (!standardRuntimeInitPromise) {
    standardRuntimeInitPromise = (async () => {
      await runtime.ensureDatabaseReady().catch((error) => logStartupFailure('db.ready_failed', error))
      await Promise.all([
        runtime.ensureTrashSchema().catch((error) => logStartupFailure('trash_schema.ensure_failed', error)),
        runtime.ensureFeedSchema().catch((error) => logStartupFailure('feed_schema.ensure_failed', error)),
        runtime.ensureAtRestKeyReady().catch((error) => logStartupFailure('at_rest.key_init_failed', error)),
      ])
      standardRuntimeReady = true
    })()
  }
  await standardRuntimeInitPromise
}

async function handleFetch(
  request: Request,
  env: WorkerEnv | undefined,
  ctx: ExecutionContext | undefined,
): Promise<Response> {
  const url = new URL(request.url)
  const method = request.method
  const path = url.pathname
  const started = Date.now()

  if (isGoArchEnabled()) {
    try {
      if (isGoArchBackendPath(path)) return await proxyToGo(request)
      const response = withSecurityHeaders(await serverEntry.fetch(request), url, request)
      if (response.status >= 500) {
        logEvent('error', 'request.server_error', {
          mode: 'go_arch',
          method,
          path,
          status: response.status,
          durationMs: Date.now() - started,
        })
      }
      return response
    } catch (error) {
      logEvent('error', 'request.unhandled_error', {
        mode: 'go_arch',
        method,
        path,
        durationMs: Date.now() - started,
        message: error instanceof Error ? error.message : String(error),
      })
      return new Response(JSON.stringify({ error: 'internal_error' }), {
        status: 500,
        headers: {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'strict-origin-when-cross-origin',
        },
      })
    }
  }

  // Health checks must stay cheap and must not wait on schema/runtime setup.
  if (path === '/api/health' && (method === 'GET' || method === 'HEAD')) {
    return withSecurityHeaders(
      new Response(
        JSON.stringify({ status: 'ok', app: 'kylrix', timestamp: new Date().toISOString() }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
      url,
      request,
    )
  }

  try {
    const runtime = standardRuntimeValue ?? (await loadStandardRuntime())
    if (!standardRuntimeReady) await ensureStandardRuntimeReady(runtime)
    const { withBackgroundContext } = runtime
    const limited = await enforceRateLimits(request, method, path, ctx)
    if (limited) return limited
    if (isMaintenanceReadOnly(env) && !isMaintenanceExempt(method, path)) {
      return maintenanceResponse()
    }

    const cache = defaultCache()
    const cacheable = Boolean(cache && isCacheableRequest(request, path))
    if (cacheable && cache) {
      const cached = await cache.match(request).catch(() => undefined)
      if (cached) return withSecurityHeaders(cached, url, request)
    }

    const response = withSecurityHeaders(
      await withBackgroundContext(
        typeof ctx?.waitUntil === 'function' ? (promise) => ctx.waitUntil(promise) : undefined,
        () => serverEntry.fetch(request),
      ),
      url,
      request,
    )

    if (cacheable && cache && isCacheableResponse(response)) {
      const copy = response.clone()
      const persistence = cache.put(request, copy).catch((error) => {
        logEvent('warn', 'cache.put_failed', {
          path,
          message: error instanceof Error ? error.message : String(error),
        })
      })
      if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(persistence)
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
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
      },
    })
  }
}

function isJobMessage(body: unknown): body is { type: typeof JOB_MESSAGE_TYPE; requestedAt?: number } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false
  return (body as { type?: unknown }).type === JOB_MESSAGE_TYPE
}


async function runAtRestBackfill(): Promise<void> {
  if (isGoArchEnabled()) return
  try {
    const { backfillEncryptedAtRestValues } = await import('./server/at-rest-backfill')
    const result = await backfillEncryptedAtRestValues({ budgetMs: 4_000, batchLimit: 100 })
    if (!result.completed || result.updated > 0) {
      logEvent('info', 'at_rest.backfill', { ...result })
    }
  } catch (error) {
    logEvent('error', 'at_rest.backfill_failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

async function handleScheduled(controller: ScheduledController, env: WorkerEnv): Promise<void> {
  if (isGoArchEnabled()) return
  const [{ ensureTrashSchema }, { ensureFeedSchema }] = await Promise.all([
    import('./server/db/migrate-trash'),
    import('./server/db/migrate-feed'),
  ])
  await ensureTrashSchema().catch(() => undefined)
  await ensureFeedSchema().catch(() => undefined)
  await runAtRestBackfill()
  const requestedAt = controller.scheduledTime ?? Date.now()
  const message = { type: JOB_MESSAGE_TYPE, requestedAt }
  let enqueued = false
  try {
    if (env.JOBS) {
      await env.JOBS.send(message, { contentType: 'json' })
      logEvent('info', 'jobs.enqueued', { cron: controller.cron ?? null })
      enqueued = true
    }
  } catch (error) {
    logEvent('error', 'jobs.enqueue_failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  }

  if (!enqueued) {
    try {
      const { runDueScheduledJobs } = await import('./server/scheduler')
      const result = await runDueScheduledJobs({ limit: 10, budgetMs: 30_000 })
      logEvent('info', 'jobs.direct_run', { ...result })
    } catch (error) {
      logEvent('error', 'jobs.direct_run_failed', {
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  try {
    const { purgeExpiredTrash } = await import('./server/trash.server')
    const purged = await purgeExpiredTrash({ limit: 100, budgetMs: 10_000 })
    if (purged.total > 0 || !purged.done) {
      logEvent('info', 'trash.purged', { ...purged })
    }
  } catch (error) {
    logEvent('error', 'trash.purge_failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    const { purgeInactiveUnverifiedAccounts } = await import('./server/unverified-cleanup')
    const purged = await purgeInactiveUnverifiedAccounts({ limit: 25, budgetMs: 10_000 })
    if (purged.purged > 0 || purged.failed > 0 || !purged.done) {
      logEvent('info', 'unverified.purged', { ...purged })
    }
  } catch (error) {
    logEvent('error', 'unverified.purge_failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

async function handleQueue(batch: QueueBatch, _env: WorkerEnv): Promise<void> {
  if (isGoArchEnabled()) {
    for (const message of batch.messages) message.ack()
    return
  }
  const [{ ensureTrashSchema }, { ensureFeedSchema }] = await Promise.all([
    import('./server/db/migrate-trash'),
    import('./server/db/migrate-feed'),
  ])
  await ensureTrashSchema().catch(() => undefined)
  await ensureFeedSchema().catch(() => undefined)
  await runAtRestBackfill()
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
    const { runDueScheduledJobs } = await import('./server/scheduler')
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

  try {
    const { purgeExpiredTrash } = await import('./server/trash.server')
    const purged = await purgeExpiredTrash({ limit: 100, budgetMs: 10_000 })
    if (purged.total > 0 || !purged.done) {
      logEvent('info', 'trash.purged', { queue: batch.queue, ...purged })
    }
  } catch (error) {
    logEvent('error', 'trash.purge_failed', {
      queue: batch.queue,
      message: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    const { purgeInactiveUnverifiedAccounts } = await import('./server/unverified-cleanup')
    const purged = await purgeInactiveUnverifiedAccounts({ limit: 25, budgetMs: 10_000 })
    if (purged.purged > 0 || purged.failed > 0 || !purged.done) {
      logEvent('info', 'unverified.purged', { queue: batch.queue, ...purged })
    }
  } catch (error) {
    logEvent('error', 'unverified.purge_failed', {
      queue: batch.queue,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

export async function runMaintenanceTick(): Promise<void> {
  if (isGoArchEnabled()) return
  await handleScheduled({ scheduledTime: Date.now(), cron: 'selfhost-interval' }, {})
}

export default {
  fetch: handleFetch,
  scheduled: handleScheduled,
  queue: handleQueue,
}
