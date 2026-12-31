import { getClient } from '../client';
import { printError, printJson, printSuccess } from '../formatter';
import { parseJsonObject } from './_helpers';

type BaseOpts = { url?: string; token?: string; workspace?: string; json?: boolean };

function extractTools(raw: any): any[] {
  const tools = raw?.result?.tools ?? raw?.tools ?? raw?.data?.tools;
  return Array.isArray(tools) ? tools : [];
}

export async function mcpToolsCommand(query: string | undefined, opts: BaseOpts & { full?: boolean }) {
  try {
    const raw = await getClient(opts).mcp.listTools();
    let tools = extractTools(raw);
    if (query) {
      const q = query.toLowerCase();
      tools = tools.filter(
        (t) =>
          String(t.name || '').toLowerCase().includes(q) ||
          String(t.description || '').toLowerCase().includes(q),
      );
    }
    if (opts.json) return printJson(tools);
    for (const tool of tools) {
      console.log(`${tool.name}${opts.full ? `\n  ${tool.description || ''}` : `  ${String(tool.description || '').slice(0, 100)}`}`);
    }
    console.log(`\n${tools.length} tool(s)`);
  } catch (err: any) {
    printError('Failed to list MCP tools', err);
    process.exit(1);
  }
}

export async function mcpCallCommand(toolName: string, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const args = jsonArg ? parseJsonObject(jsonArg, 'arguments') : {};
    const raw: any = await getClient(opts).mcp.callTool(toolName, args);
    const result = raw?.result ?? raw;
    if (raw?.error) {
      throw new Error(raw.error.message || 'MCP tool call failed');
    }
    if (opts.json) return printJson(result);
    if (result?.content && Array.isArray(result.content)) {
      for (const part of result.content) {
        if (part?.type === 'text') console.log(part.text);
        else console.log(JSON.stringify(part));
      }
      if (result.isError) process.exit(1);
      return;
    }
    if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    else printSuccess('Tool call completed');
  } catch (err: any) {
    printError(`MCP tool "${toolName}" failed`, err);
    process.exit(1);
  }
}
