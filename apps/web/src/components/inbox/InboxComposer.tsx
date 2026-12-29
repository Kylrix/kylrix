import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import { Bot, Hash, MessageSquare, Users } from 'lucide-react'
import type { AgentIdentity, InboxChannel, InboxParticipant, InboxThread } from '../../lib/inbox'
import { INBOX_EVERYONE_MENTION, normalizeChannelSlug } from '../../lib/inbox'
import { useLiveUserSearch } from '../../lib/local-first/user-search'
import { IdentityAvatar } from '../common/IdentityAvatar'

type Trigger = {
  symbol: '@' | '#'
  query: string
  start: number
}

type ComposerOption = {
  key: string
  kind: 'user' | 'agent' | 'channel' | 'thread' | 'everyone'
  label: string
  detail: string
  token: string
  searchText: string
}

type Props = {
  value: string
  syncVersion?: number
  onChange: (value: string) => void
  onSubmit: () => void
  placeholder: string
  participants: InboxParticipant[]
  agents: AgentIdentity[]
  channels: InboxChannel[]
  threads: InboxThread[]
  textareaRef?: RefObject<HTMLTextAreaElement | null>
  disabled?: boolean
  identity?: {
    name: string
    username?: string | null
    image?: string | null
    userId?: string | null
    isAgent?: boolean
  } | null
  onIdentityClick?: () => void
  trailing?: ReactNode
}

