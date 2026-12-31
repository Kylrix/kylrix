import * as readline from 'node:readline';
import { getClient } from '../client';
import {
  AGENT_GUIDE_SERVER_INSTRUCTIONS,
  buildAgentGuide,
} from '@kylrix/protocol';
import { MCP_TOOL_ENTRIES } from '@/lib/mcp/tool-catalog';
import {
  shouldUseAetMode,
  resolveAetToken,
  warnIfAetFromFlag,
  noAgentKeyMessage,
} from '../aet/token';
import {
  openAetSession,
  listAetVaultItems,
  getAetVaultItem,
  listAetTotpItems,
  getAetTotpItem,
  type AetSession,
} from '../aet/session';

type StdioMcpOptions = {
  url?: string;
  token?: string;
  agentToken?: string;
  workspace?: string;
};

const AET_READ_TOOLS = new Set([
  'list_vault_items',
  'get_vault_item',
  'list_authenticators',
  'get_authenticator',
]);

async function callAetReadTool(
  session: AetSession,
  toolName: string,
  args: Record<string, any>,
  defaultWorkspace?: string,
): Promise<any> {
  const workspaceId =
    typeof args.workspaceId === 'string' && args.workspaceId.trim()
      ? args.workspaceId.trim()
      : defaultWorkspace;

  switch (toolName) {
    case 'list_vault_items':
      return listAetVaultItems(session, {
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        workspaceId,
        format: typeof args.format === 'string' ? args.format : null,
        pure: args.pure === true,
      });
    case 'get_vault_item':
      return getAetVaultItem(session, String(args.id ?? ''), {
        format: typeof args.format === 'string' ? args.format : null,
        pure: args.pure === true,
      });
    case 'list_authenticators':
      return listAetTotpItems(session, {
        limit: typeof args.limit === 'number' ? args.limit : undefined,
        workspaceId,
      });
    case 'get_authenticator':
      return getAetTotpItem(session, String(args.id ?? ''));
    default:
      throw new Error(`Unsupported private-mode tool: ${toolName}`);
  }
}

