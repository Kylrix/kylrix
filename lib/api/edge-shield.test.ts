import { describe, it, expect } from 'vitest';
import {
  enforceAuthAttemptShield,
  enforceAuthSignupShield,
  enforceAccountAuthShield,
  resetAccountAuthShield,
  enforcePublicShareShield,
} from './edge-shield';

function reqFor(ip: string): Request {
  return new Request('https://kylrix.space/api/v1/auth/signin', {
    headers: { 'x-vercel-forwarded-for': ip },
  });
}

describe('edge shield auth throttling', () => {
  it('blocks sign-in bursts from a single IP', () => {
    const req = reqFor('203.0.113.11');
    const results = Array.from({ length: 5 }, () => enforceAuthAttemptShield(req));
    expect(results.slice(0, 3).every((r) => r.allowed)).toBe(true);
    expect(results[4].allowed).toBe(false);
  });

  it('blocks signup floods from a single IP', () => {
    const req = reqFor('203.0.113.12');
    const results = Array.from({ length: 4 }, () => enforceAuthSignupShield(req));
    expect(results[3].allowed).toBe(false);
    if (!results[3].allowed) expect(results[3].retryAfterSec).toBeGreaterThan(0);
  });

  it('locks an account after repeated failures and clears on success', () => {
    const account = 'Victim@Example.com';
    const attempts = Array.from({ length: 5 }, () => enforceAccountAuthShield(account));
    expect(attempts.slice(0, 4).every((r) => r.allowed)).toBe(true);
    expect(attempts[4].allowed).toBe(false);

    resetAccountAuthShield(account);
    expect(enforceAccountAuthShield(account).allowed).toBe(true);
  });

  it('treats account identifiers case-insensitively', () => {
    const account = 'case-test@example.com';
    for (let i = 0; i < 4; i++) enforceAccountAuthShield(account);
    expect(enforceAccountAuthShield('CASE-TEST@example.com').allowed).toBe(false);
  });

  it('blocks public share-key brute-force bursts', () => {
    const req = reqFor('203.0.113.13');
    const results = Array.from({ length: 14 }, () => enforcePublicShareShield(req));
    expect(results[13].allowed).toBe(false);
  });
});
