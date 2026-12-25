import { useMemo, useState } from 'react'
import { Bot, Check, Hash, Pencil, Plus, Trash2, User } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarFrame,
  SidebarIconAction,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import { IdentityAvatar } from '../common/IdentityAvatar'
import type { AgentIdentity, InboxChannel } from '../../lib/inbox'
import { normalizeChannelSlug } from '../../lib/inbox'
import type {
  LocalInboxChannel,
  LocalInboxConversation,
} from '../../lib/offline/inbox-store'
import {
  buildLocalInboxChannel,
  deleteLocalInboxChannel,
  generalChannelForLocalConversation,
  saveLocalInboxChannel,
} from '../../lib/offline/inbox-store'
import { useLocalRows } from '../../lib/local-first/hooks'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import type { SessionUser } from '../../server/session'

const ACCENT = '#6366F1'

export function InboxIdentitySidebar({
  open,
  onClose,
  user,
  agents,
  identityId,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser
  agents: AgentIdentity[]
  identityId: string
  onSelect: (id: string) => void
}) {
  useSidebarPanel(open, {
    key: 'inbox-identity-picker',
    width: 380,
    presentation: 'bottom',
    mobileHeight: 72,
    onClose,
    render: (api) => (
      <InboxIdentityPickerContent
        api={api}
        user={user}
        agents={agents}
        identityId={identityId}
        onSelect={(id) => {
          onSelect(id)
          api.close()
        }}
      />
    ),
  })
  return null
}

