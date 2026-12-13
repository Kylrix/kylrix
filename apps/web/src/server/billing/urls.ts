const CANONICAL_ORIGIN = 'https://kylrix.space'

function trimSlash(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function resolveBaseUrl(): string {
  const explicit = trimSlash(
    process.env.BILLING_CALLBACK_BASE_URL ?? process.env.BLOCKBEE_BILLING_BASE_URL ?? '',
  )
  if (explicit) {
    if (explicit.endsWith('/billing')) return explicit
    return `${explicit}/billing`
  }

  const appUrl = trimSlash(
    process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? '',
  )
  const base =
    appUrl && !appUrl.includes('localhost') && !appUrl.includes('127.0.0.1')
      ? appUrl
      : CANONICAL_ORIGIN

  if (base.endsWith('/billing')) return base
  return `${base}/billing`
}

export function resolveBillingNotifyUrl(): string {
  const override = trimSlash(process.env.BILLING_NOTIFY_URL ?? process.env.BLOCKBEE_NOTIFY_URL ?? '')
  if (override) return override
  return `${resolveBaseUrl()}/notify`
}

export function resolveBillingSuccessUrl(): string {
  const override = trimSlash(
    process.env.BILLING_SUCCESS_URL ?? process.env.BLOCKBEE_REDIRECT_URL ?? '',
  )
  if (override) return override
  return `${resolveBaseUrl()}/success`
}
