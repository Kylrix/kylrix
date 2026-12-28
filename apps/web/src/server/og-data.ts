import { and, asc, count, eq, isNull, or } from 'drizzle-orm'
import { db } from './db/client'
import {
  agenticSessionMessages,
  agenticSessions,
  coupons,
  events,
  formResponses,
  forms,
  goals,
  ideas,
  totpSecrets,
  vaultItems,
  workflows,
  workspaceScopedInvites,
  workspaces,
} from './db/schema'
import { parseAnswers, parseFields } from './forms.server'
import { isFormEffectivelyClosed } from '../lib/form-closure'
import { ensureFormResponseMetaSchema } from './db/migrate-form-response-meta'
import { getPublicProfile } from './profiles.server'
import { getPublicVaultSuspensionState } from './public-vault-safety'
import { OG_PAGES } from '../lib/og-pages'
import type { OgPageKey, OgVisual } from '../lib/og-pages'
import { plainExcerpt, safePublicText } from '../lib/site-meta'

export type OgVisualData = {
  description?: string
  status?: string
  priority?: string
  dueDate?: string
  tags?: string[]
  steps?: string[]
  triggers?: string[]
  installs?: number
  fields?: { label: string; type: string; required: boolean }[]
  isPoll?: boolean
  isClosed?: boolean
  pollQuestion?: string
  pollQuestions?: number
  pollOptions?: { label: string; votes?: number; percent?: number }[]
  pollPublicVotes?: boolean
  pollTotalVotes?: number
  responseCount?: number
  isInvite?: boolean
  inviteScope?: string
  coupon?: {
    discountPercent: number
    planLabel: string
    duration: string
    statusLabel: string
    active: boolean
    lifetime: boolean
    title?: string
  }
  dateMonth?: string
  dateDay?: string
  dateTime?: string
  location?: string
  itemType?: string
  displayName?: string
  username?: string
  bio?: string
  website?: string
  chatUser?: string
  chatAssistant?: string
  messageCount?: number
  counts?: string[]
  codeDigits?: number
  codePeriod?: number
  unavailable?: boolean
}

export type OgCardModel = {
  kind: string
  eyebrow: string
  title: string
  description: string
  chips: string[]
  accent: [string, string]
  visual: OgVisual
  data?: OgVisualData
}

type EntityKind =
  | 'idea'
  | 'article'
  | 'goal'
  | 'form'
  | 'flow'
  | 'event'
  | 'code'
  | 'vault'
  | 'profile'
  | 'workspace'
  | 'workspace-invite'
  | 'coupon'
  | 'agent-session'
  | 'agent-message'

const KIND_FALLBACKS: Record<EntityKind, OgCardModel> = {
  idea: fallbackCard('idea', 'IDEA', 'idea', ['#A855F7', '#6366F1']),
  article: fallbackCard('article', 'ARTICLE', 'idea', ['#A855F7', '#6366F1']),
  goal: fallbackCard('goal', 'GOAL', 'goal', ['#14B8A6', '#22D3EE']),
  form: fallbackCard('form', 'FORM', 'form', ['#22D3EE', '#3B82F6']),
  flow: fallbackCard('flow', 'FLOW', 'flow', ['#8B5CF6', '#EC4899']),
  event: fallbackCard('event', 'EVENT', 'event', ['#F59E0B', '#FB7185']),
  code: fallbackCard('code', 'AUTH CODE', 'code', ['#10B981', '#22D3EE']),
  vault: fallbackCard('vault', 'VAULT ITEM', 'vault', ['#10B981', '#6366F1']),
  profile: fallbackCard('profile', 'PROFILE', 'auth', ['#EC4899', '#8B5CF6']),
  workspace: fallbackCard('workspace', 'WORKSPACE', 'workspace', ['#3B82F6', '#22D3EE']),
  'workspace-invite': fallbackCard('workspace-invite', 'WORKSPACE INVITE', 'workspace', [
    '#3B82F6',
    '#22D3EE',
  ]),
  coupon: fallbackCard('coupon', 'ACCESS PASS', 'coupon', ['#EC4899', '#F59E0B']),
  'agent-session': fallbackCard('agent-session', 'SHARED CHAT', 'agent', ['#8B5CF6', '#3B82F6']),
  'agent-message': fallbackCard('agent-message', 'SHARED MESSAGE', 'agent', [
    '#8B5CF6',
    '#3B82F6',
  ]),
}

function fallbackCard(
  kind: string,
  eyebrow: string,
  visual: OgVisual,
  accent: [string, string],
): OgCardModel {
  return {
    kind,
    eyebrow,
    title: 'Private or unavailable',
    description:
      'This link may be private, deleted, or shared with a different account.',
    chips: ['Kylrix', 'Local-first', 'Client-encrypted vault'],
    accent,
    visual,
    data: { unavailable: true },
  }
}

function parseJsonRecord(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const value: unknown = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value)
      ? value.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
      : []
  } catch {
    return []
  }
}

function metadataIsShared(meta: Record<string, unknown>): boolean {
  return meta.isPublic === true || meta.isGuest === true || meta.isShared === true
}

function metaString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.trim() ? value : null
}

