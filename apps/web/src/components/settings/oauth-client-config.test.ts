import { describe, expect, it } from 'vitest'
import {
  DEFAULT_OAUTH_SCOPES,
  OAUTH_CLIENT_TYPES,
  OAUTH_SCOPE_OPTIONS,
  isValidAbsoluteUri,
  oauthClientTypeOption,
  oauthScopeLabel,
  parseRedirectUriLines,
} from './oauth-client-config'

describe('oauth client config helpers', () => {
  it('looks up client types with a web fallback', () => {
    expect(oauthClientTypeOption('spa').value).toBe('spa')
    expect(oauthClientTypeOption('native').value).toBe('native')
    expect(oauthClientTypeOption('unknown' as never)).toBe(OAUTH_CLIENT_TYPES[0])
    expect(OAUTH_CLIENT_TYPES.map((option) => option.value)).toEqual(['web', 'spa', 'native'])
  })

  it('maps scope labels and humanizes unknown scopes', () => {
    expect(DEFAULT_OAUTH_SCOPES).toEqual(['openid', 'profile', 'email', 'offline_access'])
    expect(OAUTH_SCOPE_OPTIONS.length).toBeGreaterThan(0)
    expect(oauthScopeLabel('notes:read')).toBe('Read ideas')
    expect(oauthScopeLabel('openid')).toBe('Sign in with Kylrix')
    expect(oauthScopeLabel('custom:scope_name')).toBe('custom scope name')
  })

  it('parses redirect URI lines with trimming and deduplication', () => {
    expect(parseRedirectUriLines('')).toEqual([])
    expect(
      parseRedirectUriLines(
        '  https://app.example.com/cb  \r\nhttps://app.example.com/cb\n\nhttp://127.0.0.1:4321/cb\n',
      ),
    ).toEqual(['https://app.example.com/cb', 'http://127.0.0.1:4321/cb'])
  })

  it('validates absolute URIs', () => {
    expect(isValidAbsoluteUri('https://example.com/callback')).toBe(true)
    expect(isValidAbsoluteUri('yourapp://callback')).toBe(true)
    expect(isValidAbsoluteUri('not a url')).toBe(false)
    expect(isValidAbsoluteUri('')).toBe(false)
  })
})
