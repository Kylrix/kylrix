/**
 * Client IP extraction that only trusts forwarding headers when the deployment
 * opts in. When disabled every anonymous caller shares the `unknown` bucket, so
 * rate limiting fails closed instead of letting a caller rotate a spoofed
 * header to evade limits.
 */
function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return ''
  let trimmed = raw.trim()
  if (!trimmed) return ''
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(trimmed)
  if (bracketed) {
    trimmed = bracketed[1]
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(trimmed)) {
    trimmed = trimmed.slice(0, trimmed.lastIndexOf(':'))
  }
  if (!/^[0-9a-fA-F:.]+$/.test(trimmed)) return ''
  if (!trimmed.includes('.') && !trimmed.includes(':')) return ''
  return trimmed.slice(0, 64)
}

function proxyHeadersTrusted(): boolean {
  return process.env.KYLRIX_TRUST_PROXY_HEADERS !== 'false'
}

export function trustedClientIpFromHeaders(headers: Headers): string {
  if (!proxyHeadersTrusted()) return 'unknown'
  const direct = normalizeIp(
    headers.get('cf-connecting-ip') ||
      headers.get('x-real-ip') ||
      headers.get('true-client-ip'),
  )
  if (direct) return direct
  // The right-most hop is added by the trusted edge proxy; left-most entries
  // are client-supplied and trivially spoofed.
  const chain = headers.get('x-forwarded-for')
  if (chain) {
    const last = chain
      .split(',')
      .map((part) => normalizeIp(part))
      .filter(Boolean)
      .pop()
    if (last) return last
  }
  return 'unknown'
}

export function trustedClientIp(request: Request): string {
  return trustedClientIpFromHeaders(request.headers)
}
