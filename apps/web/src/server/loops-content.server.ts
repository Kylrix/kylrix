import { getLoopsApiKey } from './email'

const LOOPS_CONTENT_BASE = 'https://app.loops.so/api'
const MAX_ATTEMPTS = 3

export class LoopsContentError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'LoopsContentError'
    this.status = status
  }
}

export type LoopsMailingList = {
  id: string
  name: string
  description: string
  isPublic: boolean
  createdAt: string | null
  updatedAt: string | null
}

export type LoopsContactProperty = {
  name: string
  label: string
  type: string
}

export type LoopsCampaign = {
  id: string
  url: string
  name: string
  status: 'Draft' | 'Scheduled' | 'Sending' | 'Sent' | string
  emailMessageId: string | null
  emailMessageContentRevisionId?: string | null
  campaignGroupId: string | null
  mailingListId: string | null
}

export type LoopsEmailMessage = {
  id: string
  campaignId?: string | null
  subject?: string
  previewText?: string
  fromName?: string
  fromEmail?: string
  replyToEmail?: string
  emailFormat?: string
  lmx?: string
  contentRevisionId?: string | null
}

export type LoopsTransactionalEmail = {
  id: string
  url: string
  name: string
  draftEmailMessageId: string | null
  draftEmailMessageContentRevisionId: string | null
  publishedEmailMessageId: string | null
  transactionalGroupId: string | null
  createdAt: string | null
  updatedAt: string | null
  dataVariables: string[]
}

type LoopsErrorBody = {
  message?: string
  error?: string | { message?: string }
}

function loopsErrorMessage(body: LoopsErrorBody | null, status: number, statusText: string) {
  return (
    body?.message ||
    (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
    statusText ||
    `Loops request failed (${status})`
  )
}

async function waitBeforeRetry(attempt: number, response?: Response): Promise<boolean> {
  if (attempt >= MAX_ATTEMPTS) return false
  let delayMs = attempt * 750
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

async function loopsRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: Record<string, unknown>,
  options: { headers?: Record<string, string> } = {},
): Promise<T> {
  const apiKey = getLoopsApiKey()
  if (!apiKey) {
    throw new LoopsContentError(
      'LOOPS_API is not configured on the server.',
      400,
    )
  }
  const payload = body === undefined ? undefined : JSON.stringify(body)
  let lastError = 'Loops request failed'
  let lastStatus = 0

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(`${LOOPS_CONTENT_BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers ?? {}),
        },
        body: payload,
        signal: AbortSignal.timeout(20_000),
      })
      const text = await response.text()
      let parsed: unknown = null
      if (text) {
        try {
          parsed = JSON.parse(text)
        } catch {
          parsed = null
        }
      }
      if (response.ok) {
        return parsed as T
      }
      const message = loopsErrorMessage(
        parsed as LoopsErrorBody | null,
        response.status,
        response.statusText,
      )
      lastError = `Loops ${response.status}: ${message}`
      lastStatus = response.status
      if (
        (response.status === 429 || response.status >= 500) &&
        (await waitBeforeRetry(attempt, response))
      ) {
        continue
      }
      throw new LoopsContentError(lastError, response.status)
    } catch (caught) {
      if (caught instanceof LoopsContentError) throw caught
      lastError =
        caught instanceof Error ? caught.message : 'Loops request failed'
      lastStatus = 0
      if (await waitBeforeRetry(attempt)) continue
      throw new LoopsContentError(lastError, lastStatus)
    }
  }
  throw new LoopsContentError(lastError, lastStatus)
}

function parseMailingList(raw: unknown): LoopsMailingList | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const id = String(record.id ?? '').trim()
  const name = String(record.name ?? '').trim()
  if (!id || !name) return null
  return {
    id,
    name,
    description: String(record.description ?? ''),
    isPublic: Boolean(record.isPublic),
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
  }
}

export async function listLoopsMailingLists(): Promise<LoopsMailingList[]> {
  const lists: LoopsMailingList[] = []
  let cursor: string | null = null
  for (let page = 0; page < 5; page++) {
    const query = `perPage=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
    const response = await loopsRequest<unknown>('GET', `/v1/mailing-lists?${query}`)
    const data = Array.isArray(response)
      ? response
      : Array.isArray((response as { data?: unknown[] })?.data)
        ? (response as { data: unknown[] }).data
        : []
    for (const entry of data) {
      const list = parseMailingList(entry)
      if (list) lists.push(list)
    }
    const pagination = (response as { pagination?: { nextCursor?: string | null } })?.pagination
    const next = pagination?.nextCursor ? String(pagination.nextCursor) : ''
    if (!next || next === cursor) break
    cursor = next
  }
  return lists
}

export async function listLoopsContactProperties(): Promise<LoopsContactProperty[]> {
  const response = await loopsRequest<unknown>(
    'GET',
    '/v1/contacts/properties?list=custom',
  )
  const entries = Array.isArray(response)
    ? response
    : Array.isArray((response as { data?: unknown[] })?.data)
      ? (response as { data: unknown[] }).data
      : []
  return entries
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      const record = entry as Record<string, unknown>
      const name = String(record.key ?? record.name ?? '').trim()
      if (!name) return null
      return {
        name,
        label: String(record.label ?? name),
        type: String(record.type ?? 'string'),
      }
    })
    .filter((entry): entry is LoopsContactProperty => Boolean(entry))
}

