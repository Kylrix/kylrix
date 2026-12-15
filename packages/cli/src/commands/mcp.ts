import pc from 'picocolors';
import { getFallbackApiUrl, isDefaultCloudApiUrl, resolveEnvironment } from '../config';
import { printError, printInfo, printJson, printSuccess } from '../formatter';
import {
  McpHttpClient,
  McpHttpError,
  mcpEndpointFor,
  mcpTextContent,
  parseMcpResultPayload,
} from '../mcp/http';

type McpCommandOptions = { url?: string; token?: string; workspace?: string; json?: boolean };

function mcpEndpoints(apiUrl: string) {
  const endpoint = mcpEndpointFor(apiUrl);
  const fallbackBase = getFallbackApiUrl();
  const fallbackEndpoint =
    isDefaultCloudApiUrl(apiUrl) && fallbackBase !== apiUrl
      ? mcpEndpointFor(fallbackBase)
      : undefined;
  return { endpoint, fallbackEndpoint };
}

export async function mcpInfoCommand(opts: McpCommandOptions) {
  const env = resolveEnvironment(opts);
  const { endpoint, fallbackEndpoint } = mcpEndpoints(env.apiUrl);
  let serverInfo: any = null;
  let authenticated = false;
  let connectionError: string | null = null;

  if (env.token) {
    try {
      const mcp = new McpHttpClient({ apiUrl: env.apiUrl, token: env.token });
      serverInfo = await mcp.initialize();
      authenticated = Boolean(serverInfo);
    } catch (err: any) {
      connectionError = err?.message || String(err);
    }
  }

  const result = {
    name: 'kylrix',
    endpoint,
    fallbackEndpoint,
    aliases: [`${env.apiUrl}/mcp`, `${env.apiUrl}/api/mcp`],
    transport: 'streamable-http',
    batch: false,
    auth: {
      authenticated,
      type: 'bearer-or-oauth',
      loginCommand: 'kylrix login',
      header: 'Authorization: Bearer <token>',
      stdioBridge: 'kylrix mcp',
      credentialsStoredLocally: true,
    },
    serverInfo,
    connectionError,
    configs: {
      http: { type: 'http', url: endpoint },
      stdio: { command: 'kylrix', args: ['mcp'] },
    },
    server: env.apiUrl,
    workspaceId: env.workspaceId,
  };

  if (opts.json) {
    printJson(result);
    return;
  }

  console.log();
  console.log(pc.bold('Kylrix MCP'));
  console.log(`  ${pc.dim('Endpoint:')}     ${pc.cyan(endpoint)}`);
  if (fallbackEndpoint) {
    console.log(`  ${pc.dim('Fallback:')}     ${pc.cyan(fallbackEndpoint)} ${pc.dim('(Cloudflare Workers)')}`);
  }
  console.log(`  ${pc.dim('Transport:')}    ${pc.green('Streamable HTTP')} ${pc.dim('(aliases: /mcp, /api/mcp)')}`);
  console.log(`  ${pc.dim('Stdio bridge:')} ${pc.cyan('kylrix mcp')}`);
  if (authenticated) {
    console.log(`  ${pc.dim('Auth:')}         ${pc.green('authenticated')}`);
    const name = serverInfo?.serverInfo?.name;
    const version = serverInfo?.serverInfo?.version;
    const protocol = serverInfo?.protocolVersion;
    if (name || version || protocol) {
      console.log(
        `  ${pc.dim('Server:')}       ${name || 'kylrix'}${version ? ` v${version}` : ''}${protocol ? pc.dim(` · protocol ${protocol}`) : ''}`,
      );
    }
  } else if (env.token && connectionError) {
    console.log(`  ${pc.dim('Auth:')}         ${pc.yellow('token present, MCP handshake failed')}`);
    console.log(`  ${pc.dim('Error:')}        ${pc.dim(connectionError)}`);
  } else {
    console.log(`  ${pc.dim('Auth:')}         ${pc.yellow('not signed in')} ${pc.dim('· run `kylrix login`')}`);
  }
  console.log();
  console.log(pc.bold('MCP configs'));
  console.log(
    `  ${pc.dim('HTTP:')} ${JSON.stringify({ mcpServers: { kylrix: { type: 'http', url: endpoint } } })}`,
  );
  console.log(
    `  ${pc.dim('Stdio:')} ${JSON.stringify({ mcpServers: { kylrix: { command: 'kylrix', args: ['mcp'] } } })}`,
  );
  console.log();
  console.log(pc.dim('  Tools: `kylrix mcp tools` · Call: `kylrix mcp call <tool> --args \'{"key":"value"}\'`'));
  console.log();
}

