import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getAuthorizeGateStatus_handler,
  __serverFn_verifyAuthorizeGateTwoFactor_validator,
  __serverFn_verifyAuthorizeGateTwoFactor_handler,
  __serverFn_getAuthorizeGatePasskeyOptions_handler,
  __serverFn_verifyAuthorizeGatePasskey_validator,
  __serverFn_verifyAuthorizeGatePasskey_handler,
  __serverFn_verifyAuthorizeGateMasterpass_validator,
  __serverFn_verifyAuthorizeGateMasterpass_handler,
  __serverFn_requestAuthorizeGateCode_validator,
  __serverFn_requestAuthorizeGateCode_handler,
  __serverFn_verifyAuthorizeGateCode_validator,
  __serverFn_verifyAuthorizeGateCode_handler,
} from './authorize-gate.server'

export type {
  AuthorizeGateMethod,
  AuthorizeGateFactors,
  AuthorizeGateStatus,
} from './authorize-gate.server'

export const getAuthorizeGateStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getAuthorizeGateStatus_handler)
export const verifyAuthorizeGateTwoFactor = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGateTwoFactor_validator).handler(__serverFn_verifyAuthorizeGateTwoFactor_handler)
export const getAuthorizeGatePasskeyOptions = createServerFn({ method: 'POST' }).handler(__serverFn_getAuthorizeGatePasskeyOptions_handler)
export const verifyAuthorizeGatePasskey = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGatePasskey_validator).handler(__serverFn_verifyAuthorizeGatePasskey_handler)
export const verifyAuthorizeGateMasterpass = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGateMasterpass_validator).handler(__serverFn_verifyAuthorizeGateMasterpass_handler)
export const requestAuthorizeGateCode = createServerFn({ method: 'POST' }).validator(__serverFn_requestAuthorizeGateCode_validator).handler(__serverFn_requestAuthorizeGateCode_handler)
export const verifyAuthorizeGateCode = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGateCode_validator).handler(__serverFn_verifyAuthorizeGateCode_handler)
