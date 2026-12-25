import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listCollaboratorObjects_handler,
  __serverFn_listCollaboratorTokens_handler,
  __serverFn_createCollaboratorToken_validator,
  __serverFn_createCollaboratorToken_handler,
  __serverFn_revokeCollaboratorToken_validator,
  __serverFn_revokeCollaboratorToken_handler,
  __serverFn_updateCollaboratorToken_validator,
  __serverFn_updateCollaboratorToken_handler,
  __serverFn_listCollaboratorTokensForObject_validator,
  __serverFn_listCollaboratorTokensForObject_handler,
  __serverFn_recordVaultPruneAudit_validator,
  __serverFn_recordVaultPruneAudit_handler,
} from './access.server'

export type {
  CollaboratorPermission,
  ResourcePermission,
  CollabResource,
  AccessDecision,
  CollaboratorObjectOption,
} from './access.server'

export const listCollaboratorObjects = createServerFn({ method: 'GET' }).handler(__serverFn_listCollaboratorObjects_handler)
export const listCollaboratorTokens = createServerFn({ method: 'GET' }).handler(__serverFn_listCollaboratorTokens_handler)
export const createCollaboratorToken = createServerFn({ method: 'POST' }).validator(__serverFn_createCollaboratorToken_validator).handler(__serverFn_createCollaboratorToken_handler)
export const revokeCollaboratorToken = createServerFn({ method: 'POST' }).validator(__serverFn_revokeCollaboratorToken_validator).handler(__serverFn_revokeCollaboratorToken_handler)
export const updateCollaboratorToken = createServerFn({ method: 'POST' }).validator(__serverFn_updateCollaboratorToken_validator).handler(__serverFn_updateCollaboratorToken_handler)
export const listCollaboratorTokensForObject = createServerFn({ method: 'GET' }).validator(__serverFn_listCollaboratorTokensForObject_validator).handler(__serverFn_listCollaboratorTokensForObject_handler)
export const recordVaultPruneAudit = createServerFn({ method: 'POST' }).validator(__serverFn_recordVaultPruneAudit_validator).handler(__serverFn_recordVaultPruneAudit_handler)