function parseStepNames(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return value.map((entry, index) => {
      if (!entry || typeof entry !== 'object') return String(entry ?? `Step ${index + 1}`)
      const record = entry as Record<string, unknown>
      const title =
        (typeof record.name === 'string' && record.name) ||
        (typeof record.title === 'string' && record.title) ||
        (typeof record.type === 'string' && record.type) ||
        (typeof record.tool === 'string' && record.tool) ||
        `Step ${index + 1}`
      return title
    })
  } catch {
    return []
  }
}

function readItemType(meta: Record<string, unknown>, fallback: string): string {
  const value = meta.itemType ?? meta.type
  return typeof value === 'string' && value.trim() ? value : fallback
}

function readVaultName(
  row: typeof vaultItems.$inferSelect,
  meta: Record<string, unknown>,
): string {
  const isV2 = Number(row.storageVersion) >= 2
  const raw = isV2 ? row.title : metaString(meta, 'name') || row.title
  return safePublicText(raw)
}

function formatEventDate(startTime: string, allDay: boolean): {
  dateMonth: string
  dateDay: string
  dateTime: string
} {
  const date = new Date(startTime)
  if (!Number.isFinite(date.getTime())) {
    return { dateMonth: 'EVENT', dateDay: '--', dateTime: '' }
  }
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
  const month = months[date.getUTCMonth()]
  const day = String(date.getUTCDate()).padStart(2, '0')
  if (allDay) return { dateMonth: month, dateDay: day, dateTime: 'All day' }
  const hours = date.getUTCHours()
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const displayHour = hours % 12 === 0 ? 12 : hours % 12
  return { dateMonth: month, dateDay: day, dateTime: `${displayHour}:${minutes} ${suffix} UTC` }
}

function goalStatusLabel(status: string): string {
  switch (status) {
    case 'in_progress':
      return 'In progress'
    case 'done':
      return 'Done'
    case 'blocked':
      return 'Blocked'
    default:
      return 'To do'
  }
}

function pageData(slug: OgPageKey): OgVisualData {
  switch (slug) {
    case 'feed':
      return {
        counts: ['Articles', 'Forms', 'Events'],
        description: 'Public updates from across Kylrix.',
      }
    case 'inbox':
      return {
        chatUser: 'Can you share the launch plan with the team?',
        chatAssistant: 'Shared — the plan is ready in your inbox.',
        messageCount: 8,
      }
    case 'ideas':
      return {
        tags: ['product', 'local-first', 'launch'],
        chatAssistant: '',
      }
    case 'goals':
      return {
        status: 'in_progress',
        priority: 'high',
        dueDate: 'This week',
        tags: ['workspace', 'shipping'],
      }
    case 'events':
      return { dateMonth: 'MAR', dateDay: '14', dateTime: '10:00 AM', location: 'Team sync' }
    case 'forms':
      return {
        fields: [
          { label: 'Your name', type: 'text', required: true },
          { label: 'What should we build?', type: 'textarea', required: true },
          { label: 'Preferred launch window', type: 'select', required: false },
        ],
      }
    case 'flows':
      return {
        steps: ['New idea created', 'Summarize with AI', 'Post to Discord'],
        triggers: ['Webhook'],
        installs: 128,
      }
    case 'codes':
      return { codeDigits: 6, codePeriod: 30 }
    case 'vault':
      return { itemType: 'credential' }
    case 'agents':
      return {
        chatUser: 'Ship the OG previews for every shared route.',
        chatAssistant: 'Done — generated cards and metadata across all pages.',
        messageCount: 12,
      }
    case 'workspaces':
      return {
        counts: ['Ideas', 'Goals', 'Flows'],
        description: 'Product, design, and engineering context in one place.',
      }
    case 'settings':
    case 'admin':
      return {
        counts: ['Profile', 'Agent keys', 'Billing'],
      }
    case 'tags':
      return { tags: ['product', 'design', 'engineering', 'launch', 'docs'] }
    case 'trash':
      return {
        counts: ['Recoverable', 'Restore', 'Purge'],
        description: 'Recently deleted items stay recoverable here.',
      }
    case 'pricing':
    case 'checkout':
    case 'subscription':
      return {
        counts: ['Free', 'Pro · $12/mo', 'Teams · $60/mo'],
      }
    case 'docs':
      return {
        counts: ['REST API', 'MCP server', 'OAuth 2.1'],
      }
    case 'sponsor':
      return {
        counts: ['Supporter', 'Patron', 'Maintainer'],
      }
    case 'coupon':
      return {
        coupon: {
          discountPercent: 100,
          planLabel: 'Pro',
          duration: '1 month',
          statusLabel: 'Active',
          active: true,
          lifetime: false,
        },
      }
    case 'privacy':
    case 'terms':
    case 'refunds':
      return {
        counts: ['Plain language', 'Cloud & self-host', 'Updated 2026'],
      }
    case 'join':
    case 'workspace':
    case 'app':
      return {
        counts: ['Ideas', 'Goals', 'Flows'],
        description: 'A shared space for ideas, goals, events, and flows.',
      }
    case 'signin':
    case 'signup':
    case 'pair':
    case 'connectDiscord':
    case 'connectTelegram':
    case 'consent':
      return {
        counts: ['Passkeys', 'OAuth 2.1', 'PKCE'],
      }
  }
}

