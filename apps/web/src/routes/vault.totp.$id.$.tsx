import { createFileRoute } from '@tanstack/react-router'
import { ogImageUrl, pageHead, safePublicText } from '../lib/site-meta'
import { PublicTotpView } from '../components/vault/PublicTotpView'
import { listObjectComments } from '../server/comments'
import { getCurrentSession } from '../server/session'
import { getPublicTotpSecret } from '../server/vault'

// Legacy linked share links; the key lives after the id, so render in place.
export const Route = createFileRoute('/vault/totp/$id/$')({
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
  head: ({ loaderData, params }) => {
    const secret = loaderData?.secret ?? null
    const title =
      safePublicText(secret?.issuer, 60) ||
      safePublicText(secret?.accountName, 60) ||
      safePublicText(secret?.account, 60) ||
      'Shared auth code'
    const account = safePublicText(secret?.accountName, 48) || safePublicText(secret?.account, 48)
    const description = account
      ? `${account} · a live one-time code shared through Kylrix.`
      : 'A live one-time code shared through Kylrix.'
    return pageHead({
      title: `${title} · Kylrix`,
      description,
      path: `/vault/totp/${params.id}`,
      image: ogImageUrl({ kind: 'code', id: params.id }),
      imageAlt: title,
      type: 'article',
    })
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
