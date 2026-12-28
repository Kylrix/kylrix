import { createServerFn } from '@tanstack/react-start'
import { __serverFn_getCurrentSession_handler } from './session.server'

export type { SessionUser } from './session.server'

export const getCurrentSession = createServerFn({ method: 'GET' }).handler(
  __serverFn_getCurrentSession_handler,
)
