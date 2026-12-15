import * as readline from 'node:readline';
import { resolveEnvironment } from '../config';
import { McpHttpClient, McpHttpError } from './http';
import { MCP_TOOL_ENTRIES } from '@/lib/mcp/tool-catalog';

const LOCAL_TOOLS = MCP_TOOL_ENTRIES.map((t) => ({
  name: t.name,
  description: t.description,
  inputSchema: t.inputSchema,
}));

function localInitializeResult() {
  return {
    protocolVersion: '2024-11-05',
    capabilities: {
      tools: { listChanged: false },
    },
    serverInfo: {
      name: 'kylrix',
      version: '1.0.0',
    },
  };
}

export async function runStdioMcpServer(opts: { url?: string; token?: string; workspace?: string }) {
  const env = resolveEnvironment(opts);
  const mcp = new McpHttpClient({ apiUrl: env.apiUrl, token: env.token });

  // Stdio transport: read from stdin, write to stdout
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });

  const sendResponse = (response: any) => {
    process.stdout.write(JSON.stringify(response) + '\n');
  };

  const sendError = (id: string | number | null, code: number, message: string, data?: any) => {
    sendResponse({
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code, message, data },
    });
  };

  // Log diagnostics to stderr (never stdout to avoid corrupting JSON-RPC)
  console.error(`[kylrix-mcp] Starting Kylrix MCP stdio bridge -> ${mcp.getEndpoint()}`);
  if (!env.token) {
    console.error('[kylrix-mcp] No stored login found. Run `kylrix login` to authenticate this MCP bridge.');
  }

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let req: any;
    try {
      req = JSON.parse(trimmed);
    } catch {
      sendError(null, -32700, 'Parse error: Invalid JSON');
      return;
    }

    const { id, method, params } = req;

    // Notifications (no id)
    if (id === undefined || id === null) {
      if (method === 'notifications/initialized' || method === 'initialized') {
        if (env.token) await mcp.notifyInitialized();
      }
      return;
    }

    try {
      switch (method) {
        case 'initialize': {
          if (env.token) {
            try {
              const result = await mcp.initialize();
              sendResponse({ jsonrpc: '2.0', id, result });
              return;
            } catch (err: any) {
              console.error(`[kylrix-mcp] Hosted initialize failed, using local handshake: ${err?.message || err}`);
              if (err instanceof McpHttpError && err.status === 401) {
                sendResponse({
                  jsonrpc: '2.0',
                  id,
                  error: {
                    code: -32001,
                    message: 'Kylrix login is invalid or expired. Run `kylrix login`.',
                  },
                });
                return;
              }
            }
          }
          sendResponse({ jsonrpc: '2.0', id, result: localInitializeResult() });
          break;
        }

        case 'ping': {
          if (env.token) {
            try {
              const result = await mcp.request('ping', {});
              sendResponse({ jsonrpc: '2.0', id, result: result ?? {} });
              return;
            } catch {}
          }
          sendResponse({ jsonrpc: '2.0', id, result: {} });
          break;
        }

        case 'tools/list': {
          if (env.token) {
            try {
              const tools = await mcp.listTools();
              sendResponse({ jsonrpc: '2.0', id, result: { tools } });
              return;
            } catch (err: any) {
              console.error(`[kylrix-mcp] Remote tools/list failed, using bundled catalog: ${err?.message || err}`);
            }
          }
          sendResponse({ jsonrpc: '2.0', id, result: { tools: LOCAL_TOOLS } });
          break;
        }

        case 'tools/call': {
          const toolName = params?.name;
          const toolArgs = params?.arguments || {};
          if (!toolName) {
            sendError(id, -32602, 'Invalid params: tool name required');
            return;
          }
          if (!env.token) {
            sendResponse({
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: 'Not authenticated. Run `kylrix login` to authenticate MCP.' }],
                isError: true,
              },
            });
            return;
          }
          try {
            const result = await mcp.callTool(toolName, toolArgs);
            sendResponse({
              jsonrpc: '2.0',
              id,
              result: result && typeof result === 'object' ? result : {
                content: [{ type: 'text', text: String(result ?? '') }],
                isError: false,
              },
            });
          } catch (toolErr: any) {
            if (toolErr instanceof McpHttpError && toolErr.status === 401) {
              sendResponse({
                jsonrpc: '2.0',
                id,
                error: {
                  code: -32001,
                  message: 'Kylrix login is invalid or expired. Run `kylrix login`.',
                },
              });
              return;
            }
            sendResponse({
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: toolErr?.message || String(toolErr) }],
                isError: true,
              },
            });
          }
          break;
        }

        case 'resources/list':
        case 'prompts/list': {
          if (env.token) {
            const result = await mcp.request(method, params || {});
            sendResponse({ jsonrpc: '2.0', id, result });
          } else {
            sendResponse({
              jsonrpc: '2.0',
              id,
              result: method === 'resources/list' ? { resources: [] } : { prompts: [] },
            });
          }
          break;
        }

        default: {
          if (env.token) {
            const result = await mcp.request(method, params || {});
            sendResponse({ jsonrpc: '2.0', id, result });
          } else {
            sendError(id, -32601, `Method not found: ${method}`);
          }
          break;
        }
      }
    } catch (err: any) {
      if (err instanceof McpHttpError && err.code) {
        sendError(id, err.code, err.message, err.data);
      } else {
        sendError(id, -32603, `Internal error: ${err?.message || String(err)}`);
      }
    }
  });

  process.on('SIGINT', () => {
    console.error('[kylrix-mcp] Shutting down stdio bridge...');
    process.exit(0);
  });
}
