export type PaymentStatus =
  | 'awaiting_payment'
  | 'confirming'
  | 'completed'
  | 'underpaid'
  | 'expired'
  | 'failed'
  | 'cancelled'

export type PaymentNextActionCode =
  | 'open_checkout'
  | 'wait_for_provider_webhook'
  | 'top_up_or_restart'
  | 'restart_checkout'
  | 'none'

export type PaymentNextAction = {
  code: PaymentNextActionCode
  message: string
  url: string | null
  instructions: string[]
  pollAfterMs: number
  statusUrl: string
  refreshUrl: string
  cancelUrl: string
  resumeUrl: string
}

export type PaymentIntent = {
  id: string
  paymentId: string
  ledgerId: string
  plan: string
  planId: string
  months: number | null
  seats: number | null
  amountUsd: number
  amount: number
  currency: string
  amountRemainingUsd: number
  paidAmountUsd: number
  status: PaymentStatus
  provider: string
  providerAdapterId: string | null
  method: string | null
  hostedUrl: string | null
  url: string | null
  expiresAt: string | null
  pollAfterMs: number
  nextAction: PaymentNextAction
  instructions: string[]
  providerState: string | null
  couponId: string | null
  createdAt: string | null
  updatedAt: string | null
  completedAt: string | null
  cancelledAt: string | null
  resumedByPaymentId: string | null
  resumedFromPaymentId: string | null
  isGift: boolean
}

export type PaymentRowLike = {
  id: string
  paymentId: string
  userId?: string
  plan: string
  amountUsd: string
  amount?: number | null
  currency?: string | null
  status: string | null
  provider: string | null
  couponId: string | null
  metadata: string | null
  createdAt: string | null
  updatedAt: string | null
}

export const DEFAULT_PAYMENT_TTL_MS = 60 * 60 * 1000
export const PAYMENT_POLL_AWAITING_MS = 5_000
export const PAYMENT_POLL_CONFIRMING_MS = 3_000
export const PAYMENT_POLL_TERMINAL_MS = 0

const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'awaiting_payment',
  'confirming',
  'completed',
  'underpaid',
  'expired',
  'failed',
  'cancelled',
]

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return typeof value === 'string' && (PAYMENT_STATUSES as readonly string[]).includes(value)
}

export function parsePaymentMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export function mergePaymentMetadata(
  existing: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...existing }
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) next[key] = value
  }
  if (
    existing.paymentStatus === 'completed' &&
    patch.paymentStatus !== undefined &&
    patch.paymentStatus !== 'completed'
  ) {
    next.paymentStatus = 'completed'
    next.amountRemainingUsd = 0
    if (existing.paidAmountUsd !== undefined) next.paidAmountUsd = existing.paidAmountUsd
    if (existing.completedAt !== undefined) next.completedAt = existing.completedAt
    next.pollAfterMs = PAYMENT_POLL_TERMINAL_MS
    if (existing.nextAction !== undefined) next.nextAction = existing.nextAction
    if (existing.instructions !== undefined) next.instructions = existing.instructions
  }
  return next
}

export function pollAfterMsForStatus(status: PaymentStatus): number {
  if (status === 'awaiting_payment') return PAYMENT_POLL_AWAITING_MS
  if (status === 'confirming') return PAYMENT_POLL_CONFIRMING_MS
  return PAYMENT_POLL_TERMINAL_MS
}

function formatUsd(amount: number): string {
  return `$${Number.isFinite(amount) ? amount.toFixed(2) : '0.00'}`
}

function methodLabel(method: string | null | undefined, provider: string | null | undefined): string {
  const normalized = String(method ?? '').toUpperCase()
  if (normalized === 'CRYPTO') return 'crypto'
  if (normalized === 'CARD') return 'card'
  if (String(provider ?? '').toLowerCase() === 'blockbee') return 'crypto'
  if (['bachs', 'kelviq'].includes(String(provider ?? '').toLowerCase())) return 'card'
  return 'selected'
}

export function paymentApiBase(paymentId: string): string {
  return `/api/v1/billing/payments/${encodeURIComponent(paymentId)}`
}

export type NextActionInput = {
  status: PaymentStatus
  paymentId: string
  hostedUrl?: string | null
  amountUsd?: number | null
  amountRemainingUsd?: number | null
  paidAmountUsd?: number | null
  method?: string | null
  provider?: string | null
  providerState?: string | null
}

