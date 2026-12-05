import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import pc from 'picocolors';
import { toBearerCredential } from '@/lib/security/zero-knowledge';
import { normalizeBaseUrl, resolveEnvironment } from '../config';
import { loginCommand } from './auth';
import { detectCodingTools } from './connect';
import { printError, printInfo, printJson, printSuccess, printWarning } from '../formatter';

export type SetupVendor = 'claude' | 'cursor' | 'gemini' | 'antigravity' | 'vscode' | 'windsurf';

export const SETUP_VENDORS: SetupVendor[] = ['claude', 'cursor', 'gemini', 'antigravity', 'vscode', 'windsurf'];

const VENDOR_ALIASES: Record<string, SetupVendor> = {
  claude: 'claude',
  'claude-code': 'claude',
  'claude-desktop': 'claude',
  cursor: 'cursor',
  gemini: 'gemini',
  'gemini-cli': 'gemini',
  antigravity: 'antigravity',
  agy: 'antigravity',
  vscode: 'vscode',
  code: 'vscode',
  windsurf: 'windsurf',
  codeium: 'windsurf',
};

const BLOCK_BEGIN = '<!-- kylrix:begin -->';
const BLOCK_END = '<!-- kylrix:end -->';

export interface SetupAgentOptions {
  directory?: string;
  global?: boolean;
  skill?: boolean;
  block?: boolean;
  json?: boolean;
  url?: string;
  token?: string;
  workspace?: string;
}

interface SetupResult {
  vendor: SetupVendor;
  file: string;
  status: 'created' | 'updated' | 'unchanged';
}

function readJson(filePath: string): Record<string, any> {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, 'utf-8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    throw new Error(`${filePath} contains comments or invalid JSON; refusing to overwrite it.`);
  }
}

function writeJson(filePath: string, data: Record<string, any>): SetupResult['status'] {
  const existed = fs.existsSync(filePath);
  const next = JSON.stringify(data, null, 2) + '\n';
  if (existed && fs.readFileSync(filePath, 'utf-8') === next) return 'unchanged';
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, next, 'utf-8');
  return existed ? 'updated' : 'created';
}

function upsertServer(
  filePath: string,
  rootKey: string,
  server: Record<string, any>,
): SetupResult['status'] {
  const data = readJson(filePath);
  const bucket = data[rootKey] && typeof data[rootKey] === 'object' ? data[rootKey] : {};
  bucket.kylrix = server;
  data[rootKey] = bucket;
  return writeJson(filePath, data);
}

function bearer(token: string): string {
  return `Bearer ${toBearerCredential(token)}`;
}

function writeVendorConfig(
  vendor: SetupVendor,
  targetDir: string,
  mcpUrl: string,
  token: string,
  global: boolean,
): SetupResult {
  const auth = { Authorization: bearer(token) };

  if (vendor === 'claude') {
    const file = path.join(targetDir, '.mcp.json');
    const status = upsertServer(file, 'mcpServers', { type: 'http', url: mcpUrl, headers: auth });
    return { vendor, file, status };
  }

  if (vendor === 'cursor') {
    const file = global
      ? path.join(os.homedir(), '.cursor', 'mcp.json')
      : path.join(targetDir, '.cursor', 'mcp.json');
    const status = upsertServer(file, 'mcpServers', { type: 'http', url: mcpUrl, headers: auth });
    return { vendor, file, status };
  }

  if (vendor === 'gemini' || vendor === 'antigravity') {
    const file = global
      ? path.join(os.homedir(), '.gemini', 'settings.json')
      : path.join(targetDir, '.gemini', 'settings.json');
    const status = upsertServer(file, 'mcpServers', { httpUrl: mcpUrl, headers: auth });
    return { vendor, file, status };
  }

  if (vendor === 'vscode') {
    const file = path.join(targetDir, '.vscode', 'mcp.json');
    const status = upsertServer(file, 'servers', { type: 'http', url: mcpUrl, headers: auth });
    return { vendor, file, status };
  }

  const file = path.join(os.homedir(), '.codeium', 'windsurf', 'mcp_config.json');
  const status = upsertServer(file, 'mcpServers', { serverUrl: mcpUrl, headers: auth });
  return { vendor, file, status };
}

