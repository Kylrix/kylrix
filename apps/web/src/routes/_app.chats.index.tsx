import { useMemo } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { MessageSquare } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatRelativeTime, isCiphertext } from '../lib/format'
import { listConversations } from '../server/chats'
import { getCurrentSession } from '../server/session'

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
                    {conversation.participantCount > 1 && (
                      <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                        {conversation.participantCount} people
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
