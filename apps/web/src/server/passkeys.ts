import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listPasskeys_handler,
  __serverFn_registerPasskey_validator,
  __serverFn_registerPasskey_handler,
  __serverFn_updatePasskey_validator,
  __serverFn_updatePasskey_handler,
  __serverFn_deletePasskey_validator,
  __serverFn_deletePasskey_handler,
  __serverFn_getPasskeyLoginStrategy_validator,
  __serverFn_getPasskeyLoginStrategy_handler,
  __serverFn_getPasskeyLoginOptions_validator,
  __serverFn_getPasskeyLoginOptions_handler,
  __serverFn_verifyPasskeyLogin_validator,
  __serverFn_verifyPasskeyLogin_handler,
} from './passkeys.server'

export type {
  RegisterPasskeyInput,
  UpdatePasskeyInput,
  DeletePasskeyInput,
  PasskeyLoginOptionsInput,
  VerifyPasskeyLoginInput,
} from './passkeys.server'

export const listPasskeys = createServerFn({ method: 'GET' }).handler(__serverFn_listPasskeys_handler)
export const registerPasskey = createServerFn({ method: 'POST' }).validator(__serverFn_registerPasskey_validator).handler(__serverFn_registerPasskey_handler)
export const updatePasskey = createServerFn({ method: 'POST' }).validator(__serverFn_updatePasskey_validator).handler(__serverFn_updatePasskey_handler)
export const deletePasskey = createServerFn({ method: 'POST' }).validator(__serverFn_deletePasskey_validator).handler(__serverFn_deletePasskey_handler)
export const getPasskeyLoginStrategy = createServerFn({ method: 'POST' }).validator(__serverFn_getPasskeyLoginStrategy_validator).handler(__serverFn_getPasskeyLoginStrategy_handler)
export const getPasskeyLoginOptions = createServerFn({ method: 'POST' }).validator(__serverFn_getPasskeyLoginOptions_validator).handler(__serverFn_getPasskeyLoginOptions_handler)
export const verifyPasskeyLogin = createServerFn({ method: 'POST' }).validator(__serverFn_verifyPasskeyLogin_validator).handler(__serverFn_verifyPasskeyLogin_handler)