export function buildPaymentNextAction(input: NextActionInput): PaymentNextAction {
  const api = paymentApiBase(input.paymentId)
  const pollAfterMs = pollAfterMsForStatus(input.status)
  const hostedUrl = input.hostedUrl ?? null
  const base = {
    url: null as string | null,
    instructions: [] as string[],
    pollAfterMs,
    statusUrl: api,
    refreshUrl: `${api}/refresh`,
    cancelUrl: `${api}/cancel`,
    resumeUrl: `${api}/resume`,
  }
  const usd = Number.isFinite(Number(input.amountRemainingUsd))
    ? Number(input.amountRemainingUsd)
    : Number.isFinite(Number(input.amountUsd))
      ? Number(input.amountUsd)
      : 0

  switch (input.status) {
    case 'awaiting_payment':
      return {
        ...base,
        code: 'open_checkout',
        url: hostedUrl,
        message: hostedUrl
          ? `Open ${hostedUrl} and complete the ${methodLabel(input.method, input.provider)} payment for ${formatUsd(usd)}. The plan activates automatically when the provider sends a signed payment webhook.`
          : `Complete the ${methodLabel(input.method, input.provider)} payment for ${formatUsd(usd)}. The plan activates automatically when the provider sends a signed payment webhook.`,
        instructions: [
          ...(hostedUrl
            ? [`Open ${hostedUrl} in a browser and complete the ${methodLabel(input.method, input.provider)} payment.`]
            : ['No hosted checkout URL is stored; call refresh or resume to recover the payment flow.']),
          'Do not start a second payment while status changes to confirming; wait for the signed provider webhook.',
          `Poll GET ${api} (MCP get_billing_payment) after ${pollAfterMs} ms, or call POST ${api}/refresh (MCP refresh_billing_payment) for an out-of-band provider check.`,
          `If the payment expires or is cancelled, call POST ${api}/resume (MCP resume_billing_payment) to reopen or start a fresh checkout.`,
        ],
      }
    case 'confirming':
      return {
        ...base,
        code: 'wait_for_provider_webhook',
        message:
          'The provider reports payment in progress or paid. The signed provider webhook is authoritative and will activate the plan automatically; do not pay again.',
        instructions: [
          'Do not start another payment while status is confirming.',
          `Poll GET ${api} (MCP get_billing_payment) after ${pollAfterMs} ms.`,
          `Optionally call POST ${api}/refresh (MCP refresh_billing_payment) to ask the provider for its latest state; only the signed webhook completes fulfillment.`,
        ],
      }
    case 'completed':
      return {
        ...base,
        code: 'none',
        message: 'Payment completed and the plan is active. No further payment action is required.',
        instructions: ['The plan is active. No further payment action is required.'],
      }
    case 'underpaid': {
      const paid = Number.isFinite(Number(input.paidAmountUsd)) ? Number(input.paidAmountUsd) : null
      const remaining = Number.isFinite(Number(input.amountRemainingUsd))
        ? Number(input.amountRemainingUsd)
        : usd
      return {
        ...base,
        code: 'top_up_or_restart',
        message: `The provider reported an underpayment${paid !== null ? ` (received ${formatUsd(paid)})` : ''}. Remaining expected: ${formatUsd(remaining)}. Contact support or start a fresh checkout; a late completed signed webhook can still activate the plan.`,
        instructions: [
          'Do not treat this payment as completed.',
          `Call POST ${api}/resume (MCP resume_billing_payment) to start a fresh checkout, or contact support with paymentId ${input.paymentId}.`,
          `Poll GET ${api} in case a later signed webhook completes the payment.`,
        ],
      }
    }
    case 'expired':
      return {
        ...base,
        code: 'restart_checkout',
        message:
          'This checkout expired before payment completed. Call resume to start a fresh provider checkout with the same plan and method.',
        instructions: [
          `Call POST ${api}/resume (MCP resume_billing_payment) to create a fresh checkout.`,
          'A late signed webhook for the old checkout is still honored if the provider reports completion.',
        ],
      }
    case 'cancelled':
      return {
        ...base,
        code: 'restart_checkout',
        message:
          'This payment was cancelled locally. Call resume to start a fresh checkout; a late signed provider webhook for the old checkout remains authoritative.',
        instructions: [
          `Call POST ${api}/resume (MCP resume_billing_payment) to start a fresh checkout.`,
          'If you already completed payment at the hosted page, wait for the signed provider webhook; it can still activate the plan.',
        ],
      }
    case 'failed':
      return {
        ...base,
        code: 'restart_checkout',
        message:
          'The provider reported that this payment failed. Call resume to start a fresh checkout with the same plan and method.',
        instructions: [
          `Call POST ${api}/resume (MCP resume_billing_payment) to start a fresh checkout.`,
          `Check GET ${api} for providerState details before retrying.`,
        ],
      }
  }
}