export function pageCard(slug: string): OgCardModel {
  const key = slug in OG_PAGES ? (slug as OgPageKey) : 'app'
  const page = OG_PAGES[key]
  return {
    kind: 'page',
    eyebrow: page.eyebrow,
    title: page.headline,
    description: page.blurb,
    chips: [...page.chips],
    accent: [page.accent[0], page.accent[1]],
    visual: page.visual,
    data: pageData(key),
  }
}

export function brandCard(): OgCardModel {
  return {
    kind: 'brand',
    eyebrow: 'ZERO-EXPOSURE TO AGENTS · PERSISTENT MEMORY',
    title: 'Secrets agents never see and persistent memory for agents.',
    description:
      'One local-first workspace for Claude Code, Codex, Cursor, VS Code, and terminal agents—secrets isolated from prompts plus memory that persists across sessions.',
    chips: ['Zero-exposure to agents', 'Persistent memory', 'Native MCP', 'Self-hostable'],
    accent: ['#10B981', '#6366F1'],
    visual: 'vault',
    data: {
      itemType: 'credential',
      counts: ['Personal key · Zero-knowledge', 'Agent memory · Local + synced'],
    },
  }
}

async function resolveIdea(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select({
        id: ideas.id,
        title: ideas.title,
        content: ideas.content,
        tags: ideas.tags,
        isEncrypted: ideas.isEncrypted,
        isPublished: ideas.isPublished,
        isPublic: ideas.isPublic,
      })
      .from(ideas)
      .where(and(eq(ideas.id, id), eq(ideas.isTrashed, false)))
      .limit(1)
  ).at(0)
  if (!row || row.isEncrypted || (!row.isPublished && !row.isPublic)) return null
  const title = row.title || 'Untitled idea'
  const tags = parseTags(row.tags).slice(0, 4)
  return {
    kind: 'idea',
    eyebrow: 'IDEA · PUBLIC LINK',
    title,
    description: plainExcerpt(row.content, 'Read this shared idea on Kylrix.', 170),
    chips: tags.length > 0 ? tags : ['Shared idea', 'Kylrix', 'Local-first'],
    accent: ['#A855F7', '#6366F1'],
    visual: 'idea',
    data: { tags, counts: ['Public share link'] },
  }
}

async function resolveArticle(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select({
        id: ideas.id,
        title: ideas.title,
        content: ideas.content,
        tags: ideas.tags,
        isEncrypted: ideas.isEncrypted,
        isPublished: ideas.isPublished,
        isPublic: ideas.isPublic,
      })
      .from(ideas)
      .where(and(eq(ideas.id, id), eq(ideas.isTrashed, false)))
      .limit(1)
  ).at(0)
  if (!row || row.isEncrypted || (!row.isPublished && !row.isPublic)) return null
  const title = row.title || 'Untitled article'
  const tags = parseTags(row.tags).slice(0, 4)
  return {
    kind: 'article',
    eyebrow: 'ARTICLE · PUBLIC LINK',
    title,
    description: plainExcerpt(row.content, 'Read this article on Kylrix.', 170),
    chips: tags.length > 0 ? tags : ['Shared article', 'Kylrix', 'Local-first'],
    accent: ['#A855F7', '#6366F1'],
    visual: 'idea',
    data: { tags, counts: ['Public article'] },
  }
}

async function resolveGoal(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select({
        id: goals.id,
        title: goals.title,
        description: goals.description,
        status: goals.status,
        priority: goals.priority,
        dueDate: goals.dueDate,
        tags: goals.tags,
        metadata: goals.metadata,
      })
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.isTrashed, false)))
      .limit(1)
  ).at(0)
  if (!row || !parseJsonRecord(row.metadata).isPublic) return null
  const tags = parseTags(row.tags).slice(0, 3)
  const status = goalStatusLabel(row.status)
  return {
    kind: 'goal',
    eyebrow: `GOAL · ${status.toUpperCase()}`,
    title: row.title || 'Untitled goal',
    description: plainExcerpt(
      row.description,
      `${status} goal shared from a Kylrix workspace.`,
      160,
    ),
    chips: [status, row.priority ? `${row.priority} priority` : 'Goal', ...tags].slice(0, 3),
    accent: ['#14B8A6', '#22D3EE'],
    visual: 'goal',
    data: {
      status: row.status,
      priority: row.priority ?? 'medium',
      dueDate: row.dueDate ?? undefined,
      tags,
    },
  }
}

