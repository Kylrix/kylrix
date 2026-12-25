import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listTags_handler,
} from './tags.server'

export type {
  TagSummary,
} from './tags.server'

export const listTags = createServerFn({ method: 'GET' }).handler(__serverFn_listTags_handler)
