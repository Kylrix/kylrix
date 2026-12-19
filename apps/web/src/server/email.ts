export interface LoopsEmailParagraph {
  text: string
}

export type LoopsEmailTemplate =
  | 'notification'
  | 'loginCode'
  | 'passwordReset'
  | 'twoFactor'
  | 'accountUnlock'

export interface LoopsEmailInput {
  to: string
  subject: string
  template?: LoopsEmailTemplate
  html?: string
  text?: string
  from?: string
  recipientName?: string
  title?: string
  previewText?: string
  paragraphs?: Array<string | LoopsEmailParagraph>
  body?: string
  code?: string
  codeLabel?: string
  eyebrow?: string
  expiryNote?: string
  ctaText?: string
  ctaUrl?: string
  footerLabel?: string
  brandName?: string
  fromName?: string
  transactionalId?: string
  idempotencyKey?: string
  dataVariables?: Record<string, unknown>
}

export interface LoopsEmailResult {
  success: boolean
  error?: string
}

const LOOPS_TRANSACTIONAL_ENDPOINT = 'https://app.loops.so/api/v1/transactional'
const LOOPS_TEMPLATE_IDS: Record<LoopsEmailTemplate, string> = {
  notification: 'cmxuj6d4s0jhq01b6uk0z4703',
  loginCode: 'cmxusv0en0mlk0kyedag4wrxc',
  passwordReset: 'cmxusv47r0mup0k1hsxkcdc8b',
  twoFactor: 'cmxusv7w40mv10kzvw32k4e0b',
  accountUnlock: 'cmxusvbkt0n0z0kzv6at6hw4z',
}
const LOOPS_TEMPLATE_ENV_KEYS: Record<LoopsEmailTemplate, string> = {
  notification: 'LOOPS_NOTIFICATION_TEMPLATE_ID',
  loginCode: 'LOOPS_LOGIN_TEMPLATE_ID',
  passwordReset: 'LOOPS_PASSWORD_RESET_TEMPLATE_ID',
  twoFactor: 'LOOPS_TWO_FACTOR_TEMPLATE_ID',
  accountUnlock: 'LOOPS_ACCOUNT_UNLOCK_TEMPLATE_ID',
}
const AUTH_TEMPLATES = new Set<LoopsEmailTemplate>([
  'loginCode',
  'passwordReset',
  'twoFactor',
  'accountUnlock',
])
const MAX_ATTEMPTS = 3

export function getLoopsApiKey(): string | undefined {
  const key = process.env.LOOPS_API || process.env.LOOPS_API_KEY
  return key?.trim() || undefined
}

export function isLoopsConfigured(): boolean {
  return Boolean(getLoopsApiKey())
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match: string, code: string) =>
      String.fromCharCode(Number.parseInt(code, 10)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_match: string, code: string) =>
      String.fromCharCode(Number.parseInt(code, 16)),
    )
}

function parseAddress(value: string): { address: string; displayName?: string } {
  const trimmed = String(value || '').trim()
  const match = trimmed.match(/^(.*)<([^>]+)>$/)
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, '')
    return { address: match[2].trim(), displayName: name || undefined }
  }
  return { address: trimmed }
}

function normalizeParagraphs(
  paragraphs?: Array<string | LoopsEmailParagraph>,
): string[] {
  if (!Array.isArray(paragraphs)) return []
  return paragraphs
    .map((entry) => (typeof entry === 'string' ? entry : entry.text))
    .map((entry) => String(entry).trim())
    .filter(Boolean)
}

