'use server';

import { Query } from '@/lib/data';
import { ulid } from '@/lib/utils/ulid';
import { createSystemClient } from '@/lib/data';
import { buildSidekickSystemInstruction, buildSidekickUserPrompt } from '@/lib/agentic/prompts/sidekick';
import { getAgenticUserMessage } from '@/lib/agentic/errors';

async function getActor(jwt?: string) {
  const { getActor } = await import('./secure-ops');
  return getActor(jwt);
}

export async function executeSummarizeAction(opts: { target: { type: string; id: string; title?: string; content?: string; metadata?: any; tags?: string[] }; jwt?: string }) {
  return executeSidekickAction(opts);
}

export async function executeSidekickAction(opts: { target: { type: string; id: string; title?: string; content?: string; metadata?: any; tags?: string[] }; jwt?: string }) {
  try {
    const actor = await getActor(opts.jwt);
    if (!actor?.$id) return { success: false, error: 'Unauthorized' };
    const target = opts.target;
    if (['vault', 'totp', 'credential', 'secret'].includes(target.type)) {
      return { success: false, error: 'Sidekick is disabled for vault and security items.' };
    }
    const { userHasPaidAiAccess } = await import('@/lib/server/ai-subscription-gate');
    const { AI_REQUIRES_PRO_MESSAGE } = await import('@/lib/agentic/access');
    const hasAccess = await userHasPaidAiAccess(actor.$id);
    if (!hasAccess) {
      return { success: false, error: AI_REQUIRES_PRO_MESSAGE };
    }
    const { databases } = createSystemClient();

    // Lookup existing session for this targetType/targetId or workspaceId/projectId
    let existing: any = null;
    try {
      const targetWsId = target.id || (target as any).workspaceId || (target as any).projectId;
      if (target.type === 'workspace') {
        const res = await databases.listRows('passwordManagerDb', 'agentic_sessions', [
          Query.equal('userId', actor.$id),
          Query.equal('targetType', 'workspace'),
          Query.orderDesc('updatedAt'),
          Query.limit(20),
        ]);
        if (res.rows.length) {
          existing = res.rows.find(
            (r: any) =>
              r.targetId === targetWsId ||
              r.workspaceId === targetWsId ||
              r.projectId === targetWsId ||
              r.$id === targetWsId
          ) || res.rows[0];
        }
      } else {
        const res = await databases.listRows('passwordManagerDb', 'agentic_sessions', [
          Query.equal('userId', actor.$id),
          Query.equal('targetType', target.type),
          Query.equal('targetId', target.id),
          Query.orderDesc('updatedAt'),
          Query.limit(10),
        ]);
        if (res.rows.length) {
          const wsId = (target as any).workspaceId || (target as any).projectId;
          if (wsId) {
            existing = res.rows.find((r: any) => r.workspaceId === wsId || r.projectId === wsId) || res.rows[0];
          } else {
            existing = res.rows[0];
          }
        }
      }
    } catch {}

    if (existing?.chatHistory) {
      try {
        const hist = JSON.parse(existing.chatHistory);
        const last = [...hist].reverse().find((m: any) => m.role === 'assistant');
        if (last?.content) {
          const parsed = JSON.parse(last.content);
          if (parsed?.oneLiner) return { success: true, result: parsed, sessionId: existing.$id, fromCache: true };
        }
      } catch {}
    }

    // Build dedicated sidekick prompt (robust, focused on object itself, not standard template)
    const systemInstruction = buildSidekickSystemInstruction({
      id: target.id,
      type: target.type as any,
      title: target.title,
      content: target.content,
      metadata: target.metadata,
      tags: target.tags,
    });
    const userPrompt = buildSidekickUserPrompt({
      id: target.id,
      type: target.type as any,
      title: target.title,
      content: target.content,
      metadata: target.metadata,
      tags: target.tags,
    });

    const { generateLLMCompletion } = await import('@/lib/agentic/llm-provider');
    const text = await generateLLMCompletion({
      prompt: userPrompt,
      systemInstruction,
      responseMimeType: 'application/json',
    });

    // Extract JSON
    let parsed: any = null;
    try {
      const cleaned = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
      parsed = JSON.parse(cleaned);
    } catch {
      // Fallback: try to find JSON object in text
      const m = text.match(/\{[\s\S]*\}/);
      if (m) try { parsed = JSON.parse(m[0]); } catch {}
    }
    if (!parsed?.oneLiner) {
      // Fallback shape
      parsed = { oneLiner: text.slice(0, 180), sections: [{ heading: 'Overview', bullets: [text.slice(0, 200)] }], mindMap: { nodes: [{ id: 'c', label: (target.title || 'Central').slice(0, 14), kind: 'central' }], edges: [] } };
    }

    // Persist to agentic session with targetType/targetId — spins up agentic session for this exact target
    const sessionId = existing?.$id || ulid();
    const history = existing?.chatHistory ? JSON.parse(existing.chatHistory) : [];
    const userMsg = { role: 'user', content: `Summarize ${target.type} ${target.id}: ${target.title || ''}`.slice(0, 500), at: new Date().toISOString() };
    const assistantMsg = { role: 'assistant', content: JSON.stringify(parsed), at: new Date().toISOString() };
    const newHistory = [...history, userMsg, assistantMsg].slice(-200);

    try {
      if (existing) {
        await databases.updateRow('passwordManagerDb', 'agentic_sessions', existing.$id, {
          chatHistory: JSON.stringify(newHistory),
          context: `Summary: ${target.title || target.id}`.slice(0, 200),
          targetType: target.type,
          targetId: target.id,
          seen: false,
        });
      } else {
        const pid = (target as any).projectId;
        const isCustomWs = Boolean(
          (target as any).isWorkspace ||
            (pid && pid !== 'inbox' && pid !== 'personal' && pid !== 'default')
        );
        const effectivePid = isCustomWs && pid ? String(pid) : undefined;

        await databases.createRow('passwordManagerDb', 'agentic_sessions', sessionId, {
          userId: actor.$id,
          context: `Summary: ${target.title || target.id}`.slice(0, 200),
          chatHistory: JSON.stringify(newHistory),
          seen: false,
          isMemory: false,
          isPublic: false,
          isGuest: false,
          isPinned: false,
          harness: 'kylrix',
          sessionTitle: `Sidekick · ${(target.title || target.id).slice(0, 70)}`,
          status: 'active',
          targetType: target.type,
          targetId: target.id,
          ...(isCustomWs || effectivePid ? { isWorkspace: true } : {}),
          ...(effectivePid ? { projectId: effectivePid, workspaceId: effectivePid } : {}),
        });
        if (effectivePid) {
          try {
            const { attachObjectToProject } = await import('@/lib/projects/object-attachment');
            await attachObjectToProject({
              projectId: effectivePid,
              entityKind: 'agent_session',
              entityId: sessionId,
            });
          } catch {}
        }
      }
    } catch (e) {
      console.error('summarize persist failed', e);
    }

    try {
      const { insertSessionMessageRow } = await import('@/lib/agentic/session-messages');
      await insertSessionMessageRow({
        sessionId,
        userId: actor.$id,
        role: 'user',
        content: userMsg.content,
        source: 'kylrix-web',
      });
      await insertSessionMessageRow({
        sessionId,
        userId: actor.$id,
        role: 'assistant',
        content: assistantMsg.content,
        source: 'kylrix',
      });
    } catch {}

    return { success: true, result: parsed, sessionId };
  } catch (err: any) {
    console.error('executeSidekickAction failed:', err);
    return { success: false, error: getAgenticUserMessage(err) };
  }
}

