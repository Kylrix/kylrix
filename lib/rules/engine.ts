/**
 * Client-side automation rules over local-first data. Rules are plain config
 * (no secrets) persisted in LocalEngine and evaluated on the user's device.
 * Trigger evaluation reads local caches only; the notify action reuses the
 * local notification pipeline (0 DB) and create_note follows the offline-engine
 * optimistic-write + sync-engine journal pattern.
 */

export type RuleTrigger =
  | { type: 'goal_due_soon'; hours: number }
  | { type: 'goal_overdue' }
  | { type: 'vault_idle'; days: number };

export type RuleAction =
  | { type: 'notify'; message: string }
  | { type: 'create_note'; noteTitle: string };

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: RuleTrigger;
  action: RuleAction;
  /** Dedupe key of the last fired evaluation; prevents repeat spam. */
  lastFiredKey?: string;
  lastFiredAt?: number;
  createdAt: number;
}

export const rulesKey = (uid: string) => `automation_rules_${uid}`;

export async function listRules(uid: string): Promise<AutomationRule[]> {
  const { LocalEngine } = await import('@/lib/services/LocalEngine');
  const rows = await LocalEngine.cacheGet<AutomationRule[]>(rulesKey(uid)).catch(() => null);
  return Array.isArray(rows) ? rows : [];
}

export async function saveRules(uid: string, rules: AutomationRule[]): Promise<void> {
  const { LocalEngine } = await import('@/lib/services/LocalEngine');
  await LocalEngine.cacheSet(rulesKey(uid), rules);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('kylrix:rules-changed', { detail: { userId: uid } }));
  }
}

function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isGoalDone(goal: any): boolean {
  const status = String(goal?.status || '').toLowerCase();
  return status === 'completed' || status === 'done' || goal?.isCompleted === true || goal?.completed === true;
}

function goalDueDate(goal: any): number | null {
  const raw = goal?.dueDate || goal?.deadline || goal?.endDate || goal?.due_at;
  if (!raw) return null;
  const ts = new Date(raw).getTime();
  return isNaN(ts) ? null : ts;
}

interface EvalContext {
  goals: any[];
  vaultCreds: any[];
}

/** Returns a list of fireKeys that are currently true for this rule. */
function activeFireKeys(rule: AutomationRule, ctx: EvalContext): string[] {
  const now = Date.now();
  if (rule.trigger.type === 'goal_due_soon') {
    const horizon = now + (rule.trigger.hours || 24) * 3600_000;
    return ctx.goals
      .filter((g) => {
        if (isGoalDone(g)) return false;
        const due = goalDueDate(g);
        return due !== null && due > now && due <= horizon;
      })
      .map((g) => `${g.id || g.$id}:${dayKey()}`);
  }
  if (rule.trigger.type === 'goal_overdue') {
    return ctx.goals
      .filter((g) => {
        if (isGoalDone(g)) return false;
        const due = goalDueDate(g);
        return due !== null && due <= now;
      })
      .map((g) => `${g.id || g.$id}`);
  }
  if (rule.trigger.type === 'vault_idle') {
    const idleMs = (rule.trigger.days || 90) * 24 * 3600_000;
    return ctx.vaultCreds
      .filter((c) => {
        const raw = c?.$updatedAt || c?.updatedAt || c?.$createdAt || c?.createdAt;
        if (!raw) return false;
        const ts = new Date(raw).getTime();
        return !isNaN(ts) && ts > 0 && now - ts > idleMs;
      })
      .map((c) => `${c.$id || c.id}`);
  }
  return [];
}

async function fireAction(uid: string, rule: AutomationRule, fireKey: string): Promise<void> {
  const subject = fireKey.split(':')[0];
  if (rule.action.type === 'notify') {
    const { pushLocalSystemNotification } = await import('@/lib/agentic/local-notifications');
    await pushLocalSystemNotification(uid, {
      id: `rule_${rule.id}_${fireKey}`,
      title: rule.name,
      message: rule.action.message || `Rule fired: ${rule.name}`,
      accent: '#A855F7',
      actionHref: rule.trigger.type.startsWith('goal') ? '/goals' : '/vault',
    });
    return;
  }
  if (rule.action.type === 'create_note') {
    const { ulid } = await import('@/lib/utils/ulid');
    const { LocalEngine } = await import('@/lib/services/LocalEngine');
    const noteId = `note_${ulid()}`;
    const nowIso = new Date().toISOString();
    const title = (rule.action.noteTitle || rule.name).replace('{id}', subject);
    const notePayload = {
      $id: noteId,
      id: noteId,
      title,
      content: `# ${title}\n\nCreated by automation rule "${rule.name}".`,
      tags: ['automation'],
      userId: uid,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await LocalEngine.cacheSet(`note_${noteId}`, notePayload);
    const listKey = `f_notes_list_${uid}`;
    const cachedList = (await LocalEngine.cacheGet<any[]>(listKey)) || [];
    await LocalEngine.cacheSet(listKey, [notePayload, ...cachedList.filter((n) => (n.id || n.$id) !== noteId)]);
    try {
      const { autonomicSyncEngine } = await import('@/lib/services/sync-engine');
      autonomicSyncEngine.markPending(noteId, nowIso, notePayload);
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kylrix:notes-changed', { detail: { userId: uid } }));
    }
  }
}

async function loadEvalContext(uid: string): Promise<EvalContext> {
  const { LocalEngine } = await import('@/lib/services/LocalEngine');
  const [goals, vaultCreds] = await Promise.all([
    LocalEngine.cacheGet<any[]>(`f_goals_list_${uid}`)
      .then((r) => r || LocalEngine.cacheGet<any[]>('f_goals_list').catch(() => []))
      .then((r) => r || LocalEngine.cacheGet<any[]>('f_tasks_list').catch(() => []))
      .catch(() => [] as any[]),
    LocalEngine.cacheGet<any[]>('f_vault_creds').catch(() => [] as any[]),
  ]);
  return { goals: (goals as any[]) || [], vaultCreds: (vaultCreds as any[]) || [] };
}

/** Evaluate all enabled rules once; fire each at most once per fireKey. */
export async function runRulesCycle(uid: string): Promise<void> {
  const rules = await listRules(uid);
  const enabled = rules.filter((r) => r.enabled);
  if (enabled.length === 0) return;
  const ctx = await loadEvalContext(uid);
  let changed = false;

  for (const rule of enabled) {
    try {
      const keys = activeFireKeys(rule, ctx);
      const nextKey = keys[0];
      if (nextKey && nextKey !== rule.lastFiredKey) {
        await fireAction(uid, rule, nextKey);
        rule.lastFiredKey = nextKey;
        rule.lastFiredAt = Date.now();
        changed = true;
      } else if (!nextKey && rule.trigger.type === 'goal_overdue' && rule.lastFiredKey) {
        // All matched goals are resolved — re-arm so future overdue goals notify again.
        rule.lastFiredKey = undefined;
        changed = true;
      }
    } catch {}
  }

  if (changed) await saveRules(uid, rules);
}

let intervalId: ReturnType<typeof setInterval> | null = null;

export function startRulesEngine(uid: string, intervalMs = 60_000): void {
  stopRulesEngine();
  void runRulesCycle(uid);
  intervalId = setInterval(() => void runRulesCycle(uid), intervalMs);
}

export function stopRulesEngine(): void {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