async function resolveForm(id: string): Promise<OgCardModel | null> {
  await ensureFormResponseMetaSchema()
  const row = (
    await db
      .select({
        id: forms.id,
        title: forms.title,
        description: forms.description,
        fields: forms.fields,
        schemaJson: forms.schemaJson,
        isPublic: forms.isPublic,
        isGuest: forms.isGuest,
        isPublished: forms.isPublished,
        isClosed: forms.isClosed,
        closesAt: forms.closesAt,
        isPoll: forms.isPoll,
        pollPublicVotes: forms.pollPublicVotes,
      })
      .from(forms)
      .where(and(eq(forms.id, id), eq(forms.isTrash, false)))
      .limit(1)
  ).at(0)
  if (!row || (!row.isPublic && !row.isGuest)) return null
  const fields = parseFields(row.fields, row.schemaJson)
  const isPoll = Boolean(row.isPoll)
  const pollPublicVotes = isPoll && Boolean(row.pollPublicVotes)
  const isClosed = isFormEffectivelyClosed(Boolean(row.isClosed), row.closesAt)
  const title = row.title || (isPoll ? 'Untitled poll' : 'Untitled form')

  const [{ total }] = await db
    .select({ total: count() })
    .from(formResponses)
    .where(eq(formResponses.formId, row.id))
  const responseCount = Number(total)

  if (isPoll) {
    const pollFields = fields.filter(
      (field) =>
        (field.type === 'radio' || field.type === 'select') && field.options.length > 0,
    )
    const questionField = pollFields.at(0)
    const optionLabels = (questionField?.options ?? []).slice(0, 4)
    const question = questionField?.label || fields.at(0)?.label || title
    const questions = Math.max(pollFields.length, 1)
    const countsByOption: Record<string, number> = {}
    if (pollPublicVotes && questionField) {
      const responseRows = await db
        .select({ dataJson: formResponses.dataJson })
        .from(formResponses)
        .where(eq(formResponses.formId, row.id))
        .limit(5_000)
      for (const response of responseRows) {
        const answers = parseAnswers(response.dataJson)
        const value = answers[questionField.id]
        if (!value || !questionField.options.includes(value)) continue
        countsByOption[value] = (countsByOption[value] ?? 0) + 1
      }
    }
    const totalVotes = pollPublicVotes
      ? Object.values(countsByOption).reduce((sum, value) => sum + value, 0)
      : undefined
    const pollOptions = optionLabels.map((label) => {
      if (!pollPublicVotes) return { label }
      const votes = countsByOption[label] ?? 0
      const percent = totalVotes && totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0
      return { label, votes, percent }
    })
    const chips = pollPublicVotes
      ? [
          'Poll',
          `${questions} ${questions === 1 ? 'question' : 'questions'}`,
          totalVotes !== undefined ? `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'}` : 'Live poll',
          isClosed ? 'Closed' : 'Results public',
        ]
      : [
          'Poll',
          `${questions} ${questions === 1 ? 'question' : 'questions'}`,
          isClosed ? 'Closed' : 'Live now',
          'Votes private',
        ]
    return {
      kind: 'form',
      eyebrow: `POLL · ${questions} ${questions === 1 ? 'QUESTION' : 'QUESTIONS'}`,
      title,
      description: plainExcerpt(
        row.description,
        isClosed ? 'This poll is closed.' : 'Vote in this live poll on Kylrix.',
        150,
      ),
      chips,
      accent: ['#F472B6', '#8B5CF6'],
      visual: 'form',
      data: {
        isPoll: true,
        isClosed,
        pollQuestion: question,
        pollQuestions: questions,
        pollOptions,
        pollPublicVotes,
        pollTotalVotes: totalVotes,
        responseCount,
        fields: fields.slice(0, 4).map((field) => ({
          label: field.label,
          type: field.type,
          required: field.required,
        })),
      },
    }
  }

  return {
    kind: 'form',
    eyebrow: `FORM · ${fields.length} ${fields.length === 1 ? 'FIELD' : 'FIELDS'}`,
    title,
    description: plainExcerpt(
      row.description,
      isClosed
        ? 'This form is closed to new responses.'
        : 'Open this form to respond on Kylrix.',
      160,
    ),
    chips: [
      `${fields.length} ${fields.length === 1 ? 'field' : 'fields'}`,
      isClosed ? 'Closed' : 'Accepting responses',
      responseCount > 0
        ? `${responseCount} ${responseCount === 1 ? 'response' : 'responses'}`
        : 'Public form',
    ],
    accent: ['#22D3EE', '#3B82F6'],
    visual: 'form',
    data: {
      isPoll: false,
      isClosed,
      responseCount,
      fields: fields.slice(0, 4).map((field) => ({
        label: field.label,
        type: field.type,
        required: field.required,
      })),
    },
  }
}

async function resolveFlow(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select()
      .from(workflows)
      .where(
        and(
          or(eq(workflows.id, id), eq(workflows.workflowId, id)),
          eq(workflows.isPublic, true),
          eq(workflows.isTrash, false),
        ),
      )
      .limit(1)
  ).at(0)
  if (!row) return null
  const steps = parseStepNames(row.steps)
  const triggers = parseStepNames(row.triggers)
  const installCount = row.installCount ?? 0
  return {
    kind: 'flow',
    eyebrow: `FLOW · ${(row.flowKind ?? 'automation').toUpperCase()}`,
    title: row.name || 'Untitled flow',
    description: plainExcerpt(row.description, 'A public automation flow on Kylrix.', 160),
    chips: [
      `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`,
      `${triggers.length} ${triggers.length === 1 ? 'trigger' : 'triggers'}`,
      `${installCount} ${installCount === 1 ? 'install' : 'installs'}`,
    ],
    accent: ['#8B5CF6', '#EC4899'],
    visual: 'flow',
    data: {
      steps: steps.slice(0, 4),
      triggers: triggers.slice(0, 2),
      installs: installCount,
    },
  }
}

