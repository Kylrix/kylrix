export enum PaymentMethod {
  CRYPTO = 'CRYPTO',
  CARD = 'CARD',
}

export type PaymentMethodId = 'CRYPTO' | 'CARD'

export type CheckoutGiftDetails = {
  recipientUserId: string
  recipientName?: string
  giftMessage?: string
}

export type CheckoutOptions = {
  couponId?: string | null
  discountPercent?: number | null
  adjustedAmountUsd?: number | null
  couponTitle?: string | null
  couponExpiresAt?: string | null
  couponRedemptionLimit?: number | null
  couponRedemptionCount?: number | null
}

export type CheckoutSession = {
  id: string
  url: string
  provider: PaymentMethod
  adapterId: string
}

export type CreateCheckoutInput = {
  planId: string
  userId: string
  countryCode: string
  months: number
  seats?: number | null
  email?: string
  giftDetails?: CheckoutGiftDetails
  options?: CheckoutOptions
  amountUsd: number
  notifyUrl: string
  redirectUrl: string
}

export type BillingProviderAdapter = {
  id: string
  method: PaymentMethod
  displayName: string
  isConfigured: () => boolean
  createCheckoutSession: (input: CreateCheckoutInput) => Promise<CheckoutSession>
  verifyTransaction?: (transactionId: string) => Promise<boolean>
}