export async function executeSidekickChat(opts: { target: { type: string; id: string; title?: string; content?: string }; message: string; sessionId?: string; jwt?: string }) {
  try {
    const actor = await getActor(opts.jwt);
    if (!actor?.$id) return { success: false, error: 'Unauthorized' };
    const { userHasPaidAiAccess } = await import('@/lib/server/ai-subscription-gate');
    const { AI_REQUIRES_PRO_MESSAGE } = await import('@/lib/agentic/access');
    const hasAccess = await userHasPaidAiAccess(actor.$id);
    if (!hasAccess) {
      return { success: false, error: AI_REQUIRES_PRO_MESSAGE };
    }
    const { databases } = createSystemClient();
    let session: any = null;
    if (opts.sessionId) {
      try {
        const r = await databases.getRow('passwordManagerDb', 'agentic_sessions', opts.sessionId);
        if ((r as any)?.userId === actor.$id) session = r;
      } catch {}
    }
    if (!session) {
      try {
        const targetWsId = opts.target.id || (opts.target as any).workspaceId || (opts.target as any).projectId;
        if (opts.target.type === 'workspace') {
          const res = await databases.listRows('passwordManagerDb', 'agentic_sessions', [
            Query.equal('userId', actor.$id),
            Query.equal('targetType', 'workspace'),
            Query.orderDesc('updatedAt'),
            Query.limit(20),
          ]);
          if (res.rows.length) {
            session = res.rows.find(
              (r: any) =>
                r.targetId === targetWsId ||
                r.workspaceId === targetWsId ||
                r.projectId === targetWsId ||
                r.$id === targetWsId
            ) || res.rows[0];
          }
        } else {
          const res = await databases.listRows('passwordManagerDb', 'agentic_sessions', [
            Query.equal('userId', actor.$id),
            Query.equal('targetType', opts.target.type),
            Query.equal('targetId', opts.target.id),
            Query.orderDesc('updatedAt'),
            Query.limit(10),
          ]);
          if (res.rows.length) {
            const wsId = (opts.target as any).workspaceId || (opts.target as any).projectId;
            if (wsId) {
              session = res.rows.find((r: any) => r.workspaceId === wsId || r.projectId === wsId) || res.rows[0];
            } else {
              session = res.rows[0];
            }
          }
        }
      } catch {}
    }
    if (!session) {
      const sid = opts.sessionId || (opts.target.id.startsWith('search-') ? opts.target.id : ulid());
      const pid = (opts.target as any).projectId;
      const targetWorkspaceId =
        opts.target.type === 'workspace' &&
        opts.target.id &&
        !['personal', 'inbox', 'default'].includes(opts.target.id)
          ? String(opts.target.id)
          : undefined;
      const isCustomWs = Boolean(
        (opts.target as any).isWorkspace ||
          (pid && pid !== 'inbox' && pid !== 'personal' && pid !== 'default')
      );
      const effectivePid = targetWorkspaceId || (isCustomWs && pid ? String(pid) : undefined);

      try {
        session = await databases.createRow('passwordManagerDb', 'agentic_sessions', sid, {
          userId: actor.$id,
          context: `Sidekick: ${opts.target.title || opts.target.id}`.slice(0, 200),
          chatHistory: '[]',
          seen: false,
          isMemory: false,
          isPublic: false,
          isGuest: false,
          isPinned: false,
          harness: 'kylrix',
          sessionTitle: (opts.target.title || opts.target.id || 'Session').slice(0, 80),
          status: 'active',
          targetType: opts.target.type,
          targetId: opts.target.id,
          ...(isCustomWs || effectivePid ? { isWorkspace: true } : {}),
          ...(effectivePid ? { projectId: effectivePid, workspaceId: effectivePid } : {}),
        });
        if (effectivePid) {
          try {
            const { attachObjectToProject } = await import('@/lib/projects/object-attachment');
            await attachObjectToProject({
              projectId: effectivePid,
              entityKind: 'agent_session',
              entityId: sid,
            });
          } catch {}
        }
      } catch {
        try {
          session = await databases.getRow('passwordManagerDb', 'agentic_sessions', sid);
        } catch {}
      }
    }
    if (!session) return { success: false, error: 'Could not resolve sidekick session' };
    const sessionRowId = String((session as any).$id || (session as any).id || opts.sessionId || '');
    const history: any[] = (() => { try { return JSON.parse((session as any).chatHistory || '[]'); } catch { return []; } })();

    if (sessionRowId) {
      try {
        const { recordSessionMessage } = await import('@/lib/agentic/session-messages');
        await recordSessionMessage({
          sessionId: sessionRowId,
          userId: actor.$id,
          role: 'user',
          content: opts.message,
          source: 'kylrix-web',
        });
      } catch {}
    }

    // Use sidekick system instruction focused on object itself + chat history
    let systemInstruction = '';
    if (opts.target.type === 'workspace') {
      systemInstruction = `You are Sidekick, the full 1:1 workspace autonomous agent for workspace "${opts.target.title || opts.target.id}".
You are equipped with complete capabilities across Notes/Ideas, Goals/Tasks, Vault Credentials, TOTP Secrets, Forms, Events, Workspaces, Ecosystem Search, Collaboration, APK Provisioning Keys (kyl_apk_...), and CLI Skills.
Answer the user's requests directly in formatted markdown.
When taking action (such as creating/updating notes, goals, secrets, forms, events, APK keys, or installing skills), return a JSON block with:
\`\`\`json
{
  "toolCall": {
    "toolKey": "create_note | update_note | create_goal | update_goal | create_vault_item | create_totp_secret | create_form | create_event | search_ecosystem | attach_object_to_workspace | add_collaborator | create_apk | install_skill | ui.navigate",
    "specifier": "optional id",
    "args": { ... }
  }
}
\`\`\``;
    } else {
      const { buildSidekickSystemInstruction } = await import('@/lib/agentic/prompts/sidekick');
      systemInstruction = buildSidekickSystemInstruction({ id: opts.target.id, type: opts.target.type as any, title: opts.target.title, content: opts.target.content });
    }

    const transcript = history
      .map((m: any) => {
        let contentStr = '';
        if (typeof m.content === 'string') {
          const str = m.content.trim();
          if (str.startsWith('{') && str.endsWith('}')) {
            try {
              const parsed = JSON.parse(str);
              if (parsed.oneLiner) {
                contentStr = parsed.oneLiner;
                if (Array.isArray(parsed.sections)) {
                  contentStr += '\n' + parsed.sections.map((s: any) => `${s.heading}: ${Array.isArray(s.bullets) ? s.bullets.join('; ') : ''}`).join('\n');
                }
              } else {
                contentStr = str.slice(0, 2000);
              }
            } catch {
              contentStr = str.slice(0, 2000);
            }
          } else {
            contentStr = str.slice(0, 2000);
          }
        } else {
          contentStr = JSON.stringify(m.content).slice(0, 2000);
        }
        return `${m.role}: ${contentStr}`;
      })
      .join('\n');

    const prompt = `${transcript}\n\nuser: ${opts.message}\n\nContinue as Sidekick for ${opts.target.type} "${opts.target.title || opts.target.id}". Answer the user's questions directly in formatted markdown.`;

    const { generateLLMCompletion } = await import('@/lib/agentic/llm-provider');
    const text = await generateLLMCompletion({
      prompt,
      systemInstruction,
    });
    try {
      if (sessionRowId) {
        const { recordSessionMessage } = await import('@/lib/agentic/session-messages');
        await recordSessionMessage({
          sessionId: sessionRowId,
          userId: actor.$id,
          role: 'assistant',
          content: text,
          source: 'kylrix',
        });
      }
    } catch (persistErr) {
      console.error('sidekick assistant persist failed', persistErr);
    }
    return { success: true, response: text, sessionId: sessionRowId || (session as any).$id };
  } catch (err: any) {
    console.error('executeSidekickChat failed:', err);
    return { success: false, error: getAgenticUserMessage(err) };
  }
}