export async function mcpToolsCommand(opts: McpCommandOptions) {
  const env = resolveEnvironment(opts);
  if (!env.token) {
    if (opts.json) {
      printJson({ error: 'not_authenticated', message: 'Run `kylrix login` first.' });
    } else {
      printError('Not authenticated. Run `kylrix login` first.');
    }
    process.exitCode = 1;
    return;
  }

  const mcp = new McpHttpClient({ apiUrl: env.apiUrl, token: env.token });
  try {
    await mcp.initialize();
    const tools = await mcp.listTools();
    if (opts.json) {
      printJson({ endpoint: mcp.getEndpoint(), tools });
      return;
    }
    console.log();
    console.log(pc.bold(`Kylrix MCP tools (${tools.length})`));
    console.log(`  ${pc.dim('Endpoint:')} ${pc.cyan(mcp.getEndpoint())}`);
    console.log();
    for (const tool of tools) {
      const name = String(tool?.name || '');
      const description = String(tool?.description || '');
      console.log(`  ${pc.cyan(name.padEnd(32))} ${pc.dim(description.slice(0, 100))}`);
    }
    console.log();
  } catch (err: any) {
    if (opts.json) {
      printJson({ error: 'mcp_error', message: err?.message || String(err), status: err?.status });
    } else if (err instanceof McpHttpError && err.status === 401) {
      printError('Kylrix login is invalid or expired. Run `kylrix login`.');
    } else {
      printError('Failed to list MCP tools', err);
    }
    process.exitCode = 1;
  }
}

export async function mcpCallCommand(
  toolName: string,
  argsJson: string | undefined,
  opts: McpCommandOptions & { args?: string },
) {
  const env = resolveEnvironment(opts);
  if (!env.token) {
    if (opts.json) {
      printJson({ error: 'not_authenticated', message: 'Run `kylrix login` first.' });
    } else {
      printError('Not authenticated. Run `kylrix login` first.');
    }
    process.exitCode = 1;
    return;
  }

  let args: Record<string, any> = {};
  const rawArgs = opts.args ?? argsJson;
  if (rawArgs) {
    try {
      const parsed = JSON.parse(rawArgs);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('arguments must be a JSON object');
      }
      args = parsed;
    } catch (err: any) {
      if (opts.json) {
        printJson({ error: 'invalid_arguments', message: err?.message || String(err) });
      } else {
        printError('Invalid --args JSON', err);
      }
      process.exitCode = 1;
      return;
    }
  }

  const mcp = new McpHttpClient({ apiUrl: env.apiUrl, token: env.token });
  try {
    const result = await mcp.callTool(toolName, args);
    const text = mcpTextContent(result);
    if (result?.isError) {
      if (opts.json) {
        printJson({ error: 'tool_error', tool: toolName, result });
      } else {
        printError(`MCP tool ${toolName} failed`, new Error(text || 'Tool execution failed'));
      }
      process.exitCode = 1;
      return;
    }
    if (opts.json) {
      printJson(result);
      return;
    }
    const payload = parseMcpResultPayload(result);
    if (typeof payload === 'string') {
      console.log(payload);
    } else {
      printSuccess(`MCP tool ${pc.bold(toolName)} completed`);
      printJson(payload ?? {});
    }
  } catch (err: any) {
    if (opts.json) {
      printJson({ error: 'mcp_error', tool: toolName, message: err?.message || String(err), status: err?.status });
    } else if (err instanceof McpHttpError && err.status === 401) {
      printError('Kylrix login is invalid or expired. Run `kylrix login`.');
    } else {
      printError(`MCP tool ${toolName} failed`, err);
    }
    process.exitCode = 1;
  }
}
