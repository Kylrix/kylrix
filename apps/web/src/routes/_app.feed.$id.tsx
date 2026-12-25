import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '../lib/site-meta'
import { FeedPage } from '../components/feed/FeedPage'
import { getShellState } from '../lib/local-first/shell-store'
import { readCacheSync } from '../lib/offline/store'
import type { FeedItem } from '../lib/feed'
import { getCurrentSession } from '../server/session'
import { readFeed } from '../server/feed'

export const Route = createFileRoute('/_app/feed/$id')({
  head: () => pageHead({
    title: 'Feed · Kylrix',
    description: 'Articles, forms, progress, and updates shared on Kylrix.',
    path: '/feed',
  }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      const cached = readCacheSync<FeedItem>('feed')?.items ?? []
      return {
        signedIn: Boolean(snapshot?.user),
        feed: cached,
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, feed] = await Promise.all([getCurrentSession(), readFeed({ data: { limit: 50 } })])
      return { signedIn: Boolean(user), feed, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, feed: [] as FeedItem[], offline: true, fromServer: false }
    }
  },
  component: FeedDetailRoute,
})

function FeedDetailRoute() {
  const { id } = Route.useParams()
  const data = Route.useLoaderData()
  return (
    <FeedPage
      initialRows={data.feed}
      initialFromServer={data.fromServer}
      initialOffline={data.offline}
      focusId={id}
    />
  )
}
