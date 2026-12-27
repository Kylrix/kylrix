import { readCacheEntry, readCacheSync, writeCache } from '../offline/store'

export type LocalFormSubmission = {
  id: string
  formId: string
  responseId: string
  answers: Record<string, string>
  submittedAt: string
}

type DeviceRecord = { id: string; visitorId: string; updatedAt: string }

const DEVICE_CACHE = 'form-device'
const LEGACY_VISITOR_STORAGE_KEY = 'kylrix.form.visitor'

function submissionCacheName(formId: string): string {
  return `form-submission:${formId}`
}

function normalizeAnswers(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'string') out[key] = entry
  }
  return out
}

function normalizeSubmission(value: unknown, formId: string): LocalFormSubmission | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const responseId =
    typeof record.responseId === 'string' && record.responseId
      ? record.responseId
      : typeof record.id === 'string' && record.id !== formId
        ? record.id
        : ''
  if (!responseId) return null
  return {
    id: formId,
    formId,
    responseId,
    answers: normalizeAnswers(record.answers),
    submittedAt:
      typeof record.submittedAt === 'string' && record.submittedAt
        ? record.submittedAt
        : new Date(0).toISOString(),
  }
}

export function readLocalFormSubmissionSync(formId: string): LocalFormSubmission | null {
  const entry = readCacheSync<LocalFormSubmission>(submissionCacheName(formId))
  return normalizeSubmission(entry?.items?.[0], formId)
}

export async function readLocalFormSubmission(formId: string): Promise<LocalFormSubmission | null> {
  const entry = await readCacheEntry<LocalFormSubmission>(submissionCacheName(formId))
  return normalizeSubmission(entry?.items?.[0], formId)
}

export async function writeLocalFormSubmission(input: {
  formId: string
  responseId: string
  answers: Record<string, string>
  submittedAt?: string
}): Promise<void> {
  const record: LocalFormSubmission = {
    id: input.formId,
    formId: input.formId,
    responseId: input.responseId,
    answers: normalizeAnswers(input.answers),
    submittedAt: input.submittedAt ?? new Date().toISOString(),
  }
  await writeCache(submissionCacheName(input.formId), [record])
}

function generateVisitorId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export async function getFormVisitorId(): Promise<string> {
  if (typeof window === 'undefined') return ''
  try {
    const sync = readCacheSync<DeviceRecord>(DEVICE_CACHE)?.items?.[0]
    if (sync && typeof sync.visitorId === 'string' && sync.visitorId.length >= 8) {
      return sync.visitorId
    }
  } catch {
    /* cache unavailable */
  }
  try {
    const entry = await readCacheEntry<DeviceRecord>(DEVICE_CACHE)
    const stored = entry?.items?.[0]
    if (stored && typeof stored.visitorId === 'string' && stored.visitorId.length >= 8) {
      return stored.visitorId
    }
  } catch {
    /* cache unavailable */
  }
  let visitorId = ''
  try {
    const legacy = window.localStorage.getItem(LEGACY_VISITOR_STORAGE_KEY)
    if (legacy && legacy.length >= 8) visitorId = legacy
  } catch {
    /* storage unavailable */
  }
  if (!visitorId) visitorId = generateVisitorId()
  try {
    await writeCache(DEVICE_CACHE, [
      { id: 'device', visitorId, updatedAt: new Date().toISOString() },
    ])
  } catch {
    /* cache unavailable */
  }
  try {
    window.localStorage.removeItem(LEGACY_VISITOR_STORAGE_KEY)
  } catch {
    /* storage unavailable */
  }
  return visitorId
}
