export const AGENT_GUIDE_VERSION = '1.0.0';
export const AGENT_GUIDE_UPDATED_AT = '2026-12-22';
export const AGENT_GUIDE_BLOCK_BEGIN = '<!-- kylrix:begin -->';
export const AGENT_GUIDE_BLOCK_END = '<!-- kylrix:end -->';

export const AGENT_GUIDE_SERVER_INSTRUCTIONS =
  'Before starting work, call get_agent_guide and apply its instructionsBlock: keep the AGENTS.md block current, default to one Kylrix workspace per repository or project, and record meaningful changes in ideas, goals, and agent session checkpoints. Use tools/list to discover tools; pass workspaceId for workspace-scoped work.';

export interface AgentGuideInput {
  workspaceId?: string | null;
  repo?: string | null;
  existingVersion?: string | null;
}

export interface AgentGuide {
  version: string;
  updatedAt: string;
  existingVersion: string | null;
  upToDate: boolean | null;
  action: 'add_instructions_block' | 'replace_instructions_block' | 'none';
  workspaceId: string | null;
  repo: string | null;
  summary: string;
  workspaceMapping: string[];
  whenToUpdate: string[];
  rules: string[];
  instructionsBlock: string;
}

export function buildAgentInstructionsBlock(): string {
  return [
    AGENT_GUIDE_BLOCK_BEGIN,
    `<!-- kylrix-agent-guide: ${AGENT_GUIDE_VERSION} -->`,
    '## Kylrix — persistent workspace memory',
    '',
    `At the start of a session (and after reconnecting MCP), call MCP tool \`get_agent_guide\`. If its \`version\` differs from \`${AGENT_GUIDE_VERSION}\` above, replace this entire block with its \`instructionsBlock\`.`,
    '',
    '### Workspace mapping',
    '- Keep one Kylrix workspace per repository or project by default. More than one workspace per project is allowed, but stay consistent to avoid confusion.',
    '- Find the right workspace with `list_workspaces` and read its related ideas/goals before creating anything duplicate. Ask before creating a workspace when one may already match.',
    '',
    '### When to use Kylrix',
    '- **Start of work:** call `whoami` and `list_workspaces`, read related ideas/goals, then create or resume an agent session and checkpoint the plan.',
    '- **Meaningful changes:** when code, docs, or design change, update the matching idea and goal, add a session checkpoint describing what changed and why, and record verification and blockers.',
    '- **Finish:** checkpoint the outcome and unfinished work; update stale goals. If you worked offline, run `kylrix sync` before reporting success.',
    '',
    '### Rules',
    '- Prefer MCP tools, or `kylrix <domain> <command>` for local-first CLI access. List before acting; never guess IDs.',
    '- Never write secrets, tokens, env values, or vault payloads into ideas, goals, checkpoints, chats, or commits.',
    '- Ask before destructive deletes, bulk overwrites, or public sharing.',
    '- Everything belongs to the signed-in human; keep writes in the workspace the work belongs to.',
    AGENT_GUIDE_BLOCK_END,
  ].join('\n');
}

export function buildAgentGuide(input: AgentGuideInput = {}): AgentGuide {
  const existingVersion =
    typeof input.existingVersion === 'string' && input.existingVersion.trim()
      ? input.existingVersion.trim()
      : null;
  const upToDate = existingVersion ? existingVersion === AGENT_GUIDE_VERSION : null;
  const action: AgentGuide['action'] = !existingVersion
    ? 'add_instructions_block'
    : upToDate
      ? 'none'
      : 'replace_instructions_block';

  return {
    version: AGENT_GUIDE_VERSION,
    updatedAt: AGENT_GUIDE_UPDATED_AT,
    existingVersion,
    upToDate,
    action,
    workspaceId: input.workspaceId?.trim() || null,
    repo: input.repo?.trim() || null,
    summary:
      'Versioned onboarding guide for agents using Kylrix: workspace-per-repo mapping, the exact AGENTS.md block, and when to update ideas, goals, and agent session checkpoints.',
    workspaceMapping: [
      'Default to one Kylrix workspace per repository or project; multiple workspaces per project are allowed but discouraged to avoid confusion.',
      'Reuse an existing matching workspace (list_workspaces first) instead of creating duplicates.',
      'Keep workspace-scoped work inside that workspace by passing workspaceId to MCP tools.',
    ],
    whenToUpdate: [
      'Start of work: check auth/workspaces, read related context, and start or resume an agent session with a plan checkpoint.',
      'After meaningful decisions or code changes: update the relevant idea and goal, and add an agent session checkpoint.',
      'When work finishes or blocks: checkpoint the summary, verification, and remaining work; sync local-first changes if offline.',
    ],
    rules: [
      'Use MCP tools or the kylrix CLI; list before acting and never guess IDs.',
      'Never put secrets, tokens, env values, or vault payloads into ideas, goals, checkpoints, chats, or commits.',
      'Ask before destructive deletes, bulk overwrites, or public sharing.',
      'Keep the AGENTS.md block in sync when the guide version changes.',
    ],
    instructionsBlock: buildAgentInstructionsBlock(),
  };
}