function paragraphsFromText(text: string): string[] {
  return String(text || '')
    .split(/\r?\n+/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
}

function parseEmailHtml(
  html: string,
  brandName: string,
): { title: string | null; paragraphs: string[]; ctaText: string; ctaUrl: string } {
  let source = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')

  let ctaText = ''
  let ctaUrl = ''
  const anchorMatch = source.match(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
  )
  if (anchorMatch) {
    const href = decodeHtmlEntities(anchorMatch[1]).trim()
    const label = decodeHtmlEntities(anchorMatch[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
    if (href && label) {
      ctaUrl = href
      ctaText = label
      source = source.replace(anchorMatch[0], ' ')
    }
  }

  let title: string | null = null
  const headingMatch = source.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i)
  if (headingMatch) {
    const heading = decodeHtmlEntities(headingMatch[1].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
    if (heading) {
      title = heading
      source = source.replace(headingMatch[0], ' ')
    }
  }

  const text = decodeHtmlEntities(
    source
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|li|section|article|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)

  const isTemplateIntro = (line: string) =>
    line.toLowerCase() === brandName.toLowerCase() ||
    /^(?:hi|hello|hey)\b[^.!?]{0,80}[!,]$/i.test(line)
  while (lines.length > 0 && isTemplateIntro(lines[0])) lines.shift()

  return { title, paragraphs: lines, ctaText, ctaUrl }
}

function productBrandName(): string {
  return (process.env.NAME || process.env.PRODUCT_NAME || 'Kylrix').trim() || 'Kylrix'
}

function isSelfHostedEmailDeployment(): boolean {
  const truthy = (value: string | undefined) =>
    ['true', '1', 'yes', 'on'].includes(String(value || '').trim().toLowerCase())
  return truthy(process.env.SELFHOSTED) || truthy(process.env.SELFHOST_MODE)
}

function normalizeOrigin(raw: string | undefined): string | null {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.origin.replace(/\/+$/, '')
  } catch {
    return null
  }
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
}

function isLegacyCloudHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === 'kylrix.space' || host === 'www.kylrix.space'
}

export function appBaseUrl(): string {
  const candidates = [
    process.env.KYLRIX_APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URI,
    process.env.PUBLIC_APP_URL,
  ]
    .map((value) => normalizeOrigin(value))
    .filter((value): value is string => Boolean(value))
  if (isSelfHostedEmailDeployment()) return candidates[0] || 'http://localhost:5003'
  const nonLoopback = candidates.find((origin) => !isLoopbackHost(new URL(origin).hostname))
  if (nonLoopback) {
    return isLegacyCloudHost(new URL(nonLoopback).hostname) ? 'https://kylrix.tech' : nonLoopback
  }
  if (process.env.NODE_ENV !== 'production') {
    const loopback = candidates[0]
    if (loopback) return loopback
  }
  return 'https://kylrix.tech'
}

function resolveCtaUrl(raw: string | undefined, fallbackPath: string): string {
  const value = String(raw || '').trim()
  if (!value) return appUrl(fallbackPath)
  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value)
      if (!isSelfHostedEmailDeployment() && isLegacyCloudHost(parsed.hostname)) {
        return new URL(`${parsed.pathname}${parsed.search}${parsed.hash}`, 'https://kylrix.tech').toString()
      }
      return parsed.toString()
    } catch {
      return appUrl(fallbackPath)
    }
  }
  return appUrl(value.startsWith('/') ? value : `/${value}`)
}

