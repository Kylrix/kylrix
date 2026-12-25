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
  offset: number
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

export type AdminEmailCampaignRenderResult = {
  ok: true
  templateId: string
  emailMessageId: string
  username: string
  html: string
  renderedAt: string
}

export type AdminEmailCampaignPreviewResult = {
  ok: true
  templateId: string
  emailMessageId: string
  emails: string[]
  sentAt: string
}

export type AdminEmailTemplateDeleteResult = {
  ok: true
  deletedId: string
  loopsDraftDeleted: boolean
  warning: string | null
}

export type AdminEmailCampaignPrepareResult = {
  ok: true
  template: AdminEmailTemplate
  templateName: string
  campaign: AdminEmailCampaignSyncResult['campaign']
  total: number
  contactsSynced: number
  contactsFailed: number
  contactResults: AdminEmailContactSyncEntry[]
  preparedAt: string
  nextStep: string
}

export const DEFAULT_EMAIL_TEMPLATE_ID = 'tpl_kylrix_letter'

export const DEFAULT_EMAIL_TEMPLATE: AdminEmailTemplateDraft = {
  name: 'nathfavour from Kylrix',
  description:
    'Founder note for Kylrix users. Prepared as a Loops draft campaign with a required unsubscribe block enforced in the generated LMX.',
  subject: "mom thinks I'm a founder now",
  previewText: "the only email you're getting from me this year",
  fromName: 'nathfavour from Kylrix',
  fromEmail: 'nathfavour@mail.kylrix.tech',
  replyToEmail: 'nathfavour@mail.kylrix.tech',
  category: '',
  body: `Hey {username},

It's nath. nathfavour from Kylrix (yeahhh putting some formality to this shit).

I'm not a big fan of emails TBH, so I'll keep this short. It's crazy how far we've come. This started as one of my casual side projects, by the way. I'm betting some of you know my "chronic builder" arc, when I was building shit every weekend or so. Guess it was time to settle down and *"lock it in dawggggg"*.

Told my momma I'm now a founder. She doesn't fully know what that means BTW (TBH nobody does rn, I've pivoted like 5 times so far), but hey, she seemed happy at least. This one I'm sticking with.

**Kylrix: zero-exposure secrets and persistent memory for agents.**

It's raining agents right now, so we simplified this stuff like crazyyy. All you need is the Kylrix MCP URI (literally):

**[https://kylrix.tech/mcp](https://kylrix.tech/mcp)** (yes, .tech, that's us too)

Connect any MCP-capable agent. No more raw API keys sitting in prompts, or constantly re-explaining context every session. Your agent tracks its goals and ideas as it works, so the next session picks up from there.

Email sucks, so I won't be disturbing you for a long time (don't even like sending them myself). If you've got anything to say, join the Discord [https://discord.gg/YjF5yCBCmx](https://discord.gg/YjF5yCBCmx) or reach out on X [https://x.com/nathfavour_](https://x.com/nathfavour_). No promises I'll reply, but I'm there.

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

const EMAIL_COLORS = {
  pageBackground: '#161412',
  bodyBackground: '#000000',
  border: '#2c2a28',
  borderDeep: '#34322f',
  text: '#ffffff',
  strongText: '#ffffff',
  mutedText: '#ffffff',
  quoteBackground: '#1c1a18',
  accent: '#6366f1',
  accentDark: '#4f46e5',
  link: '#818cf8',
  buttonBackground: '#6366f1',
  buttonText: '#ffffff',
} as const

type EmailRenderMode = 'html' | 'lmx'

function isLmxMode(mode: EmailRenderMode): boolean {
  return mode !== 'html'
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
  mode: EmailRenderMode,
  username: string,
): string {
  let output = ''
  let cursor = 0
  const source = String(raw)
  const lmx = isLmxMode(mode)
  const tokenRe =
    /\*\*([\s\S]+?)\*\*|\*([^*\n]+?)\*|\[([^\]]+)\]\(([^)\s]+)\)|\{username\}|\{unsubscribe_link\}/gi
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(source)) !== null) {
    if (match.index > cursor) {
      output += escapeHtml(source.slice(cursor, match.index))
    }
    cursor = match.index + match[0].length
    const groups = match as unknown as Array<string | undefined>
    if (groups[1] !== undefined) {
      const inner = renderInline(groups[1], mode, username)
      if (lmx && /^<Link\b[\s\S]*<\/Link>$/.test(inner)) {
        output += inner
      } else {
        output += lmx ? `<Strong>${inner}</Strong>` : `<strong>${inner}</strong>`
      }
      continue
    }
    if (groups[2] !== undefined) {
      const inner = renderInline(groups[2], mode, username)
      output += lmx ? `<Em>${inner}</Em>` : `<em>${inner}</em>`
      continue
    }
    if (groups[3] !== undefined && groups[4] !== undefined) {
      const label = renderInline(groups[3], mode, username)
      const href = groups[4].trim()
      if (!isSafeHref(href)) {
        output += label
        continue
      }
      if (lmx) {
        output += `<Link href="${escapeHtml(href)}">${label}</Link>`
      } else {
        output += `<a href="${escapeHtml(href)}" style="color:${EMAIL_COLORS.link};font-weight:600;text-decoration:underline;">${label}</a>`
      }
      continue
    }
    const token = match[0].toLowerCase()
    if (token === '{username}') {
      output += lmx ? '{contact.username}' : escapeHtml(username)
      continue
    }
    if (lmx) {
      output += '<Link href="{system.unsubscribe_link}">Unsubscribe</Link>'
    } else {
      output += `<a href="#unsubscribe" style="color:${EMAIL_COLORS.link};font-weight:600;text-decoration:underline;">Unsubscribe</a>`
    }
  }
  if (cursor < source.length) output += escapeHtml(source.slice(cursor))
  return output
}

function renderPlainInline(
  raw: string,
  mode: EmailRenderMode,
  username: string,
): string {
  let output = ''
  let cursor = 0
  const source = String(raw)
  const tokenRe = /\{username\}|\{unsubscribe_link\}/gi
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(source)) !== null) {
    if (match.index > cursor) output += escapeHtml(source.slice(cursor, match.index))
    cursor = match.index + match[0].length
    if (match[0].toLowerCase() === '{username}') {
      output += mode === 'lmx' ? '{contact.username}' : escapeHtml(username)
    } else {
      output += 'Unsubscribe'
    }
  }
  if (cursor < source.length) output += escapeHtml(source.slice(cursor))
  return output
}

function splitBlocks(body: string): string[] {
  return String(body)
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

type EmailBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; lines: string[] }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'divider' }
  | { kind: 'button'; label: string; href: string }

function parseBlocks(body: string): EmailBlock[] {
  const blocks: EmailBlock[] = []
  for (const raw of splitBlocks(body)) {
    const lines = raw.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.length === 0) continue
    if (lines.length === 1) {
      const line = lines[0]
      if (/^-{3,}$/.test(line)) {
        blocks.push({ kind: 'divider' })
        continue
      }
      const heading = /^(#{1,3})\s+(.+)$/.exec(line)
      if (heading) {
        blocks.push({
          kind: 'heading',
          level: heading[1].length as 1 | 2 | 3,
          text: heading[2].trim(),
        })
        continue
      }
      if (/^>\s?/.test(line)) {
        blocks.push({ kind: 'quote', lines: [line.replace(/^>\s?/, '')] })
        continue
      }
      const button = /^\*{0,2}\[([^\]]+)\]\(([^)\s]+)\)\*{0,2}$/.exec(line)
      if (button && /^https?:\/\//i.test(button[1].trim()) && isSafeHref(button[2])) {
        blocks.push({
          kind: 'button',
          label: button[1].trim(),
          href: button[2].trim(),
        })
        continue
      }
      const strongOnly = /^\*\*([^*]+)\*\*$/.exec(line)
      if (strongOnly) {
        blocks.push({ kind: 'heading', level: 2, text: strongOnly[1].trim() })
        continue
      }
    }
    if (lines.every((line) => /^[-*]\s+/.test(line))) {
      blocks.push({
        kind: 'list',
        ordered: false,
        items: lines.map((line) => line.replace(/^[-*]\s+/, '').trim()),
      })
      continue
    }
    if (lines.every((line) => /^\d+[.)]\s+/.test(line))) {
      blocks.push({
        kind: 'list',
        ordered: true,
        items: lines.map((line) => line.replace(/^\d+[.)]\s+/, '').trim()),
      })
      continue
    }
    if (lines.every((line) => /^>\s?/.test(line))) {
      blocks.push({
        kind: 'quote',
        lines: lines.map((line) => line.replace(/^>\s?/, '').trim()),
      })
      continue
    }
    blocks.push({ kind: 'paragraph', lines })
  }
  return blocks
}

function renderBlockLmx(block: EmailBlock, mode: EmailRenderMode): string {
  if (block.kind === 'divider') {
    return `<Divider color="${EMAIL_COLORS.border}" borderWidth="1" paddingTop="8" paddingBottom="20" />`
  }
  if (block.kind === 'heading') {
    const tag = block.level === 1 ? 'H1' : block.level === 2 ? 'H2' : 'H3'
    return `<${tag}>${renderInline(block.text, mode, 'there')}</${tag}>`
  }
  if (block.kind === 'list') {
    const tag = block.ordered ? 'OrderedList' : 'UnorderedList'
    const items = block.items
      .map(
        (item) =>
          `<ListItem paddingBottom="6">${renderInline(item, mode, 'there')}</ListItem>`,
      )
      .join('')
    return `<${tag}>${items}</${tag}>`
  }
  if (block.kind === 'quote') {
    const content = block.lines
      .map((line) => renderInline(line, mode, 'there'))
      .join('<Br />')
    return `<Quote blockColor="${EMAIL_COLORS.quoteBackground}" blockBorderRadius="12" paddingTop="12" paddingRight="16" paddingBottom="12" paddingLeft="16">${content}</Quote>`
  }
  if (block.kind === 'button') {
    const label = renderPlainInline(block.label, mode, 'there')
    return `<Button href="${escapeHtml(block.href)}" align="left" bgColor="${EMAIL_COLORS.buttonBackground}" textColor="${EMAIL_COLORS.buttonText}" borderRadius="12" innerXPadding="20" innerYPadding="12" fontSize="15" textFormat="1">${label}</Button>`
  }
  const content = block.lines
    .map((line) => renderInline(line, mode, 'there'))
    .join('<Br />')
  return `<Paragraph paddingBottom="14">${content}</Paragraph>`
}

function renderBlockHtml(block: EmailBlock, username: string): string {
  if (block.kind === 'divider') {
    return `<div style="height:1px;background:${EMAIL_COLORS.border};margin:8px 0 20px;"></div>`
  }
  if (block.kind === 'heading') {
    const sizes = {
      1: 'margin:0 0 16px;font-size:28px;line-height:1.2;',
      2: 'margin:26px 0 12px;font-size:21px;line-height:1.3;',
      3: 'margin:22px 0 10px;font-size:17px;line-height:1.4;',
    }
    return `<h${block.level} style="${sizes[block.level]}color:${EMAIL_COLORS.strongText};font-family:'Clash Display','Satoshi',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-weight:700;letter-spacing:-0.01em;">${renderInline(block.text, 'html', username)}</h${block.level}>`
  }
  if (block.kind === 'list') {
    const tag = block.ordered ? 'ol' : 'ul'
    const items = block.items
      .map(
        (item) =>
          `<li style="margin:0 0 6px;">${renderInline(item, 'html', username)}</li>`,
      )
      .join('')
    return `<${tag} style="margin:0 0 16px;padding-left:22px;color:${EMAIL_COLORS.text};font-size:16px;line-height:1.65;">${items}</${tag}>`
  }
  if (block.kind === 'quote') {
    const content = block.lines
      .map((line) => renderInline(line, 'html', username))
      .join('<br />')
    return `<blockquote style="margin:0 0 16px;padding:12px 16px;background:${EMAIL_COLORS.quoteBackground};border-left:3px solid ${EMAIL_COLORS.accent};border-radius:12px;color:${EMAIL_COLORS.text};font-size:16px;line-height:1.65;">${content}</blockquote>`
  }
  if (block.kind === 'button') {
    const label = renderPlainInline(block.label, 'html', username)
    return `<div style="margin:0 0 20px;"><a href="${escapeHtml(block.href)}" style="display:inline-block;background:${EMAIL_COLORS.buttonBackground};color:${EMAIL_COLORS.buttonText};text-decoration:none;font-size:15px;font-weight:700;line-height:1.2;padding:12px 20px;border-radius:12px;">${label}</a></div>`
  }
  const content = block.lines
    .map((line) => renderInline(line, 'html', username))
    .join('<br />')
  return `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:${EMAIL_COLORS.text};">${content}</p>`
}

