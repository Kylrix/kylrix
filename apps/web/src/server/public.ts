import { createServerFn } from '@tanstack/react-start'
import { readPublicIdea } from './public.server'

export type PublicIdea = {
  id: string
  title: string
  content: string
  tags: string[]
  updatedAt: string
}

export const getPublicIdea = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<PublicIdea | null> => readPublicIdea(data.id))
