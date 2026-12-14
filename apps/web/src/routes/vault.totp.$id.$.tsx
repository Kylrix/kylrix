import { createFileRoute } from '@tanstack/react-router'
import { PublicTotpView } from '../components/vault/PublicTotpView'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { getPublicTotpSecret } from '../server/vault'

// Legacy linked share links; the key lives after the id, so render in place.
export const Route = createFileRoute('/vault/totp/$id/$')({
  head: () => ({ meta: [{ title: 'Shared authenticator · Kylrix' }] }),
  loader: async ({ params }) => {
    const [user, secret] = await Promise.all([
      getCurrentSession().catch(() => null),
      getPublicTotpSecret({ data: { id: params.id } }).catch(() => null),
    ])
    const comments = secret
      ? await listObjectComments({ data: { targetType: 'totp', targetId: secret.id } }).catch(
          () => [],
        )
      : []
    return { signedIn: Boolean(user), secret, comments }
  },
  component: LinkedPublicTotpPage,
})

function LinkedPublicTotpPage() {
  const { signedIn, secret, comments } = Route.useLoaderData()
  const { _splat } = Route.useParams()
  return (
    <PublicTotpView
      secret={secret}
      keySegments={_splat ? _splat.split('/').filter(Boolean) : []}
      signedIn={signedIn}
      comments={comments}
    />
  )
}