const LMX_STYLE = `<Style bodyColor="${EMAIL_COLORS.bodyBackground}" backgroundColor="${EMAIL_COLORS.pageBackground}" backgroundXPadding="0" backgroundYPadding="0" bodyXPadding="24" bodyYPadding="24" bodyFontFamily="DM Sans" bodyFontCategory="ui-sans-serif" textBaseColor="${EMAIL_COLORS.text}" textBaseFontSize="16" textBaseLineHeight="165" textLinkColor="${EMAIL_COLORS.link}" heading1Color="${EMAIL_COLORS.strongText}" heading1FontSize="28" heading1LineHeight="120" heading2Color="${EMAIL_COLORS.strongText}" heading2FontSize="21" heading2LineHeight="130" heading3Color="${EMAIL_COLORS.strongText}" heading3FontSize="17" heading3LineHeight="140" buttonBodyColor="${EMAIL_COLORS.buttonBackground}" buttonTextColor="${EMAIL_COLORS.buttonText}" buttonBorderRadius="12" buttonBodyXPadding="20" buttonBodyYPadding="12" buttonTextFontSize="15" buttonTextFormat="1" dividerColor="${EMAIL_COLORS.border}" dividerBorderWidth="1" />`

export function adminEmailBodyHasUnsubscribeLink(body: string): boolean {
  return /\{unsubscribe_link\}/i.test(String(body ?? ''))
}

