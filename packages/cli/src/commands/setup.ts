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

const AGENT_DOMAINS: Array<[string, string]> = [
  ['ideas / notes', '`list_ideas`, `get_idea`, `create_idea`, `update_idea`, `delete_idea`'],
  ['goals', '`list_goals`, `create_goal`, `update_goal`; statuses: `todo | in_progress | done | blocked`'],
  ['events', '`list_events`, `create_event`'],
  ['forms', '`list_forms`; responses and live preview'],
  ['flows', '`list_flows`; run and manage automations'],
  ['chats / inbox', '`list_chats`, `send_chat_message`; the `general` channel is implicit'],
  ['workspaces', '`list_workspaces`; switch with `kylrix ws switch <name>`; collaborators and joins'],
  ['tags & trash', '`list_tags`, `list_trash`'],
  ['vault', 'vault item metadata and CRUD; secrets stay encrypted'],
  ['platform', 'agents, scheduler, export/import, search, self-hosting'],
];

const AGENT_SKILL_ROUTES: Array<[string, string]> = [
  ['Product vision, architecture, vendor/stack decisions', 'kylrix, why, invariants, guardrails, system.ops'],
  ['Designing UI', 'openbricks'],
  ['API, MCP, CLI, OAuth, editor extensions', 'api, mcp, cli, oauth2, vscode'],
  ['Workspaces, notes, sharing, discussions', 'workspace, note, threads, collaboration, share'],
  ['Offline sync, data, storage, import/export', 'sync, storage, data-transfer, turso-first-auth'],
  ['Security, vault, passkeys, accounts', 'security, passkeys, multi-account, agentid'],
  ['Automations, forms, inbox, notifications, schedules', 'flows, forms, inbox, notifications, scheduler'],
  ['Agents and runtime sessions', 'agents, agentic.runtime'],
  ['Self-hosting and deployment', 'selfhost, vercel, ota'],
  ['Human/agent contribution rules', 'invariants, guardrails'],
];