async function resolveEvent(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        location: events.location,
        isAllDay: events.isAllDay,
        isPublic: events.isPublic,
      })
      .from(events)
      .where(and(eq(events.id, id), eq(events.isDeleted, false), eq(events.isTrash, false)))
      .limit(1)
  ).at(0)
  if (!row || !row.isPublic) return null
  const date = formatEventDate(row.startTime, Boolean(row.isAllDay))
  const location = safePublicText(row.location, 56)
  return {
    kind: 'event',
    eyebrow: 'EVENT · SHARED',
    title: row.title || 'Untitled event',
    description: plainExcerpt(
      row.description,
      location ? `At ${location}. Open the event page for details.` : 'Open this event on Kylrix.',
      150,
    ),
    chips: [date.dateTime, location || 'Public event', 'Kylrix'].filter(Boolean),
    accent: ['#F59E0B', '#FB7185'],
    visual: 'event',
    data: {
      dateMonth: date.dateMonth,
      dateDay: date.dateDay,
      dateTime: date.dateTime,
      location: location || undefined,
    },
  }
}

async function resolveCode(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select({
        id: totpSecrets.id,
        account: totpSecrets.account,
        metadata: totpSecrets.metadata,
      })
      .from(totpSecrets)
      .where(and(eq(totpSecrets.id, id), eq(totpSecrets.isTrashed, false)))
      .limit(1)
  ).at(0)
  if (!row) return null
  const meta = parseJsonRecord(row.metadata)
  if (!metadataIsShared(meta)) return null
  const issuer = safePublicText(metaString(meta, 'issuer'), 42)
  const accountName = safePublicText(metaString(meta, 'accountName'), 42)
  const account = safePublicText(row.account, 42)
  const title = issuer || accountName || account || 'Shared authenticator'
  const description = accountName && issuer
    ? `${accountName} · a live one-time code shared through Kylrix.`
    : 'A live one-time code shared through Kylrix.'
  const digits = Number(meta.digits)
  const period = Number(meta.period)
  return {
    kind: 'code',
    eyebrow: 'AUTH CODE · TOTP',
    title,
    description,
    chips: [
      Number.isFinite(digits) && digits > 0 ? `${digits} digits` : '6 digits',
      Number.isFinite(period) && period > 0 ? `${period}s refresh` : '30s refresh',
      'Secure share',
    ],
    accent: ['#10B981', '#22D3EE'],
    visual: 'code',
    data: {
      codeDigits: Number.isFinite(digits) && digits > 0 ? digits : 6,
      codePeriod: Number.isFinite(period) && period > 0 ? period : 30,
    },
  }
}

async function resolveVault(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select()
      .from(vaultItems)
      .where(and(eq(vaultItems.id, id), eq(vaultItems.isTrashed, false)))
      .limit(1)
  ).at(0)
  if (!row) return null
  const meta = parseJsonRecord(row.metadata)
  if (!metadataIsShared(meta)) return null
  const suspension = await getPublicVaultSuspensionState(id)
  if (suspension.suspended) return null
  const name = readVaultName(row, meta) || 'Shared vault item'
  const itemType = readItemType(meta, row.type || 'credential')
  return {
    kind: 'vault',
    eyebrow: 'VAULT ITEM · SHARED',
    title: name,
    description: 'An encrypted secret shared through Kylrix. Open the link to unlock in memory.',
    chips: [itemType, 'Encrypted share', 'Unlock on device'],
    accent: ['#10B981', '#6366F1'],
    visual: 'vault',
    data: { itemType },
  }
}

async function resolveProfile(username: string): Promise<OgCardModel | null> {
  const profile = await getPublicProfile(username)
  if (!profile) return null
  const websiteHost = profile.website
    ? (() => {
        try {
          return new URL(profile.website).hostname.replace(/^www\./, '')
        } catch {
          return ''
        }
      })()
    : ''
  const chips = [`@${profile.username}`]
  if (websiteHost) chips.push(websiteHost)
  if (profile.socialLinks && Object.keys(profile.socialLinks).length > 0) {
    chips.push(`${Object.keys(profile.socialLinks).length} links`)
  } else if (chips.length < 2) {
    chips.push('Kylrix profile')
  }
  return {
    kind: 'profile',
    eyebrow: 'PROFILE · KYLRIX',
    title: profile.displayName || `@${profile.username}`,
    description: plainExcerpt(
      profile.bio,
      `@${profile.username} builds and shares in public on Kylrix.`,
      160,
    ),
    chips: chips.slice(0, 3),
    accent: ['#EC4899', '#8B5CF6'],
    visual: 'profile',
    data: {
      displayName: profile.displayName || `@${profile.username}`,
      username: profile.username,
      bio: profile.bio ? plainExcerpt(profile.bio, '', 120) : undefined,
      website: websiteHost || undefined,
    },
  }
}