function detectVendors(targetDir: string): SetupVendor[] {
  const detected = new Set<SetupVendor>();
  for (const tool of detectCodingTools(targetDir)) {
    if (!tool.installed) continue;
    if (tool.client === 'claude') detected.add('claude');
    if (tool.client === 'cursor') detected.add('cursor');
    if (tool.client === 'antigravity') detected.add('antigravity');
    if (tool.client === 'vscode') detected.add('vscode');
    if (tool.client === 'windsurf') detected.add('windsurf');
  }
  const geminiPaths = [path.join(os.homedir(), '.gemini'), path.join(targetDir, '.gemini')];
  if (geminiPaths.some((p) => fs.existsSync(p))) detected.add('gemini');
  return [...detected];
}

function resolveInstructionFile(targetDir: string, vendor?: SetupVendor): string {
  if (vendor === 'claude') return path.join(targetDir, 'CLAUDE.md');
  if (vendor === 'gemini' || vendor === 'antigravity') return path.join(targetDir, 'GEMINI.md');

  const agents = path.join(targetDir, 'AGENTS.md');
  if (fs.existsSync(agents)) return agents;

  for (const candidate of ['CLAUDE.md', 'GEMINI.md', 'QWEN.md']) {
    const file = path.join(targetDir, candidate);
    if (fs.existsSync(file)) return file;
  }
  return agents;
}

function buildInstructionBlock(apiBase: string, mcpUrl: string): string {
  return [
    BLOCK_BEGIN,
    '## Kylrix MCP',
    '',
    `Use the \`kylrix\` MCP server at ${mcpUrl} for notes, goals, events, forms, flows, chats, workspaces, tags, and vault items.`,
    `Authenticate with \`Authorization: Bearer kyl_pat_…\` — mint a token at ${apiBase}/settings?tab=developers.`,
    '',
    `Prefer MCP tools. If a capability is not exposed as an MCP tool, run \`kylrix <domain> …\` or call the REST API at ${apiBase}/api/v1.`,
    'More: docs/integrations.md · docs/api.md · docs/agents.md · docs/oauth2.md · SELFHOST.md',
    BLOCK_END,
  ].join('\n');
}

export function upsertKylrixBlock(filePath: string, block: string): SetupResult['status'] {
  const existed = fs.existsSync(filePath);
  const current = existed ? fs.readFileSync(filePath, 'utf-8') : '';
  const pattern = new RegExp(`${BLOCK_BEGIN}[\\s\\S]*?${BLOCK_END}`);

  let next: string;
  if (pattern.test(current)) {
    next = current.replace(pattern, block);
  } else {
    next = current.trim().length ? `${current.replace(/\s*$/, '')}\n\n${block}\n` : `${block}\n`;
  }

  if (next === current) return 'unchanged';
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, next, 'utf-8');
  return existed ? 'updated' : 'created';
}

function skillMarkdown(mcpUrl: string): string {
  return `---
name: kylrix-mcp
description: Use Kylrix MCP tools for notes, goals, events, forms, flows, chats, workspaces, tags, and vault items.
---

# Kylrix MCP

Endpoint: ${mcpUrl}
Auth: \`Authorization: Bearer kyl_pat_…\` — never commit the token.

Tools include \`list_notes\`, \`get_note\`, \`create_note\`, \`update_note\`, \`delete_note\`,
\`list_goals\`, \`create_goal\`, \`list_events\`, \`create_event\`, \`list_forms\`, \`list_flows\`,
\`list_chats\`, \`send_chat_message\`, \`list_workspaces\`, \`list_tags\`, \`list_trash\`, and vault metadata tools.

Rules:
- Prefer MCP tools over guessing REST endpoints.
- If a capability is not exposed as an MCP tool, run \`kylrix <domain> …\` or read the REST docs.
- Ask before destructive deletes.
`;
}

function writeSkill(targetDir: string, vendor: SetupVendor | undefined, mcpUrl: string): string[] {
  const content = skillMarkdown(mcpUrl);
  const dirs = [path.join(targetDir, '.agents', 'skills', 'kylrix-mcp')];
  if (vendor === 'claude') dirs.push(path.join(targetDir, '.claude', 'skills', 'kylrix-mcp'));

  const written: string[] = [];
  for (const dir of dirs) {
    const file = path.join(dir, 'SKILL.md');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, content, 'utf-8');
    written.push(file);
  }
  return written;
}

function normalizeVendor(raw?: string): SetupVendor | 'auto' | 'all' | undefined {
  if (!raw) return undefined;
  const value = raw.toLowerCase().trim();
  if (value === 'auto' || value === 'all') return value;
  return VENDOR_ALIASES[value];
}

