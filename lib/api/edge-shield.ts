import type { NextRequest } from 'next/server';

/**
 * In-process edge shield — first line of defense before Appwrite rate-state writes.
 * Per serverless instance; pairs with DB-backed PAT limits in rate-limits.ts.
 */

export type ShieldVerdict =
  | { allowed: true; remaining?: number }
  | { allowed: false; retryAfterSec: number; reason: 'burst' | 'quota' | 'blocked'; tier: string };

type Bucket = {
  hits: number[];
  blockedUntil?: number;
};

const buckets = new Map<string, Bucket>();

const SHIELD_PRESETS = {
  /** Coarse IP ceiling for all /api/v1 traffic (middleware + guard). */
  apiIp: {
    windowMs: 60_000,
    max: 1_000,
    burstWindowMs: 5_000,
    burstMax: 200,
    blockMs: 60_000,
  },
  /** Unauthenticated API probes (missing/invalid bearer). */
  apiAnon: {
    windowMs: 60_000,
    max: 20,
    burstWindowMs: 5_000,
    burstMax: 8,
    blockMs: 300_000,
  },
  /** MCP handshake methods without auth (initialize, tools/list, ping). */
  mcpPublic: {
    windowMs: 60_000,
    max: 25,
    burstWindowMs: 5_000,
    burstMax: 10,
    blockMs: 300_000,
  },
  /** Short burst before DB incrementRowColumn (per PAT / user bucket). */
  patBurst: {
    windowMs: 5_000,
    max: 100,
    burstWindowMs: 1_000,
    burstMax: 50,
    blockMs: 45_000,
  },
  /** SSE session opens per IP. */
  mcpSseOpen: {
    windowMs: 60_000,
    max: 12,
    burstWindowMs: 10_000,
    burstMax: 6,
    blockMs: 180_000,
  },
  /** Scraper / crawler rate ceiling on public and shared pages. */
  crawlerRate: {
    windowMs: 60_000,
    max: 30,
    burstWindowMs: 5_000,
    burstMax: 8,
    blockMs: 180_000,
  },
  /** Credential sign-in / sign-up attempts per IP. */
  authAttempt: {
    windowMs: 60_000,
    max: 8,
    burstWindowMs: 10_000,
    burstMax: 3,
    blockMs: 600_000,
  },
  /** Account creation per IP (mass-signup guard). */
  authSignup: {
    windowMs: 3_600_000,
    max: 10,
    burstWindowMs: 60_000,
    burstMax: 3,
    blockMs: 1_800_000,
  },
  /** Per-identifier sign-in attempts (account lockout). */
  authAccount: {
    windowMs: 600_000,
    max: 6,
    burstWindowMs: 60_000,
    burstMax: 4,
    blockMs: 900_000,
  },
  /** Unauthenticated public share/secret resolution (share-key brute force). */
  publicShare: {
    windowMs: 60_000,
    max: 40,
    burstWindowMs: 5_000,
    burstMax: 12,
    blockMs: 300_000,
  },
} as const;

function pruneHits(hits: number[], windowMs: number, now: number) {
  return hits.filter((t) => now - t < windowMs);
}

function checkShield(
  key: string,
  preset: (typeof SHIELD_PRESETS)[keyof typeof SHIELD_PRESETS],
): ShieldVerdict {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { hits: [] };
    buckets.set(key, bucket);
  }

  if (bucket.blockedUntil && now < bucket.blockedUntil) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)),
      reason: 'blocked',
      tier: key,
    };
  }
  if (bucket.blockedUntil && now >= bucket.blockedUntil) {
    bucket.blockedUntil = undefined;
    bucket.hits = [];
  }

  bucket.hits.push(now);
  bucket.hits = pruneHits(bucket.hits, preset.windowMs, now);

  if (preset.burstWindowMs && preset.burstMax) {
    const burstCount = bucket.hits.filter((t) => now - t < preset.burstWindowMs).length;
    if (burstCount > preset.burstMax) {
      bucket.blockedUntil = now + preset.blockMs;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(preset.blockMs / 1000)),
        reason: 'burst',
        tier: key,
      };
    }
  }

  if (bucket.hits.length > preset.max) {
    bucket.blockedUntil = now + preset.blockMs;
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(preset.blockMs / 1000)),
      reason: 'quota',
      tier: key,
    };
  }

  return { allowed: true, remaining: preset.max - bucket.hits.length };
}

export function getClientIp(req: NextRequest | Request): string {
  // Prefer platform-managed headers. On Vercel, x-vercel-forwarded-for is set by
  // the edge and cannot be overridden by the client.
  const vercel = req.headers.get('x-vercel-forwarded-for');
  if (vercel) return normalizeIp(vercel.split(',')[0]);

  const cf = req.headers.get('cf-connecting-ip');
  if (cf) return normalizeIp(cf);

  const real = req.headers.get('x-real-ip');
  if (real) return normalizeIp(real);

  // Proxies append the address they saw, so the last hop is the one set by the
  // trusted proxy; the leftmost value is client-controlled and spoofable.
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded.split(',');
    return normalizeIp(hops[hops.length - 1]);
  }

  return 'unknown';
}