function inviteIsExpired(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false
  const parsed = Date.parse(expiresAt)
  if (!Number.isFinite(parsed)) return true
  return parsed <= Date.now()
}

function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''
}

async function resolveWorkspace(
  id: string,
  invite: boolean,
): Promise<OgCardModel | null> {
  if (invite) {
    const scoped = (
      await db
        .select({
          id: workspaces.id,
          name: workspaces.name,
          description: workspaces.description,
          accessScope: workspaceScopedInvites.accessScope,
          expiresAt: workspaceScopedInvites.expiresAt,
        })
        .from(workspaceScopedInvites)
        .innerJoin(workspaces, eq(workspaces.id, workspaceScopedInvites.workspaceId))
        .where(
          and(eq(workspaceScopedInvites.code, id), isNull(workspaceScopedInvites.revokedAt)),
        )
        .limit(1)
    ).at(0)
    if (scoped) {
      if (inviteIsExpired(scoped.expiresAt)) return null
      const scope = titleCase(String(scoped.accessScope || 'read').toLowerCase())
      return {
        kind: 'workspace-invite',
        eyebrow: 'WORKSPACE INVITE',
        title: scoped.name || 'Shared workspace',
        description: plainExcerpt(
          scoped.description,
          'You are invited to join this workspace on Kylrix.',
          160,
        ),
        chips: [`${scope} access`, 'One-click join', 'Kylrix'],
        accent: ['#3B82F6', '#22D3EE'],
        visual: 'workspace',
        data: {
          description: plainExcerpt(scoped.description, '', 110) || undefined,
          counts: ['Ideas', 'Goals', 'Flows'],
          isInvite: true,
          inviteScope: scope,
        },
      }
    }
    const legacy = (
      await db
        .select({
          id: workspaces.id,
          name: workspaces.name,
          description: workspaces.description,
          accessScope: workspaces.inviteAccessScope,
          expiresAt: workspaces.inviteExpiresAt,
        })
        .from(workspaces)
        .where(eq(workspaces.inviteCode, id))
        .limit(1)
    ).at(0)
    if (!legacy || inviteIsExpired(legacy.expiresAt)) return null
    const scope = titleCase(String(legacy.accessScope || 'read').toLowerCase())
    return {
      kind: 'workspace-invite',
      eyebrow: 'WORKSPACE INVITE',
      title: legacy.name || 'Shared workspace',
      description: plainExcerpt(
        legacy.description,
        'You are invited to join this workspace on Kylrix.',
        160,
      ),
      chips: [`${scope} access`, 'One-click join', 'Kylrix'],
      accent: ['#3B82F6', '#22D3EE'],
      visual: 'workspace',
      data: {
        description: plainExcerpt(legacy.description, '', 110) || undefined,
        counts: ['Ideas', 'Goals', 'Flows'],
        isInvite: true,
        inviteScope: scope,
      },
    }
  }

  const row = (
    await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        description: workspaces.description,
        isPublic: workspaces.isPublic,
      })
      .from(workspaces)
      .where(eq(workspaces.id, id))
      .limit(1)
  ).at(0)
  if (!row || !row.isPublic) return null
  return {
    kind: 'workspace',
    eyebrow: 'SHARED WORKSPACE',
    title: row.name || 'Shared workspace',
    description: plainExcerpt(
      row.description,
      'A shared workspace for ideas, goals, events, and flows on Kylrix.',
      160,
    ),
    chips: ['Shared workspace', 'Ideas', 'Goals'],
    accent: ['#3B82F6', '#22D3EE'],
    visual: 'workspace',
    data: {
      description: plainExcerpt(row.description, '', 110) || undefined,
      counts: ['Ideas', 'Goals', 'Flows'],
    },
  }
}

function couponPlanLabel(planId: string): string {
  const upper = planId.toUpperCase()
  if (upper.includes('TEAMS')) return 'Teams'
  if (upper.includes('PRO')) return 'Pro'
  return titleCase(planId.replace(/_/g, ' ').toLowerCase()) || 'Kylrix'
}

function couponDurationLabel(isLifetime: boolean, months: number): string {
  if (isLifetime) return 'Lifetime access'
  const safeMonths = Math.max(1, Math.floor(Number.isFinite(months) ? months : 1))
  if (safeMonths % 12 === 0) {
    const years = safeMonths / 12
    return `${years} ${years === 1 ? 'year' : 'years'}`
  }
  return `${safeMonths} ${safeMonths === 1 ? 'month' : 'months'}`
}

