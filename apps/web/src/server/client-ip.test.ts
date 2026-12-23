import { afterEach, describe, expect, it } from 'vitest'
import { trustedClientIp, trustedClientIpFromHeaders } from './client-ip'

const original = process.env.KYLRIX_TRUST_PROXY_HEADERS
afterEach(() => {
  if (original === undefined) delete process.env.KYLRIX_TRUST_PROXY_HEADERS
  else process.env.KYLRIX_TRUST_PROXY_HEADERS = original
})

function headers(values: Record<string, string>) {
  return new Headers(values)
}

describe('trustedClientIpFromHeaders', () => {
  it('fails closed when proxy headers are untrusted', () => {
    process.env.KYLRIX_TRUST_PROXY_HEADERS = 'false'
    expect(trustedClientIpFromHeaders(headers({ 'cf-connecting-ip': '1.2.3.4' }))).toBe('unknown')
  })

  it('prefers direct edge headers and normalizes ip formats', () => {
    delete process.env.KYLRIX_TRUST_PROXY_HEADERS
    expect(trustedClientIpFromHeaders(headers({ 'cf-connecting-ip': ' 1.2.3.4 ' }))).toBe('1.2.3.4')
    expect(trustedClientIpFromHeaders(headers({ 'x-real-ip': '1.2.3.4:8080' }))).toBe('1.2.3.4')
    expect(trustedClientIpFromHeaders(headers({ 'true-client-ip': '[2001:db8::1]:443' }))).toBe('2001:db8::1')
    expect(trustedClientIpFromHeaders(headers({ 'cf-connecting-ip': 'not an ip' }))).toBe('unknown')
  })

  it('uses the right-most valid forwarded hop', () => {
    expect(
      trustedClientIpFromHeaders(
        headers({ 'x-forwarded-for': 'spoofed, 10.0.0.1, 203.0.113.9' }),
      ),
    ).toBe('203.0.113.9')
    expect(
      trustedClientIpFromHeaders(headers({ 'x-forwarded-for': 'spoofed, bad value' })),
    ).toBe('unknown')
  })

  it('returns unknown for empty or invalid chains', () => {
    expect(trustedClientIpFromHeaders(headers({}))).toBe('unknown')
    expect(trustedClientIpFromHeaders(headers({ 'x-forwarded-for': 'bad value' }))).toBe('unknown')
    expect(trustedClientIpFromHeaders(headers({ 'cf-connecting-ip': ':::' }))).toBe(':::')
    expect(trustedClientIpFromHeaders(headers({ 'cf-connecting-ip': 'deadbeef' }))).toBe('unknown')
    expect(
      trustedClientIpFromHeaders(headers({ 'x-forwarded-for': '1.2.3.4,   , 5.6.7.8' })),
    ).toBe('5.6.7.8')
  })
})

describe('trustedClientIp', () => {
  it('reads headers from a Request', () => {
    process.env.KYLRIX_TRUST_PROXY_HEADERS = 'true'
    const request = new Request('https://example.test', { headers: { 'cf-connecting-ip': '9.9.9.9' } })
    expect(trustedClientIp(request)).toBe('9.9.9.9')
  })
})
