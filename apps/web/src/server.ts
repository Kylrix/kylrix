import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'
import type { RequestHandler } from '@tanstack/react-start/server'
import type { Register } from '@tanstack/react-router'

const startHandler = createStartHandler(defaultStreamHandler)
const CANONICAL_ORIGIN = 'https://kylrix.tech'

type AssetFetcher = { fetch: (request: Request) => Promise<Response> }
type WorkerEnv = { ASSETS?: AssetFetcher }

function requestHostname(request: Request): string {
  return new URL(request.url).hostname.toLowerCase().replace(/\.$/, '')
}

function isWorkerFirstAsset(pathname: string): boolean {
  return (
    pathname === '/favicon.ico' ||
    pathname === '/apple-touch-icon.png' ||
    pathname === '/logo.svg' ||
    pathname.startsWith('/brand/') ||
    pathname.startsWith('/assets/')
  )
}

const fetch: RequestHandler<Register> = async (request, opts) => {
  const url = new URL(request.url)
  const hostname = requestHostname(request)
  if (hostname === 'kylrix.space' || hostname.endsWith('.kylrix.space')) {
    return Response.redirect(`${CANONICAL_ORIGIN}${url.pathname}${url.search}`, 308)
  }
  const assets = (opts as unknown as WorkerEnv | undefined)?.ASSETS
  if (assets && isWorkerFirstAsset(url.pathname)) {
    const assetResponse = await assets.fetch(request)
    if (assetResponse.status !== 404) return assetResponse
  }
  return startHandler(request, opts)
}

export default createServerEntry({ fetch })