export async function createLoopsContactProperty(
  name: string,
  type: 'string' | 'number' | 'boolean' | 'date' = 'string',
): Promise<void> {
  await loopsRequest<unknown>('POST', '/v1/contacts/properties', { name, type })
}

export async function ensureLoopsContactProperty(
  name: string,
  type: 'string' | 'number' | 'boolean' | 'date' = 'string',
): Promise<{ created: boolean }> {
  const properties = await listLoopsContactProperties()
  if (properties.some((property) => property.name.toLowerCase() === name.toLowerCase())) {
    return { created: false }
  }
  try {
    await createLoopsContactProperty(name, type)
    return { created: true }
  } catch (caught) {
    const message = caught instanceof Error ? caught.message.toLowerCase() : ''
    if (message.includes('already exists') || message.includes('duplicate')) {
      return { created: false }
    }
    const after = await listLoopsContactProperties()
    if (after.some((property) => property.name.toLowerCase() === name.toLowerCase())) {
      return { created: false }
    }
    throw caught
  }
}

export async function upsertLoopsContact(
  input: Record<string, unknown>,
): Promise<{ id: string | null }> {
  const response = await loopsRequest<{ id?: string }>('PUT', '/v1/contacts/update', input)
  return { id: response?.id ? String(response.id) : null }
}

export async function createLoopsMailingList(input: {
  name: string
  description?: string
  isPublic?: boolean
}): Promise<LoopsMailingList> {
  const response = await loopsRequest<unknown>('POST', '/v1/mailing-lists', {
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
  })
  const list = parseMailingList(response)
  if (!list) throw new LoopsContentError('Loops returned an invalid mailing list.', 502)
  return list
}

function parseCampaign(raw: unknown): LoopsCampaign {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: String(record.id ?? ''),
    url: String(record.url ?? ''),
    name: String(record.name ?? ''),
    status: String(record.status ?? 'Draft'),
    emailMessageId: record.emailMessageId ? String(record.emailMessageId) : null,
    emailMessageContentRevisionId: record.emailMessageContentRevisionId
      ? String(record.emailMessageContentRevisionId)
      : null,
    campaignGroupId: record.campaignGroupId ? String(record.campaignGroupId) : null,
    mailingListId: record.mailingListId ? String(record.mailingListId) : null,
  }
}

export async function createLoopsCampaign(input: {
  name: string
  mailingListId?: string | null
  campaignGroupId?: string | null
}): Promise<LoopsCampaign> {
  const response = await loopsRequest<unknown>('POST', '/v1/campaigns', {
    name: input.name,
    ...(input.mailingListId ? { mailingListId: input.mailingListId } : {}),
    ...(input.campaignGroupId ? { campaignGroupId: input.campaignGroupId } : {}),
  })
  const campaign = parseCampaign(response)
  if (!campaign.id) throw new LoopsContentError('Loops returned an invalid campaign.', 502)
  return campaign
}

export async function getLoopsCampaign(campaignId: string): Promise<LoopsCampaign> {
  const response = await loopsRequest<unknown>(
    'GET',
    `/v1/campaigns/${encodeURIComponent(campaignId)}`,
  )
  const campaign = parseCampaign(response)
  if (!campaign.id) throw new LoopsContentError('Loops returned an invalid campaign.', 502)
  return campaign
}