export function adminEmailLmxHasUnsubscribeBlock(lmx: string): boolean {
  return /<Link\b[^>]*\bhref\s*=\s*["']\{system\.unsubscribe_link\}["'][^>]*>/i.test(
    String(lmx ?? ''),
  )
}

export function assertAdminEmailLmxHasUnsubscribeBlock(lmx: string): void {
  if (!adminEmailLmxHasUnsubscribeBlock(lmx)) {
    throw new Error(
      'Generated LMX is missing the required unsubscribe block. Add an unsubscribe link before preparing the campaign.',
    )
  }
}

const UNSUBSCRIBE_FOOTER_LMX = `<Divider color="${EMAIL_COLORS.border}" borderWidth="1" paddingTop="8" paddingBottom="20" />
<Paragraph fontSize="12" lineHeight="150" paddingBottom="8"><Link href="{system.unsubscribe_link}">Unsubscribe or manage preferences</Link></Paragraph>`

export function buildAdminEmailLmx(body: string): string {
  const blocks = parseBlocks(body).map((block) => renderBlockLmx(block, 'lmx')).join('\n')
  const header = `<Paragraph fontSize="12" lineHeight="140" paddingBottom="14"><Strong textColor="${EMAIL_COLORS.strongText}">KYLRIX</Strong></Paragraph>`
  const footer = adminEmailBodyHasUnsubscribeLink(body) ? '' : `\n${UNSUBSCRIBE_FOOTER_LMX}`
  const lmx = `${LMX_STYLE}\n${header}\n<Divider color="${EMAIL_COLORS.border}" borderWidth="1" paddingBottom="24" />\n${blocks}${footer}`
  assertAdminEmailLmxHasUnsubscribeBlock(lmx)
  return lmx
}

