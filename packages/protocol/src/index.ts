/**
 * @kylrix/protocol — frozen, runtime-agnostic contracts shared by the web app,
 * SDK consumers (React Native, Node), the CLI, and MCP.
 *
 * Nothing in this package may import React, a router, a DOM global, or any
 * storage adapter. Keep it pure types and pure functions.
 */

export const PROTOCOL_VERSION = '0.0.0';

export { ulid, isUlid, resolveId, setUlidRandomizer } from './ulid';
export type { UlidRandomizer } from './ulid';
export {
  AGENT_GUIDE_VERSION,
  AGENT_GUIDE_UPDATED_AT,
  AGENT_GUIDE_BLOCK_BEGIN,
  AGENT_GUIDE_BLOCK_END,
  AGENT_GUIDE_SERVER_INSTRUCTIONS,
  buildAgentInstructionsBlock,
  buildAgentGuide,
} from './agent-guide';
export type { AgentGuide, AgentGuideInput } from './agent-guide';

export const ENTITY_KINDS = [
  'note',
  'goal',
  'event',
  'form',
  'flow',
  'vault',
  'totp',
  'workspace',
  'agent_session',
] as const;

export type EntityKind = (typeof ENTITY_KINDS)[number];

/** Client-minted ids: ULIDs are unique, sortable, and safe for offline creation. */
export type EntityId = string;

export interface SyncOperation<TPayload = unknown> {
  /** Dedupe key: replays of the same op must be no-ops server-side. */
  opId: EntityId;
  entityKind: EntityKind;
  entityId: EntityId;
  /** Monotonic per-entity client version used for ordering and rebase. */
  clientVersion: number;
  payload: TPayload;
}
