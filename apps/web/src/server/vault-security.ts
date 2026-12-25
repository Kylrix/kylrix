import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getVaultSecurityStatus_handler,
  __serverFn_ensureManagedConvenience_validator,
  __serverFn_ensureManagedConvenience_handler,
  __serverFn_ensureVaultProvisioned_validator,
  __serverFn_ensureVaultProvisioned_handler,
  __serverFn_resolveConvenienceMek_validator,
  __serverFn_resolveConvenienceMek_handler,
  __serverFn_enableManagedConvenience_validator,
  __serverFn_enableManagedConvenience_handler,
  __serverFn_disableManagedConvenience_validator,
  __serverFn_disableManagedConvenience_handler,
} from './vault-security.server'

export type {
  VaultSecurityStatus,
} from './vault-security.server'

export const getVaultSecurityStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getVaultSecurityStatus_handler)
export const ensureManagedConvenience = createServerFn({ method: 'POST' }).validator(__serverFn_ensureManagedConvenience_validator).handler(__serverFn_ensureManagedConvenience_handler)
export const ensureVaultProvisioned = createServerFn({ method: 'POST' }).validator(__serverFn_ensureVaultProvisioned_validator).handler(__serverFn_ensureVaultProvisioned_handler)
export const resolveConvenienceMek = createServerFn({ method: 'POST' }).validator(__serverFn_resolveConvenienceMek_validator).handler(__serverFn_resolveConvenienceMek_handler)
export const enableManagedConvenience = createServerFn({ method: 'POST' }).validator(__serverFn_enableManagedConvenience_validator).handler(__serverFn_enableManagedConvenience_handler)
export const disableManagedConvenience = createServerFn({ method: 'POST' }).validator(__serverFn_disableManagedConvenience_validator).handler(__serverFn_disableManagedConvenience_handler)
