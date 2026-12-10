import { ulid } from '@/lib/utils/ulid';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, desc, inArray, sql } from 'drizzle-orm';
import { WorkflowChain } from '@/lib/workflow-engine';
import { TelemetryNiche } from '@/lib/context-engine';
import {
  manifestFromRow,
  parseJsonArray,
  type FlowManifest,
  type FlowSurface,
  type FlowTrigger,
} from '@/lib/flows/manifest';
import { KYLRIX_PUBLISHER, type FlowPublisher } from '@/lib/flows/types';

export type StoredWorkflow = WorkflowChain & {
  manifest: FlowManifest;
  surfaces: FlowSurface[];
  triggers: FlowTrigger[];
  publisher: FlowPublisher;
  version: number;
  installCount: number;
  reviewStatus: string | null;
  ownerId: string | null;
  contentHash: string | null;
  source: 'builtin' | 'community' | 'yours';
};

function mapRow(row: any): StoredWorkflow {
  const steps = parseJsonArray(row.steps);
  const manifest = manifestFromRow(row, steps);
  const flowId = row.workflowId as string;
  const handle = row.publisherHandle || (flowId.startsWith('kylrix-') ? KYLRIX_PUBLISHER.handle : '@community');
  return {
    id: flowId,
    name: row.name,
    description: row.description || '',
    niche: row.niche as TelemetryNiche,
    steps: manifest.steps,
    isPublic: Boolean(row.isPublic),
    isAnonymized: Boolean(row.isAnonymized),
    createdAt: row.createdAt || new Date().toISOString(),
    manifest,
    surfaces: manifest.surfaces,
    triggers: manifest.triggers,
    publisher: {
      handle,
      verified: (row.verifiedKind as FlowPublisher['verified']) || (flowId.startsWith('kylrix-') ? 'kylrix' : null),
    },
    version: Number(row.version) || 1,
    installCount: Number(row.installCount) || 0,
    reviewStatus: row.reviewStatus ?? null,
    ownerId: row.ownerId ?? null,
    contentHash: row.contentHash ?? null,
    source: flowId.startsWith('kylrix-') ? 'builtin' : row.isPublic ? 'community' : 'yours',
  };
}

function serializeManifest(wf: WorkflowChain & { manifest?: unknown }): string | null {
  const raw = (wf as any).manifest;
  if (!raw) return null;
  return typeof raw === 'string' ? raw : JSON.stringify(raw);
}

