/**
 * Canonical Workspace contract — REST, MCP, and agent tools.
 */
import { z } from 'zod';

export const WORKSPACE_VISIBILITIES = ['private', 'public', 'team'] as const;
export type WorkspaceVisibility = (typeof WORKSPACE_VISIBILITIES)[number];

export const WORKSPACE_COLLABORATOR_ROLES = ['read', 'write', 'admin', 'editor', 'viewer'] as const;

export const workspaceCreateInputZod = z.object({
  id: z.string().min(1).optional(),
  title: z.string().min(1),
  summary: z.string().optional(),
  visibility: z.enum(WORKSPACE_VISIBILITIES).optional(),
  isAgentic: z.boolean().optional(),
});

export const workspaceUpdateInputZod = z.object({
  id: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  summary: z.string().optional(),
  visibility: z.enum(WORKSPACE_VISIBILITIES).optional(),
});

export const workspaceListQueryZod = z.object({
  limit: z.number().int().positive().max(100).optional(),
});

export const workspaceCollaboratorInputZod = z.object({
  workspaceId: z.string().min(1),
  userId: z.string().min(1),
  role: z.enum(['editor', 'viewer', 'admin']).optional(),
  permission: z.enum(['read', 'write', 'admin']).optional(),
});

export const linkToProjectInputZod = z.object({
  objectType: z.enum(['note', 'goal']),
  objectId: z.string().min(1),
  projectId: z.string().optional(),
  workspaceId: z.string().optional(),
});

export const switchWorkspaceInputZod = z.object({
  workspaceId: z.string().min(1),
  workspaceTitle: z.string().optional(),
});

export type WorkspaceCreateInput = z.infer<typeof workspaceCreateInputZod>;
export type WorkspaceUpdateInput = z.infer<typeof workspaceUpdateInputZod>;

export interface WorkspaceRecord {
  id: string;
  title: string;
  name?: string;
  summary: string | null;
  description?: string | null;
  visibility: string | null;
  isAgentic: boolean;
  isShared?: boolean;
  role?: string;
  inviteCode?: string | null;
  privacyMode?: boolean;
  updatedAt: string | null;
  createdAt: string | null;
}

export function shapeWorkspace(
  row: Record<string, unknown>,
  extras?: Pick<WorkspaceRecord, 'isShared' | 'role'>,
): WorkspaceRecord {
  const r = row as any;
  const title = r.title || r.name || 'Untitled';
  const summary = r.summary ?? r.description ?? null;
  let privacyMode = false;
  try {
    if (r.metadata) {
      const meta = typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata;
      privacyMode = Boolean(meta?.privacyMode);
    }
  } catch {}
  if (r.privacyMode !== undefined) privacyMode = Boolean(r.privacyMode);

  return {
    id: String(r.$id || r.id),
    title,
    name: title,
    summary,
    description: summary,
    visibility: r.visibility ?? null,
    isAgentic: Boolean(r.isAgentic),
    inviteCode: r.inviteCode ?? null,
    privacyMode,
    ...(extras?.isShared !== undefined ? { isShared: extras.isShared } : {}),
    ...(extras?.role ? { role: extras.role } : {}),
    updatedAt: r.$updatedAt || r.updatedAt || null,
    createdAt: r.$createdAt || r.createdAt || null,
  };
}

export function shapeWorkspaceCollaborator(row: Record<string, unknown>) {
  const r = row as any;
  return {
    id: String(r.$id || r.id),
    userId: r.userId,
    role: r.permission || r.role || 'writer',
    permission: r.permission || null,
    status: r.status || null,
    inviterId: r.inviterId || null,
    invitedAt: r.invitedAt || null,
  };
}


export const WORKSPACE_INVITE_SCOPES = ['read', 'write', 'admin'] as const;
export type WorkspaceInviteAccessScope = (typeof WORKSPACE_INVITE_SCOPES)[number];

export interface WorkspaceInviteUseView {
  id: string;
  userId: string | null;
  name: string | null;
  username: string | null;
  email: string | null;
  anonymous: boolean;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
  joinedAt: string | null;
  viewCount: number;
}

export interface WorkspaceInvite {
  kind: 'default';
  id: 'default';
  workspaceId: string;
  name: string;
  code: string;
  label: null;
  scope: WorkspaceInviteAccessScope;
  keychainScope: boolean;
  expiresAt: string | null;
  expired: boolean;
  createdAt: string | null;
  createdByYou: boolean;
  uses: WorkspaceInviteUseView[];
}