function IdentityChoice({
  active,
  name,
  username,
  image,
  userId,
  isAgent,
  onClick,
}: {
  active: boolean
  name: string
  username: string | null
  image: string | null
  userId: string
  isAgent: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
        active
          ? 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)]'
          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
      }`}
    >
      <span className="relative inline-flex shrink-0">
        <IdentityAvatar
          src={image}
          userId={userId}
          displayName={name}
          username={username}
          size={34}
          borderRadius={9}
        />
        {isAgent && (
          <span className="absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--ob-border)] bg-black text-white">
            <Bot size={9} />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-xs font-bold text-white">{name}</span>
          {isAgent && (
            <span className="shrink-0 rounded-md border border-[var(--ob-border)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
              agent
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate font-mono text-[10px] text-white">
          {username ? `@${username.replace(/^@+/, '')}` : userId}
        </span>
      </span>
      {active && <Check size={15} className="shrink-0 text-white" />}
    </button>
  )
}

function InboxIdentityPickerContent({
  api,
  user,
  agents,
  identityId,
  onSelect,
}: {
  api: SidebarLayerApi
  user: SessionUser
  agents: AgentIdentity[]
  identityId: string
  onSelect: (id: string) => void
}) {
  const selfName = user.name || user.username || user.email || 'Me'
  return (
    <SidebarFrame
      icon={<User size={15} />}
      accent={ACCENT}
      title="Send as"
      subtitle="Choose who sends the next message"
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-1.5">
        <IdentityChoice
          active={!identityId}
          name={selfName}
          username={user.username}
          image={user.image}
          userId={user.id}
          isAgent={false}
          onClick={() => onSelect('')}
        />
        {agents.map((agent) => (
          <IdentityChoice
            key={agent.id}
            active={identityId === agent.id}
            name={agent.name}
            username={agent.username}
            image={agent.avatarUrl}
            userId={agent.id}
            isAgent
            onClick={() => onSelect(agent.id)}
          />
        ))}
        {agents.length === 0 && (
          <p className="py-6 text-center text-xs text-white">
            No linked agents yet. Create one to send as an agent identity.
          </p>
        )}
      </div>
    </SidebarFrame>
  )
}

export function InboxChannelsSidebar({
  open,
  onClose,
  conversation,
  actor,
  activeChannelId,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  conversation: LocalInboxConversation
  actor: { id: string; asAgentId: string | null } | null
  activeChannelId: string | null
  onSelect: (channelId: string | null) => void
}) {
  useSidebarPanel(open, {
    key: 'inbox-channel-picker',
    width: 380,
    presentation: 'bottom',
    mobileHeight: 76,
    onClose,
    render: (api) => (
      <InboxChannelsPickerContent
        api={api}
        conversation={conversation}
        actor={actor}
        activeChannelId={activeChannelId}
        onSelect={onSelect}
      />
    ),
  })
  return null
}

function InboxChannelsPickerContent({
  api,
  conversation,
  actor,
  activeChannelId,
  onSelect,
}: {
  api: SidebarLayerApi
  conversation: LocalInboxConversation
  actor: { id: string; asAgentId: string | null } | null
  activeChannelId: string | null
  onSelect: (channelId: string | null) => void
}) {
  const { rows: rawChannels } = useLocalRows<LocalInboxChannel>('inbox_channel')
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  const channels = useMemo(() => {
    const rows = rawChannels
      .filter((row) => !row.pendingDelete && row.conversationId === conversation.id)
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
    const hasGeneral = rows.some((row) => row.slug === 'general')
    if (hasGeneral) return rows
    return [generalChannelForLocalConversation(conversation), ...rows]
  }, [rawChannels, conversation])

  const add = async () => {
    const raw = draft.trim().replace(/^#+/, '')
    if (!raw || !actor) return
    if (!normalizeChannelSlug(raw)) {
      setError('That channel name is reserved or invalid.')
      return
    }
    const channel = buildLocalInboxChannel({
      conversationId: conversation.id,
      name: raw,
      createdBy: actor.id,
      position: channels.length,
      asAgentId: actor.asAgentId,
    })
    await saveLocalInboxChannel(channel)
    await enqueuePending('inbox_channel', channel.id, 'upsert')
    setDraft('')
    setAdding(false)
    setError(null)
    onSelect(channel.id)
    nudgeSync()
  }

  const rename = async (channel: InboxChannel) => {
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

  const remove = async (channel: InboxChannel) => {
    if (channel.slug === 'general' || channel.kind === 'default') return
    if (!window.confirm(`Delete #${channel.name}?`)) return
    const stored = rawChannels.find((row) => row.id === channel.id)
    if (!stored) {
      await deleteLocalInboxChannel(channel.id).catch(() => undefined)
      return
    }
    await saveLocalInboxChannel({ ...stored, pendingDelete: true })
    await enqueuePending('inbox_channel', channel.id, 'delete')
    if (activeChannelId === channel.id) {
      onSelect(channels.find((entry) => entry.slug === 'general')?.id ?? null)
    }
    nudgeSync()
  }

  return (
    <SidebarFrame
      icon={<Hash size={15} />}
      accent={ACCENT}
      title="Channels"
      subtitle="Choose a channel or manage this conversation"
      onClose={() => api.close()}
      headerActions={
        <SidebarIconAction
          onClick={() => {
            setAdding((value) => !value)
            setError(null)
          }}
          label="Create channel"
          active={adding}
        >
          <Plus size={14} />
        </SidebarIconAction>
      }
    >
      <div className="flex flex-col gap-2">
        {adding && (
          <div>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void add()
                if (event.key === 'Escape') {
                  setAdding(false)
                  setDraft('')
                  setError(null)
                }
              }}
              placeholder="new-channel"
              autoFocus
              className={SIDEBAR_INPUT}
            />
            {error && <p className="mt-1.5 text-[11px] text-white">{error}</p>}
          </div>
        )}
        <div className="flex flex-col gap-1">
          {channels.map((channel) => {
            const isActive = channel.id === activeChannelId
            const canManage = channel.slug !== 'general' && channel.kind !== 'default'
            return (
              <div
                key={channel.id}
                className={`flex items-center gap-1 rounded-xl border px-1.5 py-1.5 ${
                  isActive
                    ? 'border-[var(--ob-border-strong)] bg-[var(--ob-canvas)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelect(channel.id)
                    api.close()
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left"
                >
                  <Hash size={14} className="shrink-0 text-white" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-white">
                      #{channel.name}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[9px] uppercase tracking-[0.1em] text-white">
                      {channel.kind === 'default' ? 'default' : 'channel'}
                    </span>
                  </span>
                  {isActive && <Check size={14} className="shrink-0 text-white" />}
                </button>
                {canManage && (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => void rename(channel)}
                      aria-label={`Rename ${channel.name}`}
                      title="Rename channel"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border)] hover:bg-[var(--ob-surface)]"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(channel)}
                      aria-label={`Delete ${channel.name}`}
                      title="Delete channel"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-white hover:border-[var(--ob-border)] hover:bg-[var(--ob-surface)]"
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                )}
              </div>
            )
          })}
        </div>
        {error && !adding && <p className="text-[11px] text-white">{error}</p>}
      </div>
    </SidebarFrame>
  )
}
