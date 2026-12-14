import { createServerFn } from '@tanstack/react-start'

export type AuthMethods = {
  google: boolean
  github: boolean
  agentid: boolean
}

export const getAuthMethods = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AuthMethods> => ({
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    agentid: Boolean(process.env.AGENTID_CLIENT_ID && process.env.AGENTID_CLIENT_SECRET),
  }),
)
