import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { useNavigate, useRouter } from '@tanstack/react-router'
import {
  AtSign,
  BellOff,
  Bot,
  ChevronDown,
  ChevronLeft,
  Copy,
  FolderKanban,
  Hash,
  Link2,
  Lock,
  MessagesSquare,
  Pencil,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import type {
  AgentIdentity,
  InboxChannel,
  InboxConversation,
  InboxInboxType,
  InboxMessage,
  InboxParticipant,
  InboxThread,
  InboxThreadMessage,
} from '../../lib/inbox'
import {
  INBOX_DRAFT_SCOPE_MAIN,
  formatInboxTime,
  inboxDraftId,
  inboxMessageMentionState,
  inboxTypeSupportsChannels,
  isInboxEveryoneMention,
  normalizeChannelSlug,
  normalizeInboxDraftScope,
  normalizeInboxMentionName,
  personalInboxId,
  sortInboxConversations,
  workspaceInboxId,
} from '../../lib/inbox'
import type {
  LocalInboxChannel,
  LocalInboxConversation,
  LocalInboxMessage,
  LocalInboxThread,
  LocalInboxThreadMessage,
} from '../../lib/offline/inbox-store'
import {
  buildLocalInboxChannel,
  buildLocalInboxConversation,
  buildLocalInboxDraft,
  buildLocalInboxMessage,
  buildLocalInboxThread,
  buildLocalInboxThreadMessage,
  deleteLocalInboxChannel,
  findLocalDirectConversation,
  generalChannelForLocalConversation,
  getLocalInboxDraft,
  getLocalInboxDraftSync,
  saveLocalInboxChannel,
  saveLocalInboxConversation,
  saveLocalInboxDraft,
  saveLocalInboxMessage,
  saveLocalInboxThread,
  saveLocalInboxThreadMessage,
} from '../../lib/offline/inbox-store'
import { subscribeLocalChanges } from '../../lib/offline/store'
import { useLocalRows } from '../../lib/local-first/hooks'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import {
  hydrateInboxConversationDetails,
  hydrateInboxConversationList,
  hydrateInboxThreadMessages,
} from '../../lib/local-first/inbox-hydrate'
import { decryptInboxContent, encryptInboxContent } from '../../lib/inbox-crypto'
import { INBOX_BACKDROP_PATTERN, INBOX_BACKDROP_SIZE } from '../../lib/inbox-pattern'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { SignInButton } from '../auth/SignInButton'
import { useShellSession } from '../shell/ShellSessionProvider'
import { useWorkspace } from '../workspace/WorkspaceProvider'
import { useVaultSession } from '../vault/vault-session-context'
import type { SessionUser } from '../../server/session'
import { listAgentIdentitiesFn } from '../../server/agent-identity'
import {
  lookupInboxParticipantFn,
  markInboxReadFn,
} from '../../server/inbox'
import { InboxNewConversation } from './InboxNewConversation'
import { InboxAgentsPanel } from './InboxAgentsPanel'
import { InboxComposer } from './InboxComposer'
import { InboxChannelsSidebar, InboxIdentitySidebar } from './InboxPickers'
import { InboxSectionTabs } from '../shell/InboxSectionTabs'
import { useContextMenu } from '../context-menu/ContextMenuProvider'
import type { ContextMenuItem } from '../context-menu/ContextMenuProvider'

type Props = {
  initialAgentId?: string
  initialConversationId?: string
  initialChannelId?: string
}

type ActorIdentity = {
  id: string
  kind: 'user' | 'agent'
  name: string
  username: string | null
  image: string | null
  ownerId: string | null
  isStandalone: boolean
  asAgentId: string | null
}

const MESSAGE_LOCK_PREFIX = 'inbox-aes-gcm:'

function inboxReadKey(conversation: Pick<InboxConversation, 'id' | 'lastMessageId' | 'lastMessageAt'>): string {
  return `${conversation.id}:${conversation.lastMessageId ?? conversation.lastMessageAt ?? ''}`
}

function userParticipant(user: SessionUser): InboxParticipant {
  return {
    id: user.id,
    kind: 'user',
    name: user.name || user.username || user.email || 'You',
    username: user.username ?? null,
    image: user.image ?? null,
    isAgent: false,
    ownerId: null,
  }
}

function agentParticipant(agent: AgentIdentity): InboxParticipant {
  return {
    id: agent.id,
    kind: 'agent',
    name: agent.name,
    username: agent.username,
    image: agent.avatarUrl,
    isAgent: true,
    ownerId: agent.ownerId,
    isStandalone: agent.isStandalone,
  }
}

function actorFromUser(user: SessionUser): ActorIdentity {
  return {
    id: user.id,
    kind: 'user',
    name: user.name || user.username || user.email || 'You',
    username: user.username ?? null,
    image: user.image ?? null,
    ownerId: null,
    isStandalone: false,
    asAgentId: null,
  }
}

function actorFromAgent(agent: AgentIdentity): ActorIdentity {
  return {
    id: agent.id,
    kind: 'agent',
    name: agent.name,
    username: agent.username,
    image: agent.avatarUrl,
    ownerId: agent.ownerId,
    isStandalone: agent.isStandalone,
    asAgentId: agent.id,
  }
}

function supportsChannels(conversation: InboxConversation): boolean {
  return conversation.channelsEnabled ?? inboxTypeSupportsChannels(conversation.inboxType)
}

function participantUsernameLabel(participant: InboxParticipant): string {
  const username = participant.username?.trim().replace(/^@+/, '')
  if (username) return `@${username}`
  return participant.name.trim() || participant.id
}

function conversationLabel(
  conversation: InboxConversation,
  viewer: SessionUser,
  ownedAgents: AgentIdentity[],
): string {
  if (conversation.inboxType === 'workspace') {
    return (conversation.name ?? '').trim().replace(/\s+inbox$/i, '').trim() || 'Workspace'
  }
  if (conversation.inboxType === 'direct' || conversation.inboxType === 'agent_direct') {
    const partner = directPartner(conversation, viewer, ownedAgents)
    if (partner) return participantUsernameLabel(partner)
    return 'Direct message'
  }
  const normalizedName = (conversation.name ?? '').trim().toLowerCase()
  if (
    conversation.inboxType === 'group' &&
    conversation.name?.trim() &&
    normalizedName !== 'group inbox' &&
    normalizedName !== 'group' &&
    normalizedName !== 'direct chat' &&
    normalizedName !== 'direct message'
  ) {
    return conversation.name.trim()
  }
  if (conversation.inboxType === 'personal') {
    const self =
      conversation.participants.find((participant) => participant.id === viewer.id) ??
      conversation.participants.at(0)
    if (self) return participantUsernameLabel(self)
    return viewer.username ? `@${viewer.username.replace(/^@+/, '')}` : viewer.name || 'Personal'
  }
  const owned = new Set<string>([viewer.id, ...ownedAgents.map((agent) => agent.id)])
  const others = conversation.participants.filter(
    (participant) => !owned.has(participant.id) && participant.ownerId !== viewer.id,
  )
  const visible = others.length > 0 ? others : conversation.participants
  if (visible.length > 0) {
    return visible.slice(0, 3).map(participantUsernameLabel).join(', ')
  }
  return 'Conversation'
}

function directPartner(
  conversation: InboxConversation,
  viewer: SessionUser,
  ownedAgents: AgentIdentity[],
): InboxParticipant | null {
  const owned = new Set<string>([viewer.id, ...ownedAgents.map((agent) => agent.id)])
  const others = conversation.participants.filter(
    (participant) => !owned.has(participant.id) && participant.ownerId !== viewer.id,
  )
  if (others[0]) return others[0]
  return conversation.participants.find((participant) => participant.id !== viewer.id) ?? null
}

function inboxTypeLabel(type: InboxInboxType): string {
  switch (type) {
    case 'workspace':
      return 'Workspace'
    case 'personal':
      return 'Personal'
    case 'group':
      return 'Group'
    case 'agent_direct':
      return 'Agent DM'
    default:
      return 'Direct'
  }
}

function previewText(text: string | null | undefined): string {
  if (!text) return 'No messages yet'
  if (text.startsWith(MESSAGE_LOCK_PREFIX)) return 'Encrypted message'
  return text.replace(/\s+/g, ' ').trim()
}

const inboxDecryptedCache = new WeakMap<Uint8Array<ArrayBuffer>, Map<string, string>>()

function inboxDecryptedCacheKey(aad: string, content: string): string {
  return `${aad}\u0000${content}`
}

function readCachedInboxDecryption(
  mek: Uint8Array<ArrayBuffer>,
  aad: string,
  content: string,
): string | null {
  return inboxDecryptedCache.get(mek)?.get(inboxDecryptedCacheKey(aad, content)) ?? null
}

function writeCachedInboxDecryption(
  mek: Uint8Array<ArrayBuffer>,
  aad: string,
  content: string,
  text: string,
): void {
  let entries = inboxDecryptedCache.get(mek)
  if (!entries) {
    entries = new Map<string, string>()
    inboxDecryptedCache.set(mek, entries)
  }
  if (entries.size >= 4000) {
    const oldest = entries.keys().next().value
    if (oldest !== undefined) entries.delete(oldest)
  }
  entries.set(inboxDecryptedCacheKey(aad, content), text)
}

function useInboxDecryptedText(
  content: string,
  isEncrypted: boolean,
  aad: string,
  mek: Uint8Array<ArrayBuffer> | null,
  unlocking = false,
): { text: string | null; pending: boolean } {
  const key = inboxDecryptedCacheKey(aad, content)
  const readSync = (): string | null => {
    if (!isEncrypted) return content
    if (!mek) return null
    return readCachedInboxDecryption(mek, aad, content)
  }
  const [state, setState] = useState<{ key: string; text: string | null }>(() => ({
    key,
    text: readSync(),
  }))
  const text = state.key === key ? state.text : readSync()
  const pending = isEncrypted && text === null && (Boolean(mek) || unlocking)
  useEffect(() => {
    if (!isEncrypted) {
      setState({ key, text: content })
      return
    }
    if (!mek) {
      setState({ key, text: null })
      return
    }
    const cached = readCachedInboxDecryption(mek, aad, content)
    if (cached !== null) {
      setState({ key, text: cached })
      return
    }
    let cancelled = false
    setState({ key, text: null })
    void decryptInboxContent(content, mek, aad).then((decoded) => {
      if (cancelled) return
      if (decoded === null) {
        setState({ key, text: 'Encrypted message' })
        return
      }
      writeCachedInboxDecryption(mek, aad, content, decoded)
      setState({ key, text: decoded })
    })
    return () => {
      cancelled = true
    }
  }, [key, content, isEncrypted, aad, mek])
  return { text, pending }
}

function inboxLastMessageSeed(conversation: InboxConversation): LocalInboxMessage | null {
  if (!conversation.lastMessageId || !conversation.lastMessageText) return null
  const senderId = conversation.lastMessageSenderId ?? conversation.creatorId
  const sender = conversation.participants.find((participant) => participant.id === senderId)
  const createdAt = conversation.lastMessageAt ?? conversation.updatedAt
  return {
    id: conversation.lastMessageId,
    conversationId: conversation.id,
    channelId: null,
    replyTo: null,
    senderId,
    senderKind: sender?.isAgent ? 'agent' : 'user',
    senderName: sender?.name,
    senderUsername: sender?.username ?? null,
    senderImage: sender?.image ?? null,
    content: conversation.lastMessageText,
    type: 'text',
    isEncrypted: conversation.lastMessageText.startsWith(MESSAGE_LOCK_PREFIX),
    threadCount: 0,
    createdAt,
    updatedAt: createdAt,
  }
}

function InboxConversationPreview({
  conversation,
  mek,
  unlocking,
}: {
  conversation: InboxConversation
  mek: Uint8Array<ArrayBuffer> | null
  unlocking: boolean
}) {
  const raw = conversation.lastMessageText ?? ''
  const encrypted = raw.startsWith(MESSAGE_LOCK_PREFIX)
  const { text, pending } = useInboxDecryptedText(
    raw,
    encrypted,
    `kylrix-inbox:${conversation.id}`,
    mek,
    unlocking,
  )
  if (!raw) return <>No messages yet</>
  if (pending) return <>Decrypting…</>
  if (text === null) return <>Encrypted message</>
  return <>{previewText(text)}</>
}

function encryptionEligible(
  conversation: InboxConversation,
  viewerId: string,
  ownedAgents: AgentIdentity[],
): boolean {
  if (conversation.inboxType === 'personal') return true
  if (conversation.inboxType === 'workspace') return false
  const owned = new Set<string>([viewerId, ...ownedAgents.map((agent) => agent.id)])
  if (conversation.participants.length === 0) return false
  return conversation.participants.every(
    (participant) =>
      owned.has(participant.id) || participant.ownerId === viewerId || participant.id === viewerId,
  )
}

type MentionViewer = {
  id?: string | null
  username?: string | null
}

type MessageBodyProps = {
  content: string
  isEncrypted: boolean
  aad: string
  mek: Uint8Array<ArrayBuffer> | null
  unlocking?: boolean
  viewer?: MentionViewer | null
  senderId?: string | null
  channels?: InboxChannel[]
  threads?: InboxThread[]
  onOpenChannel?: (channelId: string) => void
  onOpenThread?: (threadId: string) => void
}

type EnvSegment =
  | { kind: 'text'; text: string }
  | { kind: 'env'; key: string; value: string }

type TagToken =
  | { kind: 'text'; text: string }
  | { kind: 'mention' | 'channel'; text: string; name: string }

function splitEnvAssignments(text: string): EnvSegment[] {
  const segments: EnvSegment[] = []
  const regex = /([A-Za-z_][A-Za-z0-9_]*)=("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[^\s]+)/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text))) {
    const index = match.index
    const previous = index > 0 ? text[index - 1] : ''
    if (previous && /[A-Za-z0-9_/?&%.-]/.test(previous)) continue
    if (index > last) segments.push({ kind: 'text', text: text.slice(last, index) })
    segments.push({ kind: 'env', key: match[1], value: match[2] })
    last = index + match[0].length
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) })
  if (segments.length === 0) segments.push({ kind: 'text', text })
  return segments
}

