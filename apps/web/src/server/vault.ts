import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getTotpSecrets_handler,
  __serverFn_getVaultKeychain_handler,
  __serverFn_getVaultSecrets_handler,
  __serverFn_createVaultSecret_validator,
  __serverFn_createVaultSecret_handler,
  __serverFn_updateVaultSecret_validator,
  __serverFn_updateVaultSecret_handler,
  __serverFn_deleteVaultSecret_validator,
  __serverFn_deleteVaultSecret_handler,
  __serverFn_setVaultSecretPublic_validator,
  __serverFn_setVaultSecretPublic_handler,
  __serverFn_getPublicVaultSecret_validator,
  __serverFn_getPublicVaultSecret_handler,
  __serverFn_getPublicVaultShareView_validator,
  __serverFn_getPublicVaultShareView_handler,
  __serverFn_createTotpSecret_validator,
  __serverFn_createTotpSecret_handler,
  __serverFn_updateTotpSecret_validator,
  __serverFn_updateTotpSecret_handler,
  __serverFn_migrateLegacyWorkspaceObject_validator,
  __serverFn_migrateLegacyWorkspaceObject_handler,
  __serverFn_deleteTotpSecret_validator,
  __serverFn_deleteTotpSecret_handler,
  __serverFn_setTotpSecretPublic_validator,
  __serverFn_setTotpSecretPublic_handler,
  __serverFn_getPublicTotpSecret_validator,
  __serverFn_getPublicTotpSecret_handler,
  __serverFn_createTotpTempShare_validator,
  __serverFn_createTotpTempShare_handler,
  __serverFn_consumeTotpTempShare_validator,
  __serverFn_consumeTotpTempShare_handler,
  __serverFn_createVaultKeychain_validator,
  __serverFn_createVaultKeychain_handler,
  __serverFn_saveVaultKeychain_validator,
  __serverFn_saveVaultKeychain_handler,
  __serverFn_prepareVaultShareDek_validator,
  __serverFn_prepareVaultShareDek_handler,
  __serverFn_prepareTotpShareDek_validator,
  __serverFn_prepareTotpShareDek_handler,
} from './vault.server'

export type {
  TotpSecretRow,
  VaultKeychainParams,
  VaultKeychainEntry,
  VaultSecretRow,
  PublicVaultShareView,
  PublicVaultSecret,
  PublicTotpSecret,
  VaultFieldKey,
} from './vault.server'

export const getTotpSecrets = createServerFn({ method: 'GET' }).handler(__serverFn_getTotpSecrets_handler)
export const getVaultKeychain = createServerFn({ method: 'GET' }).handler(__serverFn_getVaultKeychain_handler)
export const getVaultSecrets = createServerFn({ method: 'GET' }).handler(__serverFn_getVaultSecrets_handler)
export const createVaultSecret = createServerFn({ method: 'POST' }).validator(__serverFn_createVaultSecret_validator).handler(__serverFn_createVaultSecret_handler)
export const updateVaultSecret = createServerFn({ method: 'POST' }).validator(__serverFn_updateVaultSecret_validator).handler(__serverFn_updateVaultSecret_handler)
export const deleteVaultSecret = createServerFn({ method: 'POST' }).validator(__serverFn_deleteVaultSecret_validator).handler(__serverFn_deleteVaultSecret_handler)
export const setVaultSecretPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setVaultSecretPublic_validator).handler(__serverFn_setVaultSecretPublic_handler)
export const getPublicVaultSecret = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicVaultSecret_validator).handler(__serverFn_getPublicVaultSecret_handler)
export const getPublicVaultShareView = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicVaultShareView_validator).handler(__serverFn_getPublicVaultShareView_handler)
export const createTotpSecret = createServerFn({ method: 'POST' }).validator(__serverFn_createTotpSecret_validator).handler(__serverFn_createTotpSecret_handler)
export const updateTotpSecret = createServerFn({ method: 'POST' }).validator(__serverFn_updateTotpSecret_validator).handler(__serverFn_updateTotpSecret_handler)
export const migrateLegacyWorkspaceObject = createServerFn({ method: 'POST' }).validator(__serverFn_migrateLegacyWorkspaceObject_validator).handler(__serverFn_migrateLegacyWorkspaceObject_handler)
export const deleteTotpSecret = createServerFn({ method: 'POST' }).validator(__serverFn_deleteTotpSecret_validator).handler(__serverFn_deleteTotpSecret_handler)
export const setTotpSecretPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setTotpSecretPublic_validator).handler(__serverFn_setTotpSecretPublic_handler)
export const getPublicTotpSecret = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicTotpSecret_validator).handler(__serverFn_getPublicTotpSecret_handler)
export const createTotpTempShare = createServerFn({ method: 'POST' }).validator(__serverFn_createTotpTempShare_validator).handler(__serverFn_createTotpTempShare_handler)
export const consumeTotpTempShare = createServerFn({ method: 'POST' }).validator(__serverFn_consumeTotpTempShare_validator).handler(__serverFn_consumeTotpTempShare_handler)
export const createVaultKeychain = createServerFn({ method: 'POST' }).validator(__serverFn_createVaultKeychain_validator).handler(__serverFn_createVaultKeychain_handler)
export const saveVaultKeychain = createServerFn({ method: 'POST' }).validator(__serverFn_saveVaultKeychain_validator).handler(__serverFn_saveVaultKeychain_handler)
export const prepareVaultShareDek = createServerFn({ method: 'POST' }).validator(__serverFn_prepareVaultShareDek_validator).handler(__serverFn_prepareVaultShareDek_handler)
export const prepareTotpShareDek = createServerFn({ method: 'POST' }).validator(__serverFn_prepareTotpShareDek_validator).handler(__serverFn_prepareTotpShareDek_handler)
