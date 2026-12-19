import { createFileRoute } from '@tanstack/react-router'
import { ogImageUrl, pageHead, safePublicText } from '../lib/site-meta'
import { PublicVaultView } from '../components/vault/PublicVaultView'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { getPublicVaultShareView } from '../server/vault'

export const Route = createFileRoute('/vault/$id/$')({
  head: ({ loaderData, params }) => {
    const view = loaderData?.view
    const secret = view?.state === 'active' ? view.secret : null
    const title = safePublicText(secret?.name, 72) || 'Shared vault item'
    const description = secret
      ? `${secret.itemType} shared through Kylrix. Decrypts in memory only.`
      : 'A zero-exposure secret shared through Kylrix.'
    return pageHead({
      title: `${title} · Kylrix`,
      description,
      path: `/vault/${params.id}`,
      image: ogImageUrl({ kind: 'vault', id: params.id, version: secret?.updatedAt }),
      imageAlt: title,
      type: 'article',
    })
  },
  loader: async ({ params }) => {
    const [user, view] = await Promise.all([
      getCurrentSession().catch(() => null),
      getPublicVaultShareView({ data: { id: params.id } }).catch(
        () => ({ state: 'unavailable' as const }),
      ),
    ])
    const comments =
      view.state === 'active'
        ? await listObjectComments({
            data: { targetType: 'vault', targetId: view.secret.id },
          }).catch(() => [])
        : []
    return { signedIn: Boolean(user), view, comments }
  },
  component: LegacyPublicVaultPage,
})

function LegacyPublicVaultPage() {
  const { signedIn, view, comments } = Route.useLoaderData()
  const { _splat } = Route.useParams()
  return (
    <PublicVaultView
      view={view}
      legacyKey={_splat || undefined}
      signedIn={signedIn}
      comments={comments}
    />
  )
}
