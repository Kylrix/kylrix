import { useEffect, useMemo, useState } from 'react'
import { Bot, Hash, Search, UserPlus, Users, X } from 'lucide-react'
import type { AgentIdentity, InboxParticipant } from '../../lib/inbox'
import { dmConversationId } from '../../lib/inbox'
import { buildLocalInboxConversation, getLocalInboxConversation, saveLocalInboxConversation } from '../../lib/offline/inbox-store'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { useLiveUserSearch } from '../../lib/local-first/user-search'
import type { SessionUser } from '../../server/session'
import type { UserSearchResult } from '../../server/user-search'

type Props = {
  open: boolean
  user: SessionUser
  agents: AgentIdentity[]
  defaultIdentityId: string | null
  onClose: () => void
  onCreated: (conversationId: string) => void
}

function participantFromUser(user: SessionUser): InboxParticipant {
  return {
    id: user.id,
    kind: 'user',
    name: user.name || user.username || user.email || 'You',
    username: user.username ?? null,
    image: user.image ?? null,
    isAgent: false,
  }
}

function participantFromAgent(agent: AgentIdentity): InboxParticipant {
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

function participantFromResult(result: UserSearchResult): InboxParticipant {
  return {
    id: result.id,
    kind: result.kind === 'agent' ? 'agent' : 'user',
    name: result.name,
    username: result.username,
    image: result.image,
    isAgent: result.kind === 'agent' || Boolean(result.isAgent),
    ownerId: result.ownerId ?? null,
    isStandalone: Boolean(result.isStandalone),
  }
}

export function InboxNewConversation({
  open,
  user,
  agents,
  defaultIdentityId,
  onClose,
  onCreated,
}: Props) {
  const [tab, setTab] = useState<'direct' | 'group'>('direct')
  const [query, setQuery] = useState('')
  const [groupName, setGroupName] = useState('')
  const [selected, setSelected] = useState<UserSearchResult[]>([])
  const [actingAs, setActingAs] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { results, loading } = useLiveUserSearch(query, {
    enabled: open,
    limit: 16,
    minLength: 1,
  })

  useEffect(() => {
    if (!open) return
    setActingAs(defaultIdentityId ?? '')
    setError(null)
  }, [open, defaultIdentityId])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setGroupName('')
      setSelected([])
    }
  }, [open])

  const actorAgent = useMemo(
    () => (actingAs ? agents.find((agent) => agent.id === actingAs) ?? null : null),
    [actingAs, agents],
  )
  const actorParticipant = actorAgent ? participantFromAgent(actorAgent) : participantFromUser(user)
  const actorId = actorParticipant.id
  const actorAsAgentId = actorAgent ? actorAgent.id : null

  const candidates = useMemo(() => {
    const seen = new Set<string>([actorId])
    const list: UserSearchResult[] = []
    for (const result of results) {
      if (seen.has(result.id)) continue
      seen.add(result.id)
      list.push(result)
    }
    if (!query.trim()) {
      for (const agent of agents) {
        if (seen.has(agent.id)) continue
        seen.add(agent.id)
        list.push({
          id: agent.id,
          kind: 'agent',
          name: agent.name,
          username: agent.username,
          image: agent.avatarUrl,
          updatedAt: agent.updatedAt,
          isSelf: false,
          isAgent: true,
          ownerId: agent.ownerId,
          isStandalone: agent.isStandalone,
        })
      }
    }
    return list.slice(0, 20)
  }, [results, query, agents, actorId])

  if (!open) return null

  const startDirect = async (target: UserSearchResult) => {
    if (busy || target.id === actorId) return
    setBusy(true)
    setError(null)
    try {
      const targetParticipant = participantFromResult(target)
      const conversationId = dmConversationId([actorId, targetParticipant.id])
      const existing = await getLocalInboxConversation(conversationId)
      if (existing && !existing.pendingDelete) {
        onCreated(conversationId)
        onClose()
        return
      }
      const inboxType =
        actorParticipant.kind === 'agent' && targetParticipant.kind === 'agent'
          ? 'agent_direct'
          : 'direct'
      const conversation = buildLocalInboxConversation({
        id: conversationId,
        creatorId: actorId,
        type: 'direct',
        inboxType,
        name: targetParticipant.id === user.id ? actorParticipant.name : targetParticipant.name,
        participants: [actorParticipant, targetParticipant],
        asAgentId: actorAsAgentId,
      })
      await saveLocalInboxConversation(conversation)
      await enqueuePending('inbox', conversation.id, 'upsert')
      nudgeSync()
      onCreated(conversation.id)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start conversation')
    } finally {
      setBusy(false)
    }
  }

  const toggleSelected = (result: UserSearchResult) => {
    setSelected((current) => {
      if (current.some((entry) => entry.id === result.id)) {
        return current.filter((entry) => entry.id !== result.id)
      }
      return [...current, result]
    })
  }

  const startGroup = async () => {
    if (busy || selected.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const participants: InboxParticipant[] = [
        actorParticipant,
        ...selected.map(participantFromResult),
      ]
      const conversation = buildLocalInboxConversation({
        creatorId: actorId,
        type: 'group',
        inboxType: 'group',
        name: groupName.trim() || 'Group inbox',
        participants,
        asAgentId: actorAsAgentId,
      })
      await saveLocalInboxConversation(conversation)
      await enqueuePending('inbox', conversation.id, 'upsert')
      nudgeSync()
      onCreated(conversation.id)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create group')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4 md:absolute md:inset-0">
      <div className="flex max-h-[86%] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[var(--ob-surface)] shadow-2xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
            <UserPlus size={16} /> New conversation
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white hover:border-white/30"
          >
            <X size={15} />
          </button>
        </div>

        <div className="shrink-0 space-y-3 border-b border-white/10 p-3">
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black p-1">
            {(
              [
                ['direct', 'Direct'],
                ['group', 'Group'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  tab === key
                    ? 'bg-[var(--ob-primary)] text-[var(--ob-on-primary)]'
                    : 'text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {agents.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-white">
              <span className="shrink-0">As</span>
              <select
                value={actingAs}
                onChange={(event) => setActingAs(event.target.value)}
                className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-black px-2 text-xs text-white outline-none"
              >
                <option value="">{user.name || user.username || 'Me'}</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} (@{agent.username ?? agent.id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </label>
          )}

          {tab === 'group' && (
            <input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Group name (e.g. random)"
              className="h-9 w-full rounded-xl border border-white/10 bg-black px-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
            />
          )}

          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tab === 'direct' ? 'Search people and agents' : 'Add people or agents'}
              className="h-9 w-full rounded-xl border border-white/10 bg-black pl-9 pr-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
            />
          </div>

          {tab === 'group' && selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selected.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => toggleSelected(entry)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black px-2 py-1 text-[11px] text-white"
                >
                  {entry.kind === 'agent' ? <Bot size={11} /> : <Users size={11} />}
                  {entry.name}
                  <X size={11} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {candidates.length === 0 ? (
            <p className="p-4 text-center text-xs text-white">
              {loading ? 'Searching…' : 'Type a name, @username, or email to find people and agents.'}
            </p>
          ) : (
            <div className="space-y-1">
              {candidates.map((candidate) => {
                const isSelected = selected.some((entry) => entry.id === candidate.id)
                const isAgent = candidate.kind === 'agent' || Boolean(candidate.isAgent)
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      tab === 'direct' ? void startDirect(candidate) : toggleSelected(candidate)
                    }
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--ob-primary)] bg-black'
                        : 'border-transparent hover:border-white/15 hover:bg-black/60'
                    }`}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-black text-white">
                      {isAgent ? <Bot size={14} /> : <span className="text-xs font-bold">@</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                        {candidate.name}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-white">
                        {candidate.username ? `@${candidate.username}` : candidate.id}
                        {isAgent ? ' · agent' : ''}
                        {candidate.isStandalone ? ' · standalone' : ''}
                      </span>
                    </span>
                    {tab === 'group' && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-white/20 text-white">
                        {isSelected ? '✓' : <Hash size={11} />}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
          {error && <p className="p-2 text-xs text-white">{error}</p>}
        </div>

        {tab === 'group' && (
          <div className="shrink-0 border-t border-white/10 p-3">
            <button
              type="button"
              disabled={busy || selected.length === 0}
              onClick={() => void startGroup()}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ob-primary)] text-sm font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
            >
              <Users size={15} /> Create group inbox
              {selected.length > 0 ? ` (${selected.length + 1})` : ''}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
