import { createServerFn } from '@tanstack/react-start'

export const getDiscordConfig = createServerFn({ method: 'GET' }).handler(async () => {
  const applicationId =
    process.env.DISCORD_APPLICATION_ID || process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID || ''
  return { applicationId }
})
