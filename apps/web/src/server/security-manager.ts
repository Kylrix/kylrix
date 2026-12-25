import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getSecurityManager_handler,
  __serverFn_scanTokenActivity_handler,
  __serverFn_reportTokenLeak_validator,
  __serverFn_reportTokenLeak_handler,
  __serverFn_restrictTokenScopes_validator,
  __serverFn_restrictTokenScopes_handler,
  __serverFn_revokeTokenRemotely_validator,
  __serverFn_revokeTokenRemotely_handler,
} from './security-manager.server'

export type {
  SecurityStatus,
  RiskLevel,
  TokenSecurityState,
  SecurityEvent,
  SecurityTokenItem,
  SecurityEndpoint,
  SecurityManagerOverview,
} from './security-manager.server'

export const getSecurityManager = createServerFn({ method: 'GET' }).handler(__serverFn_getSecurityManager_handler)
export const scanTokenActivity = createServerFn({ method: 'POST' }).handler(__serverFn_scanTokenActivity_handler)
export const reportTokenLeak = createServerFn({ method: 'POST' }).validator(__serverFn_reportTokenLeak_validator).handler(__serverFn_reportTokenLeak_handler)
export const restrictTokenScopes = createServerFn({ method: 'POST' }).validator(__serverFn_restrictTokenScopes_validator).handler(__serverFn_restrictTokenScopes_handler)
export const revokeTokenRemotely = createServerFn({ method: 'POST' }).validator(__serverFn_revokeTokenRemotely_validator).handler(__serverFn_revokeTokenRemotely_handler)