export type PaymentStatePatchInput = NextActionInput & {
  providerState?: string | null
  expiresAt?: string | null
  completedAt?: string | null
  cancelledAt?: string | null
  lastCheckedAt?: string | null
  lastWebhookAt?: string | null
  resumedByPaymentId?: string | null
  resumedFromPaymentId?: string | null
  amountRemainingUsd?: number | null
  paidAmountUsd?: number | null
}

export function buildPaymentStatePatch(input: PaymentStatePatchInput): Record<string, unknown> {
  const nextAction = buildPaymentNextAction(input)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = {
    paymentStatus: input.status,
    nextAction,
    instructions: nextAction.instructions,
    pollAfterMs: nextAction.pollAfterMs,
    updatedAt: now,
  }
  if (input.hostedUrl !== undefined) patch.hostedUrl = input.hostedUrl
  if (input.expiresAt !== undefined) patch.expiresAt = input.expiresAt
  if (input.providerState !== undefined) patch.providerState = input.providerState
  if (input.amountUsd !== undefined) patch.amountUsd = input.amountUsd
  if (input.amountRemainingUsd !== undefined) patch.amountRemainingUsd = input.amountRemainingUsd
  if (input.paidAmountUsd !== undefined) patch.paidAmountUsd = input.paidAmountUsd
  if (input.lastCheckedAt !== undefined) patch.lastCheckedAt = input.lastCheckedAt
  if (input.lastWebhookAt !== undefined) patch.lastWebhookAt = input.lastWebhookAt
  if (input.resumedByPaymentId !== undefined) patch.resumedByPaymentId = input.resumedByPaymentId
  if (input.resumedFromPaymentId !== undefined) {
    patch.resumedFromPaymentId = input.resumedFromPaymentId
  }
  if (input.status === 'completed') {
    patch.completedAt = input.completedAt ?? now
    patch.amountRemainingUsd = 0
    patch.paidAmountUsd =
      input.paidAmountUsd ?? (Number.isFinite(Number(input.amountUsd)) ? Number(input.amountUsd) : 0)
  }
  if (input.status === 'cancelled') patch.cancelledAt = input.cancelledAt ?? now
  return patch
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value))
  return Number.isFinite(parsed) ? parsed : null
}

