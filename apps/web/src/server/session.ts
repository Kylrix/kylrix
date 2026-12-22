import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { rawAuth } from './auth'
import { isUserLocked } from './account-lock-store'
import { resolveUserAvatar } from './avatars'
import { ensureUsernameForUser, ensureUsernameSchema } from './usernames'

export type SessionUser = {
  id: string
  name: string
  email: string
  username: string | null
  image: string | null
  emailVerified: boolean
  locked?: boolean
}

export const getCurrentSession = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SessionUser | null> => {
    const session = await rawAuth!.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    await ensureUsernameSchema().catch((error) => {
      console.warn(
        '[session] Failed to ensure username schema:',
        error instanceof Error ? error.message : error,
      )
    })
    const emailVerified = Boolean(
      'emailVerified' in session.user ? session.user.emailVerified : false,
    )
    let username: string | null = null
    if (emailVerified) {
      username =
        'username' in session.user &&
        typeof session.user.username === 'string' &&
        session.user.username.trim()
          ? session.user.username.trim()
          : null
      if (!username) {
        username = await ensureUsernameForUser({
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
        }).catch((error) => {
          console.warn(
            '[session] Failed to assign username:',
            error instanceof Error ? error.message : error,
          )
          return null
        })
      }
    }
    const [image, locked] = await Promise.all([
      resolveUserAvatar(session.user.id),
      isUserLocked(session.user.id),
    ])
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      username,
      image,
      emailVerified,
      locked,
    }
  },
)
