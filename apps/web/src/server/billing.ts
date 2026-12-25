import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getBillingStatus_handler,
  __serverFn_resolveGiftRecipient_validator,
  __serverFn_resolveGiftRecipient_handler,
} from './billing.server'

export type {
  GiftRecipientLookup,
} from './billing.server'

export const getBillingStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getBillingStatus_handler)
export const resolveGiftRecipient = createServerFn({ method: 'POST' }).validator(__serverFn_resolveGiftRecipient_validator).handler(__serverFn_resolveGiftRecipient_handler)