export interface WorkspaceScopedInviteView {
  kind: 'scoped';
  id: string;
  workspaceId: string;
  code: string;
  label: string | null;
  scope: WorkspaceInviteAccessScope;
  keychainScope: boolean;
  expiresAt: string | null;
  expired: boolean;
  createdAt: string | null;
  createdByYou: boolean;
  uses: WorkspaceInviteUseView[];
}

export type WorkspaceInviteLink = WorkspaceInvite | WorkspaceScopedInviteView;

export interface WorkspaceInviteListResult {
  defaultInvite: WorkspaceInvite;
  invites: WorkspaceScopedInviteView[];
}

export interface EnsureWorkspaceInviteResult {
  invite: WorkspaceInviteLink;
  reused: boolean;
}

export interface WorkspaceInviteCreateInput {
  scope?: WorkspaceInviteAccessScope;
  keychainScope?: boolean;
  label?: string;
  expiresAt?: string | null;
  expiresInDays?: number;
  noReuse?: boolean;
}

export interface WorkspaceInviteUpdateInput {
  scope?: WorkspaceInviteAccessScope;
  keychainScope?: boolean;
  label?: string;
  expiresAt?: string | null;
  expiresInDays?: number;
}

export const workspaceInviteCreateInputZod = z.object({
  scope: z.enum(WORKSPACE_INVITE_SCOPES).optional(),
  keychainScope: z.boolean().optional(),
  label: z.string().max(80).optional(),
  expiresAt: z.string().min(1).nullable().optional(),
  expiresInDays: z.number().int().positive().optional(),
  noReuse: z.boolean().optional(),
});

export const workspaceInviteUpdateInputZod = z.object({
  scope: z.enum(WORKSPACE_INVITE_SCOPES).optional(),
  keychainScope: z.boolean().optional(),
  label: z.string().max(80).optional(),
  expiresAt: z.string().min(1).nullable().optional(),
  expiresInDays: z.number().int().positive().optional(),
});

export type WorkspaceInviteCreateInputSchema = z.infer<typeof workspaceInviteCreateInputZod>;
export type WorkspaceInviteUpdateInputSchema = z.infer<typeof workspaceInviteUpdateInputZod>;

export const WORKSPACE_INVITE_USE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    userId: { type: ['string', 'null'] },
    name: { type: ['string', 'null'] },
    username: { type: ['string', 'null'] },
    email: { type: ['string', 'null'] },
    anonymous: { type: 'boolean' },
    firstViewedAt: { type: ['string', 'null'] },
    lastViewedAt: { type: ['string', 'null'] },
    joinedAt: { type: ['string', 'null'] },
    viewCount: { type: 'number' },
  },
} as const;

export const WORKSPACE_INVITE_LINK_JSON_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['default', 'scoped'] },
    id: { type: 'string' },
    workspaceId: { type: 'string' },
    name: { type: 'string' },
    code: { type: 'string' },
    label: { type: ['string', 'null'] },
    scope: { type: 'string', enum: [...WORKSPACE_INVITE_SCOPES] },
    keychainScope: { type: 'boolean' },
    expiresAt: { type: ['string', 'null'] },
    expired: { type: 'boolean' },
    createdAt: { type: ['string', 'null'] },
    createdByYou: { type: 'boolean' },
    uses: { type: 'array', items: WORKSPACE_INVITE_USE_JSON_SCHEMA },
  },
} as const;

export const MCP_WORKSPACE_INVITE_LIST_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Workspace id' },
  },
  required: ['id'],
} as const;

export const MCP_WORKSPACE_INVITE_LIST_OUTPUT = {
  type: 'object',
  properties: {
    defaultInvite: WORKSPACE_INVITE_LINK_JSON_SCHEMA,
    invites: { type: 'array', items: WORKSPACE_INVITE_LINK_JSON_SCHEMA },
  },
} as const;

export const MCP_WORKSPACE_INVITE_CREATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Workspace id' },
    scope: { type: 'string', description: 'Access scope: read, write, or admin (default read)' },
    keychainScope: {
      type: 'boolean',
      description: 'Whether recipients can decrypt managed-keychain items',
    },
    label: { type: 'string', description: 'Optional label for a scoped link' },
    expiresAt: {
      type: ['string', 'null'],
      description: 'Optional ISO timestamp when the link expires; omit or null for forever',
    },
    expiresInDays: { type: 'number', description: 'Optional validity in days from now' },
    noReuse: {
      type: 'boolean',
      description: 'Explicitly force a new link even if a matching active link exists',
    },
  },
  required: ['id'],
} as const;

