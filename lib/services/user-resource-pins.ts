'use client';
import { ulid } from '@/lib/utils/ulid';

import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';

export type PinnableResourceType =
  | 'note'
  | 'credential'
  | 'totp'
  | 'task'
  | 'calendar'
  | 'event'
  | 'form'
  | 'project'
  | 'conversation'
  | 'message'
  | 'call'
  | 'moment';

export interface UserResourcePinRow {
  $id: string;
  id: string;
  userId: string;
  resourceType: PinnableResourceType;
  resourceId: string;
  pinnedAt?: string | null;
}

export const UserResourcePinService = {
  async listForUser(userId: string, resourceType?: PinnableResourceType): Promise<UserResourcePinRow[]> {
    if (typeof window !== 'undefined') {
      try {
        const { listResourcePinsSecure } = await import('@/lib/actions/secure-ops');
        const rows = await listResourcePinsSecure(userId, resourceType);
        return (rows || []).map((r: any) => ({
          ...r,
          $id: r.id,
          resourceType: r.resourceType as PinnableResourceType,
        }));
      } catch {
        return [];
      }
    }
    try {
      const conditions = [eq(schema.userResourcePins.userId, userId)];
      if (resourceType) {
        conditions.push(eq(schema.userResourcePins.resourceType, resourceType));
      }
      const rows = await db
        .select()
        .from(schema.userResourcePins)
        .where(and(...conditions));

      return rows.map((r) => ({
        ...r,
        $id: r.id,
        resourceType: r.resourceType as PinnableResourceType,
      }));
    } catch {
      return [];
    }
  },

  async pin(userId: string, resourceType: PinnableResourceType, resourceId: string): Promise<UserResourcePinRow> {
    if (typeof window !== 'undefined') {
      const { pinResourceSecure } = await import('@/lib/actions/secure-ops');
      const row = await pinResourceSecure(userId, resourceType, resourceId);
      return {
        $id: (row as any).$id || (row as any).id,
        id: (row as any).id,
        userId,
        resourceType,
        resourceId,
        pinnedAt: (row as any).pinnedAt || new Date().toISOString(),
      };
    }
    const existing = await this.findPin(userId, resourceType, resourceId);
    if (existing) return existing;

    const id = ulid();
    const now = new Date().toISOString();

    const row = {
      id,
      userId,
      resourceType,
      resourceId,
      pinnedAt: now,
    };

    try {
      await db.insert(schema.userResourcePins).values(row);
    } catch {}

    return { ...row, $id: id };
  },

  async unpin(userId: string, resourceType: PinnableResourceType, resourceId: string): Promise<void> {
    if (typeof window !== 'undefined') {
      const { unpinResourceSecure } = await import('@/lib/actions/secure-ops');
      await unpinResourceSecure(userId, resourceType, resourceId).catch(() => {});
      return;
    }
    try {
      await db
        .delete(schema.userResourcePins)
        .where(
          and(
            eq(schema.userResourcePins.userId, userId),
            eq(schema.userResourcePins.resourceType, resourceType),
            eq(schema.userResourcePins.resourceId, resourceId)
          )
        );
    } catch {}
  },

  async findPin(
    userId: string,
    resourceType: PinnableResourceType,
    resourceId: string
  ): Promise<UserResourcePinRow | null> {
    try {
      const rows = await db
        .select()
        .from(schema.userResourcePins)
        .where(
          and(
            eq(schema.userResourcePins.userId, userId),
            eq(schema.userResourcePins.resourceType, resourceType),
            eq(schema.userResourcePins.resourceId, resourceId)
          )
        )
        .limit(1);

      if (rows.length > 0) {
        const r = rows[0];
        return {
          ...r,
          $id: r.id,
          resourceType: r.resourceType as PinnableResourceType,
        };
      }
    } catch {}

    return null;
  },

  async isPinned(userId: string, resourceType: PinnableResourceType, resourceId: string): Promise<boolean> {
    const row = await this.findPin(userId, resourceType, resourceId);
    return !!row;
  },
};

export function resolveEffectivePinned(
  actorId: string | null | undefined,
  ownerId: string | null | undefined,
  resourceId: string,
  rowIsPinned: boolean | string[] | null | undefined,
  collaboratorPinIds: ReadonlySet<string>,
  resourceType?: PinnableResourceType
): boolean {
  if (resourceType === 'message') {
    return collaboratorPinIds.has(resourceId);
  }

  if (resourceType === 'conversation') {
    if (collaboratorPinIds.has(resourceId)) return true;
    if (!actorId || !Array.isArray(rowIsPinned)) return false;
    return rowIsPinned.includes(actorId);
  }

  // Auth may still be resolving (actorId not known yet). The row's own pin flag is
  // the only available truth then; returning false made pinned sections flicker.
  if (!actorId) {
    return rowIsPinned === true || String(rowIsPinned) === 'true';
  }

  const owner = ownerId || '';
  if (actorId === owner) {
    return rowIsPinned === true || String(rowIsPinned) === 'true' || collaboratorPinIds.has(resourceId);
  }
  return collaboratorPinIds.has(resourceId);
}