export const WorkflowDbService = {
  async saveWorkflow(wf: WorkflowChain, userId?: string): Promise<string> {
    const id = wf.id || ulid();
    const now = new Date().toISOString();
    const stepsArr = Array.isArray(wf.steps) ? wf.steps : [];

    const payload = {
      id,
      workflowId: wf.id,
      name: wf.name,
      description: wf.description || '',
      niche: wf.niche,
      isPublic: Boolean(wf.isPublic),
      steps: JSON.stringify(stepsArr),
      ownerId: userId || null,
      createdAt: now,
      updatedAt: now,
    };

    const extended: Record<string, unknown> = {};
    const manifestJson = serializeManifest(wf as any);
    if (manifestJson) {
      extended.manifest = manifestJson;
      const manifest = manifestFromRow({ manifest: manifestJson }, stepsArr);
      extended.surfaces = JSON.stringify(manifest.surfaces);
      extended.triggers = JSON.stringify(manifest.triggers);
    } else {
      const surfaces = (wf as any).surfaces;
      const triggers = (wf as any).triggers;
      if (Array.isArray(surfaces)) extended.surfaces = JSON.stringify(surfaces);
      if (Array.isArray(triggers)) extended.triggers = JSON.stringify(triggers);
    }
    if (typeof (wf as any).publisherHandle === 'string') extended.publisherHandle = (wf as any).publisherHandle;
    if (typeof (wf as any).contentHash === 'string') extended.contentHash = (wf as any).contentHash;

    const existing = await db
      .select()
      .from(schema.workflows)
      .where(eq(schema.workflows.workflowId, wf.id))
      .limit(1);

    if (existing.length > 0) {
      if (existing[0].ownerId && existing[0].ownerId !== userId) {
        throw new Error('Forbidden');
      }
      await db
        .update(schema.workflows)
        .set({
          ...payload,
          id: existing[0].id,
          ownerId: existing[0].ownerId ?? userId ?? null,
          createdAt: existing[0].createdAt || now,
          ...extended,
          updatedAt: now,
        })
        .where(eq(schema.workflows.id, existing[0].id));
    } else {
      await db.insert(schema.workflows).values({ ...payload, ...extended });
    }

    return id;
  },

  async listWorkflows(userId?: string): Promise<StoredWorkflow[]> {
    try {
      const base = db.select().from(schema.workflows);
      const rows = userId
        ? await base.where(eq(schema.workflows.ownerId, userId)).orderBy(desc(schema.workflows.createdAt)).limit(200)
        : await base.orderBy(desc(schema.workflows.createdAt)).limit(200);
      return rows.map(mapRow);
    } catch {
      return [];
    }
  },

  async listPublicWorkflows(): Promise<StoredWorkflow[]> {
    try {
      const rows = await db
        .select()
        .from(schema.workflows)
        .where(eq(schema.workflows.isPublic, true))
        .orderBy(desc(schema.workflows.createdAt))
        .limit(200);
      return rows.map(mapRow);
    } catch {
      return [];
    }
  },

  async listByWorkflowIds(workflowIds: string[]): Promise<StoredWorkflow[]> {
    const ids = [...new Set(workflowIds.map((id) => String(id || '').trim()).filter(Boolean))];
    if (!ids.length) return [];
    try {
      const rows = await db
        .select()
        .from(schema.workflows)
        .where(inArray(schema.workflows.workflowId, ids));
      return rows.map(mapRow);
    } catch {
      return [];
    }
  },

  async deleteWorkflow(workflowId: string, ownerId?: string): Promise<void> {
    try {
      if (ownerId) {
        await db
          .delete(schema.workflows)
          .where(and(eq(schema.workflows.workflowId, workflowId), eq(schema.workflows.ownerId, ownerId)));
        return;
      }
      await db.delete(schema.workflows).where(eq(schema.workflows.workflowId, workflowId));
    } catch {}
  },

  async getByWorkflowId(workflowId: string): Promise<StoredWorkflow | null> {
    try {
      const rows = await db
        .select()
        .from(schema.workflows)
        .where(eq(schema.workflows.workflowId, workflowId))
        .limit(1);
      if (rows.length === 0) return null;
      return mapRow(rows[0]);
    } catch {
      return null;
    }
  },

  async incrementInstallCount(workflowId: string): Promise<number> {
    try {
      await db
        .update(schema.workflows)
        .set({
          installCount: sql`COALESCE(${schema.workflows.installCount}, 0) + 1`,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.workflows.workflowId, workflowId));
      const rows = await db
        .select({ installCount: schema.workflows.installCount })
        .from(schema.workflows)
        .where(eq(schema.workflows.workflowId, workflowId))
        .limit(1);
      return Number(rows[0]?.installCount) || 0;
    } catch {
      return 0;
    }
  },

  async setPublishState(
    workflowId: string,
    opts: { isPublic: boolean; isGuest?: boolean; actorId: string; reviewStatus?: string }
  ): Promise<any> {
    const owned = await db
      .select({ id: schema.workflows.id })
      .from(schema.workflows)
      .where(and(eq(schema.workflows.workflowId, workflowId), eq(schema.workflows.ownerId, opts.actorId)))
      .limit(1);
    if (!owned.length) throw new Error('Flow not found or unauthorized');

    await db
      .update(schema.workflows)
      .set({ isPublic: opts.isPublic, updatedAt: new Date().toISOString() })
      .where(eq(schema.workflows.id, owned[0].id));

    return { id: workflowId, isPublic: opts.isPublic };
  },

  async setReviewStatus(workflowId: string, reviewStatus: string, extra?: { isPublic?: boolean }) {
    await db
      .update(schema.workflows)
      .set({
        reviewStatus,
        ...(typeof extra?.isPublic === 'boolean' ? { isPublic: extra.isPublic } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.workflows.workflowId, workflowId));

    return { id: workflowId, reviewStatus };
  },};