export function renderAdminEmailPreviewHtml(
  body: string,
  username = 'nathfavour',
): string {
  const resolvedUsername = username || 'there'
  const blocks = parseBlocks(body)
    .map((block) => renderBlockHtml(block, resolvedUsername))
    .join('')
  const footer = adminEmailBodyHasUnsubscribeLink(body)
    ? ''
    : `<div style="height:1px;background:${EMAIL_COLORS.border};margin:8px 0 20px;"></div><p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:${EMAIL_COLORS.text};"><a href="#unsubscribe" style="color:${EMAIL_COLORS.link};font-weight:600;text-decoration:underline;">Unsubscribe or manage preferences</a></p>`
  return `<div style="margin:0;background:${EMAIL_COLORS.pageBackground};padding:8px 0;font-family:'Satoshi','DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:${EMAIL_COLORS.text};line-height:1.65;color-scheme:dark;box-sizing:border-box;"><style>@import url('https://api.fontshare.com/v2/css?f[]=clash-display@600,700&f[]=satoshi@400,500,700,900&display=swap');</style><div style="max-width:600px;margin:0 auto;background:${EMAIL_COLORS.bodyBackground};padding:24px 20px;box-sizing:border-box;"><div style="padding-bottom:14px;font-family:'Clash Display','Satoshi',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:12px;line-height:1.4;font-weight:700;letter-spacing:0.16em;color:${EMAIL_COLORS.strongText};">KYLRIX</div><div style="height:1px;background:${EMAIL_COLORS.border};margin:0 0 24px;"></div>${blocks}${footer}</div></div>`
}

export function renderAdminEmailText(
  body: string,
  username = 'nathfavour',
): string {
  const text = String(body)
    .replace(/\{username\}/gi, username || 'there')
    .replace(/\{unsubscribe_link\}/gi, 'Unsubscribe')
  if (adminEmailBodyHasUnsubscribeLink(body)) return text
  const trimmed = text.trimEnd()
  return trimmed ? `${trimmed}\n\nUnsubscribe or manage preferences` : 'Unsubscribe or manage preferences'
}

export function resolveAdminEmailFromLocalPart(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  const at = trimmed.indexOf('@')
  return at > 0 ? trimmed.slice(0, at) : trimmed
}
