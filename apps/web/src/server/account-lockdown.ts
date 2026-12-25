import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getAccountLockdownStatus_handler,
  __serverFn_activateAccountLockdown_handler,
  __serverFn_verifyLockdownTwoFactor_validator,
  __serverFn_verifyLockdownTwoFactor_handler,
  __serverFn_getLockdownPasskeyOptions_handler,
  __serverFn_verifyLockdownPasskey_validator,
  __serverFn_verifyLockdownPasskey_handler,
  __serverFn_verifyLockdownMasterpass_validator,
  __serverFn_verifyLockdownMasterpass_handler,
  __serverFn_requestLockdownEmailCode_validator,
  __serverFn_requestLockdownEmailCode_handler,
  __serverFn_verifyLockdownEmailCode_validator,
  __serverFn_verifyLockdownEmailCode_handler,
} from './account-lockdown.server'

export type {
  LockdownFactor,
  AccountLockdownStatus,
} from './account-lockdown.server'

export const getAccountLockdownStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getAccountLockdownStatus_handler)
export const activateAccountLockdown = createServerFn({ method: 'POST' }).handler(__serverFn_activateAccountLockdown_handler)
export const verifyLockdownTwoFactor = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownTwoFactor_validator).handler(__serverFn_verifyLockdownTwoFactor_handler)
export const getLockdownPasskeyOptions = createServerFn({ method: 'POST' }).handler(__serverFn_getLockdownPasskeyOptions_handler)
export const verifyLockdownPasskey = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownPasskey_validator).handler(__serverFn_verifyLockdownPasskey_handler)
export const verifyLockdownMasterpass = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownMasterpass_validator).handler(__serverFn_verifyLockdownMasterpass_handler)
export const requestLockdownEmailCode = createServerFn({ method: 'POST' }).validator(__serverFn_requestLockdownEmailCode_validator).handler(__serverFn_requestLockdownEmailCode_handler)
export const verifyLockdownEmailCode = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownEmailCode_validator).handler(__serverFn_verifyLockdownEmailCode_handler)
