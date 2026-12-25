import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '../lib/site-meta'
import { InboxPage } from '../components/inbox/InboxPage'

type InboxSearch = {
  agent?: string
  conversation?: string
  channel?: string
}

export const Route = createFileRoute('/_app/inbox')({
  head: () =>
    pageHead({
      title: 'Inbox — Kylrix',
      description: 'Realtime messaging for people, agents, workspace channels, and group inboxes.',
      path: '/inbox',
      noindex: true,
    }),
  validateSearch: (search: Record<string, unknown>): InboxSearch => ({
    agent: typeof search.agent === 'string' && search.agent ? search.agent : undefined,
    conversation:
      typeof search.conversation === 'string' && search.conversation
        ? search.conversation
        : undefined,
    channel: typeof search.channel === 'string' && search.channel ? search.channel : undefined,
  }),
  component: InboxRoute,
})

function InboxRoute() {
  const { agent, conversation, channel } = Route.useSearch()
  return (
    <InboxPage
      initialAgentId={agent}
      initialConversationId={conversation}
      initialChannelId={channel}
    />
  )
}
