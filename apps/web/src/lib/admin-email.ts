export type AdminEmailUsernameSource =
  | 'username'
  | 'name'
  | 'email'
  | 'fallback'

export type AdminEmailRecipientIdentity = {
  username?: string | null
  displayUsername?: string | null
  name?: string | null
  email?: string | null
}

export type AdminEmailTemplate = {
  id: string
  name: string
  description: string
  subject: string
  previewText: string
  fromName: string
  fromEmail: string
  replyToEmail: string
  body: string
  category: string
  isSeeded: boolean
  loopsCampaignId: string | null
  loopsEmailMessageId: string | null
  loopsCampaignUrl: string | null
  loopsRevisionId: string | null
  loopsSyncedAt: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export type AdminEmailTemplateDraft = {
  name: string
  description: string
  subject: string
  previewText: string
  fromName: string
  fromEmail: string
  replyToEmail: string
  body: string
  category: string
}

export type AdminEmailRecipient = {
  id: string
  name: string
  email: string
  username: string
  usernameSource: AdminEmailUsernameSource
  emailVerified: boolean
}

export type AdminEmailRecipientList = {
  recipients: AdminEmailRecipient[]
  total: number
  rawTotal: number
  hasMore: boolean
  verifiedCount: number
}

export type AdminEmailMailingList = {
  id: string
  name: string
  description: string
  isPublic: boolean
  createdAt: string | null
  updatedAt: string | null
}

export type AdminEmailContactProperty = {
  name: string
  label: string
  type: string
}

export type AdminEmailLoopsStatus = {
  configured: boolean
  lists: AdminEmailMailingList[]
  contactProperties: AdminEmailContactProperty[]
  error: string | null
}

export type AdminEmailContactSyncEntry = {
  id: string
  email: string
  username: string
  usernameSource: AdminEmailUsernameSource
  status: 'synced' | 'failed'
  error?: string
}

export type AdminEmailContactSyncResult = {
  ok: true
  total: number
  synced: number
  failed: number
  mailingListId: string | null
  results: AdminEmailContactSyncEntry[]
}

export type AdminEmailCampaignSyncResult = {
  ok: true
  template: AdminEmailTemplate
  campaign: {
    id: string
    url: string
    status: string
    emailMessageId: string
    contentRevisionId: string | null
    mailingListId: string | null
  }
  syncedAt: string
}

export type AdminEmailTemplateDeleteResult = {
  ok: true
  deletedId: string
  loopsDraftDeleted: boolean
  warning: string | null
}

export const FOUNDER_EMAIL_TEMPLATE_ID = 'tpl_founder_christmas'

export const FOUNDER_EMAIL_TEMPLATE: AdminEmailTemplateDraft = {
  name: 'nath from Kylrix (founder note)',
  description:
    'Founder Christmas note for every Kylrix user. Loops adds the address and unsubscribe footer automatically for campaigns.',
  subject: 'nath from Kylrix (yes, an actual email)',
  previewText: 'A quick hello from the founder — and the one URL you actually need.',
  fromName: 'nath from Kylrix',
  fromEmail: 'nathfavour@mail.kylrix.tech',
  replyToEmail: 'nathfavour@mail.kylrix.tech',
  category: 'founder',
  body: `Hey {username},

It's nath. nathfavour from Kylrix (yeahhh putting some formality to this shit).

I'm not a big fan of emails TBH, so I'll keep this short. It's crazy how far we've come. This started as one of my casual side projects, by the way. I'm betting some of you know my "chronic builder" arc, when I was building shit every weekend or so. Guess it was time to settle down and *"lock it in dawggggg"*.

Told my momma I'm now a founder. She doesn't fully know what that means BTW (TBH nobody does rn, I've pivoted like 5 times so far), but hey, she sounded happy at least. This one I'm sticking with.

**Kylrix: zero-exposure secrets and persistent memory for agents.**

It's raining agents right now, so we simplified this stuff like crazyyy. All you need is the Kylrix MCP URI (literally):

**[https://kylrix.tech/mcp](https://kylrix.tech/mcp)** (yes, .tech, that's us too)

Connect any MCP-capable agent. No more raw API keys sitting in prompts, or constantly re-explaining context every session. Your agent tracks its goals and ideas as it works, so the next session picks up from there.

Email sucks, so I won't be disturbing you for a long time (don't even like sending them myself). If you've got anything to say, join the Discord [https://discord.gg/YjF5yCBCmx](https://discord.gg/YjF5yCBCmx) or reach out on X [https://x.com/nathfavour](https://x.com/nathfavour). No promises I'll reply, but I'm there.

You probably don't wanna be reading all of this right now anyway. Merry Christmas btw 🎄 go have fun. Ciao!

— nathfavour
Kylrix`,
}

function cleanUsernameCandidate(raw: string | null | undefined): string {
  let value = String(raw ?? '').trim()
  if (!value) return ''
  value = value.replace(/^@+/, '')
  const atIndex = value.indexOf('@')
  if (atIndex >= 0) value = value.slice(0, atIndex)
  try {
    value = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  } catch {
    // keep original value when unicode normalization is unavailable
  }
  value = value
    .replace(/[^\p{L}\p{M}\s'’-]/gu, ' ')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  value = value.replace(/^['’-]+|['’-]+$/g, '').trim()
  return value
}

export function normalizeAdminEmailUsername(
  input: AdminEmailRecipientIdentity,
): { username: string; source: AdminEmailUsernameSource } {
  const candidates: Array<[AdminEmailUsernameSource, string | null | undefined]> = [
    ['username', input.username],
    ['username', input.displayUsername],
    ['name', input.name],
    ['email', input.email],
  ]
  for (const [source, candidate] of candidates) {
    const cleaned = cleanUsernameCandidate(candidate)
    if (cleaned) return { username: cleaned, source }
  }
  return { username: 'there', source: 'fallback' }
}

export function formatAdminEmailUsernameSource(
  source: AdminEmailUsernameSource,
): string {
  if (source === 'username') return 'username'
  if (source === 'name') return 'account name'
  if (source === 'email') return 'email fallback'
  return 'fallback'
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isSafeHref(raw: string): boolean {
  const value = raw.trim()
  if (!value) return false
  if (/^https?:\/\//i.test(value)) return true
  if (/^mailto:/i.test(value)) return true
  return /^\/(?!\/)/.test(value)
}

function renderInline(
  raw: string,
  mode: 'html' | 'lmx',
  username: string,
): string {
  let output = ''
  let cursor = 0
  const source = String(raw ?? '')
  const tokenRe =
    /\*\*([\s\S]+?)\*\*|\*([^*\n]+?)\*|\[([^\]]+)\]\(([^)\s]+)\)|\{username\}|\{unsubscribe_link\}/gi
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(source)) !== null) {
    if (match.index > cursor) {
      output += escapeHtml(source.slice(cursor, match.index))
    }
    cursor = match.index + match[0].length
    if (match[1] !== undefined) {
      const inner = renderInline(match[1], mode, username)
      output += mode === 'lmx' ? `<Strong>${inner}</Strong>` : `<strong>${inner}</strong>`
      continue
    }
    if (match[2] !== undefined) {
      const inner = renderInline(match[2], mode, username)
      output += mode === 'lmx' ? `<Em>${inner}</Em>` : `<em>${inner}</em>`
      continue
    }
    if (match[3] !== undefined && match[4] !== undefined) {
      const label = renderInline(match[3], mode, username)
      const href = match[4].trim()
      if (!isSafeHref(href)) {
        output += label
        continue
      }
      if (mode === 'lmx') {
        output += `<Link href="${escapeHtml(href)}">${label}</Link>`
      } else {
        output += `<a href="${escapeHtml(href)}" style="color:#111827;text-decoration:underline;">${label}</a>`
      }
      continue
    }
    const token = match[0].toLowerCase()
    if (token === '{username}') {
      output += mode === 'lmx' ? '{contact.username}' : escapeHtml(username)
      continue
    }
    if (mode === 'lmx') {
      output += '<Link href="{system.unsubscribe_link}">Unsubscribe</Link>'
    } else {
      output += `<a href="#unsubscribe" style="color:#111827;text-decoration:underline;">Unsubscribe</a>`
    }
  }
  if (cursor < source.length) output += escapeHtml(source.slice(cursor))
  return output
}

function splitBlocks(body: string): string[] {
  return String(body ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean)
}

function renderBlocks(
  body: string,
  mode: 'html' | 'lmx',
  username: string,
): string {
  const join = mode === 'lmx' ? '<Br />' : '<br />'
  return splitBlocks(body)
    .map((block) => {
      const lines = block
        .split('\n')
        .map((line) => renderInline(line, mode, username))
        .join(join)
      return mode === 'lmx'
        ? `<Paragraph>${lines}</Paragraph>`
        : `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#111827;">${lines}</p>`
    })
    .join(mode === 'lmx' ? '\n' : '')
}

export function buildAdminEmailLmx(body: string): string {
  const style =
    '<Style bodyColor="#ffffff" backgroundColor="#f3f4f6" bodyXPadding="32" bodyYPadding="32" textBaseColor="#111827" textBaseFontSize="16" textBaseLineHeight="160" textLinkColor="#111827" />'
  return `${style}\n${renderBlocks(body, 'lmx', 'there')}`
}

export function renderAdminEmailPreviewHtml(
  body: string,
  username = 'nathfavour',
): string {
  return renderBlocks(body, 'html', username || 'there')
}

export function renderAdminEmailText(
  body: string,
  username = 'nathfavour',
): string {
  return String(body ?? '')
    .replace(/\{username\}/gi, username || 'there')
    .replace(/\{unsubscribe_link\}/gi, 'Unsubscribe')
}

export function resolveAdminEmailFromLocalPart(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  const at = trimmed.indexOf('@')
  return at > 0 ? trimmed.slice(0, at) : trimmed
}
