export const YEARLY_MONTHS_CHARGED = 10.5
export const PRO_PRICE_USD = 12
export const TEAMS_BASE_PRICE_USD = 60
export const TEAM_INCLUDED_SEATS = 5
export const TEAM_EXTRA_SEAT_PRICE_USD = 10
export const TEAM_MIN_SEATS = 5
export const TEAM_MAX_SEATS = 100

/** Legacy Team subscriptions stored seats <= 1 (flat plan); treat as grandfathered unlimited. */
export const LEGACY_TEAM_SEATS_THRESHOLD = 2

export function normalizeTeamSeats(value: number | null | undefined): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : TEAM_MIN_SEATS
  return Math.min(TEAM_MAX_SEATS, Math.max(TEAM_MIN_SEATS, parsed))
}

export function extraTeamSeats(seats: number | null | undefined): number {
  return Math.max(0, normalizeTeamSeats(seats) - TEAM_INCLUDED_SEATS)
}

export function teamMonthlyPriceUsd(seats: number | null | undefined): number {
  return Math.round((TEAMS_BASE_PRICE_USD + extraTeamSeats(seats) * TEAM_EXTRA_SEAT_PRICE_USD) * 100) / 100
}

export function roundUsd(value: number): number {
  return Math.round(value * 100) / 100
}

export function calculatePlanTotalUsd(
  monthlyUsd: number,
  months: number,
  seats?: number | null,
): number {
  const safeMonths = Math.max(1, Math.floor(months || 1))
  const monthly = Math.max(0, monthlyUsd) + (seats === undefined || seats === null ? 0 : extraTeamSeats(seats) * TEAM_EXTRA_SEAT_PRICE_USD)
  if (safeMonths >= 12) {
    const years = Math.floor(safeMonths / 12)
    const remainingMonths = safeMonths % 12
    return roundUsd(years * YEARLY_MONTHS_CHARGED * monthly + remainingMonths * monthly)
  }
  return roundUsd(monthly * safeMonths)
}

export function yearlyPlanPriceUsd(monthlyUsd: number): number {
  return roundUsd(YEARLY_MONTHS_CHARGED * monthlyUsd)
}

export function formatUsdPrice(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, '')
}