function tokenizeTags(text: string): TagToken[] {
  const tokens: TagToken[] = []
  const regex = /[@#][A-Za-z0-9][A-Za-z0-9._-]*/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text))) {
    const index = match.index
    const previous = index > 0 ? text[index - 1] : ''
    if (previous && !/[\s([{,;:]/.test(previous)) continue
    if (index > last) tokens.push({ kind: 'text', text: text.slice(last, index) })
    const raw = match[0]
    tokens.push({
      kind: raw[0] === '@' ? 'mention' : 'channel',
      text: raw,
      name: raw.slice(1),
    })
    last = index + raw.length
  }
  if (last < text.length) tokens.push({ kind: 'text', text: text.slice(last) })
  if (tokens.length === 0) tokens.push({ kind: 'text', text })
  return tokens
}

function tagSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function findTaggedChannel(name: string, channels: InboxChannel[]): InboxChannel | null {
  const needle = name.trim().toLowerCase()
  const slug = tagSlug(name)
  return (
    channels.find((channel) => {
      const channelSlug = channel.slug.toLowerCase()
      const channelNameSlug = tagSlug(channel.name)
      return (
        channelSlug === needle ||
        (slug.length > 0 && channelSlug === slug) ||
        channelNameSlug === needle ||
        (slug.length > 0 && channelNameSlug === slug)
      )
    }) ?? null
  )
}

function findTaggedThread(name: string, threads: InboxThread[]): InboxThread | null {
  const needle = name.trim().toLowerCase()
  const slug = tagSlug(name)
  return (
    threads.find((thread) => {
      if (thread.id === name) return true
      const title = (thread.title ?? '').trim()
      if (!title) return false
      const titleSlug = tagSlug(title)
      return title.toLowerCase() === needle || (slug.length > 0 && titleSlug === slug)
    }) ?? null
  )
}

function SensitiveValue({ value }: { value: string }) {
  const [revealed, setRevealed] = useState(false)
  const nodeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    setRevealed(false)
  }, [value])

  useEffect(() => {
    const node = nodeRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) setRevealed(false)
      }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!revealed) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && nodeRef.current?.contains(event.target)) return
      setRevealed(false)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [revealed])

  return (
    <button
      ref={nodeRef}
      type="button"
      onClick={(event) => {
        event.currentTarget.focus()
        setRevealed((current) => !current)
      }}
      onBlur={() => setRevealed(false)}
      aria-label={revealed ? 'Hide value' : 'Reveal value'}
      title={revealed ? 'Click to hide' : 'Click to reveal'}
      className={`inline cursor-pointer rounded bg-[var(--ob-surface)] px-1 font-mono text-[12px] text-white transition ${
        revealed ? '' : 'select-none blur-[5px]'
      }`}
    >
      {value}
    </button>
  )
}

const LINK_PATTERN =
  /(?:https?:\/\/|www\.)[^\s<>"']+|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|io|ai|dev|app|co|tech|xyz|me|info|gg|sh|uk|ng|space|site|online|so|to|link|ly|fm|tv|cc|us|eu|cloud|page|store|pro|club|world|news|blog)(?::\d{1,5})?(?:[/?#][^\s<>"']*)?/gi

type LinkToken =
  | { kind: 'text'; text: string }
  | { kind: 'url'; text: string; href: string }

function trimLinkPunctuation(raw: string): string {
  let url = raw
  while (url.length > 0) {
    const last = url[url.length - 1]
    if ('.,;:!?'.includes(last)) {
      url = url.slice(0, -1)
      continue
    }
    if (last === ')') {
      const opens = (url.match(/\(/g) ?? []).length
      const closes = (url.match(/\)/g) ?? []).length
      if (closes > opens) {
        url = url.slice(0, -1)
        continue
      }
    }
    if (last === '"' || last === "'" || last === ']' || last === '}' || last === '>') {
      url = url.slice(0, -1)
      continue
    }
    break
  }
  return url
}

function splitLinks(text: string): LinkToken[] {
  const tokens: LinkToken[] = []
  const regex = new RegExp(LINK_PATTERN.source, LINK_PATTERN.flags)
  let last = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text))) {
    const index = match.index
    const raw = match[0]
    if (!/^https?:\/\//i.test(raw)) {
      const previous = index > 0 ? text[index - 1] : ''
      if (previous && /[A-Za-z0-9_@./-]/.test(previous)) continue
    }
    const url = trimLinkPunctuation(raw)
    if (!url) continue
    if (index > last) tokens.push({ kind: 'text', text: text.slice(last, index) })
    tokens.push({
      kind: 'url',
      text: url,
      href: /^https?:\/\//i.test(url) ? url : `https://${url}`,
    })
    const trailing = raw.slice(url.length)
    if (trailing) tokens.push({ kind: 'text', text: trailing })
    last = index + raw.length
  }
  if (last < text.length) tokens.push({ kind: 'text', text: text.slice(last) })
  if (tokens.length === 0) tokens.push({ kind: 'text', text })
  return tokens
}

function renderTaggedText(
  text: string,
  channels: InboxChannel[],
  threads: InboxThread[],
  onOpenChannel?: (channelId: string) => void,
  onOpenThread?: (threadId: string) => void,
  viewer?: MentionViewer | null,
  keyPrefix = 'tag',
  senderId?: string | null,
): ReactNode[] {
  const nodes: ReactNode[] = []
  splitLinks(text).forEach((part, partIndex) => {
    if (part.kind === 'url') {
      nodes.push(
        <a
          key={`${keyPrefix}-url-${partIndex}`}
          href={part.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={`Open ${part.href} in a new tab`}
          onClick={(event) => event.stopPropagation()}
          className="inline break-all rounded-md border border-[var(--ob-primary)]/40 bg-[var(--ob-primary)]/15 px-1.5 py-0.5 font-medium text-white underline decoration-[var(--ob-primary)] underline-offset-2 transition-colors hover:bg-[var(--ob-primary)]/25"
        >
          {part.text}
        </a>,
      )
      return
    }
    tokenizeTags(part.text).forEach((token, index) => {
      const key = `${keyPrefix}-${partIndex}-${index}`
      if (token.kind === 'text') {
        nodes.push(<span key={key}>{token.text}</span>)
        return
      }
      if (token.kind === 'mention') {
        const normalized = normalizeInboxMentionName(token.name)
        const everyone = isInboxEveryoneMention(normalized)
        const viewerMention =
          !everyone &&
          [viewer?.username, viewer?.id]
            .map((value) => normalizeInboxMentionName(value))
            .some((value) => value.length > 0 && value === normalized)
        const selfMention = Boolean(viewerMention && senderId && viewer?.id && senderId === viewer.id)
        nodes.push(
          <span
            key={key}
            title={
              selfMention
                ? 'You mentioned yourself'
                : viewerMention
                  ? 'Mentions you'
                  : everyone
                    ? 'Everyone in this conversation'
                    : undefined
            }
            className={`rounded border px-0.5 font-medium text-white ${
              selfMention
                ? 'border-[var(--ob-border)] bg-white/[0.16] font-semibold'
                : viewerMention
                  ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)]/25 font-semibold'
                  : everyone
                    ? 'border-[var(--ob-border)] bg-white/[0.12] font-semibold'
                    : 'border-transparent bg-white/[0.06]'
            }`}
          >
            {token.text}
          </span>,
        )
        return
      }
      const channel = findTaggedChannel(token.name, channels)
      if (channel && onOpenChannel) {
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => onOpenChannel(channel.id)}
            className="inline cursor-pointer rounded bg-[var(--ob-primary)]/15 px-0.5 font-medium text-white hover:bg-[var(--ob-primary)]/25"
            title={`Open #${channel.name}`}
          >
            {token.text}
          </button>,
        )
        return
      }
      const thread = findTaggedThread(token.name, threads)
      if (thread && onOpenThread) {
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => onOpenThread(thread.id)}
            className="inline cursor-pointer rounded bg-white/[0.08] px-0.5 font-medium text-white hover:bg-white/[0.14]"
            title={`Open thread ${thread.title ?? ''}`.trim()}
          >
            {token.text}
          </button>,
        )
        return
      }
      nodes.push(
        <span
          key={key}
          className="rounded bg-[var(--ob-primary)]/15 px-0.5 font-medium text-white"
        >
          {token.text}
        </span>,
      )
    })
  })
  return nodes
}

function renderMessageText(
  text: string,
  channels: InboxChannel[],
  threads: InboxThread[],
  onOpenChannel?: (channelId: string) => void,
  onOpenThread?: (threadId: string) => void,
  viewer?: MentionViewer | null,
  senderId?: string | null,
): ReactNode[] {
  const nodes: ReactNode[] = []
  splitEnvAssignments(text).forEach((segment, index) => {
    if (segment.kind === 'text') {
      nodes.push(
        ...renderTaggedText(
          segment.text,
          channels,
          threads,
          onOpenChannel,
          onOpenThread,
          viewer,
          `s${index}`,
          senderId,
        ),
      )
      return
    }
    nodes.push(
      <span key={`env-${index}`} className="inline">
        <span className="font-mono text-[12px] font-semibold text-white">{segment.key}=</span>
        <SensitiveValue value={segment.value} />
      </span>,
    )
  })
  return nodes
}

function MessageBody({
  content,
  isEncrypted,
  aad,
  mek,
  unlocking = false,
  viewer,
  senderId,
  channels = [],
  threads = [],
  onOpenChannel,
  onOpenThread,
}: MessageBodyProps) {
  const { text, pending } = useInboxDecryptedText(content, isEncrypted, aad, mek, unlocking)
  return (
    <span className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-white">
      {text !== null
        ? renderMessageText(text, channels, threads, onOpenChannel, onOpenThread, viewer, senderId)
        : pending
          ? 'Decrypting…'
          : 'Encrypted message'}
    </span>
  )
}

type ReplyTarget = {
  messageId: string
  senderName: string
  plainText: string
  channelLabel?: string | null
  channelId?: string | null
}

type ReplyPreviewData = {
  messageId?: string | null
  label: string
  snippet: string
  channelLabel?: string | null
  targetContent?: string
  targetEncrypted?: boolean
  aad?: string
}

type LegacyReplyPreview = {
  label: string
  snippet: string
  body: string
}

function parseLegacyReplyText(content: string): LegacyReplyPreview | null {
  const match = /^> Replying to ([^\n]+?): ([^\n]*)\n\n([\s\S]*)$/.exec(content)
  if (!match) return null
  return {
    label: match[1].trim(),
    snippet: match[2].trim(),
    body: match[3],
  }
}

function ReplyPreview({
  label,
  snippet,
  channelLabel,
  targetContent,
  targetEncrypted = false,
  aad = '',
  mek = null,
  unlocking = false,
  onClick,
}: {
  label: string
  snippet: string
  channelLabel?: string | null
  targetContent?: string
  targetEncrypted?: boolean
  aad?: string
  mek?: Uint8Array<ArrayBuffer> | null
  unlocking?: boolean
  onClick?: () => void
}) {
  const { text, pending } = useInboxDecryptedText(
    targetContent ?? snippet,
    targetEncrypted,
    aad,
    mek,
    unlocking,
  )
  const resolvedSnippet = targetEncrypted
    ? pending
      ? 'Decrypting…'
      : (text ?? 'Encrypted message')
    : snippet
  const preview = resolvedSnippet.replace(/\s+/g, ' ').trim()
  const className = `mb-1.5 flex max-w-full items-start gap-2 rounded-lg border border-[var(--ob-border)] border-l-2 border-l-[var(--ob-primary)] bg-[var(--ob-canvas)] px-2 py-1.5 text-left ${
    onClick ? 'cursor-pointer transition-colors hover:border-[var(--ob-border-strong)]' : ''
  }`
  const content = (
    <>
      <Reply size={10} className="mt-0.5 shrink-0 text-white" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[10px] font-semibold text-white">
          Replying to {label}
          {channelLabel ? (
            <span className="ml-1 font-mono text-[9px] font-normal text-white">
              in {channelLabel}
            </span>
          ) : null}
        </p>
        <p className="line-clamp-2 break-words text-[11px] leading-snug text-white">{preview}</p>
      </div>
    </>
  )
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Jump to replied message"
        className={className}
      >
        {content}
      </button>
    )
  }
  return <div className={className}>{content}</div>
}

type InboxDraftTarget = {
  id: string
  userId: string
  conversationId: string
  scope: string
}

const INBOX_DRAFT_DEBOUNCE_MS = 600

