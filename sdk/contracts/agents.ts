import { MCP_ID_INPUT, mcpItemsOutput } from './common';

export function shapeAgentSessionListItem(row: Record<string, unknown>) {
  const r = row as any;
  let history: unknown[] = [];
  try {
    history = JSON.parse(r.chatHistory || '[]');
    if (!Array.isArray(history)) history = [];
  } catch {
    history = [];
  }
  const last = history[history.length - 1] as any;
  return {
    id: String(r.$id || r.id),
    title: r.sessionTitle || r.context || r.title || null,
    preview: typeof last?.content === 'string' ? last.content.slice(0, 160) : null,
    messageCount: history.length,
    harness: r.harness || null,
    status: r.status || null,
    isPublic: !!r.isPublic,
    isPinned: !!r.isPinned,
    isWorkspace: !!r.isWorkspace,
    workspaceId: r.workspaceId || r.projectId || null,
    projectId: r.projectId || null,
    targetType: r.targetType || null,
    targetId: r.targetId || null,
    seen: !!r.seen,
    updatedAt: r.$updatedAt || r.updatedAt || null,
    createdAt: r.$createdAt || r.createdAt || null,
  };
}

export function shapeAgentSessionDetail(row: Record<string, unknown>) {
  const r = row as any;
  let history: unknown[] = [];
  try {
    history = JSON.parse(r.chatHistory || '[]');
  } catch {
    history = [];
  }
  return {
    id: String(r.$id || r.id),
    title: r.context || r.title || null,
    harness: r.harness || null,
    context: r.context || null,
    status: r.status || null,
    isPublic: !!r.isPublic,
    isPinned: !!r.isPinned,
    history,
    events: history,
    updatedAt: r.$updatedAt || null,
  };
}

const AGENT_SESSION_LIST_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    preview: { type: 'string', nullable: true },
    messageCount: { type: 'number' },
    harness: { type: 'string', nullable: true },
    status: { type: 'string', nullable: true },
    isPinned: { type: 'boolean' },
    isWorkspace: { type: 'boolean' },
    workspaceId: { type: 'string', nullable: true },
  },
} as const;

export const AGENT_SESSION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    status: { type: 'string', nullable: true },
    events: { type: 'array', items: { type: 'object' } },
  },
} as const;

export const MCP_AGENT_SESSION_LIST_INPUT = {
  type: 'object',
  properties: {
    workspaceId: { type: 'string', description: 'Optional workspace ID filter' },
    harness: { type: 'string', description: 'Optional harness type filter' },
    scope: {
      type: 'string',
      enum: ['workspace', 'personal', 'all'],
      description: 'workspace = this workspace only, personal = sessions outside workspaces, all = every session you own',
    },
    limit: { type: 'number', description: 'Max sessions to return (default: 25)' },
  },
} as const;
export const MCP_AGENT_SESSION_LIST_OUTPUT = mcpItemsOutput(AGENT_SESSION_LIST_ITEM_SCHEMA);
export const MCP_AGENT_SESSION_GET_INPUT = MCP_ID_INPUT('Agent session ID');
export const MCP_AGENT_SESSION_CREATE_INPUT = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Session goal or title' },
    prompt: { type: 'string', description: 'Initial instructions for the agent' },
    harness: { type: 'string', description: 'Target harness runner (claude-code, codex, kylrix...)' },
    workspaceId: { type: 'string', description: 'Optional workspace ID; omit for personal context' },
  },
  required: ['title'],
} as const;
export const MCP_AGENT_SESSION_UPDATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Agent session ID' },
    title: { type: 'string', description: 'Rename the session' },
    pinned: { type: 'boolean', description: 'Pin or unpin the session' },
    status: { type: 'string', description: 'active, archived, etc.' },
  },
  required: ['id'],
} as const;

export const AGENT_SESSION_MESSAGE_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    sessionId: { type: 'string' },
    role: { type: 'string' },
    content: { type: 'string' },
    source: { type: 'string', nullable: true },
    author: { type: 'string', nullable: true },
    createdAt: { type: 'string', nullable: true },
  },
} as const;

