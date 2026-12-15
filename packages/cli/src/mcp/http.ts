import { toBearerCredential } from '@/lib/security/zero-knowledge';
import { normalizeBaseUrl } from '../config';
import { createFallbackFetch } from '../http';

export const MCP_HTTP_ENDPOINT_PATH = '/api/v1/mcp';
export const MCP_PROTOCOL_VERSION = '2024-11-05';

export class McpHttpError extends Error {
  status?: number;
  code?: number;
  data?: unknown;

  constructor(message: string, opts: { status?: number; code?: number; data?: unknown } = {}) {
    super(message);
    this.name = 'McpHttpError';
    this.status = opts.status;
    this.code = opts.code;
    this.data = opts.data;
  }
}

export interface McpHttpClientOptions {
  apiUrl: string;
  token?: string;
  fetch?: typeof fetch;
  endpointPath?: string;
}

export interface McpRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: any;
  error?: { code?: number; message?: string; data?: unknown };
}

export interface McpToolCallResult {
  content?: Array<{ type: string; text?: string; [key: string]: any }>;
  isError?: boolean;
  [key: string]: any;
}

function parseEventStreamResponse(text: string, requestId?: string | number): McpRpcResponse | null {
  const dataLines: string[] = [];
  let fallback: McpRpcResponse | null = null;

  const flush = () => {
    if (!dataLines.length) return null;
    const raw = dataLines.join('\n').trim();
    dataLines.length = 0;
    if (!raw || raw === '[DONE]') return null;
    try {
      const parsed = JSON.parse(raw) as McpRpcResponse;
      if (requestId !== undefined && parsed.id === requestId) return parsed;
      if (!fallback) fallback = parsed;
    } catch {}
    return null;
  };

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) {
      const matched = flush();
      if (matched) return matched;
      continue;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  const matched = flush();
  if (matched) return matched;
  return fallback;
}

function parseMcpResponseBody(
  text: string,
  contentType: string | null,
  requestId?: string | number,
): McpRpcResponse | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (
    contentType?.includes('text/event-stream') ||
    trimmed.startsWith('event:') ||
    trimmed.startsWith('data:')
  ) {
    return parseEventStreamResponse(trimmed, requestId);
  }
  try {
    return JSON.parse(trimmed) as McpRpcResponse;
  } catch {
    throw new McpHttpError('MCP server returned a non-JSON response');
  }
}

export function mcpEndpointFor(apiUrl: string): string {
  const base = normalizeBaseUrl(apiUrl);
  return `${base}${MCP_HTTP_ENDPOINT_PATH}`;
}

export class McpHttpClient {
  private readonly endpoint: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;
  private nextId = 1;

  constructor(options: McpHttpClientOptions) {
    const base = normalizeBaseUrl(options.apiUrl);
    this.endpoint = `${base}${options.endpointPath || MCP_HTTP_ENDPOINT_PATH}`;
    this.token = options.token;
    this.fetchImpl = options.fetch || createFallbackFetch(base);
  }

  getEndpoint(): string {
    return this.endpoint;
  }

  async request(
    method: string,
    params: Record<string, any> = {},
    opts: { notification?: boolean; signal?: AbortSignal } = {},
  ): Promise<any> {
    const id = opts.notification ? undefined : this.nextId++;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'User-Agent': 'kylrix-cli-mcp',
    };
    if (this.token) {
      headers.Authorization = `Bearer ${toBearerCredential(this.token)}`;
    }

    const body: Record<string, any> = {
      jsonrpc: '2.0',
      method,
      params,
    };
    if (id !== undefined) body.id = id;

    const res = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: opts.signal,
    });

    if (res.status === 202 || res.status === 204) return null;

    const text = await res.text().catch(() => '');
    let payload: McpRpcResponse | null = null;
    try {
      payload = parseMcpResponseBody(text, res.headers.get('content-type'), id);
    } catch (err) {
      if (!res.ok) {
        throw new McpHttpError(`MCP request failed with HTTP ${res.status}`, { status: res.status });
      }
      throw err;
    }

    if (!res.ok || payload?.error) {
      throw new McpHttpError(
        payload?.error?.message || `MCP request failed with HTTP ${res.status}`,
        {
          status: res.status,
          code: payload?.error?.code,
          data: payload?.error?.data,
        },
      );
    }

    return payload?.result ?? null;
  }

  async initialize(): Promise<any> {
    return this.request('initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: {
        name: 'kylrix-cli',
        version: '1.0.0',
      },
    });
  }

  async notifyInitialized(): Promise<void> {
    await this.request('notifications/initialized', {}, { notification: true }).catch(() => {});
  }

  async listTools(): Promise<any[]> {
    const result = await this.request('tools/list', {});
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  async callTool(name: string, args: Record<string, any> = {}): Promise<McpToolCallResult> {
    return this.request('tools/call', { name, arguments: args });
  }
}

export function mcpTextContent(result: McpToolCallResult | any): string {
  if (!result) return '';
  if (typeof result === 'string') return result;
  if (Array.isArray(result.content)) {
    return result.content
      .map((part: any) => (part?.type === 'text' ? String(part.text ?? '') : ''))
      .filter(Boolean)
      .join('\n');
  }
  if (typeof result.text === 'string') return result.text;
  return JSON.stringify(result);
}

export function parseMcpResultPayload<T = any>(result: McpToolCallResult | any): T {
  const text = mcpTextContent(result);
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}
