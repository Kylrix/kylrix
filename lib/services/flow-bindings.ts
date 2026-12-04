import { ulid } from '@/lib/utils/ulid';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import type { FlowSurface } from '@/lib/flows/manifest';
import {
  objectScopeKey,
  workspaceScopeKey,
  resolveFlowBinding,
  type FlowBindingScopeType,
  type FlowBindingTarget,
} from '@/lib/flows/binding-resolve';

export { objectScopeKey, workspaceScopeKey };
export type { FlowBindingScopeType, FlowBindingTarget };

export type FlowBindingRow = {
  id: string;
  userId: string;
  flowId: string;
  scopeType: FlowBindingScopeType;
  scopeKey: string;
  enabled: boolean;
  surfaces: FlowSurface[] | null;
  config: Record<string, unknown> | null;
};

function parseSurfaceList(value: unknown): FlowSurface[] | null {
  if (!Array.isArray(value)) return null;
  const out = value.filter((v): v is FlowSurface => v === 'web' || v === 'mcp' || v === 'api');
  return out.length ? out : null;
}

function mapRow(row: any): FlowBindingRow {
  let surfaces: FlowSurface[] | null = null;
  let config: Record<string, unknown> | null = null;
  try { surfaces = row.surfaces ? parseSurfaceList(JSON.parse(row.surfaces)) : null; } catch { surfaces = null; }
  try { config = row.config ? JSON.parse(row.config) : null; } catch { config = null; }
  return {
    id: row.id,
    userId: row.userId,
    flowId: row.flowId,
    scopeType: row.scopeType as FlowBindingScopeType,
    scopeKey: row.scopeKey,
    enabled: Boolean(row.enabled),
    surfaces,
    config,
  };
}

export const FlowBindingService = {
  async listForUser(userId: string): Promise<FlowBindingRow[]> {
    try {
      const rows = await db
        .select()
        .from(schema.flowBindings)
        .where(eq(schema.flowBindings.userId, userId));
      return rows.map(mapRow);
    } catch {
      return [];
    }
  },

  async listForFlows(userId: string, flowIds: string[]): Promise<FlowBindingRow[]> {
    if (!flowIds.length) return [];
    try {
      const rows = await db
        .select()
        .from(schema.flowBindings)
        .where(and(eq(schema.flowBindings.userId, userId), inArray(schema.flowBindings.flowId, flowIds)));
      return rows.map(mapRow);
    } catch {
      return [];
    }
  },

  async upsert(params: {
    userId: string;
    flowId: string;
    scopeType: FlowBindingScopeType;
    scopeKey: string;
    enabled?: boolean;
    surfaces?: FlowSurface[] | null;
    config?: Record<string, unknown> | null;
  }): Promise<FlowBindingRow> {
    const now = new Date().toISOString();
    const surfacesJson =
      params.surfaces === undefined ? null : params.surfaces ? JSON.stringify(params.surfaces) : null;
    const configJson =
      params.config === undefined ? null : params.config ? JSON.stringify(params.config) : null;

    const existing = await db
      .select()
      .from(schema.flowBindings)
      .where(
        and(
          eq(schema.flowBindings.userId, params.userId),
          eq(schema.flowBindings.flowId, params.flowId),
          eq(schema.flowBindings.scopeType, params.scopeType),
          eq(schema.flowBindings.scopeKey, params.scopeKey),
        )
      )
      .limit(1);

    if (existing.length) {
      const update: Record<string, unknown> = { updatedAt: now };
      if (typeof params.enabled === 'boolean') update.enabled = params.enabled;
      if (params.surfaces !== undefined) update.surfaces = surfacesJson;
      if (params.config !== undefined) update.config = configJson;
      await db
        .update(schema.flowBindings)
        .set(update)
        .where(eq(schema.flowBindings.id, existing[0].id));
      return mapRow({ ...existing[0], ...update });
    }

    const row = {
      id: ulid(),
      userId: params.userId,
      flowId: params.flowId,
      scopeType: params.scopeType,
      scopeKey: params.scopeKey,
      enabled: params.enabled === undefined ? true : params.enabled,
      surfaces: surfacesJson,
      config: configJson,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(schema.flowBindings).values(row);
    return mapRow(row);
  },

  async remove(params: {
    userId: string;
    flowId: string;
    scopeType: FlowBindingScopeType;
    scopeKey: string;
  }): Promise<void> {
    await db
      .delete(schema.flowBindings)
      .where(
        and(
          eq(schema.flowBindings.userId, params.userId),
          eq(schema.flowBindings.flowId, params.flowId),
          eq(schema.flowBindings.scopeType, params.scopeType),
          eq(schema.flowBindings.scopeKey, params.scopeKey),
        )
      );
  },

  resolve: resolveFlowBinding,
};