export const MCP_AGENT_SESSION_MESSAGES_LIST_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Agent session ID' },
    since: { type: 'string', description: 'Only messages created after this ISO timestamp' },
    limit: { type: 'number', description: 'Max messages to return (default: 200)' },
  },
  required: ['id'],
} as const;
export const MCP_AGENT_SESSION_MESSAGES_LIST_OUTPUT = mcpItemsOutput(AGENT_SESSION_MESSAGE_SCHEMA);

export const AGENT_SESSION_CHECKPOINT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    sessionId: { type: 'string' },
    seq: { type: 'number' },
    kind: { type: 'string' },
    title: { type: 'string', nullable: true },
    summary: { type: 'string' },
    repo: { type: 'string', nullable: true },
    branch: { type: 'string', nullable: true },
    commit: { type: 'string', nullable: true },
    createdAt: { type: 'string', nullable: true },
  },
} as const;

export const MCP_AGENT_SESSION_CHECKPOINTS_LIST_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Agent session ID' },
    sinceSeq: { type: 'number', description: 'Only checkpoints with seq greater than this' },
    limit: { type: 'number', description: 'Max checkpoints to return (default: 100)' },
  },
  required: ['id'],
} as const;
export const MCP_AGENT_SESSION_CHECKPOINTS_LIST_OUTPUT = mcpItemsOutput(AGENT_SESSION_CHECKPOINT_SCHEMA);

export const MCP_AGENT_SESSION_CHECKPOINT_CREATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Agent session ID' },
    summary: { type: 'string', description: 'What changed since the last checkpoint — terse and concrete' },
    kind: {
      type: 'string',
      enum: ['progress', 'decision', 'handoff', 'milestone', 'blocker', 'note'],
      description: 'Checkpoint kind (default: progress)',
    },
    title: { type: 'string', description: 'Optional short label' },
    status: { type: 'string', description: 'Current status, e.g. in_progress, blocked, done' },
    next: { type: 'string', description: 'The single next step a fresh agent should take' },
    decisions: { type: 'array', items: { type: 'string' }, description: 'Decisions made that should not be re-litigated' },
    open: { type: 'array', items: { type: 'string' }, description: 'Open threads to pick up' },
    blockers: { type: 'array', items: { type: 'string' }, description: 'Current blockers' },
    files: { type: 'array', items: { type: 'string' }, description: 'Files or paths touched' },
    tests: { type: 'string', description: 'Test/verification state' },
    repo: { type: 'string', description: 'Repository URL or slug; enables repo-based resume' },
    branch: { type: 'string' },
    commit: { type: 'string' },
    harness: { type: 'string', description: 'Who wrote it: claude-code, codex, cursor, kylrix...' },
    author: { type: 'string' },
    refs: { type: 'object', description: 'Ids of notes/goals/ideas this checkpoint refers to' },
    dedupeKey: { type: 'string', description: 'Idempotency key; retries return the existing checkpoint' },
  },
  required: ['id', 'summary'],
} as const;

export const MCP_AGENT_SESSION_BRIEF_INPUT = MCP_ID_INPUT('Agent session ID');

export const MCP_AGENT_SESSION_SUMMARIZE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Agent session ID' },
  },
  required: ['id'],
} as const;

export const MCP_AGENT_SESSION_RESUME_INPUT = {
  type: 'object',
  properties: {
    sessionId: { type: 'string', description: 'Explicit session id (optional)' },
    repo: { type: 'string', description: 'Repo URL/slug — resumes the latest session that worked on it' },
    workspaceId: { type: 'string', description: 'Workspace fallback when no repo/session is given' },
    sinceSeq: { type: 'number', description: 'Return checkpoints after this sequence (default: after the brief watermark)' },
    autoSummarize: { type: 'boolean', description: 'Fold new checkpoints into a fresh brief before returning (default true)' },
  },
} as const;

export const MCP_AGENT_SESSION_MESSAGE_CREATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Agent session ID' },
    content: { type: 'string', description: 'Message body (your reply or note)' },
    role: {
      type: 'string',
      enum: ['user', 'assistant', 'system', 'tool', 'agent'],
      description: 'Message role. External agents typically post as assistant or agent.',
    },
    source: { type: 'string', description: 'Who produced it (claude-code, codex, web, api...)' },
    author: { type: 'string', description: 'Optional display name for the author' },
  },
  required: ['id', 'content'],
} as const;