export function appUrl(path = '/app'): string {
  const base = appBaseUrl()
  const raw = String(path || '/app').trim() || '/app'
  if (/^https?:\/\//i.test(raw)) return resolveCtaUrl(raw, '/app')
  const normalized = raw.startsWith('/') ? raw : `/${raw}`
  return `${base}${normalized}`
}

function createIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID()
  }
  return `loops-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function waitBeforeRetry(attempt: number, response?: Response): Promise<boolean> {
  if (attempt >= MAX_ATTEMPTS) return false
  let delayMs = attempt * 1000
  const retryAfter = response?.headers.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds) && seconds > 0) {
      delayMs = Math.min(seconds * 1000, 10_000)
    }
  }
  await new Promise((resolve) => setTimeout(resolve, delayMs))
  return true
}

export async function sendLoopsEmail(input: LoopsEmailInput): Promise<LoopsEmailResult> {
  const apiKey = getLoopsApiKey()
  if (!apiKey) {
    return { success: false, error: 'LOOPS_API is not configured' }
  }
  const to = String(input.to || '').trim()
  if (!to) {
    return { success: false, error: 'No email recipient provided' }
  }

  const brandName = (input.brandName || productBrandName()).trim() || 'Kylrix'
  const template: LoopsEmailTemplate = input.template || 'notification'
  const isAuthTemplate = AUTH_TEMPLATES.has(template)
  const parsed = input.html
    ? parseEmailHtml(input.html, brandName)
    : { title: null, paragraphs: [], ctaText: '', ctaUrl: '' }
  const explicitParagraphs = normalizeParagraphs(input.paragraphs)
  const paragraphs =
    explicitParagraphs.length > 0
      ? explicitParagraphs
      : parsed.paragraphs.length > 0
        ? parsed.paragraphs
        : paragraphsFromText(input.text || '')
  const bodyText = String(input.body || paragraphs.join('\n\n') || input.text || '').trim()
  const subject = String(input.subject || '').trim()
  if (!subject) {
    return { success: false, error: 'Email subject is required' }
  }
  const title = String(input.title || parsed.title || subject).trim()
  const ctaUrl = resolveCtaUrl(input.ctaUrl || parsed.ctaUrl, '/app')
  const ctaText = String(input.ctaText || parsed.ctaText || 'Open Kylrix').trim()
  const recipientName = String(
    input.recipientName || to.split('@')[0] || 'there',
  ).trim()
  const previewText = String(
    input.previewText || (isAuthTemplate ? bodyText : paragraphs[0]) || subject,
  )
    .replace(/\s+/g, ' ')
    .slice(0, 140)
    .trim()
  const fromFields = parseAddress(input.from || process.env.EMAIL_FROM || '')
  const fromName = String(
    input.fromName || fromFields.displayName || brandName,
  ).trim()
  const footerLabel = String(
    input.footerLabel ||
      (isAuthTemplate
        ? 'Kylrix will never ask you for this code. If you did not request it, you can safely ignore this message.'
        : `You're receiving this because you have a ${brandName} account.`),
  ).trim()
  const eyebrow = String(
    input.eyebrow || (isAuthTemplate ? 'KYLRIX ACCOUNT' : 'KYLRIX UPDATE'),
  ).trim()
  const transactionalId = String(
    input.transactionalId ||
      process.env[LOOPS_TEMPLATE_ENV_KEYS[template]] ||
      LOOPS_TEMPLATE_IDS[template],
  ).trim()

  const dataVariables: Record<string, unknown> = {
    ...(input.dataVariables ?? {}),
    subject,
    previewText,
    fromName,
    eyebrow,
    title,
    recipientName,
    ctaText,
    ctaUrl,
    footerLabel,
    ...(isAuthTemplate
      ? {
          body: bodyText || 'Use the one-time code below to continue.',
          code: String(input.code || '').trim(),
          codeLabel: String(input.codeLabel || 'ONE-TIME CODE').trim(),
          expiryNote: String(
            input.expiryNote ||
              'This code expires in 5 minutes. If you did not request it, ignore this message.',
          ).trim(),
        }
      : {
          paragraphs:
            paragraphs.length > 0
              ? paragraphs.map((text) => ({ text }))
              : [{ text: bodyText || subject }],
        }),
  }

  const payload = JSON.stringify({
    email: to,
    transactionalId,
    dataVariables,
    addToAudience: false,
  })
  const idempotencyKey = input.idempotencyKey?.trim() || createIdempotencyKey()

  const post = () =>
    fetch(LOOPS_TRANSACTIONAL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: payload,
      signal: AbortSignal.timeout(15_000),
    })

  let lastError = 'Loops request failed'
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await post()
      const body = (await response.json().catch(() => null)) as {
        success?: boolean
        message?: string
        error?: string | { message?: string }
      } | null
      if (response.ok && body?.success !== false) {
        return { success: true }
      }
      const message =
        body?.message ||
        (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
        response.statusText ||
        'send failed'
      lastError = `Loops ${response.status}: ${message}`
      const retryable = response.status === 429 || response.status >= 500
      if (retryable && (await waitBeforeRetry(attempt, response))) continue
      return { success: false, error: lastError }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Loops request failed'
      if (await waitBeforeRetry(attempt)) continue
      return { success: false, error: lastError }
    }
  }
  return { success: false, error: lastError }
}