export async function updateLoopsCampaign(
  campaignId: string,
  input: { name?: string; mailingListId?: string | null },
): Promise<LoopsCampaign> {
  const body: Record<string, unknown> = {}
  if (input.name !== undefined) body.name = input.name
  if (input.mailingListId !== undefined) body.mailingListId = input.mailingListId || null
  if (Object.keys(body).length === 0) {
    return getLoopsCampaign(campaignId)
  }
  const response = await loopsRequest<unknown>(
    'POST',
    `/v1/campaigns/${encodeURIComponent(campaignId)}`,
    body,
  )
  const campaign = parseCampaign(response)
  if (!campaign.id) throw new LoopsContentError('Loops returned an invalid campaign.', 502)
  return campaign
}

export async function deleteLoopsCampaign(campaignId: string): Promise<void> {
  try {
    await loopsRequest<unknown>(
      'DELETE',
      `/v1/campaigns/${encodeURIComponent(campaignId)}`,
    )
  } catch (caught) {
    if (caught instanceof LoopsContentError && caught.status === 404) return
    throw caught
  }
}

export async function getLoopsEmailMessage(messageId: string): Promise<LoopsEmailMessage> {
  const response = await loopsRequest<unknown>(
    'GET',
    `/v1/email-messages/${encodeURIComponent(messageId)}`,
  )
  const record = (response && typeof response === 'object' ? response : {}) as Record<string, unknown>
  const id = String(record.id ?? '').trim()
  if (!id) throw new LoopsContentError('Loops returned an invalid email message.', 502)
  return {
    id,
    campaignId: record.campaignId ? String(record.campaignId) : null,
    subject: typeof record.subject === 'string' ? record.subject : undefined,
    previewText: typeof record.previewText === 'string' ? record.previewText : undefined,
    fromName: typeof record.fromName === 'string' ? record.fromName : undefined,
    fromEmail: typeof record.fromEmail === 'string' ? record.fromEmail : undefined,
    replyToEmail: typeof record.replyToEmail === 'string' ? record.replyToEmail : undefined,
    emailFormat: typeof record.emailFormat === 'string' ? record.emailFormat : undefined,
    lmx: typeof record.lmx === 'string' ? record.lmx : undefined,
    contentRevisionId: record.contentRevisionId
      ? String(record.contentRevisionId)
      : null,
  }
}

export async function updateLoopsEmailMessage(
  messageId: string,
  input: {
    expectedRevisionId: string
    subject: string
    previewText: string
    fromName: string
    fromEmail: string
    replyToEmail: string
    emailFormat: 'styled' | 'plain'
    lmx: string
    contactPropertiesFallbacks?: Record<string, string>
    dataVariablesFallbacks?: Record<string, string>
  },
): Promise<LoopsEmailMessage> {
  const response = await loopsRequest<unknown>(
    'POST',
    `/v1/email-messages/${encodeURIComponent(messageId)}`,
    {
      expectedRevisionId: input.expectedRevisionId,
      subject: input.subject,
      previewText: input.previewText,
      ...(input.fromName ? { fromName: input.fromName } : {}),
      ...(input.fromEmail ? { fromEmail: input.fromEmail } : {}),
      ...(input.replyToEmail ? { replyToEmail: input.replyToEmail } : {}),
      emailFormat: input.emailFormat,
      lmx: input.lmx,
      ...(input.contactPropertiesFallbacks
        ? { contactPropertiesFallbacks: input.contactPropertiesFallbacks }
        : {}),
      ...(input.dataVariablesFallbacks
        ? { dataVariablesFallbacks: input.dataVariablesFallbacks }
        : {}),
    },
  )
  const record = (response && typeof response === 'object' ? response : {}) as Record<string, unknown>
  return {
    id: String(record.id ?? messageId),
    contentRevisionId: record.contentRevisionId
      ? String(record.contentRevisionId)
      : null,
  }
}

export async function renderLoopsEmailMessage(
  messageId: string,
  input: { contactProperties?: Record<string, string> } = {},
): Promise<{ html: string }> {
  const response = await loopsRequest<unknown>(
    'POST',
    `/v1/email-messages/${encodeURIComponent(messageId)}/render`,
    {
      ...(input.contactProperties
        ? { contactProperties: input.contactProperties }
        : {}),
    },
  )
  const record = (response && typeof response === 'object' ? response : {}) as Record<string, unknown>
  const html = typeof record.html === 'string' ? record.html : ''
  if (!html) throw new LoopsContentError('Loops returned an empty rendered email.', 502)
  return { html }
}

