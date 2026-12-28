import { createFileRoute } from '@tanstack/react-router'
import { staticPageHead } from '../lib/site-meta'
import { InboxPage } from '../components/inbox/InboxPage'

type InboxSearch = {
  agent?: string
  conversation?: string
  channel?: string
}

export const Route = createFileRoute('/_app/inbox')({
  head: () => staticPageHead('inbox'),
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
