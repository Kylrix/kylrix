import { afterEach, describe, expect, it } from 'vitest';
import { createFallbackFetch, resolveReachableApiUrl } from './http';
import { McpHttpClient, mcpTextContent, parseMcpResultPayload } from './mcp/http';
import { getBaseUriPartitionKey, isDefaultCloudApiUrl } from './config';

const originalDisable = process.env.KYLRIX_DISABLE_FALLBACK;
const originalFallback = process.env.KYLRIX_FALLBACK_API_URL;

afterEach(() => {
  if (originalDisable === undefined) delete process.env.KYLRIX_DISABLE_FALLBACK;
  else process.env.KYLRIX_DISABLE_FALLBACK = originalDisable;
  if (originalFallback === undefined) delete process.env.KYLRIX_FALLBACK_API_URL;
  else process.env.KYLRIX_FALLBACK_API_URL = originalFallback;
});

describe('cloud base URI fallback', () => {
  it('aliases default cloud hosts to the default silo partition', () => {
    expect(getBaseUriPartitionKey('https://kylrix.space')).toBe('default');
    expect(getBaseUriPartitionKey('https://www.kylrix.space')).toBe('default');
    expect(getBaseUriPartitionKey('https://app.kylrix.workers.dev')).toBe('default');
    expect(isDefaultCloudApiUrl('https://www.kylrix.space')).toBe(true);
    expect(isDefaultCloudApiUrl('https://selfhost.example.com')).toBe(false);
  });

  it('retries default cloud requests against the Workers fallback on network failure', async () => {
    delete process.env.KYLRIX_DISABLE_FALLBACK;
    delete process.env.KYLRIX_FALLBACK_API_URL;
    const calls: string[] = [];
    const baseFetch: typeof fetch = async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push(url);
      if (url.startsWith('https://kylrix.space')) throw new Error('network down');
      return new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const wrapped = createFallbackFetch('https://kylrix.space', baseFetch);
    const res = await wrapped('https://kylrix.space/api/v1/mcp', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(calls).toEqual([
      'https://kylrix.space/api/v1/mcp',
      'https://app.kylrix.workers.dev/api/v1/mcp',
    ]);
  });

  it('retries 5xx responses and never rewrites custom self-host URLs', async () => {
    delete process.env.KYLRIX_DISABLE_FALLBACK;
    delete process.env.KYLRIX_FALLBACK_API_URL;
    const calls: string[] = [];
    const baseFetch: typeof fetch = async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push(url);
      if (url.startsWith('https://kylrix.space')) return new Response('bad gateway', { status: 502 });
      return new Response('ok', { status: 200 });
    };
    const wrapped = createFallbackFetch('https://kylrix.space', baseFetch);
    const res = await wrapped('https://kylrix.space/api/health');
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);

    const customCalls: string[] = [];
    const customFetch: typeof fetch = async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      customCalls.push(url);
      throw new Error('offline');
    };
    const customWrapped = createFallbackFetch('https://selfhost.example.com', customFetch);
    await expect(customWrapped('https://selfhost.example.com/api/health')).rejects.toThrow('offline');
    expect(customCalls).toEqual(['https://selfhost.example.com/api/health']);
  });

  it('resolves the reachable base URI by probing primary then fallback', async () => {
    const probes: string[] = [];
    const picked = await resolveReachableApiUrl('https://kylrix.space', {
      probe: async (url) => {
        probes.push(url);
        return url.includes('workers.dev');
      },
    });
    expect(picked).toBe('https://app.kylrix.workers.dev');
    expect(probes).toEqual(['https://kylrix.space', 'https://app.kylrix.workers.dev']);
  });
});

describe('McpHttpClient', () => {
  it('speaks JSON-RPC over the hosted MCP endpoint with bearer auth', async () => {
    const requests: Array<{ url: string; auth: string | null; body: any }> = [];
    const fetchMock: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const body = JSON.parse(String(init?.body || '{}'));
      const headers = new Headers(init?.headers);
      requests.push({ url, auth: headers.get('authorization'), body });
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'get_my_profile' }] } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const client = new McpHttpClient({
      apiUrl: 'https://example.test/api/v1',
      token: 'pat_example',
      fetch: fetchMock,
    });
    const tools = await client.listTools();
    expect(tools).toEqual([{ name: 'get_my_profile' }]);
    expect(requests[0].url).toBe('https://example.test/api/v1/mcp');
    expect(requests[0].auth).toBe('Bearer pat_example');
    expect(requests[0].body.method).toBe('tools/list');
  });

  it('parses SSE-framed responses and tool content payloads', async () => {
    const fetchMock: typeof fetch = async (input, init) => {
      const body = JSON.parse(String(init?.body || '{}'));
      const payload = JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ hello: 'world' }) }],
          isError: false,
        },
      });
      return new Response(`event: message\ndata: ${payload}\n\n`, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    };
    const client = new McpHttpClient({
      apiUrl: 'https://example.test',
      token: 'tok',
      fetch: fetchMock,
    });
    const result = await client.callTool('get_my_profile', {});
    expect(mcpTextContent(result)).toBe('{"hello":"world"}');
    expect(parseMcpResultPayload(result)).toEqual({ hello: 'world' });
  });
});