export const MCP_WORKSPACE_INVITE_CREATE_OUTPUT = {
  type: 'object',
  properties: {
    invite: WORKSPACE_INVITE_LINK_JSON_SCHEMA,
    reused: { type: 'boolean' },
  },
} as const;

export const MCP_WORKSPACE_INVITE_UPDATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Workspace id' },
    inviteId: { type: 'string', description: 'Invite id, or "default" for the workspace default invite' },
    scope: { type: 'string', description: 'Access scope: read, write, or admin' },
    keychainScope: { type: 'boolean', description: 'Whether keychain access is included' },
    label: { type: 'string', description: 'Label for a scoped link (empty clears it)' },
    expiresAt: { type: ['string', 'null'], description: 'ISO expiry timestamp, or null for forever' },
    expiresInDays: { type: 'number', description: 'Validity in days from now' },
  },
  required: ['id', 'inviteId'],
} as const;

export const MCP_WORKSPACE_INVITE_REVOKE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Workspace id' },
    inviteId: { type: 'string', description: 'Scoped invite id' },
  },
  required: ['id', 'inviteId'],
} as const;

export const WORKSPACE_RECORD_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    summary: { type: 'string', nullable: true },
    visibility: { type: 'string', nullable: true },
    isAgentic: { type: 'boolean' },
    isShared: { type: 'boolean' },
    role: { type: 'string' },
    inviteCode: { type: 'string', nullable: true },
    privacyMode: { type: 'boolean' },
    updatedAt: { type: 'string', nullable: true },
    createdAt: { type: 'string', nullable: true },
  },
} as const;

export const MCP_WORKSPACE_LIST_INPUT = {
  type: 'object',
  properties: {
    limit: { type: 'number', description: 'Maximum number of workspaces to return (default: 25, max: 100)' },
  },
} as const;

export const MCP_WORKSPACE_GET_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Unique workspace ID' },
  },
  required: ['id'],
} as const;

export const MCP_WORKSPACE_CREATE_INPUT = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Title or name of the workspace' },
    summary: { type: 'string', description: 'Optional description or summary of workspace objectives' },
    visibility: { type: 'string', enum: [...WORKSPACE_VISIBILITIES], description: 'Workspace visibility level' },
    isAgentic: { type: 'boolean', description: 'Set to true for autonomous agentic workspaces' },
  },
  required: ['title'],
} as const;

export const MCP_WORKSPACE_UPDATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'ID of the workspace to modify' },
    title: { type: 'string', description: 'New workspace title' },
    summary: { type: 'string', description: 'Updated workspace description' },
    visibility: { type: 'string', enum: [...WORKSPACE_VISIBILITIES], description: 'Updated visibility' },
  },
  required: ['id'],
} as const;

export const MCP_WORKSPACE_DELETE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'ID of the workspace to delete' },
  },
  required: ['id'],
} as const;

export const MCP_WORKSPACE_LIST_OUTPUT = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: WORKSPACE_RECORD_JSON_SCHEMA,
    },
  },
} as const;

export const MCP_WORKSPACE_COLLABORATORS_LIST_INPUT = {
  type: 'object',
  properties: {
    workspaceId: { type: 'string', description: 'Target workspace ID' },
  },
  required: ['workspaceId'],
} as const;

export const MCP_WORKSPACE_COLLABORATORS_LIST_OUTPUT = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
          role: { type: 'string' },
        },
      },
    },
  },
} as const;

export const MCP_WORKSPACE_COLLABORATOR_ADD_INPUT = {
  type: 'object',
  properties: {
    workspaceId: { type: 'string', description: 'Target workspace ID' },
    userId: { type: 'string', description: 'User ID or agent account ID to add' },
    role: { type: 'string', enum: ['editor', 'viewer', 'admin'], description: 'Assigned collaborator role' },
  },
  required: ['workspaceId', 'userId'],
} as const;

export const MCP_WORKSPACE_COLLABORATOR_UPDATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Target workspace ID' },
    userId: { type: 'string', description: 'User ID of the workspace member to update' },
    scope: { type: 'string', enum: ['read', 'write', 'admin'], description: 'New access scope' },
    keychainScope: {
      type: 'boolean',
      description: 'Whether the member can decrypt managed-keychain items',
    },
  },
  required: ['id', 'userId'],
} as const;
