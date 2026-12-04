import { MCP_EMPTY_INPUT, mcpItemsOutput } from './common';

export const MCP_COLLAB_RESOURCE_INPUT = {
  type: 'object',
  properties: {
    resourceType: {
      type: 'string',
      description: 'Resource kind: note, goal, event, form, vault, flow, workspace',
    },
    resourceId: { type: 'string', description: 'Resource row ID' },
  },
  required: ['resourceType', 'resourceId'],
} as const;

export const MCP_COLLAB_LIST_INPUT = MCP_COLLAB_RESOURCE_INPUT;

export const MCP_COLLAB_INVITE_INPUT = {
  type: 'object',
  properties: {
    resourceType: { type: 'string', description: 'Resource kind' },
    resourceId: { type: 'string', description: 'Resource row ID' },
    targetUserId: { type: 'string', description: 'User ID to invite' },
    permission: { type: 'string', enum: ['viewer', 'editor', 'admin'], description: 'Access level' },
  },
  required: ['resourceType', 'resourceId', 'targetUserId'],
} as const;

export const MCP_COLLAB_REMOVE_INPUT = {
  type: 'object',
  properties: {
    resourceType: { type: 'string' },
    resourceId: { type: 'string' },
    targetUserId: { type: 'string', description: 'Collaborator user ID to remove' },
  },
  required: ['resourceType', 'resourceId', 'targetUserId'],
} as const;

export const MCP_COLLAB_RESPOND_INPUT = {
  type: 'object',
  properties: {
    resourceType: { type: 'string' },
    resourceId: { type: 'string' },
    accept: { type: 'boolean', description: 'Accept or decline the invite' },
  },
  required: ['resourceType', 'resourceId', 'accept'],
} as const;

export const MCP_COLLAB_SHARED_INPUT = MCP_EMPTY_INPUT;

const COLLABORATOR_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    userId: { type: 'string' },
    displayName: { type: 'string' },
    permission: { type: 'string' },
    status: { type: 'string' },
  },
} as const;

const SHARED_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    resourceId: { type: 'string' },
    resourceType: { type: 'string' },
    title: { type: 'string' },
    permission: { type: 'string' },
    status: { type: 'string' },
  },
} as const;

export const MCP_COLLAB_LIST_OUTPUT = mcpItemsOutput(COLLABORATOR_ITEM_SCHEMA);
export const MCP_COLLAB_SHARED_OUTPUT = mcpItemsOutput(SHARED_ITEM_SCHEMA);
