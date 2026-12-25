import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listSearchUsers_handler,
  __serverFn_searchAll_validator,
  __serverFn_searchAll_handler,
} from './search.server'

export type {
  SearchHitKind,
  SearchHit,
  SearchResponse,
  SearchUserCacheRow,
} from './search.server'

export const listSearchUsers = createServerFn({ method: 'GET' }).handler(__serverFn_listSearchUsers_handler)
export const searchAll = createServerFn({ method: 'GET' }).validator(__serverFn_searchAll_validator).handler(__serverFn_searchAll_handler)
