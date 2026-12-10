'use server';

import { ulid } from '@/lib/utils/ulid';
import { getActor } from '@/lib/actions/secure-ops';
import { createSystemClient } from '@/lib/data';
import { requireAdmin } from '@/lib/services/internal/admin';
import { issueInternalWriteCapability } from '@/lib/security/internal-capabilities';
import { getProductName } from '@/lib/config/product';

export async function listCouponsAction(jwt?: string) {
  const user = await getActor(jwt);
  if (!user) {
    throw new Error('Unauthorized');
  }
  requireAdmin(user);

  try {
    const { listCouponsTurso } = await import('@/lib/actions/turso-ops');
    const res = await listCouponsTurso(issueInternalWriteCapability('coupon-list'));
    if (res.success && res.rows) {
      return res.rows.map((r: any) => ({
        $id: r.id,
        $createdAt: r.createdAt || new Date().toISOString(),
        discountPercent: r.discountPercent,
        discountPercentage: r.discountPercentage,
        status: r.status,
        expiresAt: r.expiresAt,
        redemptionLimit: r.redemptionLimit,
        redemptionCount: r.redemptionCount,
        seats: r.seats,
        targetUserId: r.targetUserId,
        createdBy: r.createdBy,
        title: r.title,
        note: r.note,
        metadata: r.metadata,
      }));
    }
  } catch (err: any) {
    console.warn('[listCouponsAction] Turso query warning:', err.message);
  }

  return [];
}

export async function invalidateCouponAction(couponId: string, jwt?: string) {
  const user = await getActor(jwt);
  if (!user) throw new Error('Unauthorized');
  requireAdmin(user);
  
  try {
    const { upsertCouponTurso } = await import('@/lib/actions/turso-ops');
    await upsertCouponTurso({
      __cap: issueInternalWriteCapability(`coupon:${couponId}`),
      id: couponId,
      createdBy: user.$id,
      status: 'revoked',
      updatedAt: new Date().toISOString(),
    });
  } catch {}

  return { success: true };
}

export async function deleteCouponByIdAction(couponId: string, jwt?: string) {
  const user = await getActor(jwt);
  if (!user) throw new Error('Unauthorized');
  requireAdmin(user);

  try {
    const { deleteCouponTurso } = await import('@/lib/actions/turso-ops');
    await deleteCouponTurso(couponId, issueInternalWriteCapability(`coupon:${couponId}`));
  } catch {}

  return { success: true, deletedId: couponId };
}

export async function deleteCouponsBulkAction(
  filter: {
    mode: 'open' | 'active' | 'used' | 'user';
    targetUserId?: string;
  },
  jwt?: string
) {
  const user = await getActor(jwt);
  if (!user) throw new Error('Unauthorized');
  requireAdmin(user);

  let deletedCount = 0;

  // Turso deletion
  try {
    const { listCouponsTurso, deleteCouponTurso } = await import('@/lib/actions/turso-ops');
    const tursoRes = await listCouponsTurso(issueInternalWriteCapability('coupon-list'));
    if (tursoRes.success && tursoRes.rows) {
      let tursoToDelete: any[] = [];
      if (filter.mode === 'open') {
        tursoToDelete = tursoRes.rows.filter((row: any) => !row.targetUserId);
      } else if (filter.mode === 'active') {
        tursoToDelete = tursoRes.rows.filter((row: any) => String(row.status || 'active').toLowerCase() === 'active');
      } else if (filter.mode === 'used') {
        tursoToDelete = tursoRes.rows.filter((row: any) => {
          const status = String(row.status || '').toLowerCase();
          const count = Number(row.redemptionCount || 0);
          const limit = Number(row.redemptionLimit || 1);
          return status === 'used' || (limit > 0 && count >= limit);
        });
      } else if (filter.mode === 'user') {
        const uid = filter.targetUserId;
        tursoToDelete = tursoRes.rows.filter((row: any) => row.targetUserId === uid);
      }

      for (const row of tursoToDelete) {
        await deleteCouponTurso(row.id, issueInternalWriteCapability(`coupon:${row.id}`));
        deletedCount++;
      }
    }
  } catch (err: any) {
    console.warn('[deleteCouponsBulkAction] Turso bulk delete warning:', err.message);
  }

  return { success: true, count: deletedCount };
}

