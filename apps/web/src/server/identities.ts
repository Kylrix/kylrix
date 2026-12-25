import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listIdentities_handler,
  __serverFn_listFirstPartyClients_handler,
  __serverFn_unlinkIdentity_validator,
  __serverFn_unlinkIdentity_handler,
  __serverFn_revokeAuthorizedApp_validator,
  __serverFn_revokeAuthorizedApp_handler,
  __serverFn_revokeAllAuthorizedApps_handler,
} from './identities.server'

export type {
  FirstPartyCliSession,
  LinkedIdentity,
  AuthorizedApp,
} from './identities.server'

export const listIdentities = createServerFn({ method: 'GET' }).handler(__serverFn_listIdentities_handler)
export const listFirstPartyClients = createServerFn({ method: 'GET' }).handler(__serverFn_listFirstPartyClients_handler)
export const unlinkIdentity = createServerFn({ method: 'POST' }).validator(__serverFn_unlinkIdentity_validator).handler(__serverFn_unlinkIdentity_handler)
export const revokeAuthorizedApp = createServerFn({ method: 'POST' }).validator(__serverFn_revokeAuthorizedApp_validator).handler(__serverFn_revokeAuthorizedApp_handler)
export const revokeAllAuthorizedApps = createServerFn({ method: 'POST' }).handler(__serverFn_revokeAllAuthorizedApps_handler)