async function resolveCoupon(id: string): Promise<OgCardModel | null> {
  const row = (
    await db
      .select({
        id: coupons.id,
        title: coupons.title,
        note: coupons.note,
        status: coupons.status,
        discountPercent: coupons.discountPercent,
        discountPercentage: coupons.discountPercentage,
        redemptionLimit: coupons.redemptionLimit,
        redemptionCount: coupons.redemptionCount,
        expiresAt: coupons.expiresAt,
        metadata: coupons.metadata,
        targetUserId: coupons.targetUserId,
        isActive: coupons.isActive,
      })
      .from(coupons)
      .where(eq(coupons.id, id))
      .limit(1)
  ).at(0)
  if (!row) return null

  const metadata = parseJsonRecord(row.metadata)
  const gift =
    metadata.gift && typeof metadata.gift === 'object' && !Array.isArray(metadata.gift)
      ? (metadata.gift as Record<string, unknown>)
      : {}
  const rawDiscount = Number(row.discountPercent || row.discountPercentage || 0)
  const discountPercent =
    Number.isFinite(rawDiscount) && rawDiscount >= 0 ? Math.min(rawDiscount, 100) : 0
  const planId =
    String(metadata.planId ?? gift.planId ?? 'PRO_MONTH')
      .trim()
      .toUpperCase() || 'PRO_MONTH'
  const isLifetime =
    planId.includes('LIFETIME') ||
    metadata.isLifetime === true ||
    gift.isLifetime === true
  const parsedMonths = Number(metadata.months ?? gift.months ?? 1)
  const months =
    isLifetime
      ? 1
      : planId.includes('_YEAR')
        ? 12
        : Number.isFinite(parsedMonths) && parsedMonths > 0
          ? Math.floor(parsedMonths)
          : 1
  const status = String(row.status ?? 'active').toLowerCase()
  const expired = Boolean(row.expiresAt) && (() => {
    const time = Date.parse(row.expiresAt as string)
    return !Number.isFinite(time) || time <= Date.now()
  })()
  const redemptionLimit = Number(row.redemptionLimit ?? 1)
  const redemptionCount = Number(row.redemptionCount ?? 0)
  const exhausted = redemptionCount >= redemptionLimit
  const inactiveStatus = ['depleted', 'revoked', 'expired', 'applied'].includes(status)
  const active = !expired && !exhausted && !inactiveStatus && row.isActive !== 0
  const statusLabel = expired
    ? 'Expired'
    : exhausted
      ? 'Depleted'
      : inactiveStatus
        ? titleCase(status)
        : 'Active'
  const planLabel = couponPlanLabel(planId)
  const duration = couponDurationLabel(isLifetime, months)
  const title =
    (row.title ?? '').trim() ||
    (discountPercent >= 100
      ? `Free ${planLabel} access`
      : discountPercent > 0
        ? `${discountPercent}% off ${planLabel}`
        : 'Kylrix access pass')
  const offerLabel =
    discountPercent >= 100
      ? 'Free access'
      : discountPercent > 0
        ? `${discountPercent}% off`
        : 'Access pass'
  const description = active
    ? plainExcerpt(
        row.note,
        discountPercent >= 100
          ? `Redeem this pass for ${duration.toLowerCase()} of ${planLabel} on Kylrix.`
          : `Redeem ${offerLabel} on ${planLabel} — ${duration.toLowerCase()} on Kylrix.`,
        155,
      )
    : expired
      ? 'This access pass has expired.'
      : exhausted
        ? 'This access pass has reached its redemption limit.'
        : 'This access pass is no longer available.'
  return {
    kind: 'coupon',
    eyebrow: active ? 'ACCESS PASS · COUPON' : `ACCESS PASS · ${statusLabel.toUpperCase()}`,
    title,
    description,
    chips: [offerLabel, planLabel, duration, active ? 'Ready to redeem' : statusLabel],
    accent: ['#EC4899', '#F59E0B'],
    visual: 'coupon',
    data: {
      coupon: {
        discountPercent,
        planLabel,
        duration,
        statusLabel,
        active,
        lifetime: isLifetime,
        title,
      },
    },
  }
}

async function resolveAgentSession(id: string): Promise<OgCardModel | null> {
  const session = (
    await db
      .select({
        id: agenticSessions.id,
        sessionTitle: agenticSessions.sessionTitle,
        chatHistory: agenticSessions.chatHistory,
        isPublic: agenticSessions.isPublic,
        isGuest: agenticSessions.isGuest,
        harness: agenticSessions.harness,
      })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.id, id), eq(agenticSessions.isTrash, false)))
      .limit(1)
  ).at(0)
  if (!session || (!session.isPublic && !session.isGuest)) return null

  const rows = await db
    .select({
      role: agenticSessionMessages.role,
      content: agenticSessionMessages.content,
    })
    .from(agenticSessionMessages)
    .where(eq(agenticSessionMessages.sessionId, id))
    .orderBy(asc(agenticSessionMessages.createdAt))
    .limit(60)

  let messages: { role: string; content: string }[] = rows
    .filter((row) => row.role === 'user' || row.role === 'assistant')
    .map((row) => ({ role: row.role, content: row.content }))

  if (messages.length === 0 && session.chatHistory) {
    try {
      const parsed: unknown = JSON.parse(session.chatHistory)
      if (Array.isArray(parsed)) {
        messages = parsed
          .filter(
            (entry): entry is { role?: unknown; content?: unknown } =>
              Boolean(entry) && typeof entry === 'object',
          )
          .map((entry) => ({
            role: typeof entry.role === 'string' ? entry.role : 'user',
            content: typeof entry.content === 'string' ? entry.content : '',
          }))
          .filter((entry) => entry.role === 'user' || entry.role === 'assistant')
      }
    } catch {
      /* history is optional */
    }
  }

  const firstUser = messages.find((message) => message.role === 'user')
  const firstAssistant = messages.find((message) => message.role === 'assistant')
  const title = plainExcerpt(
    firstUser?.content || session.sessionTitle || 'Shared chat with Kylie',
    'Shared chat with Kylie',
    78,
  )
  const assistantExcerpt = plainExcerpt(
    firstAssistant?.content,
    'A shared conversation with Kylie on Kylrix.',
    130,
  )
  return {
    kind: 'agent-session',
    eyebrow: 'AGENT INBOX · SHARED CHAT',
    title,
    description: assistantExcerpt,
    chips: [
      `${messages.length} ${messages.length === 1 ? 'message' : 'messages'}`,
      session.harness ? session.harness : 'Kylie',
      'Shared chat',
    ],
    accent: ['#8B5CF6', '#3B82F6'],
    visual: 'agent',
    data: {
      chatUser: plainExcerpt(firstUser?.content || title, title, 110),
      chatAssistant: assistantExcerpt.slice(0, 110),
      messageCount: messages.length,
    },
  }
}