export async function createCouponAction(input: {
  userIds?: string[];
  discountPercent: number;
  status?: string;
  expiresAt?: string;
  title?: string;
  note?: string;
  redemptionLimit?: number;
  months?: number;
  planId?: string;
  metadata?: Record<string, unknown>;
}, jwt?: string) {
  const user = await getActor(jwt);
  if (!user) {
    throw new Error('Unauthorized');
  }
  requireAdmin(user);
  const recipients = (input.userIds || []).map((id: any) => String(id || '').trim()).filter(Boolean);
  const scope = recipients.length > 0 ? 'targeted' : 'open';
  const targets = recipients.length > 0 ? recipients : [null];
  const created: any[] = [];
  
  for (const targetUserId of targets) {
    const couponId = ulid();
    const isLifetime = String(input.planId || '').toUpperCase().includes('LIFETIME');
    const couponData = {
      discountPercent: Number(input.discountPercent),
      discountPercentage: Number(input.discountPercent),
      status: String(input.status || 'active').toLowerCase(),
      expiresAt: isLifetime ? null : (input.expiresAt || null),
      redemptionLimit: targetUserId ? 1 : Math.max(1, Number(input.redemptionLimit || 1)),
      redemptionCount: 0,
      targetUserId: targetUserId || null,
      createdBy: user.$id,
      title: input.title || null,
      note: input.note || null,
      metadata: JSON.stringify({
        ...(input.metadata || {}),
        scope,
        source: 'admin.coupons.action',
        months: isLifetime ? null : (input.months ? Number(input.months) : 1),
        planId: input.planId || 'PRO_MONTH',
        isLifetime,
      }),
    };

    const row: any = {
      $id: couponId,
      $createdAt: new Date().toISOString(),
      ...couponData,
    };

    try {
      const { upsertCouponTurso } = await import('@/lib/actions/turso-ops');
      await upsertCouponTurso({
        __cap: issueInternalWriteCapability(`coupon:${couponId}`),
        id: couponId,
        createdBy: user.$id,
        title: couponData.title,
        note: couponData.note,
        targetUserId: couponData.targetUserId,
        status: couponData.status,
        discountPercent: couponData.discountPercent,
        discountPercentage: couponData.discountPercentage,
        redemptionLimit: couponData.redemptionLimit,
        redemptionCount: couponData.redemptionCount,
        expiresAt: couponData.expiresAt,
        metadata: couponData.metadata,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (tursoErr: any) {
      console.warn('[createCouponAction] Turso upsert warning:', tursoErr.message);
    }

    created.push(row);

    // Dispatch email if targeted
    if (targetUserId) {
      try {
        const systemClient = createSystemClient();
        const { users: systemUsers } = systemClient;
        const targetAccount = await systemUsers.get(targetUserId);
        if (targetAccount && targetAccount.email) {
          const { dispatchEmail } = await import('@/lib/services/internal/emailDispatch');
          await dispatchEmail({
            eventType: 'coupon_issued', 
            sourceApp: 'accounts',
            recipientEmails: [targetAccount.email],
            recipientIds: [targetUserId],
            actorId: user.$id,
            actorName: `${getProductName()} Admin`,
            metadata: {
              subject: `You received a ${getProductName()} Coupon!`,
              couponId: row.$id,
              discountPercent: Number(input.discountPercent),
              couponUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space'}/billing/coupon/${row.$id}`
            }
          });
        }
      } catch (err) {
        console.warn('[Admin] Failed to send coupon email to target:', err);
      }
    }
  }
  return { count: created.length, coupons: created };
}

export async function getMyCouponsAction(jwt?: string) {
  const user = await getActor(jwt);
  if (!user) {
    throw new Error('Unauthorized');
  }
  const { listCouponsTurso } = await import('@/lib/actions/turso-ops');
  const res = await listCouponsTurso(issueInternalWriteCapability('coupon-list'));
  if (!res.success || !res.rows) return [];
  return res.rows
    .filter((row: any) => row.targetUserId === user.$id)
    .slice(0, 50)
    .map((row: any) => ({
      ...row,
      $id: row.id,
      $createdAt: row.createdAt || new Date().toISOString(),
      $updatedAt: row.updatedAt || row.createdAt || new Date().toISOString(),
    }));
}
