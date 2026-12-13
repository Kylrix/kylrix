import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { MessageSquare, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
import { createConversation, listConversations } from '../server/chats'
import { getCurrentSession } from '../server/session'
import type { WorkspaceMemberView } from '../server/workspaces'
import { listWorkspaceMembers } from '../server/workspaces'

export const Route = createFileRoute('/_app/chats/')({
  loader: async () => {
    const user = await getCurrentSession()
    const conversations = user ? await listConversations() : []
    return { signedIn: Boolean(user), conversations }
  },
  component: ChatsPage,
})

function ChatsPage() {
  const { signedIn, conversations } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'direct' | 'group'>('direct')
  const [members, setMembers] = useState<WorkspaceMemberView[]>([])
  const [participantId, setParticipantId] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const signature = conversations
    .map((conversation) => `${conversation.id}:${conversation.lastMessageAt ?? ''}`)
    .join('|')
  const signatureRef = useRef(signature)
  signatureRef.current = signature

  useEffect(() => {
    if (!creating || !active) {
      setMembers([])
      setParticipantId('')
      setMemberIds([])
      return
    }
    let cancelled = false
    listWorkspaceMembers({ data: { workspaceId: active.id } })
      .then((rows) => {
        if (!cancelled) setMembers(rows.filter((member) => !member.isYou))
      })
      .catch(() => {
        if (!cancelled) setMembers([])
      })
    return () => {
      cancelled = true
    }
  }, [creating, active])

  useEffect(() => {
    if (!signedIn) return
    const tick = async () => {
      if (document.hidden) return
      try {
        const latest = await listConversations()
        const next = latest
          .map((conversation) => `${conversation.id}:${conversation.lastMessageAt ?? ''}`)
          .join('|')
        if (next !== signatureRef.current) {
          signatureRef.current = next
          await router.invalidate()
        }
      } catch {
        // keep polling; the next tick retries
      }
    }
    const interval = window.setInterval(() => void tick(), 15_000)
    const onVisible = () => void tick()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [signedIn, router])

  const canDirect = Boolean(active) && members.length > 0

  const startChat = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (newType === 'direct' && !participantId) return
    setBusy(true)
    try {
      const { id } = await createConversation({
        data: {
          name: newType === 'group' ? newName : '',
          type: newType,
          participantId: newType === 'direct' ? participantId : undefined,
          participantIds: newType === 'group' ? memberIds : undefined,
          workspaceId: active?.id ?? null,
        },
      })
      setCreating(false)
      setNewName('')
      setNewType('direct')
      setParticipantId('')
      setMemberIds([])
      await router.invalidate()
      await router.navigate({ to: '/chats/$id', params: { id } })
    } finally {
      setBusy(false)
    }
  }

  const scoped = useMemo(
    () =>
      conversations.filter((conversation) =>
        active ? conversation.workspaceId === active.id : !conversation.workspaceId,
      ),
    [conversations, active],
  )

  return (
    <>
      <PageHeader
        title="Chats"
        description="Conversations with your teammates, kept in one quiet place."
        action={
          signedIn ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              <Plus size={16} strokeWidth={2.5} />
              New chat
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<MessageSquare size={22} />}
          title="Sign in to see your chats"
          description="Conversations are tied to your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : scoped.length === 0 ? (
        <EmptyState
          icon={<MessageSquare size={22} />}
          title={active ? `No chats in ${active.name}` : 'No conversations yet'}
          description="Conversations you join will appear here, newest first."
          action={
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Start a chat
            </button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {scoped.map((conversation) => {
            const snippet = isCiphertext(conversation.lastMessageText)
              ? 'Encrypted message'
              : conversation.lastMessageText
            return (
              <li key={conversation.id}>
                <Link
                  to="/chats/$id"
                  params={{ id: conversation.id }}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 transition-colors hover:border-[var(--ob-border-mid)]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ob-chip)] text-[var(--ob-text-subtle)]">
                    <MessageSquare size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                      {conversation.name}
                    </p>
                    <p className="truncate text-xs text-[var(--ob-text-muted)]">
                      {snippet || 'No messages yet'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[11px] text-[var(--ob-text-subtle)]">
                      {formatRelativeTime(conversation.lastMessageAt)}
                    </span>
                    {conversation.type === 'group' ? (
                      <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                        Channels
                      </span>
                    ) : conversation.participantCount > 1 ? (
                      <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                        {conversation.participantCount} people
                      </span>
                    ) : null}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      {creating && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/50"
            onClick={() => {
              if (!busy) setCreating(false)
            }}
          />
          <form
            onSubmit={startChat}
            className="relative w-full max-w-md rounded-t-2xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-5 shadow-2xl sm:rounded-2xl"
          >
            <h2 className="mb-3 text-base font-semibold text-[var(--ob-text-strong)]">
              Start a chat
            </h2>
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1">
              {(['direct', 'group'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setNewType(value)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    newType === value
                      ? 'bg-[var(--ob-surface-raised)] text-[var(--ob-text-strong)] shadow-sm'
                      : 'text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  {value === 'direct' ? 'Direct' : 'Group'}
                </button>
              ))}
            </div>
            {newType === 'direct' ? (
              <>
                <select
                  value={participantId}
                  onChange={(event) => setParticipantId(event.target.value)}
                  className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none focus:border-[var(--ob-primary)]"
                >
                  <option value="">
                    {canDirect ? 'Choose someone' : 'No workspace teammates yet'}
                  </option>
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name || member.username || member.email}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-[var(--ob-text-subtle)]">
                  {active
                    ? `A private one-to-one conversation with someone in ${active.name}.`
                    : 'Switch to a workspace to direct-message a teammate.'}
                </p>
              </>
            ) : (
              <>
                <input
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="Team standup"
                  autoFocus
                  maxLength={120}
                  className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
                />
                <p className="mt-1.5 text-[11px] text-[var(--ob-text-subtle)]">
                  Channels let you split topics: general, decisions, links.
                </p>
                {active && members.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-2">
                    <p className="px-1 pb-1 text-[10px] font-medium tracking-wider uppercase text-[var(--ob-text-subtle)]">
                      Invite teammates
                    </p>
                    <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
                      {members.map((member) => {
                        const checked = memberIds.includes(member.userId)
                        return (
                          <label
                            key={member.userId}
                            className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-sm text-[var(--ob-text)] hover:bg-[var(--ob-hover)]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setMemberIds((current) =>
                                  checked
                                    ? current.filter((id) => id !== member.userId)
                                    : [...current, member.userId],
                                )
                              }
                              className="accent-[var(--ob-primary)]"
                            />
                            {member.name || member.username || member.email}
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                disabled={busy}
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || (newType === 'direct' && !participantId)}
                className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Creating…' : 'Create chat'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