function normalizeIp(value: string | undefined | null): string {
  const cleaned = String(value || '').trim().replace(/[^\w.:[\]-]/g, '');
  return cleaned.slice(0, 64) || 'unknown';
}

export function enforceApiIpShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`api_ip:${ip}`, SHIELD_PRESETS.apiIp);
}

export function enforceApiAnonShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`api_anon:${ip}`, SHIELD_PRESETS.apiAnon);
}

export function enforceMcpPublicShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`mcp_pub:${ip}`, SHIELD_PRESETS.mcpPublic);
}

export function enforcePatBurstShield(patKey: string): ShieldVerdict {
  const safe = String(patKey || 'unknown').slice(0, 64);
  return checkShield(`pat_burst:${safe}`, SHIELD_PRESETS.patBurst);
}

export function enforceMcpSseOpenShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`mcp_sse:${ip}`, SHIELD_PRESETS.mcpSseOpen);
}

const BOT_USER_AGENTS = /bot|spider|crawl|scraper/i;
const SCANNER_PROBE_REGEX = /^\/(\.env|\.git|\.aws|\.docker|\.vscode|wp-admin|wp-login|wp-content|wp-includes|phpmyadmin|pma|admin(\/|$|\.php)|xmlrpc\.php|autoload\.php|eval-stdin|actuator|cgi-bin|solr|telescope|swagger|api-docs|boaform|setup\.cgi|shell|debug|phpinfo)/i;
// Only block aggressive bulk harvesters & SEO scrapers; legitimate AI engines (GPTBot, ClaudeBot, PerplexityBot, AnthropicAI) are explicitly allowed
const DISALLOWED_SCRAPERS = /Bytespider|PetalBot|Scrapy|CCBot|SemrushBot|AhrefsBot|DotBot|MJ12bot|MegaIndex/i;
const AI_DISCOVERY_BOTS = /GPTBot|ChatGPT-User|ClaudeBot|Claude-Web|AnthropicAI|PerplexityBot|cohere-ai|Google-Extended|Applebot-Extended/i;

export function isKnownScannerProbe(pathname: string): boolean {
  if (!pathname) return false;
  return SCANNER_PROBE_REGEX.test(pathname);
}

export function isAiBot(userAgent: string | null): boolean {
  if (!userAgent) return false;
  return AI_DISCOVERY_BOTS.test(userAgent);
}

export function isDisallowedScraper(userAgent: string | null): boolean {
  if (!userAgent) return false;
  if (isAiBot(userAgent)) return false;
  return DISALLOWED_SCRAPERS.test(userAgent);
}

export function isCrawlerOrBot(userAgent: string | null): boolean {
  if (!userAgent) return false;
  return BOT_USER_AGENTS.test(userAgent) || isAiBot(userAgent);
}

export function enforceCrawlerShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`crawler:${ip}`, SHIELD_PRESETS.crawlerRate);
}

export function enforceAuthAttemptShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`auth_ip:${ip}`, SHIELD_PRESETS.authAttempt);
}

export function enforceAuthSignupShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`auth_signup:${ip}`, SHIELD_PRESETS.authSignup);
}

export function enforcePublicShareShield(req: NextRequest | Request): ShieldVerdict {
  const ip = getClientIp(req);
  return checkShield(`public_share:${ip}`, SHIELD_PRESETS.publicShare);
}

/** Non-cryptographic stable key so account identifiers never sit raw in heap keys. */
function accountBucketKey(account: string): string {
  const value = String(account || '').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `auth_acct:${(hash >>> 0).toString(16)}:${value.length}`;
}

export function enforceAccountAuthShield(account: string): ShieldVerdict {
  return checkShield(accountBucketKey(account), SHIELD_PRESETS.authAccount);
}

/** Clear the per-account failure bucket after a verified sign-in. */
export function resetAccountAuthShield(account: string): void {
  buckets.delete(accountBucketKey(account));
}

export class EdgeShieldError extends Error {
  status = 429;
  code = 'edge_rate_limited';
  retryAfterSec: number;
  reason: 'burst' | 'quota' | 'blocked';
  tier: string;

  constructor(verdict: Extract<ShieldVerdict, { allowed: false }>) {
    super('Too many requests. Slow down and retry shortly.');
    this.retryAfterSec = verdict.retryAfterSec;
    this.reason = verdict.reason;
    this.tier = verdict.tier;
  }
}

export function assertShieldAllowed(verdict: ShieldVerdict): void {
  if (!verdict.allowed) {
    throw new EdgeShieldError(verdict);
  }
}

/** Periodic cleanup — server-only (unref'd to avoid holding serverless instances open). */
if (typeof window === 'undefined') {
  const edgeShieldTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      const stale =
        (!bucket.blockedUntil || now > bucket.blockedUntil) &&
        bucket.hits.every((t) => now - t > 120_000);
      if (stale) buckets.delete(key);
    }
  }, 300_000);
  if (edgeShieldTimer && typeof edgeShieldTimer.unref === 'function') {
    edgeShieldTimer.unref();
  }
}
