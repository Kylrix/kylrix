import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'
import type { RequestHandler } from '@tanstack/react-start/server'
import type { Register } from '@tanstack/react-router'

const startHandler = createStartHandler(defaultStreamHandler)
const CANONICAL_ORIGIN = 'https://kylrix.tech'

function requestHostname(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = forwarded || new URL(request.url).hostname
  return host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
}

const fetch: RequestHandler<Register> = (request, opts) => {
  const hostname = requestHostname(request)
  if (hostname === 'kylrix.space' || hostname.endsWith('.kylrix.space')) {
    const url = new URL(request.url)
    return Response.redirect(`${CANONICAL_ORIGIN}${url.pathname}${url.search}`, 308)
  }
  return startHandler(request, opts)
}

export default createServerEntry({ fetch })
