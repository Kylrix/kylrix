import { createFileRoute } from '@tanstack/react-router'
import { PublicVaultView } from '../components/vault/PublicVaultView'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { getPublicVaultShareView } from '../server/vault'

export const Route = createFileRoute('/vault/$id/$')({
  head: () => ({ meta: [{ title: 'Shared item · Kylrix' }] }),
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
