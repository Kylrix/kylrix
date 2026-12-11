import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  enforceApiIpShield,
  enforceCrawlerShield,
  isCrawlerOrBot,
  isKnownScannerProbe,
  isDisallowedScraper,
} from '@/lib/api/edge-shield';
import { KYLRIX_API_V1_BASE } from '@/sdk/api';

/**
 * KYLRIX APPLICATION LAYER PROTECTION
 * 
 * Defends against:
 * 1. Rapid reload storms (accidental double-clicks, broken code causing infinite reloads)
 * 2. Redirect loops (poorly-written auth guards bouncing between pages endlessly)
 * 3. API burst floods (client bugs firing the same request in a tight loop)
 * 4. Scanner/bot probe resource drainage on the server
 * 
 * Uses a lightweight cookie-based counter that requires zero database reads.
 */

const RELOAD_COOKIE = 'k_rld';
const REDIRECT_DEPTH_PARAM = '_rd';

// Read-only maintenance: reads keep working; writes and server actions get a
// retryable 503 so clients fall back to local state instead of mutating a
// database that is being migrated or snapshotted.
function maintenanceReadOnly(): boolean {
  const raw = (process.env.MAINTENANCE_MODE || '').trim().toLowerCase();
  return raw === 'read_only' || raw === 'readonly' || raw === 'true' || raw === '1';
}

const MAINTENANCE_EXEMPT_PREFIXES = [
  '/api/auth',
  '/api/v1/auth',
  '/api/v1/pairing',
  '/api/health',
  '/api/ready',
  '/api/webhooks',
  '/api/billing/webhook',
];

