// Cached data stays on disk indefinitely. This window only decides when a
// background revalidation is worthwhile; realtime updates arrive separately.
export const LOCAL_FIRST_TTL_MS = 10 * 60_000
export const LOCAL_FIRST_RETRY_MS = 30_000