export async function previewLoopsEmailMessage(
  messageId: string,
  input: { emails: string[]; contactProperties?: Record<string, string> },
): Promise<{ id: string }> {
  const response = await loopsRequest<unknown>(
    'POST',
    `/v1/email-messages/${encodeURIComponent(messageId)}/preview`,
    {
      emails: input.emails,
      ...(input.contactProperties
        ? { contactProperties: input.contactProperties }
        : {}),
    },
  )
  const record = (response && typeof response === 'object' ? response : {}) as Record<string, unknown>
  return { id: String(record.id ?? messageId) }
}


function parseTransactionalEmail(raw: unknown): LoopsTransactionalEmail {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const dataVariables = Array.isArray(record.dataVariables)
    ? record.dataVariables
        .map((entry) => {
          if (typeof entry === 'string') return entry
          if (!entry || typeof entry !== 'object') return ''
          const item = entry as Record<string, unknown>
          return String(item.name ?? item.key ?? item.id ?? '').trim()
        })
        .filter(Boolean)
    : []
  return {
    id: String(record.id ?? '').trim(),
    url: String(record.url ?? '').trim(),
    name: String(record.name ?? '').trim(),
    draftEmailMessageId: record.draftEmailMessageId
      ? String(record.draftEmailMessageId)
      : null,
    draftEmailMessageContentRevisionId: record.draftEmailMessageContentRevisionId
      ? String(record.draftEmailMessageContentRevisionId)
      : null,
    publishedEmailMessageId: record.publishedEmailMessageId
      ? String(record.publishedEmailMessageId)
      : null,
    transactionalGroupId: record.transactionalGroupId
      ? String(record.transactionalGroupId)
      : null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
    dataVariables,
  }
}

export async function createLoopsTransactionalEmail(input: {
  name: string
  transactionalGroupId?: string | null
}): Promise<LoopsTransactionalEmail> {
  const response = await loopsRequest<unknown>('POST', '/v1/transactional-emails', {
    name: input.name,
    ...(input.transactionalGroupId
      ? { transactionalGroupId: input.transactionalGroupId }
      : {}),
  })
  const email = parseTransactionalEmail(response)
  if (!email.id) {
    throw new LoopsContentError('Loops returned an invalid transactional email.', 502)
  }
  return email
}

export async function ensureLoopsTransactionalDraft(
  transactionalId: string,
): Promise<LoopsTransactionalEmail> {
  const response = await loopsRequest<unknown>(
    'POST',
    `/v1/transactional-emails/${encodeURIComponent(transactionalId)}/draft`,
  )
  const email = parseTransactionalEmail(response)
  if (!email.id) {
    throw new LoopsContentError('Loops returned an invalid transactional draft.', 502)
  }
  return email
}

export async function publishLoopsTransactionalEmail(
  transactionalId: string,
): Promise<LoopsTransactionalEmail> {
  const response = await loopsRequest<unknown>(
    'POST',
    `/v1/transactional-emails/${encodeURIComponent(transactionalId)}/publish`,
  )
  const email = parseTransactionalEmail(response)
  if (!email.id) {
    throw new LoopsContentError('Loops returned an invalid published transactional email.', 502)
  }
  return email
}

export async function sendLoopsTransactionalEmail(input: {
  email: string
  transactionalId: string
  addToAudience?: boolean
  dataVariables?: Record<string, string>
  idempotencyKey?: string
}): Promise<{ emailId: string }> {
  const response = await loopsRequest<unknown>(
    'POST',
    '/v1/transactional',
    {
      email: input.email,
      transactionalId: input.transactionalId,
      ...(input.addToAudience !== undefined
        ? { addToAudience: input.addToAudience }
        : {}),
      ...(input.dataVariables ? { dataVariables: input.dataVariables } : {}),
    },
    input.idempotencyKey
      ? { headers: { 'Idempotency-Key': input.idempotencyKey.slice(0, 100) } }
      : {},
  )
  const record = (response && typeof response === 'object' ? response : {}) as Record<string, unknown>
  const emailId = String(record.emailId ?? '').trim()
  if (!emailId) {
    throw new LoopsContentError('Loops did not return a transactional email id.', 502)
  }
  return { emailId }
}
