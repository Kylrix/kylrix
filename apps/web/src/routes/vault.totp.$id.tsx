import { createFileRoute } from '@tanstack/react-router'
import { PublicTotpView } from '../components/vault/PublicTotpView'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { getPublicTotpSecret } from '../server/vault'

// Legacy share links (/vault/totp/<id>#<key>) still carry the unlock fragment,
// so they render in place instead of redirecting (a redirect would drop it).
export const Route = createFileRoute('/vault/totp/$id')({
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
  component: PublicTotpPage,
})

function PublicTotpPage() {
  const { signedIn, secret, comments } = Route.useLoaderData()
  return <PublicTotpView secret={secret} signedIn={signedIn} comments={comments} />
}
