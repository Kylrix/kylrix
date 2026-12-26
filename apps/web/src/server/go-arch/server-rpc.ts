import { getRequestHeaders } from '@tanstack/react-start/server'
import { getGoArchBackendUrl, isGoArchEnabled } from '../go-arch'

type ServerRpcMeta = {
  id?: string
  name?: string
  filename?: string
}

type ServerRpcEnvelope = {
  result?: unknown
  error?: unknown
  context?: unknown
}

type ServerRpcFn = (opts: any) => Promise<ServerRpcEnvelope>
type CreateServerRpc = (meta: ServerRpcMeta, splitImportFn: ServerRpcFn) => any

const FORWARDED_REQUEST_HEADERS = new Set([
  'cookie',
  'authorization',
  'x-api-key',
  'x-kylrix-agent-token',
  'x-mek',
  'x-request-id',
  'user-agent',
  'x-forwarded-for',
  'x-forwarded-proto',
  'x-forwarded-host',
  'x-real-ip',
  'accept-language',
  'origin',
  'referer',
])

function extractRequestHeaders(opts: any): Headers {
  const headers = new Headers()
  let source: Headers | undefined
  try {
    source = getRequestHeaders()
  } catch {
    source = opts?.request?.headers instanceof Headers ? opts.request.headers : undefined
  }
  if (!source) return headers
  for (const [name, value] of source) {
    if (!FORWARDED_REQUEST_HEADERS.has(name.toLowerCase())) continue
    headers.set(name, value)
  }
  return headers
}

export function wrapServerRpc(
  originalCreateServerRpc: CreateServerRpc,
  meta: ServerRpcMeta,
  splitImportFn: ServerRpcFn,
): any {
  if (!isGoArchEnabled()) return originalCreateServerRpc(meta, splitImportFn)

  const functionName = String(meta?.name || meta?.id || '')
  const wrapped: ServerRpcFn = async (opts) => {
    try {
      const headers = extractRequestHeaders(opts)
      headers.set('content-type', 'application/json')
      const response = await fetch(
        `${getGoArchBackendUrl()}/_kylrix/rpc/${encodeURIComponent(functionName)}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            data: opts?.data,
            method: opts?.method,
          }),
          signal: opts?.signal,
        },
      )
      const text = await response.text()
      let payload: any = null
      if (text) {
        try {
          payload = JSON.parse(text)
        } catch {
          payload = null
        }
      }
      if (!response.ok) {
        const message =
          typeof payload?.error === 'string'
            ? payload.error
            : typeof payload?.message === 'string'
              ? payload.message
              : `Go backend request failed (${response.status})`
        const error = new Error(message) as Error & { code?: string }
        if (typeof payload?.code === 'string') error.code = payload.code
        return { error }
      }
      if (payload && typeof payload === 'object' && 'error' in payload) {
        const message =
          typeof payload.error === 'string'
            ? payload.error
            : typeof payload.error?.message === 'string'
              ? payload.error.message
              : 'Go backend error'
        return { error: new Error(message) }
      }
      return {
        result:
          payload && typeof payload === 'object' && 'result' in payload ? payload.result : payload,
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Go backend unavailable'
      return { error: new Error(`Go backend request failed: ${message}`) }
    }
  }

  return originalCreateServerRpc(meta, wrapped)
}