function rowAmount(row: PaymentRowLike): number {
  const numeric = numberOrNull(row.amount)
  if (numeric !== null && numeric > 0) return numeric
  const parsed = Number.parseFloat(String(row.amountUsd).replace(/[^0-9.-]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function inferMethod(provider: string | null | undefined, metadata: Record<string, unknown>): string | null {
  const stored = metadata.method
  if (typeof stored === 'string' && stored.trim()) return stored.trim().toUpperCase()
  const normalized = String(provider ?? metadata.providerAdapterId ?? metadata.provider ?? '').toLowerCase()
  if (normalized === 'blockbee' || normalized === 'stub') return 'CRYPTO'
  if (normalized === 'bachs' || normalized === 'kelviq') return 'CARD'
  return null
}

function mapRowStatus(
  rowStatus: string | null,
  metadataStatus: unknown,
): PaymentStatus {
  if (isPaymentStatus(metadataStatus)) return metadataStatus
  switch (String(rowStatus ?? '').toLowerCase()) {
    case 'completed':
    case 'complete':
    case 'paid':
    case 'success':
      return 'completed'
    case 'processing':
      return 'confirming'
    case 'underpaid':
      return 'underpaid'
    case 'expired':
      return 'expired'
    case 'failed':
    case 'error':
      return 'failed'
    case 'cancelled':
    case 'canceled':
      return 'cancelled'
    default:
      return 'awaiting_payment'
  }
}

function effectiveStatus(
  status: PaymentStatus,
  expiresAt: string | null,
  nowMs: number,
): PaymentStatus {
  if (status !== 'awaiting_payment' || !expiresAt) return status
  const expiresMs = new Date(expiresAt).getTime()
  if (Number.isFinite(expiresMs) && expiresMs <= nowMs) return 'expired'
  return status
}

export function buildPaymentIntentFromRows(rows: PaymentRowLike[]): PaymentIntent | null {
  if (rows.length === 0) return null
  const registry = rows.find((row) => row.id.startsWith('bbp_'))
  const primary = rows.find((row) => !row.id.startsWith('bbp_')) ?? registry ?? rows[0]

  const registryMeta = registry ? parsePaymentMetadata(registry.metadata) : {}
  const primaryMeta = parsePaymentMetadata(primary.metadata)
  const metadata: Record<string, unknown> =
    primary.id === registry?.id ? { ...registryMeta } : { ...registryMeta, ...primaryMeta }

  const amount = rowAmount(primary) || rowAmount(registry ?? primary)
  const expectedFromMeta = numberOrNull(metadata.expectedAmountUsd)
  const expectedAmount = amount > 0 ? amount : expectedFromMeta ?? 0
  const rawStatus = mapRowStatus(primary.status, metadata.paymentStatus)
  const expiresAt = typeof metadata.expiresAt === 'string' ? metadata.expiresAt : null
  const status = effectiveStatus(rawStatus, expiresAt, Date.now())
  const paidFromMeta = numberOrNull(metadata.paidAmountUsd) ?? 0
  const paidAmount =
    status === 'completed' ? paidFromMeta > 0 ? paidFromMeta : expectedAmount : paidFromMeta
  const remainingFromMeta = numberOrNull(metadata.amountRemainingUsd)
  const amountRemaining =
    status === 'completed'
      ? 0
      : remainingFromMeta !== null
        ? Math.max(0, remainingFromMeta)
        : Math.max(0, expectedAmount - paidAmount)
  const provider =
    primary.provider ||
    (typeof metadata.provider === 'string' ? metadata.provider : null) ||
    (typeof metadata.providerAdapterId === 'string' ? metadata.providerAdapterId : null) ||
    'unknown'
  const method = inferMethod(provider, metadata)
  const hostedUrl =
    typeof metadata.hostedUrl === 'string' && metadata.hostedUrl
      ? metadata.hostedUrl
      : typeof metadata.url === 'string' && metadata.url
        ? metadata.url
        : null
  const providerState =
    typeof metadata.providerState === 'string' ? metadata.providerState : null
  const nextAction = buildPaymentNextAction({
    status,
    paymentId: primary.paymentId,
    hostedUrl: hostedUrl ?? undefined,
    amountUsd: expectedAmount,
    amountRemainingUsd: amountRemaining,
    paidAmountUsd: paidAmount,
    method,
    provider,
    providerState,
  })

  const updatedCandidates = [primary.updatedAt, registry?.updatedAt].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  )
  const updatedAt =
    updatedCandidates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null
  const createdAt =
    (typeof metadata.createdAt === 'string' ? metadata.createdAt : null) ??
    primary.createdAt ??
    registry?.createdAt ??
    null

  return {
    id: primary.paymentId,
    paymentId: primary.paymentId,
    ledgerId: primary.id,
    plan: primary.plan || (typeof metadata.planId === 'string' ? metadata.planId : 'pro'),
    planId:
      (typeof metadata.planId === 'string' && metadata.planId) || primary.plan || 'pro',
    months: numberOrNull(metadata.months),
    seats: numberOrNull(metadata.seats),
    amountUsd: expectedAmount,
    amount: expectedAmount,
    currency: primary.currency || 'USD',
    amountRemainingUsd: amountRemaining,
    paidAmountUsd: paidAmount,
    status,
    provider,
    providerAdapterId:
      (typeof metadata.providerAdapterId === 'string' && metadata.providerAdapterId) ||
      (primary.provider && primary.provider !== 'manual' ? primary.provider : null),
    method,
    hostedUrl,
    url: hostedUrl,
    expiresAt,
    pollAfterMs: nextAction.pollAfterMs,
    nextAction,
    instructions: nextAction.instructions,
    providerState,
    couponId: primary.couponId ?? null,
    createdAt,
    updatedAt,
    completedAt: typeof metadata.completedAt === 'string' ? metadata.completedAt : null,
    cancelledAt: typeof metadata.cancelledAt === 'string' ? metadata.cancelledAt : null,
    resumedByPaymentId:
      typeof metadata.resumedByPaymentId === 'string' ? metadata.resumedByPaymentId : null,
    resumedFromPaymentId:
      typeof metadata.resumedFromPaymentId === 'string' ? metadata.resumedFromPaymentId : null,
    isGift: Boolean(metadata.giftRecipientId),
  }
}

export function buildPaymentIntentsFromRows(rows: PaymentRowLike[]): PaymentIntent[] {
  const groups = new Map<string, PaymentRowLike[]>()
  for (const row of rows) {
    const group = groups.get(row.paymentId)
    if (group) group.push(row)
    else groups.set(row.paymentId, [row])
  }
  const intents: PaymentIntent[] = []
  for (const group of groups.values()) {
    const intent = buildPaymentIntentFromRows(group)
    if (intent) intents.push(intent)
  }
  return intents
}
