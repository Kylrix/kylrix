import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getSponsorPageData_handler,
  __serverFn_createSponsorshipCheckout_validator,
  __serverFn_createSponsorshipCheckout_handler,
} from './sponsorship.server'

export type {
  Sponsorship,
  UserBadge,
  SponsorPageData,
  SponsorshipCheckoutResult,
} from './sponsorship.server'

export const getSponsorPageData = createServerFn({ method: 'GET' }).handler(__serverFn_getSponsorPageData_handler)
export const createSponsorshipCheckout = createServerFn({ method: 'POST' }).validator(__serverFn_createSponsorshipCheckout_validator).handler(__serverFn_createSponsorshipCheckout_handler)
