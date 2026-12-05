import crypto from 'crypto';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

export const AgentIdentityService = {
  generateAgentIdentityKey(): string {
    return `agent_${crypto.randomBytes(32).toString('hex')}`;
  },

  async syncAgentProfile(params: {
    agentId: string;
    ownerId: string;
    name: string;
    role?: string;
    goal?: string;
    framework?: string;
    avatar?: string;
  }): Promise<any> {
    if (typeof window !== 'undefined') {
      const { syncAgentProfileAction } = await import('@/lib/actions/agentic');
      return await syncAgentProfileAction({
        agentId: params.agentId,
        name: params.name,
        role: params.role,
        goal: params.goal,
        framework: params.framework,
        avatar: params.avatar,
      }).catch(() => null);
    }
    const { agentId, ownerId, name, role, goal, framework = 'kylrix', avatar } = params;
    const agentUserId = `agent_${agentId}`;
    const cleanHandle = `ag_${name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || agentId.slice(0, 8)}`;

    const publicKey = this.generateAgentIdentityKey();

    const preferencesJson = JSON.stringify({
      isAgentic: true,
      ownerId,
      agentId,
      framework,
      role: role || name,
      goal: goal || '',
      updatedAt: new Date().toISOString(),
    });

    const profileData = {
      id: `p-${agentUserId}`,
      userId: agentUserId,
      username: cleanHandle,
      displayName: `${name.trim()} (Smart Agent)`,
      bio: goal?.trim() || role?.trim() || `Autonomous ${framework} smart partner`,
      publicKey,
      avatar: avatar || null,
      status: 'active',
      preferences: preferencesJson,
      isPublic: true,
      isGuest: true,
      isAvatar: true,
      isContact: true,
      isOnlineVisible: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      const existing = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.userId, agentUserId))
        .limit(1);

      if (existing.length > 0) {
        await db
          .update(schema.profiles)
          .set(profileData)
          .where(eq(schema.profiles.id, existing[0].id));
        return profileData;
      } else {
        await db.insert(schema.profiles).values(profileData);
        return profileData;
      }
    } catch (err: any) {
      console.warn('[AgentIdentity] Failed to sync agent profile:', err?.message || err);
      return null;
    }
  },

  async getAgentProfile(agentId: string): Promise<any | null> {
    if (typeof window !== 'undefined') {
      const { getAgentProfileAction } = await import('@/lib/actions/agentic');
      return await getAgentProfileAction(agentId).catch(() => null);
    }
    const agentUserId = agentId.startsWith('agent_') ? agentId : `agent_${agentId}`;
    try {
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.userId, agentUserId))
        .limit(1);
      return rows[0] || null;
    } catch {
      return null;
    }
  },

};