async function resolveAgentMessage(id: string): Promise<OgCardModel | null> {
  const sep = id.indexOf('__')
  if (sep <= 0) return null
  const sessionId = id.slice(0, sep)
  const messageId = id.slice(sep + 2)
  if (!sessionId || !messageId) return null
  const session = (
    await db
      .select({
        id: agenticSessions.id,
        sessionTitle: agenticSessions.sessionTitle,
        isPublic: agenticSessions.isPublic,
        isGuest: agenticSessions.isGuest,
      })
      .from(agenticSessions)
      .where(eq(agenticSessions.id, sessionId))
      .limit(1)
  ).at(0)
  if (!session) return null
  const message = (
    await db
      .select({
        role: agenticSessionMessages.role,
        content: agenticSessionMessages.content,
        metadata: agenticSessionMessages.metadata,
      })
      .from(agenticSessionMessages)
      .where(
        and(
          eq(agenticSessionMessages.id, messageId),
          eq(agenticSessionMessages.sessionId, sessionId),
        ),
      )
      .limit(1)
  ).at(0)
  if (!message || (message.role !== 'user' && message.role !== 'assistant')) return null
  const sessionIsPublic = Boolean(session.isPublic) || Boolean(session.isGuest)
  if (!sessionIsPublic && !metadataIsShared(parseJsonRecord(message.metadata))) return null
  const contentExcerpt = plainExcerpt(message.content, 'A message shared from Kylrix.', 150)
  const title = plainExcerpt(session.sessionTitle || message.content, 'Shared message', 78)
  return {
    kind: 'agent-message',
    eyebrow: 'AGENT INBOX · SHARED MESSAGE',
    title,
    description: contentExcerpt,
    chips: [
      message.role === 'assistant' ? 'Kylie' : 'User message',
      'Shared message',
      'Agent Inbox',
    ],
    accent: ['#8B5CF6', '#3B82F6'],
    visual: 'agent',
    data: {
      chatUser: message.role === 'user' ? contentExcerpt.slice(0, 110) : title,
      chatAssistant: message.role === 'assistant' ? contentExcerpt.slice(0, 110) : '',
      messageCount: 1,
    },
  }
}

async function resolveEntityCard(kind: EntityKind, id: string): Promise<OgCardModel | null> {
  if (!id) return null
  switch (kind) {
    case 'idea':
      return resolveIdea(id)
    case 'article':
      return resolveArticle(id)
    case 'goal':
      return resolveGoal(id)
    case 'form':
      return resolveForm(id)
    case 'flow':
      return resolveFlow(id)
    case 'event':
      return resolveEvent(id)
    case 'code':
      return resolveCode(id)
    case 'vault':
      return resolveVault(id)
    case 'profile':
      return resolveProfile(id)
    case 'workspace':
      return resolveWorkspace(id, false)
    case 'workspace-invite':
      return resolveWorkspace(id, true)
    case 'coupon':
      return resolveCoupon(id)
    case 'agent-session':
      return resolveAgentSession(id)
    case 'agent-message':
      return resolveAgentMessage(id)
  }
}

const ENTITY_KINDS = new Set<EntityKind>([
  'idea',
  'article',
  'goal',
  'form',
  'flow',
  'event',
  'code',
  'vault',
  'profile',
  'workspace',
  'workspace-invite',
  'coupon',
  'agent-session',
  'agent-message',
])

export async function resolveOgCard(query: {
  kind: string
  id: string
  slug: string
}): Promise<OgCardModel> {
  const kind = query.kind.trim()
  if (kind === 'page') return pageCard(query.slug)
  if (kind === 'brand' || !kind) return brandCard()
  if (ENTITY_KINDS.has(kind as EntityKind)) {
    const entityKind = kind as EntityKind
    try {
      const card = await resolveEntityCard(entityKind, query.id.trim())
      return card ?? KIND_FALLBACKS[entityKind]
    } catch {
      return KIND_FALLBACKS[entityKind]
    }
  }
  return brandCard()
}
