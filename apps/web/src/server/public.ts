import { createServerFn } from '@tanstack/react-start'
import { readPublicArticle, readPublicIdea } from './public.server'

export type { PublicArticle } from '../lib/feed'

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

export const getPublicArticle = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => readPublicArticle(data.id))
