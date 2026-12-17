#!/usr/bin/env node
/**
 * Node production server for self-hosted Kylrix.
 *
 * Serves the Vite client build from dist/client, forwards every other request
 * to the TanStack Start server bundle, and runs the in-process maintenance
 * scheduler. Used by the Docker image and by `pnpm start:selfhost`.
 */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { defaultDatabaseUrl, webRoot } from './scripts/selfhost-paths.mjs'

const port = Number(process.env.PORT || 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`[selfhost] Invalid PORT: ${process.env.PORT}`)
  process.exit(1)
}

process.env.NODE_ENV ||= 'production'
if (!process.env.SELFHOSTED && !process.env.SELFHOST_MODE) process.env.SELFHOSTED = 'true'
if (!process.env.TURSO_DATABASE_URL) process.env.TURSO_DATABASE_URL = defaultDatabaseUrl()

const defaultPublicUrl = `http://localhost:${port}`
const publicUrl = (
  process.env.APP_URL ||
  process.env.BETTER_AUTH_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  defaultPublicUrl
).replace(/\/+$/, '')
for (const key of [
  'APP_URL',
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_APP_URI',
  'NEXT_PUBLIC_ORIGIN',
]) {
  if (!process.env[key]) process.env[key] = publicUrl
}
if (!process.env.AUTH_EMAIL_PASSWORD_SIGNUP) process.env.AUTH_EMAIL_PASSWORD_SIGNUP = 'true'
if (!process.env.AUTH_PASSKEY_SIGNUP) process.env.AUTH_PASSKEY_SIGNUP = 'false'
if (!process.env.AUTH_PASSWORDLESS_MODE) process.env.AUTH_PASSWORDLESS_MODE = 'false'
if (!process.env.PRICING_TIERS_ENABLED) process.env.PRICING_TIERS_ENABLED = 'false'

const secret = process.env.BETTER_AUTH_SECRET || ''
if (secret.length < 32) {
  console.error(
    '[selfhost] BETTER_AUTH_SECRET must be set to a random string of at least 32 characters. ' +
      'Generate one with: openssl rand -hex 32',
  )
  process.exit(1)
}

const clientDir = path.join(webRoot, 'dist', 'client')
const serverEntryCandidates = [
  path.join(webRoot, 'dist', 'server', 'index.js'),
  path.join(webRoot, 'dist', 'server', 'server.js'),
]
const serverEntryPath = serverEntryCandidates.find((candidate) => fs.existsSync(candidate))
if (!serverEntryPath) {
  console.error(
    `[selfhost] Server bundle not found. Run "SELFHOST_BUILD=1 pnpm --filter @kylrix/web build" first (looked in ${path.join(webRoot, 'dist', 'server')}).`,
  )
  process.exit(1)
}

let loadedModule
try {
  loadedModule = await import(pathToFileURL(serverEntryPath).href)
} catch (error) {
  console.error('[selfhost] Failed to load server bundle:', error?.stack || error)
  process.exit(1)
}
const entry = loadedModule.default ?? loadedModule
const fetchHandler =
  typeof entry?.fetch === 'function'
    ? entry.fetch.bind(entry)
    : typeof entry === 'function'
      ? entry
      : typeof loadedModule.fetch === 'function'
        ? loadedModule.fetch.bind(loadedModule)
        : null
if (!fetchHandler) {
  console.error('[selfhost] Server bundle does not export a fetch handler.')
  process.exit(1)
}
const maintenanceTick =
  (typeof loadedModule.runMaintenanceTick === 'function' && loadedModule.runMaintenanceTick) ||
  (typeof entry?.runMaintenanceTick === 'function' && entry.runMaintenanceTick) ||
  null

const MIME_TYPES = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.eot': 'application/vnd.ms-fontobject',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
}

const STATIC_SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'cross-origin-opener-policy': 'same-origin-allow-popups',
  'cross-origin-resource-policy': 'same-origin',
  'x-dns-prefetch-control': 'off',
  'x-permitted-cross-domain-policies': 'none',
  'permissions-policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
}

function forwardedValue(header) {
  const raw = Array.isArray(header) ? header[0] : header
  return String(raw || '').split(',')[0].trim()
}

function isHttpsRequest(req) {
  return forwardedValue(req.headers['x-forwarded-proto']).toLowerCase() === 'https' || Boolean(req.socket.encrypted)
}

function resolveStaticPath(pathname) {
  if (!pathname || pathname.endsWith('/')) return null
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_serverFn/') ||
    pathname === '/mcp' ||
    pathname.startsWith('/.well-known/')
  ) {
    return null
  }
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const resolved = path.resolve(clientDir, `.${decoded}`)
  if (resolved !== clientDir && !resolved.startsWith(`${clientDir}${path.sep}`)) return null
  try {
    const stat = fs.statSync(resolved)
    return stat.isFile() ? { filePath: resolved, stat } : null
  } catch {
    return null
  }
}

