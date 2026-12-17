import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { rawAuth } from './auth'
import { isUserLocked } from './account-lock-store'

export type SessionUser = {
  id: string
  name: string
  email: string
  username: string | null
  image: string | null
  locked?: boolean
}

export const getCurrentSession = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SessionUser | null> => {
    const session = await rawAuth!.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    const username =
      'username' in session.user && typeof session.user.username === 'string'
        ? session.user.username
        : null
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      username,
      image: session.user.image ?? null,
      locked: await isUserLocked(session.user.id),
    }
  },
)