export async function setupAgentCommand(tool: string | undefined, opts: SetupAgentOptions) {
  const targetDir = opts.directory ? path.resolve(opts.directory) : process.cwd();
  const requested = normalizeVendor(tool);

  if (tool && !requested) {
    printError(`Unknown agent target "${tool}".`, undefined);
    printInfo(`Supported: ${SETUP_VENDORS.join(', ')}, all, auto`);
    process.exitCode = 1;
    return;
  }

  let env = resolveEnvironment(opts);
  if (!env.token) {
    if (opts.json) {
      printJson({ error: 'not_authenticated', message: 'Run `kylrix login` first.' });
      process.exitCode = 1;
      return;
    }
    printInfo('No Kylrix sign-in found. Starting browser login…');
    await loginCommand({ ...opts, url: opts.url });
    env = resolveEnvironment(opts);
    if (!env.token) {
      printError('Login did not produce a token; aborting setup.');
      process.exitCode = 1;
      return;
    }
  }

  const apiBase = normalizeBaseUrl(env.apiUrl);
  const mcpUrl = `${apiBase}/api/v1/mcp`;
  const token = env.token;

  const vendors: SetupVendor[] =
    requested === 'all'
      ? [...SETUP_VENDORS]
      : requested && requested !== 'auto'
        ? [requested]
        : detectVendors(targetDir);

  // Avoid writing one block per vendor: the explicit vendor picks the vendor
  // instruction file, auto-detection uses the shared AGENTS.md convention.
  const instructionFile = resolveInstructionFile(
    targetDir,
    vendors.length === 1 ? vendors[0] : undefined,
  );

  const results: SetupResult[] = [];
  const failures: { vendor: SetupVendor; error: string }[] = [];

  for (const vendor of vendors) {
    try {
      results.push(writeVendorConfig(vendor, targetDir, mcpUrl, token, Boolean(opts.global)));
    } catch (err: any) {
      failures.push({ vendor, error: err?.message || String(err) });
    }
  }

  let blockStatus: SetupResult['status'] | null = null;
  if (opts.block !== false) {
    blockStatus = upsertKylrixBlock(instructionFile, buildInstructionBlock(apiBase, mcpUrl));
  }

  const skillFiles =
    opts.skill === false ? [] : writeSkill(targetDir, vendors.length === 1 ? vendors[0] : undefined, mcpUrl);

  if (opts.json) {
    printJson({
      status: failures.length ? 'partial' : 'ok',
      endpoint: mcpUrl,
      vendors,
      configs: results,
      failures,
      instructionFile,
      blockStatus,
      skillFiles,
    });
    if (failures.length) process.exitCode = 1;
    return;
  }

  console.log();
  printSuccess('Kylrix agent setup complete');
  console.log(`  ${pc.dim('Endpoint:')}     ${pc.cyan(mcpUrl)}`);
  console.log(`  ${pc.dim('Credentials:')}  ${pc.green('Bearer token hidden')}`);

  if (results.length) {
    console.log(`  ${pc.dim('MCP configs:')}`);
    for (const result of results) {
      console.log(`    • ${pc.bold(result.vendor.padEnd(11))} ${result.status.padEnd(9)} ${pc.dim(result.file)}`);
    }
  } else {
    printWarning('No supported coding tool detected. The instruction block and skill were still installed.');
    console.log(`  ${pc.dim('Manual MCP config:')}`);
    console.log(
      pc.dim(
        `    {"mcpServers":{"kylrix":{"type":"http","url":"${mcpUrl}","headers":{"Authorization":"Bearer <kyl_pat_…>"}}}}`,
      ),
    );
  }

  if (blockStatus) {
    console.log(`  ${pc.dim('Instructions:')} ${blockStatus.padEnd(9)} ${pc.dim(instructionFile)}`);
  }
  if (skillFiles.length) {
    for (const file of skillFiles) {
      console.log(`  ${pc.dim('Skill:')}        installed ${pc.dim(file)}`);
    }
  }

  for (const failure of failures) {
    printWarning(`${failure.vendor}: ${failure.error}`);
  }

  console.log();
  printInfo('Restart the agent/IDE so it reloads the MCP configuration.');
  printWarning('The config files contain your token. Add them to .gitignore and never commit them.');
  console.log();
}