function useInboxDraft(
  target: InboxDraftTarget | null,
  textareaRef: { current: HTMLTextAreaElement | null },
) {
  const [text, setTextState] = useState('')
  const [hasText, setHasText] = useState(false)
  const [syncVersion, setSyncVersion] = useState(0)
  const textRef = useRef('')
  const hasTextRef = useRef(false)
  const targetRef = useRef<InboxDraftTarget | null>(null)
  const timerRef = useRef<number | null>(null)

  const applyExternalText = useCallback((next: string, force = false) => {
    const changed = textRef.current !== next
    if (!changed && !force) return
    textRef.current = next
    const nextHasText = next.trim().length > 0
    hasTextRef.current = nextHasText
    setTextState(next)
    setHasText(nextHasText)
    setSyncVersion((value) => value + 1)
  }, [])

  const persistDraft = useCallback(
    async (nextTarget: InboxDraftTarget | null, content: string) => {
      if (!nextTarget) return
      const existing = getLocalInboxDraftSync(nextTarget.id)
      if (content) {
        if (existing && !existing.pendingDelete && existing.content === content) return
        const draft = buildLocalInboxDraft({
          id: nextTarget.id,
          userId: nextTarget.userId,
          conversationId: nextTarget.conversationId,
          scope: nextTarget.scope,
          content,
          createdAt: existing?.createdAt,
        })
        await saveLocalInboxDraft(draft)
        await enqueuePending('inbox_draft', nextTarget.id, 'upsert', { typing: true })
        nudgeSync({ typing: true })
        return
      }
      if (!existing || existing.pendingDelete) return
      await saveLocalInboxDraft({
        ...existing,
        content: '',
        updatedAt: new Date().toISOString(),
        localOnly: true,
        pendingAction: 'update',
        pendingDelete: true,
      })
      await enqueuePending('inbox_draft', nextTarget.id, 'delete')
      nudgeSync()
    },
    [],
  )

  const schedulePersist = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistDraft(targetRef.current, textRef.current)
    }, INBOX_DRAFT_DEBOUNCE_MS)
  }, [persistDraft])

  const handleInput = useCallback(
    (next: string) => {
      textRef.current = next
      const nextHasText = next.trim().length > 0
      if (hasTextRef.current !== nextHasText) {
        hasTextRef.current = nextHasText
        setHasText(nextHasText)
      }
      schedulePersist()
    },
    [schedulePersist],
  )

  const setText = useCallback(
    (next: string) => {
      applyExternalText(next, true)
      schedulePersist()
    },
    [applyExternalText, schedulePersist],
  )

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    await persistDraft(targetRef.current, textRef.current)
  }, [persistDraft])

  const clear = useCallback(async () => {
    applyExternalText('', true)
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    await persistDraft(targetRef.current, '')
  }, [applyExternalText, persistDraft])

  useEffect(() => {
    const previous = targetRef.current
    const sameTarget =
      previous?.id === target?.id &&
      previous?.userId === target?.userId &&
      previous?.conversationId === target?.conversationId &&
      previous?.scope === target?.scope
    if (sameTarget) return
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (previous) void persistDraft(previous, textRef.current)
    targetRef.current = target
    if (!target) {
      applyExternalText('', true)
      return
    }
    const local = getLocalInboxDraftSync(target.id)
    applyExternalText(local && !local.pendingDelete ? local.content : '', true)
    if (local) return
    let cancelled = false
    void getLocalInboxDraft(target.id)
      .then((row) => {
        if (cancelled || targetRef.current?.id !== target.id) return
        if (timerRef.current !== null) return
        if (textRef.current !== '') return
        const latest = getLocalInboxDraftSync(target.id) ?? row
        if (latest && !latest.pendingDelete && latest.content) {
          applyExternalText(latest.content)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [target, persistDraft, applyExternalText])

  useEffect(
    () =>
      subscribeLocalChanges((change) => {
        if (change.store !== 'inboxDrafts') return
        const current = targetRef.current
        if (!current) return
        if (timerRef.current !== null) return
        const touchesCurrent = change.batch
          ? !Array.isArray(change.records) ||
            change.records.some((record) => record.id === current.id)
          : change.id === current.id
        if (!touchesCurrent) return
        const row = getLocalInboxDraftSync(current.id)
        if (row && !row.pendingDelete && (row.pendingAction || row.localOnly)) return
        if (!row || row.pendingDelete) {
          if (textRef.current !== '') applyExternalText('')
          return
        }
        const textarea = textareaRef.current
        const focused = Boolean(
          textarea && typeof document !== 'undefined' && document.activeElement === textarea,
        )
        if (focused) return
        if (row.content === textRef.current) return
        applyExternalText(row.content)
      }),
    [applyExternalText, textareaRef],
  )

  useEffect(() => {
    const flushOnHide = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      void persistDraft(targetRef.current, textRef.current)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushOnHide()
    }
    window.addEventListener('pagehide', flushOnHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flushOnHide)
      document.removeEventListener('visibilitychange', onVisibility)
      flushOnHide()
    }
  }, [persistDraft])

  return { text, textRef, hasText, syncVersion, setText, handleInput, clear, flush }
}

export function InboxPage({ initialAgentId, initialConversationId, initialChannelId }: Props) {
  const shell = useShellSession()
  const user = shell.user
  const { active, defaultWorkspaceName } = useWorkspace()
  const { mek, ensureVaultReadyForUse } = useVaultSession()
  const { openMenu } = useContextMenu()
  const { rows: rawConversations } = useLocalRows<LocalInboxConversation>('inbox')
  const { rows: rawMessages } = useLocalRows<LocalInboxMessage>('inbox_message')
  const { rows: rawChannels } = useLocalRows<LocalInboxChannel>('inbox_channel')
  const { rows: rawThreads } = useLocalRows<LocalInboxThread>('inbox_thread')
  const { rows: rawThreadMessages } = useLocalRows<LocalInboxThreadMessage>('inbox_thread_message')
  const hasEncryptedInboxContent = useMemo(
    () =>
      rawConversations.some((row) => row.lastMessageText?.startsWith(MESSAGE_LOCK_PREFIX)) ||
      rawMessages.some((row) => row.isEncrypted) ||
      rawThreadMessages.some((row) => row.isEncrypted),
    [rawConversations, rawMessages, rawThreadMessages],
  )
  const [vaultResolving, setVaultResolving] = useState(
    () => Boolean(user?.id) && !mek && hasEncryptedInboxContent,
  )
  useEffect(() => {
    if (!user?.id || mek || !hasEncryptedInboxContent) {
      if (mek) setVaultResolving(false)
      return
    }
    let cancelled = false
    setVaultResolving(true)
    void ensureVaultReadyForUse()
      .catch(() => null)
      .finally(() => {
        if (!cancelled) setVaultResolving(false)
      })
    return () => {
      cancelled = true
    }
  }, [user?.id, mek, hasEncryptedInboxContent, ensureVaultReadyForUse])
  const navigate = useNavigate()
  const router = useRouter()

  const [selectedId, setSelectedId] = useState<string | null>(initialConversationId ?? null)
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)
  const [showAgents, setShowAgents] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [identityPickerOpen, setIdentityPickerOpen] = useState(false)
  const [channelPickerOpen, setChannelPickerOpen] = useState(false)
  const [identityId, setIdentityId] = useState('')
  const [channelId, setChannelId] = useState<string | null>(() => initialChannelId ?? null)
  const [channelDraft, setChannelDraft] = useState('')
  const [addingChannel, setAddingChannel] = useState(false)
  const [filterQuery, setFilterQuery] = useState('')
  const [sending, setSending] = useState(false)
  const [readLocally, setReadLocally] = useState<Set<string>>(new Set())
  const [agents, setAgents] = useState<AgentIdentity[]>([])
  const [agentsLoading, setAgentsLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null)
  const [editingTarget, setEditingTarget] = useState<{
    id: string
    scope: 'message' | 'thread'
    legacyPrefix: string
    originalContent: string
    originalBody: string
  } | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const threadComposerRef = useRef<HTMLTextAreaElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const messageNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const skipNextAutoScrollRef = useRef(false)
  const preserveReplyTargetOnChannelChangeRef = useRef(false)
  const processedAgentRef = useRef<string | null>(null)
  const scopeRef = useRef<string | null>(null)
  const initialChannelRef = useRef<string | null>(initialChannelId ?? null)

  const ownedAgents = useMemo(
    () => agents.filter((agent) => agent.ownerLinked && !agent.detachedAt),
    [agents],
  )
  const mentionAgents = useMemo(
    () => agents.filter((agent) => !agent.detachedAt),
    [agents],
  )

  const conversations = useMemo(
    () => sortInboxConversations(rawConversations.filter((row) => !row.pendingDelete)),
    [rawConversations],
  )

  const activeWorkspaceId = active && !active.isPersonal ? active.id : null
  const expectedInboxId = useMemo(() => {
    if (!user?.id) return null
    return activeWorkspaceId ? workspaceInboxId(activeWorkspaceId) : personalInboxId(user.id)
  }, [user?.id, activeWorkspaceId])

  const scopedConversations = useMemo(() => {
    if (!expectedInboxId) return conversations
    return conversations.filter((row) => {
      if (row.inboxType === 'workspace' || row.inboxType === 'personal') {
        return row.id === expectedInboxId
      }
      return true
    })
  }, [conversations, expectedInboxId])

  const visibleConversations = useMemo(() => {
    const conversationsWithMessages = new Set<string>()
    for (const message of rawMessages) {
      if (!message.pendingDelete) conversationsWithMessages.add(message.conversationId)
    }
    return scopedConversations.filter((conversation) => {
      const hasMessages = Boolean(
        conversation.lastMessageId ||
          conversation.lastMessageAt ||
          conversation.lastMessageText ||
          conversation.interactionCount > 0 ||
          conversationsWithMessages.has(conversation.id),
      )
      if (hasMessages) return true
      if (conversation.inboxType === 'workspace' || conversation.inboxType === 'personal') {
        return true
      }
      return conversation.id === selectedId
    })
  }, [scopedConversations, rawMessages, selectedId])

  const selectedConversation = useMemo(
    () => conversations.find((row) => row.id === selectedId) ?? null,
    [conversations, selectedId],
  )

  const refreshAgents = useCallback(async () => {
    if (!user?.id) return
    setAgentsLoading(true)
    try {
      const rows = await listAgentIdentitiesFn({ data: { includeDetached: true, limit: 200 } })
      setAgents(Array.isArray(rows) ? rows : [])
    } catch {
      /* offline: keep whatever was loaded */
    } finally {
      setAgentsLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    void refreshAgents()
  }, [refreshAgents])

  useEffect(() => {
    if (initialConversationId) setSelectedId(initialConversationId)
  }, [initialConversationId])

  useEffect(() => {
    const onNew = () => {
      setShowAgents(false)
      setActiveThreadId(null)
      setNewOpen(true)
    }
    window.addEventListener('kylrix:inbox-new', onNew)
    return () => window.removeEventListener('kylrix:inbox-new', onNew)
  }, [])

  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    let attempts = 0
    let retryTimer: number | null = null
    const load = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
        retryTimer = null
      }
      void hydrateInboxConversationList().catch(() => {
        if (cancelled || attempts >= 3) return
        attempts += 1
        retryTimer = window.setTimeout(load, 500 * attempts)
      })
    }
    const refresh = () => {
      attempts = 0
      load()
    }
    refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [user?.id, expectedInboxId])

  useEffect(() => {
    if (!user || !initialAgentId) return
    if (processedAgentRef.current === initialAgentId) return
    processedAgentRef.current = initialAgentId
    const state: { cancelled: boolean } = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      try {
        const existing = await findLocalDirectConversation([user.id, initialAgentId])
        if (existing) {
          if (!isCancelled()) setSelectedId(existing.id)
          return
        }
        const participant = await lookupInboxParticipantFn({ data: { id: initialAgentId } })
        if (isCancelled()) return
        const self = userParticipant(user)
        const conversation = buildLocalInboxConversation({
          creatorId: user.id,
          type: 'direct',
          inboxType: 'direct',
          name: participant.name,
          participants: [self, participant],
        })
        await saveLocalInboxConversation(conversation)
        await enqueuePending('inbox', conversation.id, 'upsert')
        nudgeSync()
        if (!isCancelled()) setSelectedId(conversation.id)
      } catch {
        if (!isCancelled()) setActionError('Could not open a conversation with that agent.')
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [initialAgentId, user])

  useEffect(() => {
    if (!expectedInboxId) return
    const previousScope = scopeRef.current
    scopeRef.current = expectedInboxId
    const expected = conversations.find((conversation) => conversation.id === expectedInboxId)
    const current = conversations.find((conversation) => conversation.id === selectedId) ?? null
    const currentIsOtherInbox = Boolean(
      current &&
        (current.inboxType === 'workspace' || current.inboxType === 'personal') &&
        current.id !== expectedInboxId,
    )
    if (previousScope !== null && previousScope !== expectedInboxId) {
      setSelectedId(expected?.id ?? null)
      return
    }
    if (initialConversationId && selectedId !== initialConversationId) {
      if (!selectedId) setSelectedId(initialConversationId)
      return
    }
    if (selectedId && !currentIsOtherInbox) return
    if (currentIsOtherInbox) {
      if (previousScope === null && initialConversationId && selectedId === initialConversationId) {
        return
      }
      setSelectedId(expected?.id ?? null)
      return
    }
    if (initialAgentId) return
    if (!expected) return
    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
      return
    }
    setSelectedId(expected.id)
  }, [expectedInboxId, conversations, selectedId, initialConversationId, initialAgentId])

  const conversationChannels = useMemo(() => {
    if (!selectedConversation || !supportsChannels(selectedConversation)) return []
    const rows = rawChannels
      .filter((row) => !row.pendingDelete && row.conversationId === selectedConversation.id)
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
    const hasGeneral = rows.some((row) => row.slug === 'general')
    if (hasGeneral) return rows
    return [generalChannelForLocalConversation(selectedConversation), ...rows]
  }, [rawChannels, selectedConversation])

  useEffect(() => {
    initialChannelRef.current = initialChannelId ?? null
  }, [initialChannelId])

  useEffect(() => {
    if (!selectedConversation || !supportsChannels(selectedConversation)) {
      setChannelId(null)
      return
    }
    setChannelId((current) => {
      const findChannel = (value: string | null | undefined) => {
        const trimmed = (value ?? '').trim()
        if (!trimmed) return null
        const lower = trimmed.toLowerCase()
        const slug = normalizeChannelSlug(trimmed)
        return (
          conversationChannels.find(
            (channel) =>
              channel.id === trimmed ||
              channel.slug.toLowerCase() === lower ||
              channel.name.toLowerCase() === lower ||
              (Boolean(slug) && channel.slug.toLowerCase() === slug.toLowerCase()),
          ) ?? null
        )
      }
      const currentMatch = findChannel(current)
      if (currentMatch) return currentMatch.id

      const pendingInitial = initialChannelRef.current
      if (pendingInitial && selectedConversation.id === initialConversationId) {
        const match = findChannel(pendingInitial)
        if (match) {
          initialChannelRef.current = null
          return match.id
        }
        const hasStoredChannels = rawChannels.some(
          (row) => !row.pendingDelete && row.conversationId === selectedConversation.id,
        )
        if (!hasStoredChannels) return current
        initialChannelRef.current = null
      }

      return (
        conversationChannels.find((channel) => channel.slug === 'general')?.id ??
        conversationChannels.at(0)?.id ??
        null
      )
    })
  }, [
    selectedConversation,
    conversationChannels,
    rawChannels,
    initialConversationId,
    initialChannelId,
  ])

  useEffect(() => {
    setActiveThreadId(null)
    setShowAgents(false)
    setReplyTarget(null)
    setChannelPickerOpen(false)
  }, [selectedId])

  useEffect(() => {
    if (preserveReplyTargetOnChannelChangeRef.current) {
      preserveReplyTargetOnChannelChangeRef.current = false
      return
    }
    setReplyTarget(null)
  }, [channelId])

  const selectedConversationId = selectedConversation?.id ?? null
  const selectedConversationBlocked = Boolean(
    selectedConversation &&
      (selectedConversation.pendingAction ||
        selectedConversation.pendingDelete ||
        selectedConversation.localOnly),
  )
  const prefetchConversationDetails = useCallback(
    (conversation: InboxConversation) => {
      if (!user?.id) return
      const local = conversation as LocalInboxConversation
      if (local.pendingAction || local.pendingDelete || local.localOnly) return
      void hydrateInboxConversationDetails(conversation.id, user.id).catch(() => undefined)
    },
    [user?.id],
  )
  useEffect(() => {
    if (!user?.id || !selectedConversationId || selectedConversationBlocked) return
    let cancelled = false
    let attempts = 0
    let retryTimer: number | null = null
    const load = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
        retryTimer = null
      }
      void hydrateInboxConversationDetails(selectedConversationId, user.id).catch(() => {
        if (cancelled || attempts >= 3) return
        attempts += 1
        retryTimer = window.setTimeout(load, 400 * attempts)
      })
    }
    load()
    const onOnline = () => {
      attempts = 0
      load()
    }
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      window.removeEventListener('online', onOnline)
    }
  }, [user?.id, selectedConversationId, selectedConversationBlocked])

  useEffect(() => {
    if (!user?.id) return
    const refreshInbox = () => {
      void hydrateInboxConversationList().catch(() => undefined)
      if (!selectedConversationId || selectedConversationBlocked) return
      void hydrateInboxConversationDetails(selectedConversationId, user.id).catch(() => undefined)
    }
    const onInboxRemote = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          kind?: string
          action?: string
          payload?: Record<string, unknown> | null
        } | null>
      ).detail
      const kind = detail?.kind
      if (!kind || !kind.startsWith('inbox')) return
      if (kind === 'inbox_draft') {
        const payload = detail.payload
        const hasDraft = Boolean(payload && typeof payload.draft === 'object' && payload.draft)
        if (detail.action === 'delete' || hasDraft) return
        if (!selectedConversationId || selectedConversationBlocked) return
        void hydrateInboxConversationDetails(selectedConversationId, user.id).catch(
          () => undefined,
        )
        return
      }
      refreshInbox()
    }
    window.addEventListener('kylrix:realtime:connected', refreshInbox)
    window.addEventListener('kylrix-remote-change', onInboxRemote)
    return () => {
      window.removeEventListener('kylrix:realtime:connected', refreshInbox)
      window.removeEventListener('kylrix-remote-change', onInboxRemote)
    }
  }, [user?.id, selectedConversationId, selectedConversationBlocked])

  useEffect(() => {
    if (!selectedConversation || !user?.id) return
    const key = inboxReadKey(selectedConversation)
    if (!selectedConversation.unread || readLocally.has(key)) return
    setReadLocally((current) => new Set(current).add(key))
    void markInboxReadFn({
      data: { conversationId: selectedConversation.id },
    }).catch(() => undefined)
  }, [selectedConversation, user?.id, readLocally])

  const activeChannel: InboxChannel | null = useMemo(() => {
    if (!selectedConversation || !supportsChannels(selectedConversation)) return null
    return conversationChannels.find((channel) => channel.id === channelId) ?? conversationChannels.at(0) ?? null
  }, [conversationChannels, channelId, selectedConversation])

  const channelLabelForId = useCallback(
    (messageChannelId: string | null | undefined): string | null => {
      if (!selectedConversation || !supportsChannels(selectedConversation)) return null
      const channel = messageChannelId
        ? conversationChannels.find((entry) => entry.id === messageChannelId)
        : conversationChannels.find((entry) => entry.slug === 'general')
      return channel ? `#${channel.name}` : null
    },
    [conversationChannels, selectedConversation],
  )

  const activeMessages = useMemo(() => {
    if (!selectedConversation) return []
    const rows = rawMessages.filter(
      (message) => !message.pendingDelete && message.conversationId === selectedConversation.id,
    )
    const scoped = supportsChannels(selectedConversation)
      ? rows.filter((message) => {
          if (!activeChannel) return true
          if (message.channelId === activeChannel.id) return true
          if (activeChannel.slug === 'general' && !message.channelId) return true
          return false
        })
      : rows
    const ordered = scoped.sort((a, b) => {
      const at = a.createdAt
      const bt = b.createdAt
      if (at !== bt) return at < bt ? -1 : 1
      return a.id.localeCompare(b.id)
    })
    if (ordered.length > 0) return ordered
    const hasLastMessage = rows.some(
      (message) => message.id === selectedConversation.lastMessageId,
    )
    if (hasLastMessage) return ordered
    if (supportsChannels(selectedConversation) && activeChannel?.slug !== 'general') {
      return ordered
    }
    const seed = inboxLastMessageSeed(selectedConversation)
    if (!seed) return ordered
    return [seed]
  }, [rawMessages, selectedConversation, activeChannel])

  const conversationMessagesById = useMemo(() => {
    const map = new Map<string, LocalInboxMessage>()
    if (!selectedConversation) return map
    for (const message of rawMessages) {
      if (message.pendingDelete) continue
      if (message.conversationId !== selectedConversation.id) continue
      map.set(message.id, message)
    }
    return map
  }, [rawMessages, selectedConversation])

  const conversationThreads = useMemo(() => {
    if (!selectedConversation) return []
    return rawThreads
      .filter((thread) => !thread.pendingDelete && thread.conversationId === selectedConversation.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [rawThreads, selectedConversation])

  const activeThread = useMemo(
    () => conversationThreads.find((thread) => thread.id === activeThreadId) ?? null,
    [conversationThreads, activeThreadId],
  )

  const mainDraftTarget = useMemo<InboxDraftTarget | null>(() => {
    if (!user?.id || !selectedConversation) return null
    const scope = supportsChannels(selectedConversation)
      ? normalizeInboxDraftScope(`channel:${activeChannel?.id ?? 'general'}`)
      : INBOX_DRAFT_SCOPE_MAIN
    return {
      id: inboxDraftId(user.id, selectedConversation.id, scope),
      userId: user.id,
      conversationId: selectedConversation.id,
      scope,
    }
  }, [user?.id, selectedConversation, activeChannel])

  const threadDraftTarget = useMemo<InboxDraftTarget | null>(() => {
    if (!user?.id || !selectedConversation || !activeThread) return null
    const scope = normalizeInboxDraftScope(`thread:${activeThread.id}`)
    return {
      id: inboxDraftId(user.id, selectedConversation.id, scope),
      userId: user.id,
      conversationId: selectedConversation.id,
      scope,
    }
  }, [user?.id, selectedConversation, activeThread])

  const mainDraft = useInboxDraft(mainDraftTarget, composerRef)
  const threadDraft = useInboxDraft(threadDraftTarget, threadComposerRef)

  const activeThreadConversationId = activeThread?.conversationId ?? null
  const activeThreadBlocked = Boolean(activeThread && (activeThread.pendingAction || activeThread.localOnly))

  useEffect(() => {
    if (!activeThreadId || activeThreadBlocked) return
    let cancelled = false
    let attempts = 0
    let retryTimer: number | null = null
    const load = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
        retryTimer = null
      }
      void hydrateInboxThreadMessages(activeThreadId, activeThreadConversationId).catch(() => {
        if (cancelled || attempts >= 3) return
        attempts += 1
        retryTimer = window.setTimeout(load, 400 * attempts)
      })
    }
    load()
    const onOnline = () => {
      attempts = 0
      load()
    }
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      window.removeEventListener('online', onOnline)
    }
  }, [activeThreadId, activeThreadConversationId, activeThreadBlocked])


  const activeThreadMessages = useMemo(() => {
    if (!activeThread) return []
    return rawThreadMessages
      .filter((message) => !message.pendingDelete && message.threadId === activeThread.id)
      .sort((a, b) => {
        const at = a.createdAt
        const bt = b.createdAt
        if (at !== bt) return at < bt ? -1 : 1
        return a.id.localeCompare(b.id)
      })
  }, [rawThreadMessages, activeThread])

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false
      return
    }
    messagesEndRef.current?.scrollIntoView({ block: 'end' })
  }, [activeMessages.length, activeThreadMessages.length, selectedId, activeChannel?.id, activeThreadId])

  const selectedAgent = useMemo(
    () => ownedAgents.find((agent) => agent.id === identityId) ?? null,
    [ownedAgents, identityId],
  )

  const actor: ActorIdentity | null = useMemo(() => {
    if (!user) return null
    if (selectedAgent) return actorFromAgent(selectedAgent)
    return actorFromUser(user)
  }, [user, selectedAgent])

  const handleIdentityChange = (nextId: string) => {
    setIdentityId(nextId)
  }

  const senderNameFor = (message: InboxMessage): string =>
    message.senderName ||
    (message.senderId === user?.id ? 'You' : message.senderKind === 'agent' ? 'Agent' : 'Kylrix user')

  const messagePlainText = async (message: InboxMessage): Promise<string> => {
    if (!message.isEncrypted) return message.content
    const aad = `kylrix-inbox:${message.conversationId}`
    if (!mek) {
      return message.content.startsWith(MESSAGE_LOCK_PREFIX) ? 'Encrypted message' : message.content
    }
    const cached = readCachedInboxDecryption(mek, aad, message.content)
    if (cached !== null) return cached
    const decoded = await decryptInboxContent(message.content, mek, aad)
    if (decoded === null) return 'Encrypted message'
    writeCachedInboxDecryption(mek, aad, message.content, decoded)
    return decoded
  }

  const scrollToMessage = useCallback((messageId: string) => {
    if (!messageId) return
    const attempt = (remaining: number) => {
      const node = messageNodeRefs.current.get(messageId)
      if (node) {
        node.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      if (remaining > 0) {
        window.setTimeout(() => attempt(remaining - 1), 80)
      }
    }
    window.requestAnimationFrame(() => attempt(12))
  }, [])

  const jumpToMessage = useCallback(
    (messageId: string) => {
      const target = conversationMessagesById.get(messageId)
      if (
        target &&
        selectedConversation &&
        supportsChannels(selectedConversation) &&
        activeChannel
      ) {
        const inActiveChannel = target.channelId
          ? target.channelId === activeChannel.id
          : activeChannel.slug === 'general'
        if (!inActiveChannel) {
          const targetChannel = target.channelId
            ? conversationChannels.find((channel) => channel.id === target.channelId) ?? null
            : conversationChannels.find((channel) => channel.slug === 'general') ?? null
          if (targetChannel && targetChannel.id !== activeChannel.id) {
            skipNextAutoScrollRef.current = true
            preserveReplyTargetOnChannelChangeRef.current = true
            setChannelId(targetChannel.id)
          }
        }
      }
      scrollToMessage(messageId)
    },
    [
      activeChannel,
      conversationChannels,
      conversationMessagesById,
      scrollToMessage,
      selectedConversation,
    ],
  )

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      /* clipboard unavailable */
    }
  }

  const inboxLinkFor = (conversationId: string, activeChannelId?: string | null) => {
    const path = `/inbox?conversation=${encodeURIComponent(conversationId)}${
      activeChannelId ? `&channel=${encodeURIComponent(activeChannelId)}` : ''
    }`
    return typeof window !== 'undefined' ? `${window.location.origin}${path}` : path
  }

  const beginReply = async (message: InboxMessage) => {
    const plainText = await messagePlainText(message)
    if (
      selectedConversation &&
      supportsChannels(selectedConversation) &&
      message.channelId
    ) {
      setChannelId(message.channelId)
    }
    setReplyTarget({
      messageId: message.id,
      senderName: senderNameFor(message),
      plainText,
      channelLabel: channelLabelForId(message.channelId),
      channelId: message.channelId,
    })
    setShowAgents(false)
    window.requestAnimationFrame(() => composerRef.current?.focus())
  }

  const replyWithMention = async (message: InboxMessage) => {
    const username = (message.senderUsername ?? '').trim().replace(/^@+/, '')
    await beginReply(message)
    if (!username) return
    const current = mainDraft.textRef.current
    const next = current.trimStart().toLowerCase().startsWith(`@${username.toLowerCase()}`)
      ? current
      : `@${username} ${current}`
    mainDraft.setText(next)
    window.requestAnimationFrame(() => composerRef.current?.focus())
  }

  const copyMessageText = async (message: InboxMessage) => {
    const text = await messagePlainText(message)
    await copyText(text)
  }

  const copyMessageMetadata = async (message: InboxMessage) => {
    await copyText(
      JSON.stringify(
        {
          id: message.id,
          conversationId: message.conversationId,
          channelId: message.channelId,
          replyTo: message.replyTo ?? null,
          senderId: message.senderId,
          senderKind: message.senderKind,
          senderName: message.senderName ?? null,
          senderUsername: message.senderUsername ?? null,
          type: message.type,
          isEncrypted: message.isEncrypted,
          threadCount: message.threadCount,
          createdAt: message.createdAt,
          updatedAt: message.updatedAt,
        },
        null,
        2,
      ),
    )
  }

  const cancelEdit = () => {
    setEditingTarget(null)
    setEditDraft('')
    setSavingEdit(false)
  }

  const beginEditMessage = async (message: InboxMessage) => {
    if (!user || message.senderId !== user.id) return
    let plainText = message.content
    if (message.isEncrypted) {
      if (!mek) {
        setActionError('Unlock your vault to edit encrypted messages.')
        return
      }
      const decoded = await decryptInboxContent(
        message.content,
        mek,
        `kylrix-inbox:${message.conversationId}`,
      )
      if (decoded === null) {
        setActionError('Could not decrypt this message to edit it.')
        return
      }
      plainText = decoded
    }
    const legacyReply = message.isEncrypted ? null : parseLegacyReplyText(message.content)
    const body = legacyReply ? legacyReply.body : plainText
    const legacyPrefix = legacyReply
      ? message.content.slice(0, message.content.length - legacyReply.body.length)
      : ''
    setEditingTarget({
      id: message.id,
      scope: 'message',
      legacyPrefix,
      originalContent: message.content,
      originalBody: body,
    })
    setEditDraft(body)
    setActionError(null)
    setShowAgents(false)
  }

  const beginEditThreadMessage = async (reply: InboxThreadMessage) => {
    if (!user || reply.senderId !== user.id) return
    let plainText = reply.content
    if (reply.isEncrypted) {
      if (!mek) {
        setActionError('Unlock your vault to edit encrypted replies.')
        return
      }
      const decoded = await decryptInboxContent(
        reply.content,
        mek,
        `kylrix-inbox-thread:${reply.threadId}`,
      )
      if (decoded === null) {
        setActionError('Could not decrypt this reply to edit it.')
        return
      }
      plainText = decoded
    }
    setEditingTarget({
      id: reply.id,
      scope: 'thread',
      legacyPrefix: '',
      originalContent: reply.content,
      originalBody: plainText,
    })
    setEditDraft(plainText)
    setActionError(null)
    setShowAgents(false)
  }

  const saveEditedMessage = async (message: InboxMessage) => {
    if (!editingTarget || editingTarget.scope !== 'message' || savingEdit) return
    const body = editDraft.trim()
    if (!body) {
      setActionError('Message cannot be empty.')
      return
    }
    setSavingEdit(true)
    setActionError(null)
    if (body === editingTarget.originalBody) {
      cancelEdit()
      return
    }
    try {
      const fullText = `${editingTarget.legacyPrefix}${body}`
      let content = fullText
      if (message.isEncrypted) {
        if (!mek) throw new Error('Unlock your vault to edit encrypted messages.')
        content = await encryptInboxContent(
          fullText,
          mek,
          `kylrix-inbox:${message.conversationId}`,
        )
      }
      if (content === editingTarget.originalContent) {
        cancelEdit()
        return
      }
      const now = new Date().toISOString()
      const stored = rawMessages.find((row) => row.id === message.id)
      const base = stored ?? message
      await saveLocalInboxMessage({
        ...base,
        content,
        isEncrypted: message.isEncrypted,
        updatedAt: now,
        pendingAction: stored?.pendingAction === 'create' ? 'create' : 'update',
      })
      if (selectedConversation?.lastMessageId === message.id) {
        await saveLocalInboxConversation({
          ...selectedConversation,
          lastMessageText: content,
          updatedAt: now,
        })
      }
      if (replyTarget?.messageId === message.id) {
        setReplyTarget({ ...replyTarget, plainText: body })
      }
      await enqueuePending('inbox_message', message.id, 'upsert')
      cancelEdit()
      nudgeSync()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not edit message')
    } finally {
      setSavingEdit(false)
    }
  }

  const saveEditedThreadMessage = async (reply: InboxThreadMessage) => {
    if (!editingTarget || editingTarget.scope !== 'thread' || savingEdit) return
    const body = editDraft.trim()
    if (!body) {
      setActionError('Reply cannot be empty.')
      return
    }
    if (body === editingTarget.originalBody) {
      cancelEdit()
      return
    }
    setSavingEdit(true)
    setActionError(null)
    try {
      let content = body
      if (reply.isEncrypted) {
        if (!mek) throw new Error('Unlock your vault to edit encrypted replies.')
        content = await encryptInboxContent(
          body,
          mek,
          `kylrix-inbox-thread:${reply.threadId}`,
        )
      }
      if (content === editingTarget.originalContent) {
        cancelEdit()
        return
      }
      const now = new Date().toISOString()
      const stored = rawThreadMessages.find((row) => row.id === reply.id)
      const base = stored ?? reply
      await saveLocalInboxThreadMessage({
        ...base,
        content,
        isEncrypted: reply.isEncrypted,
        updatedAt: now,
        pendingAction: stored?.pendingAction === 'create' ? 'create' : 'update',
      })
      if (
        selectedConversation &&
        selectedConversation.lastMessageSenderId === reply.senderId &&
        selectedConversation.lastMessageText === reply.content
      ) {
        await saveLocalInboxConversation({
          ...selectedConversation,
          lastMessageText: content,
          updatedAt: now,
        })
      }
      await enqueuePending('inbox_thread_message', reply.id, 'upsert')
      cancelEdit()
      nudgeSync()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not edit reply')
    } finally {
      setSavingEdit(false)
    }
  }

  const removeMessage = async (message: InboxMessage) => {
    if (!selectedConversation || message.senderId !== user?.id) return
    if (!window.confirm('Delete this message?')) return
    const stored = rawMessages.find((row) => row.id === message.id)
    await saveLocalInboxMessage({ ...(stored ?? message), pendingDelete: true })
    await enqueuePending('inbox_message', message.id, 'delete')
    if (replyTarget?.messageId === message.id) setReplyTarget(null)
    if (selectedConversation.lastMessageId === message.id) {
      const remaining = rawMessages
        .filter(
          (row) =>
            row.id !== message.id &&
            !row.pendingDelete &&
            row.conversationId === selectedConversation.id,
        )
        .sort((a, b) => {
          if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
          return a.id.localeCompare(b.id)
        })
      const latest = remaining.at(-1)
      await saveLocalInboxConversation({
        ...selectedConversation,
        lastMessageId: latest?.id ?? null,
        lastMessageAt: latest?.createdAt ?? null,
        lastMessageText: latest?.content ?? null,
        lastMessageSenderId: latest?.senderId ?? null,
        interactionCount: Math.max(0, selectedConversation.interactionCount - 1),
      })
    }
    nudgeSync()
  }

  const openMessageMenu = (event: ReactMouseEvent, message: InboxMessage) => {
    event.preventDefault()
    event.stopPropagation()
    const isOwn = message.senderId === user?.id
    const username = (message.senderUsername ?? '').trim().replace(/^@+/, '')
    const existingThread = conversationThreads.find((thread) => thread.targetId === message.id)
    const items: ContextMenuItem[] = [
      {
        label: isOwn ? 'Reply to your message' : 'Reply',
        icon: <Reply size={16} />,
        onClick: () => void beginReply(message),
      },
    ]
    if (!isOwn && username) {
      items.push({
        label: `Reply mentioning @${username}`,
        icon: <AtSign size={16} />,
        onClick: () => void replyWithMention(message),
      })
    }
    items.push(
      existingThread
        ? {
            label: 'Open thread',
            icon: <MessagesSquare size={16} />,
            onClick: () => {
              setActiveThreadId(existingThread.id)
              setShowAgents(false)
            },
          }
        : {
            label: 'Create thread',
            icon: <MessagesSquare size={16} />,
            onClick: () => void createThreadForMessage(message),
          },
    )
    items.push(
      {
        label: 'Copy message',
        icon: <Copy size={16} />,
        onClick: () => void copyMessageText(message),
      },
      {
        label: 'Copy message metadata',
        icon: <Copy size={16} />,
        onClick: () => void copyMessageMetadata(message),
      },
    )
    if (!isOwn && username) {
      items.push({
        label: `Copy @${username}`,
        icon: <AtSign size={16} />,
        onClick: () => void copyText(`@${username}`),
      })
    }
    if (isOwn) {
      items.push(
        {
          label: 'Edit message',
          icon: <Pencil size={16} />,
          onClick: () => void beginEditMessage(message),
        },
        {
          label: 'Delete message',
          icon: <Trash2 size={16} />,
          variant: 'destructive',
          onClick: () => void removeMessage(message),
        },
      )
    }
    openMenu({
      title: isOwn ? 'Your message' : senderNameFor(message),
      items,
    })
  }

  const openConversationMenu = (event: ReactMouseEvent, conversation: InboxConversation) => {
    event.preventDefault()
    event.stopPropagation()
    if (!user) return
    const title = conversationLabel(conversation, user, ownedAgents)
    const partner = directPartner(conversation, user, ownedAgents)
    const isInbox =
      conversation.inboxType === 'workspace' || conversation.inboxType === 'personal'
    const kindLabel = isInbox
      ? conversation.inboxType === 'workspace'
        ? 'Workspace inbox'
        : 'Personal inbox'
      : conversation.inboxType === 'group'
        ? 'Group'
        : partner?.isAgent || conversation.inboxType === 'agent_direct'
          ? 'Agent chat'
          : 'Direct message'
    const items: ContextMenuItem[] = [
      {
        label: isInbox ? 'Open inbox' : 'Open conversation',
        icon: <MessagesSquare size={16} />,
        onClick: () => {
          setSelectedId(conversation.id)
          setActiveThreadId(null)
        },
      },
      {
        label: 'Copy conversation link',
        icon: <Link2 size={16} />,
        onClick: () => void copyText(inboxLinkFor(conversation.id)),
      },
      {
        label: 'Copy display name',
        icon: <Copy size={16} />,
        onClick: () => void copyText(title),
      },
    ]
    if (partner?.username) {
      items.push({
        label: `Copy @${partner.username}`,
        icon: <AtSign size={16} />,
        onClick: () => void copyText(`@${partner.username}`),
      })
    }
    if (!isInbox) {
      items.push({
        label: conversation.inboxType === 'group' ? 'Delete group' : 'Delete conversation',
        icon: <Trash2 size={16} />,
        variant: 'destructive',
        onClick: () => void removeConversation(conversation),
      })
    }
    openMenu({
      title: `${kindLabel} · ${title}`,
      items,
    })
  }

  const openChannelMenu = (event: ReactMouseEvent, channel: InboxChannel) => {
    event.preventDefault()
    event.stopPropagation()
    if (!selectedConversation) return
    const isDefault = channel.slug === 'general' || channel.kind === 'default'
    const items: ContextMenuItem[] = [
      {
        label: `Open #${channel.name}`,
        icon: <Hash size={16} />,
        onClick: () => setChannelId(channel.id),
      },
      {
        label: 'Copy channel link',
        icon: <Link2 size={16} />,
        onClick: () => void copyText(inboxLinkFor(selectedConversation.id, channel.id)),
      },
      {
        label: 'Copy channel name',
        icon: <Copy size={16} />,
        onClick: () => void copyText(`#${channel.name}`),
      },
    ]
    if (!isDefault) {
      items.push(
        {
          label: 'Rename channel',
          icon: <Pencil size={16} />,
          onClick: () => void renameChannel(channel),
        },
        {
          label: 'Delete channel',
          icon: <Trash2 size={16} />,
          variant: 'destructive',
          onClick: () => void removeChannel(channel),
        },
      )
    }
    openMenu({ title: `#${channel.name}`, items })
  }

  const openInboxMenu = (event: ReactMouseEvent) => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('input, textarea, [contenteditable="true"]')) return
    event.preventDefault()
    event.stopPropagation()
    const items: ContextMenuItem[] = [
      {
        label: 'New conversation',
        icon: <Plus size={16} />,
        onClick: () => {
          setShowAgents(false)
          setActiveThreadId(null)
          setNewOpen(true)
        },
      },
      {
        label: 'Manage agents',
        icon: <Bot size={16} />,
        onClick: () => {
          setNewOpen(false)
          setShowAgents(true)
          setActiveThreadId(null)
        },
      },
      {
        label: 'Search conversations',
        icon: <Search size={16} />,
        onClick: () => searchInputRef.current?.focus(),
      },
    ]
    if (expectedInboxId && conversations.some((row) => row.id === expectedInboxId)) {
      items.push({
        label: 'Open active inbox',
        icon: <MessagesSquare size={16} />,
        onClick: () => {
          setSelectedId(expectedInboxId)
          setActiveThreadId(null)
        },
      })
    }
    openMenu({ title: 'Inbox', items })
  }

  const createThreadForMessage = async (message: InboxMessage) => {
    if (!selectedConversation || !actor) return
    const existing = conversationThreads.find((thread) => thread.targetId === message.id)
    if (existing) {
      setActiveThreadId(existing.id)
      setShowAgents(false)
      return
    }
    const plainText = await messagePlainText(message)
    const thread = buildLocalInboxThread({
      conversationId: selectedConversation.id,
      messageId: message.id,
      creatorId: actor.id,
      title: plainText.replace(/\s+/g, ' ').trim().slice(0, 60),
      asAgentId: actor.asAgentId,
    })
    await saveLocalInboxThread(thread)
    const stored = rawMessages.find((row) => row.id === message.id)
    if (stored) {
      await saveLocalInboxMessage({
        ...stored,
        threadCount: Math.max(stored.threadCount, 1),
      })
    }
    await enqueuePending('inbox_thread', thread.id, 'upsert')
    nudgeSync()
    setActiveThreadId(thread.id)
    setShowAgents(false)
  }

  const openThread = async (message: InboxMessage) => {
    await createThreadForMessage(message)
  }

  const maybeEncrypt = async (
    text: string,
    aad: string,
  ): Promise<{ content: string; isEncrypted: boolean }> => {
    if (
      !mek ||
      !selectedConversation ||
      !user ||
      !encryptionEligible(selectedConversation, user.id, ownedAgents)
    ) {
      return { content: text, isEncrypted: false }
    }
    try {
      const content = await encryptInboxContent(text, mek, aad)
      writeCachedInboxDecryption(mek, aad, content, text)
      return { content, isEncrypted: true }
    } catch {
      return { content: text, isEncrypted: false }
    }
  }

  const sendMainMessage = async () => {
    const text = mainDraft.textRef.current.trim()
    if (!text || !selectedConversation || !actor || sending) return
    setSending(true)
    setActionError(null)
    try {
      const aad = `kylrix-inbox:${selectedConversation.id}`
      const reply = replyTarget
      const encrypted = await maybeEncrypt(text, aad)
      const channelForMessage = supportsChannels(selectedConversation)
        ? reply?.channelId ??
          activeChannel?.id ??
          generalChannelForLocalConversation(selectedConversation).id
        : null
      const message = buildLocalInboxMessage({
        conversationId: selectedConversation.id,
        channelId: channelForMessage,
        replyTo: reply?.messageId ?? null,
        senderId: actor.id,
        senderKind: actor.kind,
        senderName: actor.name,
        senderUsername: actor.username,
        senderImage: actor.image,
        content: encrypted.content,
        isEncrypted: encrypted.isEncrypted,
        asAgentId: actor.asAgentId,
      })
      await saveLocalInboxMessage(message)
      await saveLocalInboxConversation({
        ...selectedConversation,
        lastMessageId: message.id,
        lastMessageAt: message.createdAt,
        lastMessageText: encrypted.content,
        lastMessageSenderId: actor.id,
        interactionCount: selectedConversation.interactionCount + 1,
        updatedAt: message.createdAt,
      })
      await enqueuePending('inbox_message', message.id, 'upsert')
      await mainDraft.clear()
      setReplyTarget(null)
      nudgeSync()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not send message')
    } finally {
      setSending(false)
    }
  }

  const sendThreadMessage = async () => {
    const text = threadDraft.textRef.current.trim()
    if (!text || !activeThread || !selectedConversation || !actor || sending) return
    setSending(true)
    setActionError(null)
    try {
      const aad = `kylrix-inbox-thread:${activeThread.id}`
      const encrypted = await maybeEncrypt(text, aad)
      const message = buildLocalInboxThreadMessage({
        threadId: activeThread.id,
        conversationId: selectedConversation.id,
        senderId: actor.id,
        senderKind: actor.kind,
        senderName: actor.name,
        senderUsername: actor.username,
        senderImage: actor.image,
        content: encrypted.content,
        isEncrypted: encrypted.isEncrypted,
        asAgentId: actor.asAgentId,
      })
      await saveLocalInboxThreadMessage(message)
      await saveLocalInboxThread({
        ...activeThread,
        messageCount: (activeThread.messageCount ?? 0) + 1,
        updatedAt: message.createdAt,
      })
      await enqueuePending('inbox_thread_message', message.id, 'upsert')
      await threadDraft.clear()
      nudgeSync()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not send reply')
    } finally {
      setSending(false)
    }
  }

  const addChannel = async () => {
    const raw = channelDraft.trim().replace(/^#+/, '')
    if (!raw || !selectedConversation || !actor) return
    if (!normalizeChannelSlug(raw)) {
      setActionError('That channel name is reserved or invalid.')
      return
    }
    const channel = buildLocalInboxChannel({
      conversationId: selectedConversation.id,
      name: raw,
      createdBy: actor.id,
      position: conversationChannels.length,
      asAgentId: actor.asAgentId,
    })
    await saveLocalInboxChannel(channel)
    await enqueuePending('inbox_channel', channel.id, 'upsert')
    setChannelDraft('')
    setAddingChannel(false)
    setChannelId(channel.id)
    nudgeSync()
  }

  const renameChannel = async (channel: InboxChannel) => {
    if (channel.slug === 'general' || channel.kind === 'default') return
    const next = window.prompt('Rename channel', channel.name)?.trim().replace(/^#+/, '')
    if (!next || next === channel.name) return
    const stored = rawChannels.find((row) => row.id === channel.id)
    await saveLocalInboxChannel({
      ...(stored ?? channel),
      name: next.slice(0, 64),
      pendingAction: 'update',
    })
    await enqueuePending('inbox_channel', channel.id, 'upsert')
    nudgeSync()
  }

  const removeChannel = async (channel: InboxChannel) => {
    if (channel.slug === 'general' || channel.kind === 'default') return
    if (!window.confirm(`Delete #${channel.name}?`)) return
    const stored = rawChannels.find((row) => row.id === channel.id)
    if (!stored) {
      await deleteLocalInboxChannel(channel.id).catch(() => undefined)
      return
    }
    await saveLocalInboxChannel({ ...stored, pendingDelete: true })
    await enqueuePending('inbox_channel', channel.id, 'delete')
    if (channelId === channel.id) {
      setChannelId(conversationChannels.find((entry) => entry.slug === 'general')?.id ?? null)
    }
    nudgeSync()
  }

  const removeConversation = async (conversation: InboxConversation) => {
    if (conversation.inboxType === 'workspace' || conversation.inboxType === 'personal') return
    if (!window.confirm(`Delete ${conversationLabel(conversation, user as SessionUser, ownedAgents)}?`)) return
    await saveLocalInboxConversation({ ...conversation, pendingDelete: true })
    await enqueuePending('inbox', conversation.id, 'delete')
    setSelectedId(null)
    nudgeSync()
  }

  const startDmWithAgent = async (agent: AgentIdentity) => {
    if (!user) return
    const existing = await findLocalDirectConversation([user.id, agent.id])
    if (existing) {
      setSelectedId(existing.id)
      setShowAgents(false)
      return
    }
    const conversation = buildLocalInboxConversation({
      creatorId: user.id,
      type: 'direct',
      inboxType: 'direct',
      name: agent.name,
      participants: [userParticipant(user), agentParticipant(agent)],
    })
    await saveLocalInboxConversation(conversation)
    await enqueuePending('inbox', conversation.id, 'upsert')
    nudgeSync()
    setSelectedId(conversation.id)
    setShowAgents(false)
  }

  const filteredConversations = useMemo(() => {
    const needle = filterQuery.trim().toLowerCase().replace(/^[@#]+/, '')
    if (!needle) return visibleConversations
    if (!user) return visibleConversations
    return visibleConversations.filter((conversation) => {
      const lastText = conversation.lastMessageText
      const searchablePreview = lastText?.startsWith(MESSAGE_LOCK_PREFIX)
        ? mek
          ? readCachedInboxDecryption(mek, `kylrix-inbox:${conversation.id}`, lastText) ?? ''
          : ''
        : lastText
      const fields = [
        conversationLabel(conversation, user, ownedAgents),
        previewText(searchablePreview),
        conversation.name ?? '',
        conversation.id,
        ...conversation.participants.flatMap((participant) => [
          participant.name,
          participant.username ?? '',
          participant.username ? `@${participant.username}` : '',
          participant.id,
        ]),
      ]
      return fields.some((field) => field.toLowerCase().includes(needle))
    })
  }, [visibleConversations, filterQuery, user, ownedAgents, mek])

  const inboxRows = useMemo(
    () => filteredConversations.filter((row) => row.inboxType === 'workspace' || row.inboxType === 'personal'),
    [filteredConversations],
  )
  const directRows = useMemo(
    () => filteredConversations.filter((row) => row.inboxType === 'direct' || row.inboxType === 'agent_direct'),
    [filteredConversations],
  )
  const groupRows = useMemo(
    () => filteredConversations.filter((row) => row.inboxType === 'group'),
    [filteredConversations],
  )

  if (!user) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ob-canvas)] text-white">
          <MessagesSquare size={22} />
        </span>
        <div>
          <h1 className="text-lg font-semibold text-[var(--ob-text-strong)]">Your Inbox</h1>
          <p className="mt-1 max-w-sm text-sm text-white">
            Sign in to chat with people, agents, workspace channels, and group inboxes in realtime.
          </p>
        </div>
        <SignInButton />
      </div>
    )
  }

  const viewer = user
  const selectedTitle = selectedConversation
    ? conversationLabel(selectedConversation, viewer, ownedAgents)
    : ''
  const selectedPartner = selectedConversation
    ? directPartner(selectedConversation, viewer, ownedAgents)
    : null
  const selectedIsDirect =
    selectedConversation?.inboxType === 'direct' || selectedConversation?.inboxType === 'agent_direct'
  const selectedHasChannels = selectedConversation ? supportsChannels(selectedConversation) : false
  const activeConversationId = selectedConversation?.id ?? null
  const selectedConversationUnread = selectedConversation
    ? Boolean(selectedConversation.unread) && !readLocally.has(inboxReadKey(selectedConversation))
    : false
  const activeThreadTarget = activeThread
    ? rawMessages.find((message) => message.id === activeThread.targetId) ?? null
    : null
  const activeThreadTargetMention = activeThreadTarget
    ? activeThreadTarget.isEncrypted
      ? null
      : inboxMessageMentionState(activeThreadTarget.content, viewer, activeThreadTarget.senderId)
    : null
  const canDeleteSelected =
    Boolean(selectedConversation) &&
    selectedConversation?.inboxType !== 'workspace' &&
    selectedConversation?.inboxType !== 'personal'
  const threadMessageCountByTarget = useMemo(() => {
    const targets = new Map<string, string>()
    const map = new Map<string, number>()
    for (const thread of conversationThreads) {
      if (thread.pendingDelete) continue
      targets.set(thread.id, thread.targetId)
      if (!map.has(thread.targetId)) map.set(thread.targetId, 0)
    }
    for (const message of rawThreadMessages) {
      if (message.pendingDelete) continue
      const targetId = targets.get(message.threadId)
      if (targetId) map.set(targetId, (map.get(targetId) ?? 0) + 1)
    }
    return map
  }, [conversationThreads, rawThreadMessages])

  const renderConversationRow = (conversation: InboxConversation) => {
    const title = conversationLabel(conversation, viewer, ownedAgents)
    const partner = directPartner(conversation, viewer, ownedAgents)
    const unread = Boolean(conversation.unread) && !readLocally.has(inboxReadKey(conversation))
    const isSelected = conversation.id === activeConversationId
    const hasAgent =
      conversation.inboxType === 'agent_direct' ||
      conversation.participants.some((participant) => participant.isAgent)
    const lastMessage = conversation.lastMessageId
      ? rawMessages.find(
          (message) =>
            message.id === conversation.lastMessageId &&
            message.conversationId === conversation.id,
        ) ?? null
      : null
    let conversationChannelLabel: string | null = null
    if (supportsChannels(conversation) && lastMessage) {
      const general = generalChannelForLocalConversation(conversation)
      const channel = lastMessage.channelId
        ? rawChannels.find(
            (entry) =>
              entry.id === lastMessage.channelId &&
              entry.conversationId === conversation.id &&
              !entry.pendingDelete,
          ) ?? (lastMessage.channelId === general.id ? general : null)
        : rawChannels.find(
            (entry) =>
              entry.slug === 'general' &&
              entry.conversationId === conversation.id &&
              !entry.pendingDelete,
          ) ?? general
      conversationChannelLabel = channel ? `#${channel.name}` : null
    }
    return (
      <button
        key={conversation.id}
        type="button"
        onPointerDown={() => prefetchConversationDetails(conversation)}
        onClick={() => setSelectedId(conversation.id)}
        onContextMenu={(event) => openConversationMenu(event, conversation)}
        className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
          isSelected
            ? 'border-[var(--ob-primary)] bg-[var(--ob-surface)]'
            : 'border-[var(--ob-border)] bg-[var(--ob-surface)] hover:border-[var(--ob-border-strong)]'
        }`}
      >
        {conversation.inboxType === 'direct' || conversation.inboxType === 'agent_direct' ? (
          <IdentityAvatar
            src={partner?.image}
            userId={partner?.id ?? conversation.id}
            displayName={partner?.name ?? title}
            username={partner?.username}
            size={34}
            borderRadius={10}
          />
        ) : (
          <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--ob-border)] bg-black text-white">
            {conversation.inboxType === 'workspace' ? (
              <FolderKanban size={15} />
            ) : conversation.inboxType === 'group' ? (
              <Users size={15} />
            ) : (
              <Hash size={15} />
            )}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--ob-text-strong)]">
              {title}
            </span>
            {conversation.pinned && <Pin size={11} className="shrink-0 text-white" />}
            {conversation.muted && <BellOff size={11} className="shrink-0 text-white" />}
            <span className="shrink-0 font-mono text-[9px] text-white">
              {formatInboxTime(conversation.lastMessageAt ?? conversation.updatedAt)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            {hasAgent && <Bot size={11} className="shrink-0 text-[var(--ob-tone-purple,#a855f7)]" />}
            {conversation.lastMessageText?.startsWith(MESSAGE_LOCK_PREFIX) && (
              <Lock size={10} className="shrink-0 text-white" />
            )}
            {conversationChannelLabel && (
              <span className="shrink-0 rounded border border-[var(--ob-border)] bg-white/[0.04] px-1 font-mono text-[9px] font-medium text-white">
                {conversationChannelLabel}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-[11px] text-white">
              <InboxConversationPreview
                conversation={conversation}
                mek={mek}
                unlocking={vaultResolving}
              />
            </span>
            {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ob-primary)]" />}
          </div>
        </div>
      </button>
    )
  }

  const renderSection = (label: string, rows: InboxConversation[]) => {
    if (rows.length === 0) return null
    return (
      <div className="mb-3">
        <div className="mb-1 flex items-center justify-between px-2">
          <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-white">
            {label}
          </span>
          <span className="font-mono text-[9px] text-white">{rows.length}</span>
        </div>
        <div className="space-y-0.5">{rows.map(renderConversationRow)}</div>
      </div>
    )
  }

  const goBackFromInbox = () => {
    if (selectedConversation) {
      setSelectedId(null)
      return
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.history.back()
      return
    }
    void navigate({ to: '/app' })
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--ob-canvas)]">
      <div className="flex shrink-0 items-center border-b border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
        <InboxSectionTabs active="inbox" />
      </div>
      <div
        className="relative flex min-h-0 flex-1 w-full flex-col overflow-hidden bg-[var(--ob-canvas)] md:flex-row"
        onContextMenu={openInboxMenu}
      >
      <aside
        className={`min-h-0 w-full flex-1 flex-col overflow-hidden border-[var(--ob-border)] bg-[var(--ob-canvas)] md:flex md:flex-none md:w-[304px] md:overflow-visible md:border-r ${
          activeConversationId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ob-border)] px-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goBackFromInbox}
              aria-label="Back"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-white transition-colors hover:border-[var(--ob-border-strong)] md:hidden"
            >
              <ChevronLeft size={16} />
            </button>
            <MessagesSquare size={16} className="text-white" />
            <span className="text-sm font-semibold text-[var(--ob-text-strong)]">Inbox</span>
            <span className="rounded-full border border-[var(--ob-border)] px-1.5 py-0.5 font-mono text-[9px] text-white">
              {visibleConversations.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setNewOpen(false)
                setShowAgents(true)
                setActiveThreadId(null)
              }}
              aria-label="Manage agents"
              title="Agents"
              className={`flex h-8 w-8 items-center justify-center rounded-lg border text-white transition-colors ${
                showAgents
                  ? 'border-[var(--ob-primary)] bg-black'
                  : 'border-[var(--ob-border)] hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <Bot size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAgents(false)
                setActiveThreadId(null)
                setNewOpen(true)
              }}
              aria-label="New conversation"
              title="New conversation"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ob-primary)] text-[var(--ob-on-primary)]"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        <div className="shrink-0 p-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white" />
            <input
              ref={searchInputRef}
              value={filterQuery}
              onChange={(event) => setFilterQuery(event.target.value)}
              placeholder="Find conversation"
              className="h-8 w-full rounded-lg border border-[var(--ob-border)] bg-black pl-8 pr-2 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
            />
          </div>
          <p className="mt-2 px-1 font-mono text-[9px] uppercase tracking-[0.12em] text-white">
            {active && !active.isPersonal ? active.name : defaultWorkspaceName}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {visibleConversations.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-[var(--ob-border)] p-4 text-center">
              <p className="text-xs font-semibold text-white">
                {scopedConversations.length === 0 ? 'Preparing your inbox…' : 'No conversations yet'}
              </p>
              <p className="mt-1 text-[11px] text-white">
                {scopedConversations.length === 0
                  ? 'Your workspace and personal inboxes are minted automatically. You can also start a DM or group right away.'
                  : 'Start a DM, group, or send a message in a workspace inbox.'}
              </p>
            </div>
          ) : filteredConversations.length === 0 ? (
            <p className="mt-4 text-center text-xs text-white">No conversations match that search.</p>
          ) : (
            <>
              {renderSection('Inboxes', inboxRows)}
              {renderSection('Direct messages', directRows)}
              {renderSection('Groups', groupRows)}
            </>
          )}
        </div>
      </aside>

      <section
        className={`relative min-h-0 min-w-0 flex-1 flex-col bg-[var(--ob-canvas)] ${
          activeConversationId ? 'flex' : 'hidden md:flex'
        }`}
        style={{ containerType: 'inline-size' }}
      >
        {!selectedConversation ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white">
              <MessagesSquare size={22} />
            </span>
            <div>
              <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
                Pick a conversation
              </p>
              <p className="mt-1 max-w-xs text-xs text-white">
                Talk to people 1:1, chat with agents, or open a workspace or group inbox with
                channels and threads.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            {selectedHasChannels && (
              <div className="hidden w-[168px] shrink-0 flex-col border-r border-[var(--ob-border)] bg-[var(--ob-canvas)] md:flex">
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ob-border)] px-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                    Channels
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddingChannel((value) => !value)}
                    aria-label="Create channel"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ob-border)] text-white hover:border-[var(--ob-border-strong)]"
                  >
                    <Plus size={13} />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  {addingChannel && (
                    <input
                      value={channelDraft}
                      onChange={(event) => setChannelDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void addChannel()
                        if (event.key === 'Escape') setAddingChannel(false)
                      }}
                      placeholder="new-channel"
                      autoFocus
                      className="mb-2 h-8 w-full rounded-lg border border-[var(--ob-border)] bg-black px-2 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
                    />
                  )}
                  <div className="space-y-0.5">
                    {conversationChannels.map((channel) => {
                      const isActive = channel.id === activeChannel?.id
                      return (
                        <div
                          key={channel.id}
                          onContextMenu={(event) => openChannelMenu(event, channel)}
                          className={`group flex items-center gap-1 rounded-lg border px-2 py-1.5 ${
                            isActive
                              ? 'border-[var(--ob-primary)] bg-[var(--ob-surface-alt)]'
                              : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface-alt)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setChannelId(channel.id)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <Hash size={12} className="shrink-0 text-white" />
                            <span className="truncate text-xs font-medium text-white">
                              {channel.name}
                            </span>
                          </button>
                          {channel.slug !== 'general' && channel.kind !== 'default' && (
                            <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                              <button
                                type="button"
                                onClick={() => void renameChannel(channel)}
                                aria-label={`Rename ${channel.name}`}
                                className="flex h-5 w-5 items-center justify-center rounded text-white hover:bg-white/10"
                              >
                                <Pencil size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void removeChannel(channel)}
                                aria-label={`Delete ${channel.name}`}
                                className="flex h-5 w-5 items-center justify-center rounded text-white hover:bg-white/10"
                              >
                                <Trash2 size={10} />
                              </button>
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <header
                onContextMenu={(event) => {
                  openConversationMenu(event, selectedConversation)
                }}
                className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5"
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Back to conversations"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-white md:hidden"
                >
                  <ChevronLeft size={16} />
                </button>
                {selectedIsDirect && selectedPartner ? (
                  <IdentityAvatar
                    src={selectedPartner.image}
                    userId={selectedPartner.id}
                    displayName={selectedPartner.name}
                    username={selectedPartner.username}
                    size={28}
                    borderRadius={8}
                  />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-black text-white">
                    {selectedConversation.inboxType === 'workspace' ? (
                      <FolderKanban size={13} />
                    ) : selectedConversation.inboxType === 'group' ? (
                      <Users size={13} />
                    ) : (
                      <Hash size={13} />
                    )}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h1 className="truncate text-[13px] font-semibold text-[var(--ob-text-strong)]">
                      {selectedHasChannels && activeChannel
                        ? `#${activeChannel.name}`
                        : selectedTitle}
                    </h1>
                    {selectedPartner?.isAgent && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--ob-tone-purple,#a855f7)]/40 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                        <Bot size={9} /> agent
                      </span>
                    )}
                  </div>
                  <p className="truncate font-mono text-[9px] uppercase tracking-[0.12em] text-white">
                    {inboxTypeLabel(selectedConversation.inboxType)}
                    {selectedHasChannels
                      ? ` · ${selectedTitle}`
                      : ''}
                    {selectedConversation.participantCount > 1
                      ? ` · ${selectedConversation.participantCount} participants`
                      : ''}
                  </p>
                </div>
                {selectedHasChannels && (
                  <button
                    type="button"
                    onClick={() => setChannelPickerOpen(true)}
                    aria-label="Switch channel"
                    title="Switch channel"
                    className="flex h-8 max-w-[140px] shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-black px-2 text-xs font-medium text-white hover:border-[var(--ob-border-strong)] md:hidden"
                  >
                    <Hash size={12} className="shrink-0" />
                    <span className="truncate">{activeChannel?.name ?? 'Channels'}</span>
                    <ChevronDown size={12} className="shrink-0" />
                  </button>
                )}
                {selectedConversationUnread && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ob-primary)]" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNewOpen(false)
                    setShowAgents(true)
                    setActiveThreadId(null)
                  }}
                  aria-label="Agents"
                  title="Agents"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] text-white hover:border-[var(--ob-border-strong)]"
                >
                  <Bot size={14} />
                </button>
                {canDeleteSelected && (
                  <button
                    type="button"
                    onClick={() => void removeConversation(selectedConversation)}
                    aria-label="Delete conversation"
                    title="Delete conversation"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] text-white hover:border-red-400/50"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </header>

              <div
                className="inbox-mosaic relative min-h-0 flex-1 overflow-y-auto"
                style={{
                  backgroundImage: INBOX_BACKDROP_PATTERN,
                  backgroundRepeat: 'repeat',
                  backgroundSize: INBOX_BACKDROP_SIZE,
                }}
                onContextMenu={(event) => {
                  openConversationMenu(event, selectedConversation)
                }}
              >
                {activeMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-black text-white">
                      {selectedHasChannels ? <Hash size={18} /> : <MessagesSquare size={18} />}
                    </span>
                    <p className="text-sm font-semibold text-[var(--ob-text-strong)]">
                      {selectedHasChannels ? `#${activeChannel?.name ?? 'general'}` : selectedTitle}
                    </p>
                    <p className="max-w-sm text-xs text-white">
                      This is the start of the conversation. Send a message as yourself or one of
                      your agents to get rolling.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0.5 py-2">
                    {activeMessages.map((message) => {
                      const existingThread = conversationThreads.find(
                        (thread) => thread.targetId === message.id,
                      )
                      const threadCount = Math.max(
                        message.threadCount,
                        threadMessageCountByTarget.get(message.id) ?? 0,
                      )
                      const isOwn = message.senderId === user.id
                      const senderName =
                        message.senderName ||
                        (isOwn ? 'You' : message.senderKind === 'agent' ? 'Agent' : 'Kylrix user')
                      const mentionState = message.isEncrypted
                        ? null
                        : inboxMessageMentionState(message.content, viewer, message.senderId)
                      const mentionBorderClass =
                        mentionState === 'explicit'
                          ? isOwn
                            ? 'border-l-transparent border-r-[var(--ob-primary)]'
                            : 'border-l-[var(--ob-primary)] border-r-transparent'
                          : mentionState === 'self'
                            ? isOwn
                              ? 'border-l-transparent border-r-white/35'
                              : 'border-l-white/35 border-r-transparent'
                            : mentionState === 'everyone'
                              ? isOwn
                                ? 'border-l-transparent border-r-white/25'
                                : 'border-l-white/25 border-r-transparent'
                              : 'border-l-transparent border-r-transparent'
                      const mentionSurfaceClass =
                        mentionState === 'explicit'
                          ? 'bg-[var(--ob-primary)]/10'
                          : mentionState === 'self'
                            ? 'bg-white/[0.07]'
                            : mentionState === 'everyone'
                              ? 'bg-white/[0.035]'
                              : ''
                      const messageChannelLabel = channelLabelForId(message.channelId)
                      const legacyReply = message.isEncrypted
                        ? null
                        : parseLegacyReplyText(message.content)
                      const replyTargetMessage = message.replyTo
                        ? conversationMessagesById.get(message.replyTo) ?? null
                        : null
                      const replyTargetLegacy =
                        replyTargetMessage && !replyTargetMessage.isEncrypted
                          ? parseLegacyReplyText(replyTargetMessage.content)
                          : null
                      const replyPreview: ReplyPreviewData | null = replyTargetMessage
                        ? {
                            messageId: replyTargetMessage.id,
                            label: senderNameFor(replyTargetMessage),
                            snippet: replyTargetMessage.isEncrypted
                              ? ''
                              : (replyTargetLegacy?.body ?? replyTargetMessage.content)
                                  .replace(/\s+/g, ' ')
                                  .trim()
                                  .slice(0, 220),
                            channelLabel: channelLabelForId(replyTargetMessage.channelId),
                            targetContent: replyTargetMessage.content,
                            targetEncrypted: replyTargetMessage.isEncrypted,
                            aad: `kylrix-inbox:${replyTargetMessage.conversationId}`,
                          }
                        : message.replyTo
                          ? {
                              label: 'a message',
                              snippet: 'Original message is no longer available',
                              channelLabel: null,
                            }
                          : legacyReply
                            ? {
                                label: legacyReply.label,
                                snippet: legacyReply.snippet,
                                channelLabel: null,
                              }
                            : null
                      const bodyContent = legacyReply ? legacyReply.body : message.content
                      return (
                        <div
                          key={message.id}
                          ref={(node) => {
                            if (node) messageNodeRefs.current.set(message.id, node)
                            else messageNodeRefs.current.delete(message.id)
                          }}
                          onContextMenu={(event) => openMessageMenu(event, message)}
                          className={`group flex items-start gap-2 border-l-2 border-r-2 px-3 py-1.5 transition-colors hover:bg-white/[0.025] ${
                            isOwn ? 'flex-row-reverse' : 'flex-row'
                          } ${mentionBorderClass} ${mentionSurfaceClass}`}
                        >
                          <IdentityAvatar
                            src={message.senderImage}
                            userId={message.senderId}
                            displayName={senderName}
                            username={message.senderUsername}
                            size={28}
                            borderRadius={8}
                          />
                          <div
                            className={`flex min-w-0 max-w-[82%] flex-col sm:max-w-[70%] ${
                              isOwn ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div
                              className={`flex max-w-full flex-wrap items-center gap-1.5 ${
                                isOwn ? 'justify-end' : ''
                              }`}
                            >
                              <span className="text-xs font-semibold text-[var(--ob-text-strong)]">
                                {senderName}
                              </span>
                              {messageChannelLabel && (
                                <span
                                  title={`Channel ${messageChannelLabel}`}
                                  className="inline-flex items-center rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-medium text-white"
                                >
                                  {messageChannelLabel}
                                </span>
                              )}
                              {message.senderKind === 'agent' && (
                                <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--ob-tone-purple,#a855f7)]/40 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                                  <Bot size={9} /> agent
                                </span>
                              )}
                              {message.localOnly && (
                                <span className="font-mono text-[9px] text-white">sending…</span>
                              )}
                              <span className="font-mono text-[9px] text-white">
                                {formatInboxTime(message.createdAt)}
                              </span>
                              {message.updatedAt && message.updatedAt !== message.createdAt && (
                                <span className="font-mono text-[9px] text-white">edited</span>
                              )}
                              {mentionState === 'explicit' && (
                                <span className="rounded-full bg-[var(--ob-primary)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-[var(--ob-on-primary)]">
                                  mentioned you
                                </span>
                              )}
                              {mentionState === 'self' && (
                                <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-white">
                                  tagged yourself
                                </span>
                              )}
                              {message.isEncrypted && (
                                <Lock size={10} aria-label="Encrypted message" className="text-white" />
                              )}
                            </div>
                            <div
                              className={`mt-1 max-w-full rounded-2xl border px-3 py-2 text-left ${
                                isOwn
                                  ? 'border-[var(--ob-primary)]/80 bg-[var(--ob-surface)]'
                                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                              }`}
                            >
                              {replyPreview && (
                                <ReplyPreview
                                  label={replyPreview.label}
                                  snippet={replyPreview.snippet}
                                  channelLabel={replyPreview.channelLabel}
                                  targetContent={replyPreview.targetContent}
                                  targetEncrypted={replyPreview.targetEncrypted}
                                  aad={replyPreview.aad}
                                  mek={mek}
                                  unlocking={vaultResolving}
                                  onClick={
                                    replyPreview.messageId
                                      ? () => jumpToMessage(replyPreview.messageId!)
                                      : undefined
                                  }
                                />
                              )}
                              {editingTarget?.scope === 'message' &&
                              editingTarget.id === message.id ? (
                                <div className="space-y-1.5">
                                  <textarea
                                    value={editDraft}
                                    onChange={(event) => setEditDraft(event.target.value)}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Escape') {
                                        event.preventDefault()
                                        cancelEdit()
                                      }
                                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                                        event.preventDefault()
                                        void saveEditedMessage(message)
                                      }
                                    }}
                                    rows={2}
                                    autoFocus
                                    className="min-h-[52px] w-full resize-none rounded-lg border border-[var(--ob-border)] bg-black/50 px-2.5 py-1.5 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
                                  />
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={cancelEdit}
                                      className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-medium text-white hover:border-[var(--ob-border-strong)]"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={savingEdit || !editDraft.trim()}
                                      onClick={() => void saveEditedMessage(message)}
                                      className="rounded-md bg-[var(--ob-primary)] px-2 py-1 text-[10px] font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
                                    >
                                      {savingEdit ? 'Saving…' : 'Save'}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <MessageBody
                                  content={bodyContent}
                                  isEncrypted={message.isEncrypted}
                                  aad={`kylrix-inbox:${message.conversationId}`}
                                  mek={mek}
                                  unlocking={vaultResolving}
                                  viewer={viewer}
                                  senderId={message.senderId}
                                  channels={conversationChannels}
                                  threads={conversationThreads}
                                  onOpenChannel={(nextChannelId) => setChannelId(nextChannelId)}
                                  onOpenThread={(nextThreadId) => {
                                    setActiveThreadId(nextThreadId)
                                    setShowAgents(false)
                                  }}
                                />
                              )}
                            </div>
                            <div
                              className={`mt-1 flex flex-wrap items-center gap-1 ${
                                isOwn ? 'justify-end' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => void beginReply(message)}
                                title="Reply to this message"
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 text-[10px] font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
                              >
                                <Reply size={10} />
                                Reply
                              </button>
                              {(existingThread || threadCount > 0) && (
                                <button
                                  type="button"
                                  onClick={() => void openThread(message)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 text-[10px] font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
                                >
                                  <MessagesSquare size={10} />
                                  {threadCount > 0
                                    ? `${threadCount} ${threadCount === 1 ? 'reply' : 'replies'}`
                                    : 'Thread'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              <div className="shrink-0 border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
                {replyTarget && (
                  <div className="mb-2 flex items-start gap-2 rounded-lg border border-[var(--ob-border)] border-l-2 border-l-[var(--ob-primary)] bg-[var(--ob-surface)] px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => jumpToMessage(replyTarget.messageId)}
                      title="Jump to replied message"
                      className="flex min-w-0 flex-1 items-start gap-2 text-left"
                    >
                      <Reply size={12} className="mt-0.5 shrink-0 text-white" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-semibold text-white">
                          Replying to {replyTarget.senderName}
                          {replyTarget.channelLabel ? (
                            <span className="ml-1 font-mono text-[9px] font-normal text-white">
                              in {replyTarget.channelLabel}
                            </span>
                          ) : null}
                        </p>
                        <div className="line-clamp-2 text-[11px] leading-snug text-white">
                          <MessageBody
                            content={replyTarget.plainText}
                            isEncrypted={false}
                            aad=""
                            mek={null}
                            viewer={viewer}
                          />
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      aria-label="Cancel reply"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--ob-border)] text-white hover:border-[var(--ob-border-strong)]"
                    >
                      <X size={11} />
                    </button>
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <InboxComposer
                    value={mainDraft.text}
                    syncVersion={mainDraft.syncVersion}
                    onChange={mainDraft.handleInput}
                    onSubmit={() => void sendMainMessage()}
                    placeholder={
                      replyTarget
                        ? `Reply to ${replyTarget.senderName}...`
                        : `Message ${selectedHasChannels && activeChannel ? `#${activeChannel.name}` : selectedTitle}`
                    }
                    participants={selectedConversation.participants}
                    agents={mentionAgents}
                    channels={conversationChannels}
                    threads={conversationThreads}
                    textareaRef={composerRef}
                    disabled={sending}
                    identity={
                      actor
                        ? {
                            name: actor.name,
                            username: actor.username,
                            image: actor.image,
                            userId: actor.id,
                            isAgent: actor.kind === 'agent',
                          }
                        : null
                    }
                    onIdentityClick={() => setIdentityPickerOpen(true)}
                    trailing={
                      mek && encryptionEligible(selectedConversation, user.id, ownedAgents) ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-1.5 py-0.5 font-mono text-[9px] text-white">
                          <Lock size={9} /> encrypted
                        </span>
                      ) : undefined
                    }
                  />
                  <button
                    type="button"
                    disabled={sending || !mainDraft.hasText}
                    onClick={() => void sendMainMessage()}
                    aria-label="Send message"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)] disabled:opacity-40"
                  >
                    <Send size={15} />
                  </button>
                </div>
                {actionError && <p className="mt-1.5 text-[11px] text-white">{actionError}</p>}
              </div>
            </div>

            {activeThread ? (
              <div className="absolute inset-0 z-20 flex md:static md:z-auto md:shrink-0">
                <div className="flex h-full min-h-0 w-full flex-col border-l border-[var(--ob-border)] bg-[var(--ob-canvas)] md:w-[340px]">
                  <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ob-border)] px-3">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ob-text-strong)]">
                      <Reply size={14} /> Thread
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveThreadId(null)}
                      aria-label="Close thread"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-white hover:border-[var(--ob-border-strong)]"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {activeThreadTarget && (
                      <div
                        className={`border-b border-l-2 border-[var(--ob-border)] p-3 ${
                          activeThreadTargetMention === 'explicit'
                            ? 'border-l-[var(--ob-primary)] bg-[var(--ob-primary)]/10'
                            : activeThreadTargetMention === 'self'
                              ? 'border-l-white/35 bg-white/[0.07]'
                              : activeThreadTargetMention === 'everyone'
                                ? 'border-l-white/25 bg-white/[0.035]'
                                : 'border-l-transparent bg-[var(--ob-surface)]'
                        }`}
                      >
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[var(--ob-text-strong)]">
                          {activeThreadTarget.senderName ||
                            (activeThreadTarget.senderId === user.id
                              ? 'You'
                              : activeThreadTarget.senderKind === 'agent'
                                ? 'Agent'
                                : 'Message')}
                          {channelLabelForId(activeThreadTarget.channelId) && (
                            <span className="rounded border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1 py-0.5 font-mono text-[9px] font-medium text-white">
                              {channelLabelForId(activeThreadTarget.channelId)}
                            </span>
                          )}
                          {activeThreadTargetMention === 'explicit' && (
                            <span className="rounded-full bg-[var(--ob-primary)] px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ob-on-primary)]">
                              mentioned you
                            </span>
                          )}
                          {activeThreadTargetMention === 'self' && (
                            <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-white">
                              tagged yourself
                            </span>
                          )}
                        </p>
                        <div className="mt-1 rounded-xl border border-[var(--ob-border)] bg-black/30 px-2.5 py-2">
                          <MessageBody
                            content={activeThreadTarget.content}
                            isEncrypted={activeThreadTarget.isEncrypted}
                            aad={`kylrix-inbox:${activeThreadTarget.conversationId}`}
                            mek={mek}
                            unlocking={vaultResolving}
                            viewer={viewer}
                            senderId={activeThreadTarget.senderId}
                            channels={conversationChannels}
                            threads={conversationThreads}
                            onOpenChannel={(nextChannelId) => setChannelId(nextChannelId)}
                            onOpenThread={(nextThreadId) => {
                              setActiveThreadId(nextThreadId)
                              setShowAgents(false)
                            }}
                          />
                        </div>
                      </div>
                    )}
                    <div className="space-y-0.5 py-2">
                      {activeThreadMessages.length === 0 ? (
                        <p className="p-4 text-center text-xs text-white">
                          No replies yet. Start the thread.
                        </p>
                      ) : (
                        activeThreadMessages.map((reply) => {
                          const isOwn = reply.senderId === user.id
                          const senderName =
                            reply.senderName ||
                            (isOwn
                              ? 'You'
                              : reply.senderKind === 'agent'
                                ? 'Agent'
                                : 'Kylrix user')
                          const mentionState = reply.isEncrypted
                            ? null
                            : inboxMessageMentionState(reply.content, viewer, reply.senderId)
                          const mentionBorderClass =
                            mentionState === 'explicit'
                              ? isOwn
                                ? 'border-l-transparent border-r-[var(--ob-primary)]'
                                : 'border-l-[var(--ob-primary)] border-r-transparent'
                              : mentionState === 'self'
                                ? isOwn
                                  ? 'border-l-transparent border-r-white/35'
                                  : 'border-l-white/35 border-r-transparent'
                                : mentionState === 'everyone'
                                  ? isOwn
                                    ? 'border-l-transparent border-r-white/25'
                                    : 'border-l-white/25 border-r-transparent'
                                  : 'border-l-transparent border-r-transparent'
                          const mentionSurfaceClass =
                            mentionState === 'explicit'
                              ? 'bg-[var(--ob-primary)]/10'
                              : mentionState === 'self'
                                ? 'bg-white/[0.07]'
                                : mentionState === 'everyone'
                                  ? 'bg-white/[0.035]'
                                  : ''
                          return (
                            <div
                              key={reply.id}
                              onContextMenu={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                const username = (reply.senderUsername ?? '')
                                  .trim()
                                  .replace(/^@+/, '')
                                const items: ContextMenuItem[] = [
                                  {
                                    label: 'Copy reply',
                                    icon: <Copy size={16} />,
                                    onClick: () =>
                                      void copyText(
                                        reply.isEncrypted ? 'Encrypted reply' : reply.content,
                                      ),
                                  },
                                ]
                                if (isOwn) {
                                  items.push({
                                    label: 'Edit reply',
                                    icon: <Pencil size={16} />,
                                    onClick: () => void beginEditThreadMessage(reply),
                                  })
                                }
                                if (!isOwn && username) {
                                  items.push({
                                    label: `Copy @${username}`,
                                    icon: <AtSign size={16} />,
                                    onClick: () => void copyText(`@${username}`),
                                  })
                                }
                                openMenu({
                                  title: isOwn ? 'Your reply' : senderName,
                                  items,
                                })
                              }}
                              className={`group flex items-start gap-2 border-l-2 border-r-2 px-3 py-1.5 transition-colors hover:bg-white/[0.025] ${
                                isOwn ? 'flex-row-reverse' : 'flex-row'
                              } ${mentionBorderClass} ${mentionSurfaceClass}`}
                            >
                              <IdentityAvatar
                                src={reply.senderImage}
                                userId={reply.senderId}
                                displayName={senderName}
                                username={reply.senderUsername}
                                size={26}
                                borderRadius={8}
                              />
                              <div
                                className={`flex min-w-0 max-w-[82%] flex-col sm:max-w-[70%] ${
                                  isOwn ? 'items-end' : 'items-start'
                                }`}
                              >
                                <div
                                  className={`flex max-w-full flex-wrap items-center gap-1.5 ${
                                    isOwn ? 'justify-end' : ''
                                  }`}
                                >
                                  <span className="text-xs font-semibold text-[var(--ob-text-strong)]">
                                    {senderName}
                                  </span>
                                  {reply.senderKind === 'agent' && <Bot size={10} />}
                                  {reply.isEncrypted && <Lock size={9} />}
                                  <span className="font-mono text-[9px] text-white">
                                    {formatInboxTime(reply.createdAt)}
                                  </span>
                                  {reply.updatedAt && reply.updatedAt !== reply.createdAt && (
                                    <span className="font-mono text-[9px] text-white">edited</span>
                                  )}
                                  {mentionState === 'explicit' && (
                                    <span className="rounded-full bg-[var(--ob-primary)] px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ob-on-primary)]">
                                      mentioned you
                                    </span>
                                  )}
                                  {mentionState === 'self' && (
                                    <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-white">
                                      tagged yourself
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`mt-1 max-w-full rounded-2xl border px-3 py-2 text-left ${
                                    isOwn
                                      ? 'border-[var(--ob-primary)]/80 bg-[var(--ob-surface)]'
                                      : 'border-[var(--ob-border)] bg-[var(--ob-surface)]'
                                  }`}
                                >
                                  {editingTarget?.scope === 'thread' &&
                                  editingTarget.id === reply.id ? (
                                    <div className="space-y-1.5">
                                      <textarea
                                        value={editDraft}
                                        onChange={(event) => setEditDraft(event.target.value)}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Escape') {
                                            event.preventDefault()
                                            cancelEdit()
                                          }
                                          if (
                                            event.key === 'Enter' &&
                                            (event.metaKey || event.ctrlKey)
                                          ) {
                                            event.preventDefault()
                                            void saveEditedThreadMessage(reply)
                                          }
                                        }}
                                        rows={2}
                                        autoFocus
                                        className="min-h-[48px] w-full resize-none rounded-lg border border-[var(--ob-border)] bg-black/50 px-2.5 py-1.5 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
                                      />
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={cancelEdit}
                                          className="rounded-md border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-medium text-white hover:border-[var(--ob-border-strong)]"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          disabled={savingEdit || !editDraft.trim()}
                                          onClick={() => void saveEditedThreadMessage(reply)}
                                          className="rounded-md bg-[var(--ob-primary)] px-2 py-1 text-[10px] font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
                                        >
                                          {savingEdit ? 'Saving…' : 'Save'}
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <MessageBody
                                      content={reply.content}
                                      isEncrypted={reply.isEncrypted}
                                      aad={`kylrix-inbox-thread:${reply.threadId}`}
                                      mek={mek}
                                      unlocking={vaultResolving}
                                      viewer={viewer}
                                      senderId={reply.senderId}
                                      channels={conversationChannels}
                                      threads={conversationThreads}
                                      onOpenChannel={(nextChannelId) => setChannelId(nextChannelId)}
                                      onOpenThread={(nextThreadId) => {
                                        setActiveThreadId(nextThreadId)
                                        setShowAgents(false)
                                      }}
                                    />
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })
                      )}
                      <div ref={messagesEndRef} />
                    </div>
                  </div>
                  <div className="shrink-0 border-t border-[var(--ob-border)] px-2.5 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
                    <div className="flex items-end gap-2">
                      <InboxComposer
                        value={threadDraft.text}
                        syncVersion={threadDraft.syncVersion}
                        onChange={threadDraft.handleInput}
                        onSubmit={() => void sendThreadMessage()}
                        placeholder="Reply in thread"
                        participants={selectedConversation.participants}
                        agents={mentionAgents}
                        channels={conversationChannels}
                        threads={conversationThreads}
                        textareaRef={threadComposerRef}
                        disabled={sending}
                      />
                      <button
                        type="button"
                        disabled={sending || !threadDraft.hasText}
                        onClick={() => void sendThreadMessage()}
                        aria-label="Send thread reply"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)] disabled:opacity-40"
                      >
                        <Send size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        <InboxAgentsPanel
          open={showAgents}
          agents={agents}
          loading={agentsLoading}
          onRefresh={refreshAgents}
          onClose={() => setShowAgents(false)}
          onStartDm={(agent) => void startDmWithAgent(agent)}
        />
        <InboxIdentitySidebar
          open={identityPickerOpen}
          onClose={() => setIdentityPickerOpen(false)}
          user={user}
          agents={ownedAgents}
          identityId={identityId}
          onSelect={handleIdentityChange}
        />
        {selectedConversation && supportsChannels(selectedConversation) && (
          <InboxChannelsSidebar
            open={channelPickerOpen}
            onClose={() => setChannelPickerOpen(false)}
            conversation={selectedConversation}
            actor={actor ? { id: actor.id, asAgentId: actor.asAgentId } : null}
            activeChannelId={activeChannel?.id ?? null}
            onSelect={setChannelId}
          />
        )}
        <InboxNewConversation
          open={newOpen}
          user={user}
          agents={ownedAgents}
          defaultIdentityId={identityId || null}
          onClose={() => setNewOpen(false)}
          onCreated={(conversationId) => setSelectedId(conversationId)}
        />
      </section>
      </div>
    </div>
  )
}
