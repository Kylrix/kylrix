import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_searchUsers_validator,
  __serverFn_searchUsers_handler,
} from './user-search.server'

export type {
  UserSearchResult,
  DirectoryUserRow,
} from './user-search.server'

export const searchUsers = createServerFn({ method: 'GET' }).validator(__serverFn_searchUsers_validator).handler(__serverFn_searchUsers_handler)
