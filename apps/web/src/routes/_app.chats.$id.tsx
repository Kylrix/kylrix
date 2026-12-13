import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Hash, MessageSquare, Plus, Send, X } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { formatDayLabel, formatTimeLabel, isCiphertext } from '../lib/format'
import type { ChatChannel } from '../server/chats'
import {
  createChatChannel,
  deleteChatChannel,
  getChatInfo,
  listChatChannels,
  listChatMessages,
  sendChatMessage,
} from '../server/chats'
import { getCurrentSession } from '../server/session'

type ChatSearch = { channel?: string }

export const Route = createFileRoute('/_app/chats/$id')({
  validateSearch: (search: Record<string, unknown>): ChatSearch => ({
    channel: typeof search.channel === 'string' ? search.channel : undefined,
  }),
  loaderDeps: ({ search }) => ({ channel: search.channel }),
  loader: async ({ params, deps }) => {
    const user = await getCurrentSession()
    if (!user) {
      return {
        signedIn: false,
        conversationId: params.id,
        info: null,
        channels: [] as ChatChannel[],
        messages: [],
        channelId: deps.channel ?? null,
      }
    }
    const [info, channels, messages] = await Promise.all([
      getChatInfo({ data: { conversationId: params.id } }),
      listChatChannels({ data: { conversationId: params.id } }),
      listChatMessages({ data: { conversationId: params.id, channelId: deps.channel ?? null } }),
    ])
    return {
      signedIn: true,
      conversationId: params.id,
      info,
      channels,
      messages,
      channelId: deps.channel ?? null,
    }
  },
  component: ChatDetailPage,
})