function serveStatic(req, res, url, method) {
  const staticFile = resolveStaticPath(url.pathname)
  if (!staticFile) return false
  const { filePath, stat } = staticFile
  const ext = path.extname(filePath).toLowerCase()
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`
  const headers = {
    ...STATIC_SECURITY_HEADERS,
    'content-type': MIME_TYPES[ext] || 'application/octet-stream',
    'cache-control': url.pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300',
    etag,
    'last-modified': stat.mtime.toUTCString(),
  }
  if (isHttpsRequest(req)) headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains'
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    res.end()
    return true
  }
  headers['content-length'] = String(stat.size)
  res.writeHead(200, headers)
  if (method === 'HEAD') {
    res.end()
    return true
  }
  const stream = fs.createReadStream(filePath)
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    res.end()
  })
  stream.pipe(res)
  return true
}

async function nodeRequestToRequest(req) {
  const protocol = isHttpsRequest(req) ? 'https' : 'http'
  const host = forwardedValue(req.headers['x-forwarded-host']) || req.headers.host || `localhost:${port}`
  let url
  try {
    url = new URL(req.url || '/', `${protocol}://${host}`)
  } catch {
    url = new URL(req.url || '/', `http://localhost:${port}`)
  }

  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue
    if (key === 'connection' || key === 'keep-alive' || key === 'transfer-encoding' || key === 'upgrade') continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item)
    } else {
      headers.set(key, value)
    }
  }

  if (!headers.has('x-real-ip') && !headers.has('x-forwarded-for')) {
    const remote = req.socket.remoteAddress || ''
    if (remote) headers.set('x-real-ip', remote.replace(/^::ffff:/, ''))
  }

  const method = (req.method || 'GET').toUpperCase()
  const controller = new AbortController()
  req.on('aborted', () => controller.abort())
  let body
  if (method !== 'GET' && method !== 'HEAD') {
    body = Readable.toWeb(req)
  }
  return new Request(url, {
    method,
    headers,
    body,
    duplex: body ? 'half' : undefined,
    signal: controller.signal,
  })
}

async function sendWebResponse(response, res, method) {
  const headers = {}
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return
    headers[key] = value
  })
  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : response.headers.has('set-cookie')
        ? [response.headers.get('set-cookie')]
        : []
  if (setCookies.length > 0) headers['set-cookie'] = setCookies

  res.writeHead(response.status, headers)
  if (method === 'HEAD' || response.status === 204 || response.status === 304 || !response.body) {
    if (response.body && method === 'HEAD') {
      try {
        await response.body.cancel()
      } catch {}
    }
    res.end()
    return
  }
  const stream = Readable.fromWeb(response.body)
  await new Promise((resolve) => {
    stream.on('error', () => {
      if (!res.writableEnded) res.end()
      resolve()
    })
    res.on('close', resolve)
    res.on('finish', resolve)
    stream.pipe(res)
  })
}

const server = http.createServer(async (req, res) => {
  const method = (req.method || 'GET').toUpperCase()
  let url
  try {
    const protocol = isHttpsRequest(req) ? 'https' : 'http'
    const host = forwardedValue(req.headers['x-forwarded-host']) || req.headers.host || `localhost:${port}`
    url = new URL(req.url || '/', `${protocol}://${host}`)
  } catch {
    url = new URL(req.url || '/', `http://localhost:${port}`)
  }

  if (serveStatic(req, res, url, method)) return

  try {
    const request = await nodeRequestToRequest(req)
    const response = await fetchHandler(request, {}, undefined)
    await sendWebResponse(response, res, method)
  } catch (error) {
    if (!res.headersSent) {
      res.writeHead(500, {
        ...STATIC_SECURITY_HEADERS,
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      })
    }
    if (!res.writableEnded) {
      res.end(JSON.stringify({ error: 'internal_error' }))
    }
    console.error(
      `[selfhost] request failed: ${method} ${url.pathname}`,
      error instanceof Error ? error.stack || error.message : String(error),
    )
  }
})

server.requestTimeout = 120_000
server.headersTimeout = 65_000
server.keepAliveTimeout = 65_000

let maintenanceTimer = null
let maintenanceInFlight = false
function startMaintenance() {
  if (!maintenanceTick) return
  const run = async () => {
    if (maintenanceInFlight) return
    maintenanceInFlight = true
    try {
      await maintenanceTick()
    } catch (error) {
      console.error(
        '[selfhost] maintenance tick failed:',
        error instanceof Error ? error.message : String(error),
      )
    } finally {
      maintenanceInFlight = false
    }
  }
  const initial = setTimeout(run, 2_000)
  initial.unref?.()
  maintenanceTimer = setInterval(run, 60_000)
  maintenanceTimer.unref?.()
}

const bindHost = process.env.BIND_HOST || process.env.HOST || '0.0.0.0'
server.listen(port, bindHost, () => {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level: 'info',
      event: 'selfhost.listening',
      host: bindHost,
      port,
      publicUrl,
      database: process.env.TURSO_DATABASE_URL,
    }),
  )
  startMaintenance()
})

let shuttingDown = false
function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  if (maintenanceTimer) clearInterval(maintenanceTimer)
  console.log(
    JSON.stringify({ time: new Date().toISOString(), level: 'info', event: 'selfhost.shutdown', signal }),
  )
  server.close(() => process.exit(0))
  const force = setTimeout(() => {
    server.closeAllConnections?.()
    process.exit(1)
  }, 10_000)
  force.unref?.()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  console.error('[selfhost] unhandled rejection:', reason)
})
