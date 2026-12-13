import { createFileRoute } from '@tanstack/react-router'
import { PublicVaultView } from '../components/vault/PublicVaultView'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { getPublicVaultSecret } from '../server/vault'

export const Route = createFileRoute('/vault/$id/$')({
  head: () => ({ meta: [{ title: 'Shared item · Kylrix' }] }),
  loader: async ({ params }) => {
    const [user, secret] = await Promise.all([
      getCurrentSession().catch(() => null),
      getPublicVaultSecret({ data: { id: params.id } }).catch(() => null),
    ])
    const comments = secret
      ? await listObjectComments({ data: { targetType: 'vault', targetId: secret.id } }).catch(
          () => [],
        )
      : []
    return { signedIn: Boolean(user), secret, comments }
  },
  component: LegacyPublicVaultPage,
})

function LegacyPublicVaultPage() {
  const { signedIn, secret, comments } = Route.useLoaderData()
  const { _splat } = Route.useParams()
  return (
    <PublicVaultView
      secret={secret}
      legacyKey={_splat ? _splat.split('/')[0] : undefined}
      signedIn={signedIn}
      comments={comments}
    />
  )
}