function ChatDetailPage() {
  const { signedIn, conversationId, info, channels, messages, channelId } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [newChannelOpen, setNewChannelOpen] = useState(false)
  const [newChannelName, setNewChannelName] = useState('')
  const [channelBusy, setChannelBusy] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, channelId])

  const signature = `${messages.length}:${messages[messages.length - 1]?.id ?? ''}`
  const signatureRef = useRef(signature)
  signatureRef.current = signature

  useEffect(() => {
    if (!signedIn) return
    const tick = async () => {
      if (document.hidden) return
      try {
        const latest = await listChatMessages({
          data: { conversationId, channelId },
        })
        const next = `${latest.length}:${latest[latest.length - 1]?.id ?? ''}`
        if (next !== signatureRef.current) {
          signatureRef.current = next
          await router.invalidate()
        }
      } catch {
        // keep polling; the next tick retries
      }
    }
    const interval = window.setInterval(() => void tick(), 10_000)
    const onVisible = () => void tick()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [signedIn, conversationId, channelId, router])

  const switchChannel = (id: string | null) => {
    setConfirmDeleteId(null)
    setNewChannelOpen(false)
    void navigate({
      to: '/chats/$id',
      params: { id: conversationId },
      search: id ? { channel: id } : {},
      replace: true,
    })
  }

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    setError(null)
    try {
      await sendChatMessage({ data: { conversationId, content, channelId } })
      setDraft('')
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not send the message')
    } finally {
      setSending(false)
    }
  }

  const addChannel = async (event: React.FormEvent) => {
    event.preventDefault()
    const name = newChannelName.trim()
    if (!name || channelBusy) return
    setChannelBusy(true)
    setError(null)
    try {
      const created = await createChatChannel({ data: { conversationId, name } })
      setNewChannelName('')
      setNewChannelOpen(false)
      await router.invalidate()
      switchChannel(created.id)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the channel')
    } finally {
      setChannelBusy(false)
    }
  }

  const removeChannel = async (channelIdToDelete: string) => {
    if (channelBusy) return
    setChannelBusy(true)
    setError(null)
    try {
      await deleteChatChannel({ data: { conversationId, channelId: channelIdToDelete } })
      setConfirmDeleteId(null)
      if (channelId === channelIdToDelete) switchChannel(null)
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove the channel')
    } finally {
      setChannelBusy(false)
    }
  }

  if (!signedIn) {
    return (
      <>
        <PageHeader title="Chat" description="Conversation history for this chat." />
        <EmptyState
          icon={<MessageSquare size={22} />}
          title="Sign in to open this chat"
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
      </>
    )
  }

  const supportsChannels = info?.type !== 'direct'
  const activeChannel = channels.find((channel) => channel.id === channelId) ?? null

  const chipClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
      active
        ? 'border-[var(--ob-primary)]/40 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
        : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
    }`

  let lastDay = ''
  return (
    <div className="flex min-h-[70dvh] flex-col">
      <div className="mb-3">
        <Link
          to="/chats"
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} />
          All chats
        </Link>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          {info?.name ?? 'Conversation'}
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ob-text-subtle)]">
          {supportsChannels
            ? activeChannel
              ? `#${activeChannel.slug}`
              : '#general'
            : 'Direct chat'}
        </p>
      </div>

      {supportsChannels && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => switchChannel(null)} className={chipClass(!channelId)}>
            <Hash size={12} />
            General
          </button>
          {channels.map((channel) => (
            <span key={channel.id} className="inline-flex items-center">
              {confirmDeleteId === channel.id ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft,var(--ob-chip))] px-2.5 py-0.5 text-xs text-[var(--ob-danger)]">
                  Remove?
                  <button
                    type="button"
                    disabled={channelBusy}
                    onClick={() => void removeChannel(channel.id)}
                    className="font-semibold hover:underline disabled:opacity-50"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="hover:underline"
                  >
                    No
                  </button>
                </span>
              ) : (
                <span
                  className={`${chipClass(channelId === channel.id)} group/chip rounded-r-none border-r-0 pr-2`}
                >
                  <button type="button" onClick={() => switchChannel(channel.id)}>
                    <span className="inline-flex items-center gap-1.5">
                      <Hash size={12} />
                      {channel.name}
                    </span>
                  </button>
                </span>
              )}
              {confirmDeleteId !== channel.id && (
                <button
                  type="button"
                  aria-label={`Remove ${channel.name}`}
                  title={`Remove ${channel.name}`}
                  onClick={() => setConfirmDeleteId(channel.id)}
                  className="flex h-6 items-center rounded-r-full border border-l-0 border-[var(--ob-border)] px-1.5 text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
                >
                  <X size={11} />
                </button>
              )}
            </span>
          ))}
          {newChannelOpen ? (
            <form onSubmit={addChannel} className="inline-flex items-center gap-1.5">
              <input
                value={newChannelName}
                onChange={(event) => setNewChannelName(event.target.value)}
                placeholder="Channel name"
                autoFocus
                maxLength={40}
                className="h-7 w-32 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 text-xs text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
              />
              <button
                type="submit"
                disabled={channelBusy || !newChannelName.trim()}
                className="rounded-full bg-[var(--ob-primary)] px-3 py-1 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setNewChannelOpen(false)}
                className="text-xs text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNewChannelOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Plus size={12} />
              Channel
            </button>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <EmptyState
            icon={<MessageSquare size={22} />}
            title={activeChannel ? `No messages in ${activeChannel.name}` : 'No messages yet'}
            description={
              activeChannel
                ? 'Start this thread when you are ready.'
                : 'Say hello to start the conversation.'
            }
          />
        ) : (
          <ul className="flex flex-col gap-2 pb-4">
            {messages.map((message) => {
              const day = formatDayLabel(message.createdAt)
              const showDay = day !== lastDay
              lastDay = day
              const encrypted = isCiphertext(message.content)
              return (
                <li key={message.id} className="flex flex-col">
                  {showDay && (
                    <div className="my-3 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[var(--ob-border)]" />
                      <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--ob-text-subtle)]">
                        {day}
                      </span>
                      <span className="h-px flex-1 bg-[var(--ob-border)]" />
                    </div>
                  )}
                  <div className={`flex ${message.mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl border px-3.5 py-2 text-sm leading-6 ${
                        message.mine
                          ? 'border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                          : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text)]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">
                        {encrypted ? 'Encrypted message' : message.content}
                      </p>
                      <p className="mt-1 text-right text-[10px] text-[var(--ob-text-subtle)]">
                        {formatTimeLabel(message.createdAt)}
                      </p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
        className="sticky bottom-0 mt-4 flex items-end gap-2 border-t border-[var(--ob-border)] bg-[var(--ob-canvas)] py-3"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
          rows={1}
          placeholder={activeChannel ? `Message #${activeChannel.slug}` : 'Write a message'}
          className="max-h-40 min-h-[42px] flex-1 resize-none rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Send message"
          className="flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[var(--ob-primary)] text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </form>

      {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
    </div>
  )
}
