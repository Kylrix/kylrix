import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_verifyPairing_validator,
  __serverFn_verifyPairing_handler,
  __serverFn_approvePairing_validator,
  __serverFn_approvePairing_handler,
} from './pairing.server'

export type {
  PairingMetadata,
  PairingRequestInput,
  PairingLookupView,
  PairingExchange,
  PairingPeek,
} from './pairing.server'

export const verifyPairing = createServerFn({ method: 'GET' }).validator(__serverFn_verifyPairing_validator).handler(__serverFn_verifyPairing_handler)
export const approvePairing = createServerFn({ method: 'POST' }).validator(__serverFn_approvePairing_validator).handler(__serverFn_approvePairing_handler)
