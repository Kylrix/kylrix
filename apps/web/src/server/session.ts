import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'

export type SessionUser = {
  id: string
  name: string
  email: string
  username: string | null
  image: string | null
}

export const getCurrentSession = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SessionUser | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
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
    }
  },
)
