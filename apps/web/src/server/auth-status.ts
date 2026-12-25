import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_checkEmailAuthStatus_validator,
  __serverFn_checkEmailAuthStatus_handler,
} from './auth-status.server'

export type {
  EmailAuthStatus,
} from './auth-status.server'

export const checkEmailAuthStatus = createServerFn({ method: 'GET' }).validator(__serverFn_checkEmailAuthStatus_validator).handler(__serverFn_checkEmailAuthStatus_handler)