function maintenanceExempt(pathname: string): boolean {
  return MAINTENANCE_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function maintenanceResponse(pathname: string): NextResponse {
  const headers = {
    'Retry-After': '60',
    'Cache-Control': 'no-store, max-age=0',
    'X-Kylrix-Maintenance': 'read-only',
  };
  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'maintenance_read_only',
          message: 'Writes are paused for maintenance. Your changes stay local and sync when it ends.',
        },
      },
      { status: 503, headers },
    );
  }
  return new NextResponse(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Maintenance</title></head>
    <body style="display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#0a0a0a;color:#fff;font-family:system-ui">
      <div style="text-align:center;max-width:28rem">
        <h1 style="font-size:1.4rem;font-weight:800;margin-bottom:.5rem">Writes paused for maintenance</h1>
        <p style="opacity:.6;font-size:.9rem">Reads still work. Your edits stay on this device and sync when maintenance ends.</p>
      </div>
    </body></html>`,
    { status: 503, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

// Thresholds
const MAX_RAPID_RELOADS = 30;         // Max page loads within the window
const RELOAD_WINDOW_MS = 5_000;       // 5-second sliding window
const MAX_REDIRECT_DEPTH = 5;         // Max chained redirects before circuit-breaker fires

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // ── 0. Static Assets & File Extensions Instant Fast-Path (Zero compute overhead) ──
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/fonts') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // ── 1a. Maintenance read-only gate (before RSC/server-action fast path) ──
  const method = request.method.toUpperCase();
  const isWriteRequest =
    method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const isServerAction = request.headers.has('Next-Action');

  if (
    (isWriteRequest || isServerAction) &&
    !maintenanceExempt(pathname) &&
    maintenanceReadOnly()
  ) {
    return maintenanceResponse(pathname);
  }

  // ── 1. RSC Flight Pass-Through (Instant pass-through before parsing extra params) ──
  const isRscFlight =
    request.headers.get('RSC') === '1' ||
    request.headers.has('next-router-prefetch') ||
    request.headers.has('next-router-state-tree') ||
    request.headers.has('Next-Action') ||
    request.headers.get('accept')?.includes('text/x-component');

  if (isRscFlight) {
    return NextResponse.next();
  }

  // ── 2. Instant Scanner Probe & Exploit Rejection (Drops probe compute at Edge) ──
  if (isKnownScannerProbe(pathname)) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  }

  const searchParams = request.nextUrl.searchParams;

  // ── 2. API & MCP Surface Shielding (Programmatic Agents, Tools, and External Integrations) ──
  if (
    pathname.startsWith(KYLRIX_API_V1_BASE) ||
    pathname.startsWith('/api/mcp') ||
    pathname.startsWith('/api/dev') ||
    pathname.startsWith('/mcp')
  ) {
    // Exempt RFC 8628 pairing protocol from coarse edge IP burst blocks
    if (pathname.startsWith('/api/v1/pairing/')) {
      return NextResponse.next();
    }

    const shield = enforceApiIpShield(request);
    if (!shield.allowed) {
      return NextResponse.json(
        {
          error: 'edge_rate_limited',
          message: 'Too many API requests from this network. Retry shortly.',
          retry_after: shield.retryAfterSec,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(shield.retryAfterSec),
            'Cache-Control': 'no-store',
          },
        },
      );
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/api')) {
    return NextResponse.next();
  }

  // ── 3. Disallowed Scraper Bot Defense (Bulk Harvesters / Aggressive SEO Spiders) ──
  const userAgent = request.headers.get('user-agent');
  const isPublicDocOrInfoRoute =
    pathname === '/' ||
    pathname === '/pricing' ||
    pathname.startsWith('/docs') ||
    pathname.startsWith('/terms-of-service') ||
    pathname.startsWith('/privacy-policy') ||
    pathname.startsWith('/refund-policy') ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml';

  if (isDisallowedScraper(userAgent) && !isPublicDocOrInfoRoute) {
    return new NextResponse('Access Denied', {
      status: 403,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  }

  // ── 4. Universal Attribution & Referral Processing (?ref=...) ──
  const ref = searchParams.get('ref');
  let attributionCookieValue: string | null = null;

  if (ref) {
    const src = searchParams.get('src') || (ref.startsWith('agt_') ? 'agent' : (ref.startsWith('org_') ? 'org' : (ref.startsWith('cmp_') ? 'campaign' : 'user')));
    const origin = searchParams.get('origin') || 'direct';
    const attributionData = JSON.stringify({
      ref: String(ref).slice(0, 128),
      src,
      origin,
      timestamp: Date.now(),
    });
    // URI-encode so +/= in base64 survive cookie round-trips
    attributionCookieValue = encodeURIComponent(Buffer.from(attributionData).toString('base64'));
  }

  const attachAttribution = (response: NextResponse) => {
    if (!attributionCookieValue) return response;
    response.cookies.set({
      name: 'attribution_payload',
      value: attributionCookieValue,
      maxAge: 60 * 60 * 24 * 30, // 30 days
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      httpOnly: true,
    });
    return response;
  };

  // Root URL ('/') always renders the landing page — no redirects, signed in or not.
  if (pathname === '/' || pathname === '') {
    return attachAttribution(NextResponse.next());
  }

  // Handle deep link ?ref= query parameter stripping (URL hygiene)
  if (ref && pathname !== '/') {
    const cleanUrl = new URL(request.url);
    cleanUrl.searchParams.delete('ref');
    cleanUrl.searchParams.delete('src');
    cleanUrl.searchParams.delete('origin');

    return attachAttribution(NextResponse.redirect(cleanUrl));
  }

  // ─── CRAWLER & SCRAPER DEFENSE ON SHARED / PUBLIC PATHS ───
  const isSharedOrPublicRoute =
    pathname.startsWith('/idea/') ||
    pathname.startsWith('/flow/') ||
    pathname.startsWith('/goal/') ||
    pathname.startsWith('/form/') ||
    pathname.startsWith('/vault/') ||
    pathname.startsWith('/u/') ||
    pathname.startsWith('/moment/');

  if (isSharedOrPublicRoute && isCrawlerOrBot(userAgent)) {
    const shield = enforceCrawlerShield(request);
    if (!shield.allowed) {
      return new NextResponse(
        `<html><head><meta name="robots" content="noindex, nofollow"><title>Too Many Requests</title></head><body style="background:#0a0a0a;color:#fff;font-family:sans-serif;padding:2rem;text-align:center"><h2>Crawler Rate Limit Exceeded</h2><p>Slow down your requests.</p></body></html>`,
        {
          status: 429,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Retry-After': String(shield.retryAfterSec),
            'Cache-Control': 'public, max-age=300, s-maxage=300',
            'X-Robots-Tag': 'noindex, nofollow, noarchive',
          },
        },
      );
    }
  }

  // Instant Route Forwards (Legacy -> Canonical)
  const APP_NOTE_RESERVED = new Set([
    'shared', 'landing', 'admin', 'pitch', 'popout', 'notes', 'extensions', 'settings', 'api', 'test',
  ]);

  const legacyAppNote = pathname.match(/^\/app\/([^/]+)(?:\/(.*))?$/);
  if (legacyAppNote) {
    const [, segment, rest] = legacyAppNote;
    if (!APP_NOTE_RESERVED.has(segment)) {
      const targetPath = rest ? `/idea/${segment}/${rest}` : `/idea/${segment}`;
      const target = new URL(targetPath, request.url);
      target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 308);
    }
  }

  if (pathname.startsWith('/note/notes') || pathname.startsWith('/app/notes')) {
    const subPath = pathname.startsWith('/note/notes') 
      ? pathname.replace('/note/notes', '') 
      : pathname.replace('/app/notes', '');
    return NextResponse.redirect(new URL(`/app${subPath}`, request.url));
  }

  if (pathname.startsWith('/vault/dashboard')) {
    const subPath = pathname.replace('/vault/dashboard', '');
    return NextResponse.redirect(new URL(`/vault${subPath}`, request.url));
  }

  if (pathname === '/connect' || pathname === '/connect/') {
    return NextResponse.redirect(new URL('/app', request.url), 308);
  }

  // ─── REDIRECT LOOP DEFENSE ────────────────────────────────────────────
  const redirectDepth = parseInt(searchParams.get(REDIRECT_DEPTH_PARAM) || '0', 10);
  if (redirectDepth >= MAX_REDIRECT_DEPTH) {
    // Circuit breaker: stop the redirect chain, serve the page as-is
    const cleanUrl = request.nextUrl.clone();
    cleanUrl.searchParams.delete(REDIRECT_DEPTH_PARAM);
    const response = NextResponse.rewrite(cleanUrl);
    // Clear the counter so future navigation starts fresh
    return response;
  }

  // ─── RAPID RELOAD STORM DEFENSE ───────────────────────────────────────
  // Exempt pairing and direct login pairing redirection from rapid reload defense
  if (pathname.startsWith('/pair') || pathname.startsWith('/login')) {
    return NextResponse.next();
  }

  const now = Date.now();
  const reloadCookie = request.cookies.get(RELOAD_COOKIE)?.value;
  let reloadData: { count: number; windowStart: number } = { count: 0, windowStart: now };

  if (reloadCookie) {
    try {
      reloadData = JSON.parse(reloadCookie);
    } catch {
      // Corrupted cookie — reset
      reloadData = { count: 0, windowStart: now };
    }
  }

  // Check if we're still in the active window
  if (now - reloadData.windowStart < RELOAD_WINDOW_MS) {
    reloadData.count++;
  } else {
    // Window expired — start a new one
    reloadData = { count: 1, windowStart: now };
  }

  if (reloadData.count > MAX_RAPID_RELOADS) {
    // Throttle: return a 429 with a brief cooldown message (no automatic client-side reload loops)
    return new NextResponse(
      `<!DOCTYPE html>
      <html>
        <head><meta charset="utf-8"><title>Slow Down</title></head>
        <body style="display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#0a0a0a;color:#fff;font-family:system-ui">
          <div style="text-align:center">
            <h1 style="font-size:1.5rem;font-weight:800;margin-bottom:0.5rem">Too many requests</h1>
            <p style="opacity:0.5;font-size:0.9rem">Please wait a moment before navigating.</p>
          </div>
        </body>
      </html>`,
      {
        status: 429,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Retry-After': '5',
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  }

  // Proceed normally, updating the reload tracking cookie
  const response = NextResponse.next();
  response.cookies.set(RELOAD_COOKIE, JSON.stringify(reloadData), {
    path: '/',
    maxAge: Math.ceil(RELOAD_WINDOW_MS / 1000),
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });

  return response;
}

export const config = {
  matcher: [
    // Match all routes except static files, _next build assets, and file extensions
    '/((?!_next/static|_next/image|favicon|fonts|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|eot|css|js|map|json|txt|xml)$).*)'
  ],
};