function buildInstructionBlock(apiBase: string, mcpUrl: string): string {
  return [
    BLOCK_BEGIN,
    '## Kylrix — the human workspace you operate',
    '',
    'Kylrix is a local-first workspace for notes/ideas, goals, events, forms, flows, chats/inbox, workspaces, tags, and vault items.',
    'Agents use it to capture plans, track work, talk to the human, and read/write shared project context.',
    'Everything you create belongs to the signed-in human account; inside a workspace it is also linked to that workspace through the `project_objects` join.',
    '',
    '### Connect',
    `- Preferred — MCP (Streamable HTTP): ${mcpUrl}`,
    '  Header: `Authorization: Bearer kyl_pat_…`. Never print, commit, or paste the token.',
    '- CLI (same auth, local-first cache): `kylrix <domain> <command>`',
    `- REST fallback (only if a capability is missing): ${apiBase}/api/v1`,
    `- Mint/rotate a token: ${apiBase}/settings?tab=developers · sign in with \`kylrix login\``,
    '- Health check: `kylrix sync --verify` · `kylrix workspaces list` · `kylrix --help`',
    '',
    '### Getting started out of the box',
    '1. `kylrix setup agent` writes the MCP config, this instruction block, and the `kylrix-mcp` skill.',
    '2. Restart the IDE/agent so it reloads the MCP server.',
    '3. `kylrix workspaces list`, then `kylrix ws switch <name>` to enter the right workspace.',
    '4. Use MCP tools for reads/writes. If a capability is missing, use `kylrix <domain> …`; only then REST.',
    '5. Writes are local-first. Run `kylrix sync` before finishing work done offline.',
    '',
    '### Domains and tools',
    ...AGENT_DOMAINS.map(([domain, detail]) => `- ${domain}: ${detail}`),
    '',
    '### Where to learn more',
    `- Docs hub: ${apiBase}/docs · api · mcp · agents · oauth2 · markdown. Repo docs/ and SELFHOST.md have the long form.`,
    '- Skill catalog (inside the Kylrix repo): `.agents/skills/SKILLS.md`. Open only the skill matching the task:',
    ...AGENT_SKILL_ROUTES.map(([goal, skills]) => `  - ${goal}: ${skills}`),
    '- From another repository, the installed `kylrix-mcp` skill is enough for API usage.',
    '',
    '### Rules',
    '- Prefer MCP. Never invent endpoints, IDs, or field names; list before you act.',
    '- Ask before destructive deletes, bulk updates, or making something public.',
    '- Use "Table" and "Row" terminology; a workspace is a `projects` row (`projectId`, `isWorkspace`).',
    '- Keep generated MCP config files (they contain the token) out of version control.',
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

function skillMarkdown(apiBase: string, mcpUrl: string): string {
  const domains = AGENT_DOMAINS.map(([domain, detail]) => `- **${domain}** — ${detail}`).join('\n');
  const routes = AGENT_SKILL_ROUTES.map(([goal, skills]) => `- ${goal}: \`${skills.replace(/, /g, '`, `')}\``).join('\n');

  return `---
name: kylrix-mcp
description: Operate the human's Kylrix workspace through MCP — ideas/notes, goals, events, forms, flows, chats, workspaces, tags, and vault. Use when the user asks to save ideas, plan or track work, post updates, search their workspace, or share project context.
---

# Kylrix for agents

Kylrix is the human's local-first workspace and memory. It holds notes/ideas, goals, events, forms,
flows, chats/inbox, workspaces, tags, and vault items. You read and write it so plans, decisions, and
context survive across sessions and across tools.

Everything you create is owned by the signed-in human account. Inside a workspace it is also linked
to that workspace (\`isWorkspace\` + \`projectId\` + the \`project_objects\` join), so it appears exactly
where the human expects.

## Connect

- Endpoint: ${mcpUrl} (Streamable HTTP)
- Auth: \`Authorization: Bearer kyl_pat_…\` — never print, commit, paste, or log the token.
- CLI: \`kylrix <domain> <command>\` (same auth, local-first cache, then sync)
- REST fallback: ${apiBase}/api/v1
- Token page: ${apiBase}/settings?tab=developers · \`kylrix login\`

## Start of session

1. \`kylrix sync --verify\` — confirms auth and connectivity.
2. \`kylrix workspaces list\` — see available workspaces.
3. \`kylrix ws switch <name>\` — enter the workspace the work belongs to.
4. Use MCP tools for all reads/writes. List before acting; do not guess IDs.

## Domains

${domains}

## Tool flow examples

- "Save this idea" → \`create_idea\` with a clear title, the body, and relevant tags.
- "What am I working on?" → \`list_goals\` (filter active statuses) then \`list_events\` for what is due.
- "Tell the team" → \`list_chats\` to find the conversation, then \`send_chat_message\`.
- "Put this in workspace X" → \`list_workspaces\`, switch context, then create inside that workspace.
- "Find what we decided about X" → \`list_ideas\` / \`list_goals\` first, then open the matching row.

## Docs and skills

- Docs hub: ${apiBase}/docs — api, mcp, agents, oauth2, markdown
- Inside the Kylrix repo: \`.agents/skills/SKILLS.md\` is the catalog. Open only the skill that matches the task:
${routes}
- Integrating from another repository: this skill is sufficient; use the generated AGENTS.md/CLAUDE.md block for the endpoint and rules.

## Rules

- Prefer MCP tools over guessing REST endpoints or payload shapes.
- If a capability is not exposed as an MCP tool, run \`kylrix <domain> …\`, then use REST.
- Ask before destructive deletes, bulk overwrites, or public sharing.
- Writes are local-first. Run \`kylrix sync\` if you worked offline before reporting success.
- Use "Table" and "Row" terminology; a workspace is a \`projects\` row.
`;
}

function writeSkill(
  targetDir: string,
  vendor: SetupVendor | undefined,
  apiBase: string,
  mcpUrl: string,
): string[] {
  const content = skillMarkdown(apiBase, mcpUrl);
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
    opts.skill === false
      ? []
      : writeSkill(targetDir, vendors.length === 1 ? vendors[0] : undefined, apiBase, mcpUrl);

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
      docs: {
        hub: `${apiBase}/docs`,
        api: `${apiBase}/docs/api`,
        mcp: `${apiBase}/docs/mcp`,
        agents: `${apiBase}/docs/agents`,
        skillCatalog: '.agents/skills/SKILLS.md',
      },
      domains: AGENT_DOMAINS.map(([domain, detail]) => ({ domain, detail })),
      skills: AGENT_SKILL_ROUTES.map(([goal, skills]) => ({ goal, skills })),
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
  console.log(pc.bold('What Kylrix is'));
  console.log('  A local-first workspace for ideas/notes, goals, events, forms, flows, chats, workspaces, tags, and vault items.');
  console.log('  Your agent uses it to capture plans, track work, talk to you, and share project context across sessions.');
  console.log();
  console.log(pc.bold('Use it right away'));
  console.log(`  1. Restart the IDE/agent so it loads ${pc.cyan(mcpUrl)}`);
  console.log(`  2. ${pc.cyan('kylrix sync --verify'.padEnd(26))} confirm auth + connectivity`);
  console.log(`  3. ${pc.cyan('kylrix workspaces list'.padEnd(26))} see workspaces, then ${pc.cyan('kylrix ws switch <name>')}`);
  console.log('  4. Ask the agent to save ideas, plan goals, or post updates through MCP.');
  console.log(`     ${pc.dim('Token and rotation:')} ${apiBase}/settings?tab=developers`);
  console.log();
  console.log(pc.bold('Domains'));
  for (const [domain, detail] of AGENT_DOMAINS) {
    console.log(`  • ${pc.bold(domain.padEnd(15))} ${pc.dim(detail)}`);
  }
  console.log();
  console.log(pc.bold('Docs'));
  console.log(`  ${apiBase}/docs ${pc.dim('(api · mcp · agents · oauth2 · markdown)')}`);
  console.log(`  ${pc.dim('Repo:')} docs/ · SELFHOST.md · .agents/skills/SKILLS.md`);
  console.log();
  console.log(pc.bold('Skills to install for a task') + pc.dim(' (inside the Kylrix repo)'));
  for (const [goal, skills] of AGENT_SKILL_ROUTES) {
    console.log(`  • ${goal}: ${pc.cyan(skills)}`);
  }
  console.log();
  console.log(pc.bold('Rules'));
  console.log('  Prefer MCP · fall back to the CLI, then REST · never print or commit tokens');
  console.log('  Ask before destructive deletes · use "Table"/"Row" terminology');
  console.log();
  printWarning('The generated config files contain your token. Add them to .gitignore and never commit them.');
  console.log();
}