export async function runStdioMcpServer(opts: StdioMcpOptions) {
  const aetMode = shouldUseAetMode(opts);
  let session: AetSession | null = null;
  let client: ReturnType<typeof getClient>;

  if (aetMode) {
    let resolved: ReturnType<typeof resolveAetToken> = null;
    try {
      resolved = resolveAetToken(opts);
    } catch (err: any) {
      console.error(`[kylrix-mcp] ${err?.message || String(err)}`);
      process.exit(1);
    }
    if (!resolved) {
      console.error(`[kylrix-mcp] ${noAgentKeyMessage()}`);
      process.exit(1);
    }
    warnIfAetFromFlag(resolved);
    session = await openAetSession(resolved.token, {
      url: opts.url,
      workspace: opts.workspace,
    });
    // The visible part of the agent key only authenticates forwarded tools;
    // secret reads below are decrypted locally and never sent to the server.
    client = session.client;
  } else {
    client = getClient(opts);
  }

  const closeSession = () => {
    try {
      session?.close();
    } catch {}
    session = null;
  };
  process.on('exit', closeSession);

  // Stdio transport: read from stdin, write to stdout
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });

  const sendResponse = (response: any) => {
    process.stdout.write(JSON.stringify(response) + '\n');
  };

  let remoteToolsPromise: Promise<any[] | null> | null = null;
  const loadTools = async (): Promise<any[]> => {
    if (!remoteToolsPromise) {
      remoteToolsPromise = client.mcp
        .listTools()
        .then((raw: any) => {
          const result = raw?.result ?? raw;
          const tools = result?.tools ?? raw?.tools ?? raw?.data?.tools;
          return Array.isArray(tools) && tools.length > 0 ? tools : null;
        })
        .catch((err: any) => {
          console.error(`[kylrix-mcp] Remote tools/list unavailable, using bundled catalog: ${err?.message || String(err)}`);
          return null;
        });
    }
    const remote = await remoteToolsPromise;
    if (remote) {
      return remote.map((t: any) => ({
        name: t.name,
        description: t.description || '',
        inputSchema: t.inputSchema || { type: 'object', properties: {} },
      }));
    }
    return MCP_TOOL_ENTRIES.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    }));
  };

  const sendError = (id: string | number | null, code: number, message: string, data?: any) => {
    sendResponse({
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code, message, data },
    });
  };

  // Log diagnostics to stderr (never stdout to avoid corrupting JSON-RPC)
  console.error(
    `[kylrix-mcp] Starting Kylrix Model Context Protocol stdio server${aetMode ? ' (client-side decryption mode)' : ''}...`,
  );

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
      if (method === 'notifications/initialized') {
        console.error('[kylrix-mcp] Initialized notification received.');
      }
      return;
    }

    try {
      switch (method) {
        case 'initialize': {
          sendResponse({
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: '2024-11-05',
              capabilities: {
                tools: { listChanged: false },
              },
              serverInfo: {
                name: 'kylrix',
                version: '1.0.0',
              },
              instructions: AGENT_GUIDE_SERVER_INSTRUCTIONS,
            },
          });
          break;
        }

        case 'ping': {
          sendResponse({
            jsonrpc: '2.0',
            id,
            result: {},
          });
          break;
        }

        case 'tools/list': {
          const tools = await loadTools();
          sendResponse({
            jsonrpc: '2.0',
            id,
            result: { tools },
          });
          break;
        }

        case 'tools/call': {
          const toolName = params?.name;
          const toolArgs = params?.arguments || {};

          if (!toolName) {
            sendError(id, -32602, 'Invalid params: tool name required');
            return;
          }

          try {
            let resultData: any;
            if (toolName === 'get_agent_guide') {
              resultData = buildAgentGuide({
                workspaceId:
                  typeof toolArgs.workspaceId === 'string' ? toolArgs.workspaceId : opts.workspace,
                repo: typeof toolArgs.repo === 'string' ? toolArgs.repo : null,
                existingVersion:
                  typeof toolArgs.existingVersion === 'string'
                    ? toolArgs.existingVersion
                    : null,
              });
            } else if (session && AET_READ_TOOLS.has(toolName)) {
              resultData = await callAetReadTool(session, toolName, toolArgs, opts.workspace);
            } else {
              const rawResult = await client.mcp.callTool(toolName, toolArgs);
              if ((rawResult as any)?.error) {
                const rpcError = (rawResult as any).error;
                throw new Error(rpcError?.message || 'Tool call failed');
              }
              resultData = (rawResult as any)?.result || rawResult;
            }

            sendResponse({
              jsonrpc: '2.0',
              id,
              result:
                resultData && typeof resultData === 'object' && Array.isArray((resultData as any).content)
                  ? resultData
                  : {
                      content: [
                        {
                          type: 'text',
                          text: typeof resultData === 'string' ? resultData : JSON.stringify(resultData, null, 2),
                        },
                      ],
                    },
            });
          } catch (toolErr: any) {
            sendResponse({
              jsonrpc: '2.0',
              id,
              result: {
                content: [
                  {
                    type: 'text',
                    text: toolErr?.message || String(toolErr),
                  },
                ],
                isError: true,
              },
            });
          }
          break;
        }

        default: {
          sendError(id, -32601, `Method not found: ${method}`);
          break;
        }
      }
    } catch (err: any) {
      sendError(id, -32603, `Internal error: ${err.message}`);
    }
  });

  process.on('SIGINT', () => {
    console.error('[kylrix-mcp] Shutting down stdio server...');
    closeSession();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    console.error('[kylrix-mcp] Shutting down stdio server...');
    closeSession();
    process.exit(0);
  });
  rl.on('close', () => {
    closeSession();
  });
}