function detectTrigger(value: string, caret: number): Trigger | null {
  const before = value.slice(0, caret)
  const match = before.match(/(^|[\s([{,;])([@#])([^\s@#,;]*)$/)
  if (!match) return null
  const symbol = match[2] as '@' | '#'
  const query = match[3]
  return {
    symbol,
    query,
    start: caret - query.length - 1,
  }
}

function cleanUsername(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/^@+/, '')
}

function slugify(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function participantOption(participant: InboxParticipant): ComposerOption {
  const username = cleanUsername(participant.username)
  const handle = username || participant.id
  const detailParts = [username ? `@${username}` : participant.id]
  if (participant.kind === 'agent') detailParts.push('agent')
  return {
    key: `${participant.kind}:${participant.id}`,
    kind: participant.kind === 'agent' ? 'agent' : 'user',
    label: participant.username ? `@${username}` : participant.name,
    detail: detailParts.join(' · '),
    token: `@${handle}`,
    searchText: `${participant.name} ${username} ${participant.id}`.toLowerCase(),
  }
}

function agentOption(agent: AgentIdentity): ComposerOption {
  const username = cleanUsername(agent.username)
  const handle = username || agent.id
  return {
    key: `agent:${agent.id}`,
    kind: 'agent',
    label: username ? `@${username}` : agent.name,
    detail: [username ? `@${username}` : agent.id, 'agent'].join(' · '),
    token: `@${handle}`,
    searchText: `${agent.name} ${username} ${agent.id}`.toLowerCase(),
  }
}

function everyoneOption(): ComposerOption {
  return {
    key: 'everyone',
    kind: 'everyone',
    label: `@${INBOX_EVERYONE_MENTION}`,
    detail: 'Everyone in this conversation · no notification',
    token: `@${INBOX_EVERYONE_MENTION}`,
    searchText: `${INBOX_EVERYONE_MENTION} all everyone inbox conversation`,
  }
}

function channelOption(channel: InboxChannel): ComposerOption {
  const slug = channel.slug || normalizeChannelSlug(channel.name) || slugify(channel.name)
  return {
    key: `channel:${channel.id}`,
    kind: 'channel',
    label: `#${channel.name}`,
    detail: 'Channel',
    token: `#${slug || channel.name}`,
    searchText: `${channel.name} ${slug}`.toLowerCase(),
  }
}

function threadOption(thread: InboxThread): ComposerOption {
  const title = (thread.title ?? '').trim() || 'Thread'
  const slug = slugify(title) || `thread-${thread.id.slice(-6)}`
  return {
    key: `thread:${thread.id}`,
    kind: 'thread',
    label: `#${slug}`,
    detail: `Thread · ${title}`,
    token: `#${slug}`,
    searchText: `${title} ${slug}`.toLowerCase(),
  }
}

export function InboxComposer({
  value,
  syncVersion = 0,
  onChange,
  onSubmit,
  placeholder,
  participants,
  agents,
  channels,
  threads,
  textareaRef,
  disabled,
  identity,
  onIdentityClick,
  trailing,
}: Props) {
  const [localValue, setLocalValue] = useState(value)
  const [caret, setCaret] = useState(value.length)
  const [dismissed, setDismissed] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const fallbackRef = useRef<HTMLTextAreaElement | null>(null)
  const syncedVersionRef = useRef(syncVersion)
  const effectiveRef = textareaRef ?? fallbackRef
  const safeCaret = Math.min(caret, localValue.length)
  const trigger = useMemo(() => detectTrigger(localValue, safeCaret), [localValue, safeCaret])
  const activeTrigger = dismissed ? null : trigger
  const liveSearch = useLiveUserSearch(activeTrigger?.symbol === '@' ? activeTrigger.query : '', {
    enabled: Boolean(activeTrigger && activeTrigger.symbol === '@'),
    limit: 6,
    minLength: 1,
  })

  useEffect(() => {
    if (syncedVersionRef.current === syncVersion) return
    syncedVersionRef.current = syncVersion
    setLocalValue(value)
  }, [syncVersion, value])

  useEffect(() => {
    setDismissed(false)
  }, [localValue])

  const updateValue = (next: string) => {
    setLocalValue(next)
    onChange(next)
  }

  useEffect(() => {
    setActiveIndex(0)
  }, [activeTrigger?.symbol, activeTrigger?.query])

  const options = useMemo<ComposerOption[]>(() => {
    if (!activeTrigger) return []
    const needle = activeTrigger.query.trim().toLowerCase()
    const seen = new Set<string>()
    const list: ComposerOption[] = []
    const push = (option: ComposerOption) => {
      if (seen.has(option.key)) return
      if (needle && !option.searchText.includes(needle)) return
      seen.add(option.key)
      list.push(option)
    }
    if (activeTrigger.symbol === '@') {
      push(everyoneOption())
      for (const participant of participants) push(participantOption(participant))
      for (const agent of agents) push(agentOption(agent))
      for (const result of liveSearch.results) {
        const username = cleanUsername(result.username)
        const handle = username || result.id
        const isAgent = result.kind === 'agent' || Boolean(result.isAgent)
        push({
          key: `${isAgent ? 'agent' : 'user'}:${result.id}`,
          kind: isAgent ? 'agent' : 'user',
          label: username ? `@${username}` : result.name,
          detail: [username ? `@${username}` : result.id, isAgent ? 'agent' : 'user'].join(' · '),
          token: `@${handle}`,
          searchText: `${result.name} ${username} ${result.id}`.toLowerCase(),
        })
      }
    } else {
      for (const channel of channels) push(channelOption(channel))
      for (const thread of threads) push(threadOption(thread))
    }
    return list.slice(0, 8)
  }, [activeTrigger, participants, agents, channels, threads, liveSearch.results])

  useEffect(() => {
    if (activeIndex >= options.length) {
      setActiveIndex(options.length > 0 ? options.length - 1 : 0)
    }
  }, [activeIndex, options.length])

  const syncCaret = (node: HTMLTextAreaElement) => {
    setCaret(node.selectionStart)
  }

  const choose = (option: ComposerOption) => {
    if (!activeTrigger) return
    const inserted = `${option.token} `
    const next = `${localValue.slice(0, activeTrigger.start)}${inserted}${localValue.slice(safeCaret)}`
    const nextCaret = activeTrigger.start + inserted.length
    updateValue(next)
    setCaret(nextCaret)
    setDismissed(false)
    window.requestAnimationFrame(() => {
      const node = effectiveRef.current
      if (!node) return
      node.focus()
      node.setSelectionRange(nextCaret, nextCaret)
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (activeTrigger && options.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((index) => (index + 1) % options.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((index) => (index <= 0 ? options.length - 1 : index - 1))
        return
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        const option = options.at(activeIndex) ?? options.at(0)
        if (option) {
          event.preventDefault()
          choose(option)
          return
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setDismissed(true)
        return
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSubmit()
    }
  }

  return (
    <div className="relative min-w-0 flex-1">
      {activeTrigger && options.length > 0 && (
        <div
          className="absolute bottom-full left-0 z-40 mb-2 w-full max-w-[320px] overflow-hidden rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <p className="px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-white">
            {activeTrigger.symbol === '@' ? 'Tag person, agent, or everyone' : 'Tag channel or thread'}
          </p>
          <div className="max-h-56 overflow-y-auto">
            {options.map((option, index) => {
              const active = index === activeIndex
              return (
                <button
                  key={option.key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-surface-alt)]'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface-alt)]'
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--ob-border)] bg-black text-white">
                    {option.kind === 'agent' ? (
                      <Bot size={12} />
                    ) : option.kind === 'channel' ? (
                      <Hash size={12} />
                    ) : option.kind === 'thread' ? (
                      <MessageSquare size={12} />
                    ) : option.kind === 'everyone' ? (
                      <Users size={12} />
                    ) : (
                      <span className="text-[11px] font-bold">@</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-white">
                      {option.label}
                    </span>
                    <span className="block truncate font-mono text-[9px] text-white">
                      {option.detail}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      <div
        className={`flex items-end rounded-xl border border-[var(--ob-border)] bg-black transition-colors focus-within:border-[var(--ob-primary)] ${
          disabled ? 'opacity-50' : ''
        }`}
      >
        {identity && onIdentityClick && (
          <button
            type="button"
            disabled={disabled}
            onClick={onIdentityClick}
            aria-label={`Send as ${identity.name}`}
            title={`Send as ${identity.name}`}
            className="mb-1 ml-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:cursor-not-allowed"
          >
            <span className="relative inline-flex">
              <IdentityAvatar
                src={identity.image}
                userId={identity.userId}
                displayName={identity.name}
                username={identity.username}
                size={20}
                borderRadius={5}
              />
              {identity.isAgent && (
                <span className="absolute -right-1 -bottom-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[var(--ob-border)] bg-black text-white">
                  <Bot size={8} />
                </span>
              )}
            </span>
          </button>
        )}
        <textarea
          ref={effectiveRef}
          value={localValue}
          disabled={disabled}
          onChange={(event) => {
            updateValue(event.target.value)
            syncCaret(event.target)
          }}
          onSelect={(event) => syncCaret(event.currentTarget)}
          onKeyUp={(event) => syncCaret(event.currentTarget)}
          onClick={(event) => syncCaret(event.currentTarget)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={placeholder}
          className={`max-h-28 min-h-9 min-w-0 flex-1 resize-y bg-transparent py-2 pr-3 text-[13px] text-white outline-none placeholder:text-white/45 ${
            identity && onIdentityClick ? 'pl-1.5' : 'pl-3'
          }`}
        />
        {trailing && (
          <span className="mb-1 mr-2 flex shrink-0 items-center self-center">{trailing}</span>
        )}
      </div>
    </div>
  )
}
