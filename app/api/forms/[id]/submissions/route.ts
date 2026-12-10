import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { auth } from '@/lib/auth/better-auth';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'lhr1';

/**
 * Plain HTTP read for the form Responses tab. Server actions in dev have been
 * fragile (stale action ids, barrel-compile stalls), so this authenticated GET
 * is the stable path: one session lookup, one access check, one bounded read.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const formId = String(id || '').trim();
  if (!formId) {
    return NextResponse.json({ error: 'formId is required' }, { status: 400 });
  }

  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  const actorId = session?.user?.id;
  if (!actorId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const formRows = await db
      .select({
        userId: schema.forms.userId,
        creatorId: schema.forms.creatorId,
        workspaceId: schema.forms.workspaceId,
      })
      .from(schema.forms)
      .where(eq(schema.forms.id, formId))
      .limit(1);
    const form = formRows[0];
    if (!form) {
      return NextResponse.json({ error: 'Form not found' }, { status: 404 });
    }

    const isOwner = form.userId === actorId || form.creatorId === actorId;
    if (!isOwner) {
      if (!form.workspaceId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      // Explicit accepted collaborators only; the legacy `workspace_members`
      // table must not grant access across accounts.
      const collaborators = await db
        .select({ status: schema.collaborators.status, accepted: schema.collaborators.accepted })
        .from(schema.collaborators)
        .where(
          and(
            eq(schema.collaborators.resourceId, form.workspaceId),
            eq(schema.collaborators.resourceType, 'project'),
            eq(schema.collaborators.userId, actorId),
          ),
        );
      const canView = collaborators.some((c) => {
        const status = String(c.status || '').toLowerCase();
        if (status === 'pending' || status === 'declined' || status === 'revoked') return false;
        if (c.accepted === false || Number(c.accepted) === 0) return status === 'accepted';
        return true;
      });
      if (!canView) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const rows = await db
      .select()
      .from(schema.formSubmissions)
      .where(and(eq(schema.formSubmissions.formId, formId), eq(schema.formSubmissions.isTrash, false)))
      .orderBy(desc(schema.formSubmissions.createdAt))
      .limit(1000);

    return NextResponse.json({
      success: true,
      rows: rows.map((row) => ({
        ...row,
        $id: row.id,
        submitterName: row.submitterId ? row.submitterId : 'Anonymous',
      })),
      total: rows.length,
    });
  } catch (err: any) {
    console.error('[api/forms/submissions] failed:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load submissions' }, { status: 500 });
  }
}
