import { MCP_ID_INPUT, MCP_LIMIT_INPUT, mcpItemsOutput } from './common';
import { z } from 'zod';
import { ulid } from '@/lib/utils/ulid';

export const flowCreateInputZod = z.object({
  title: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  kind: z.string().optional(),
  templateId: z.string().optional(),
  workspaceId: z.string().nullable().optional(),
  steps: z.array(z.record(z.string(), z.unknown())).optional(),
  triggers: z.array(z.record(z.string(), z.unknown())).optional(),
  category: z.string().optional(),
  niche: z.string().optional(),
  id: z.string().optional(),
});

export type FlowCreateInput = z.infer<typeof flowCreateInputZod>;

export interface FlowRecord {
  id: string;
  name: string;
  title: string;
  description: string | null;
  category: string | null;
  isPublic: boolean;
  steps: any[];
  installCount: number;
  reviewStatus: string | null;
  version: number;
  contentHash: string | null;
  createdAt?: string | null;
}

export function resolveFlowCreateFields(body: Record<string, unknown>) {
  const name = String(body.name || body.title || '').trim();
  if (!name) {
    throw new Error('name required');
  }
  return {
    id: body.id != null ? String(body.id) : ulid(),
    name,
    description: String(body.description || ''),
    niche: String(body.category || body.niche || 'workspace'),
    steps: Array.isArray(body.steps) ? body.steps : [],
  };
}

export function shapeFlowInstallListItem(row: Record<string, unknown>) {
  const r = row as any;
  return {
    id: String(r.$id || r.id),
    flowId: r.flowId || r.workflowId || null,
    scopeKey: r.scopeKey || null,
    createdAt: r.$createdAt || r.createdAt || null,
  };
}

export function shapeFlowListItem(row: Record<string, unknown>) {
  const r = row as any;
  let steps = r.steps;
  if (typeof steps === 'string') {
    try {
      steps = JSON.parse(steps);
    } catch {
      steps = [];
    }
  }
  const name = r.name || r.title || 'Untitled';
  return {
    id: String(r.workflowId || r.$id || r.id),
    name,
    title: name,
    description: r.description || null,
    category: r.category || r.niche || null,
    isPublic: !!r.isPublic,
    steps: steps ?? [],
    installCount: r.installCount ?? 0,
    reviewStatus: r.reviewStatus || null,
    version: r.version ?? 0,
    contentHash: r.contentHash || null,
  };
}

const FLOW_LIST_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string', nullable: true },
    category: { type: 'string', nullable: true },
  },
} as const;

export const FLOW_RECORD_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    steps: { type: 'array', items: { type: 'object' } },
  },
} as const;

export const MCP_FLOW_LIST_INPUT = MCP_LIMIT_INPUT;
export const MCP_FLOW_LIST_OUTPUT = mcpItemsOutput(FLOW_LIST_ITEM_SCHEMA);
export const MCP_FLOW_GET_INPUT = MCP_ID_INPUT('ID of the flow');
export const MCP_FLOW_CREATE_INPUT = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Title of the flow (alias: name)' },
    name: { type: 'string', description: 'Name of the flow (alias: title)' },
    description: { type: 'string', description: 'Flow description' },
    steps: { type: 'array', items: { type: 'object' }, description: 'Sequential executable steps' },
    category: { type: 'string', description: 'Category (productivity, agent, data, etc.)' },
  },
} as const;
export const MCP_FLOW_DELETE_INPUT = MCP_ID_INPUT('ID of the flow to delete');

// ── Live flow plugin management ──

export const MCP_FLOW_INSTALL_INPUT = MCP_ID_INPUT('ID of the flow to install');
export const MCP_FLOW_UNINSTALL_INPUT = MCP_ID_INPUT('ID of the flow to uninstall');

export const MCP_FLOW_BINDING_INPUT = {
  type: 'object',
  properties: {
    flowId: { type: 'string', description: 'Flow ID to configure' },
    enabled: { type: 'boolean', description: 'Enable or disable the flow for this scope' },
    surfaces: {
      type: 'array',
      items: { type: 'string', enum: ['web', 'mcp', 'api'] },
      description: 'Allowed surfaces for this scope',
    },
    workspaceId: { type: 'string', description: 'Workspace ID to scope the binding' },
    entityKind: { type: 'string', description: 'Object kind (idea, goal, event, form, vault...)' },
    entityId: { type: 'string', description: 'Object ID to scope the binding' },
    config: { type: 'object', description: 'Flow config values for this scope' },
  },
  required: ['flowId'],
} as const;

export const MCP_FLOW_RUN_INPUT = {
  type: 'object',
  properties: {
    flowId: { type: 'string', description: 'Installed flow ID to run' },
    kind: { type: 'string', description: 'Entity kind for context' },
    id: { type: 'string', description: 'Entity ID for context' },
    workspaceId: { type: 'string', description: 'Workspace context' },
  },
  required: ['flowId'],
} as const;

export const MCP_FLOW_RUNS_INPUT = {
  type: 'object',
  properties: {
    flowId: { type: 'string', description: 'Optional flow ID filter' },
    limit: { type: 'number', description: 'Maximum runs to return' },
  },
} as const;

const FLOW_PLUGIN_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    flowId: { type: 'string' },
    name: { type: 'string' },
    enabled: { type: 'boolean' },
    surfaces: { type: 'array', items: { type: 'string' }, nullable: true },
  },
} as const;

const FLOW_RUN_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    flowId: { type: 'string' },
    trigger: { type: 'string' },
    surface: { type: 'string' },
    status: { type: 'string' },
    createdAt: { type: 'string' },
  },
} as const;

export const MCP_FLOW_PLUGINS_OUTPUT = mcpItemsOutput(FLOW_PLUGIN_ITEM_SCHEMA);
export const MCP_FLOW_RUNS_OUTPUT = mcpItemsOutput(FLOW_RUN_ITEM_SCHEMA);
