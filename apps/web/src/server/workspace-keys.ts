import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getMyIdentityKey_handler,
  __serverFn_registerIdentityKey_validator,
  __serverFn_registerIdentityKey_handler,
  __serverFn_getWorkspaceKeyState_validator,
  __serverFn_getWorkspaceKeyState_handler,
  __serverFn_bootstrapWorkspaceKey_validator,
  __serverFn_bootstrapWorkspaceKey_handler,
  __serverFn_getWorkspaceKeyFanout_validator,
  __serverFn_getWorkspaceKeyFanout_handler,
  __serverFn_requestWorkspaceKeyGrant_validator,
  __serverFn_requestWorkspaceKeyGrant_handler,
  __serverFn_putWorkspaceKeyEnvelope_validator,
  __serverFn_putWorkspaceKeyEnvelope_handler,
  __serverFn_listWorkspaceObjectRewrapCandidates_validator,
  __serverFn_listWorkspaceObjectRewrapCandidates_handler,
  __serverFn_rewrapWorkspaceObjectDek_validator,
  __serverFn_rewrapWorkspaceObjectDek_handler,
} from './workspace-keys.server'

export type {
  IdentityKeyBundle,
  IdentityKeyContext,
  WorkspaceKeyEnvelopeView,
  WorkspaceKeyView,
  WorkspaceKeyState,
  WorkspaceKeyFanout,
  WorkspaceObjectRewrapKind,
  WorkspaceObjectRewrapCandidate,
  WorkspaceObjectRewrapCandidates,
} from './workspace-keys.server'

export const getMyIdentityKey = createServerFn({ method: 'GET' }).handler(__serverFn_getMyIdentityKey_handler)
export const registerIdentityKey = createServerFn({ method: 'POST' }).validator(__serverFn_registerIdentityKey_validator).handler(__serverFn_registerIdentityKey_handler)
export const getWorkspaceKeyState = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceKeyState_validator).handler(__serverFn_getWorkspaceKeyState_handler)
export const bootstrapWorkspaceKey = createServerFn({ method: 'POST' }).validator(__serverFn_bootstrapWorkspaceKey_validator).handler(__serverFn_bootstrapWorkspaceKey_handler)
export const getWorkspaceKeyFanout = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceKeyFanout_validator).handler(__serverFn_getWorkspaceKeyFanout_handler)
export const requestWorkspaceKeyGrant = createServerFn({ method: 'POST' }).validator(__serverFn_requestWorkspaceKeyGrant_validator).handler(__serverFn_requestWorkspaceKeyGrant_handler)
export const putWorkspaceKeyEnvelope = createServerFn({ method: 'POST' }).validator(__serverFn_putWorkspaceKeyEnvelope_validator).handler(__serverFn_putWorkspaceKeyEnvelope_handler)
export const listWorkspaceObjectRewrapCandidates = createServerFn({ method: 'GET' }).validator(__serverFn_listWorkspaceObjectRewrapCandidates_validator).handler(__serverFn_listWorkspaceObjectRewrapCandidates_handler)
export const rewrapWorkspaceObjectDek = createServerFn({ method: 'POST' }).validator(__serverFn_rewrapWorkspaceObjectDek_validator).handler(__serverFn_rewrapWorkspaceObjectDek_handler)
