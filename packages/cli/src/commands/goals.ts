import pc from 'picocolors';
import { getClient, hasAuth } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import { LocalStore } from '../local/store';
import { extractItems } from '../local/sync-resolver';

const GOAL_STATUS_ALIASES: Record<string, string> = {
  not_started: 'todo',
  todo: 'todo',
  pending: 'todo',
  in_progress: 'in_progress',
  active: 'in_progress',
  completed: 'done',
  complete: 'done',
  done: 'done',
  paused: 'blocked',
  blocked: 'blocked',
  cancelled: 'blocked',
};

export function normalizeGoalStatus(status?: string): string | undefined {
  if (!status) return undefined;
  const key = status.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return GOAL_STATUS_ALIASES[key] || status.trim();
}

function splitTags(tags?: string): string[] | undefined {
  if (tags === undefined) return undefined;
  return tags.split(',').map((t) => t.trim()).filter(Boolean);
}

export async function listGoalsCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  status?: string;
  json?: boolean;
  limit?: string;
  all?: boolean;
  page?: string;
}) {
  try {
    const isAuthed = hasAuth(opts);
    const limit = opts.all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 50);
    const page = opts.page ? Math.max(1, parseInt(opts.page, 10)) : 1;
    let cloudWarning: string | null = null;

    // 1. If authed, pull latest goals from cloud into local SQLite in background
    if (isAuthed) {
      try {
        const client = getClient(opts);
        const fetchLimit = limit > 0 ? Math.max(100, limit * page) : 100;
        const cloudRes = await client.goals.list({ limit: fetchLimit, workspaceId: opts.workspace, status: opts.status });
        const items = extractItems(cloudRes);
        for (const item of items) {
          LocalStore.upsertGoalFromCloud(item, opts);
        }
      } catch (err: any) {
        cloudWarning = err?.message || 'Could not sync latest goals from cloud';
      }
    }

    // 2. Read authoritative local store
    let items = LocalStore.listGoals(opts).items;
    if (opts.status) {
      items = items.filter((g: any) => g.status === opts.status);
    }

    const allItems = items || [];
    const total = allItems.length;

    let sliced = allItems;
    if (limit > 0) {
      const offset = (page - 1) * limit;
      sliced = allItems.slice(offset, offset + limit);
    }

    if (opts.json) {
      printJson({ items: sliced, total, count: sliced.length, page, limit, ...(cloudWarning ? { warning: cloudWarning } : {}) });
      return;
    }

    const rows = sliced.map((g: any) => {
      let syncBadge = pc.yellow('○ unsynced');
      if (g.syncStatus === 'synced') {
        syncBadge = pc.green('● synced');
      } else if (!isAuthed) {
        syncBadge = pc.dim('💻 local');
      }
      return {
        id: g.id,
        title: g.title || '(Untitled Goal)',
        status: g.status || 'todo',
        priority: g.priority || 'medium',
        due: g.dueDate ? String(g.dueDate).substring(0, 10) : '',
        progress: `${g.currentValue ?? 0}/${g.targetValue ?? 100} ${g.unit || ''}`.trim(),
        sync: syncBadge,
      };
    });

    printTable(rows, ['id', 'title', 'status', 'priority', 'due', 'progress', 'sync']);
    if (total > sliced.length) {
      const start = limit > 0 ? (page - 1) * limit + 1 : 1;
      const end = limit > 0 ? Math.min(page * limit, total) : total;
      console.log(pc.dim(`\nShowing ${start}–${end} of ${total} goals. Use --page <N> or --all to view more.`));
    }
    if (cloudWarning && allItems.length === 0) {
      console.log(pc.yellow(`\n⚠ Cloud note: ${cloudWarning}`));
    }
    if (!isAuthed) {
      console.log(pc.dim('💡 Local-first mode. Run `kylrix login` to sync goals with cloud.'));
    }
  } catch (err: any) {
    printError('Failed to list goals', err);
    process.exit(1);
  }
}

export async function getGoalCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    let item: any;

    try {
      item = LocalStore.getGoal(id);
    } catch {
      if (isAuthed) {
        item = await getClient(opts).goals.get(id);
        if (item) {
          item = LocalStore.upsertGoalFromCloud(item);
        }
      }
    }

    if (!item) {
      throw new Error(`Goal not found: ${id}`);
    }

    if (opts.json) {
      printJson(item);
      return;
    }

    let syncBadge = pc.yellow('○ unsynced');
    if (item.syncStatus === 'synced') {
      syncBadge = pc.green('● synced');
    } else if (!isAuthed) {
      syncBadge = pc.dim('💻 local');
    }

    console.log('\n' + pc.bold(item.title || '(Untitled Goal)'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`ID:        ${item.id}`);
    console.log(`Sync:      ${syncBadge}`);
    console.log(`Status:    ${item.status || 'todo'}`);
    console.log(`Priority:  ${item.priority || 'medium'}`);
    console.log(`Due:       ${item.dueDate || 'N/A'}`);
    console.log(`Tags:      ${(item.tags || []).join(', ') || 'N/A'}`);
    console.log(`Progress:  ${item.currentValue ?? 0}/${item.targetValue ?? 100} ${item.unit || ''}`);
    if (item.description) {
      console.log(pc.dim('─'.repeat(40)));
      console.log(item.description);
    }
    console.log();
  } catch (err: any) {
    printError(`Failed to get goal "${id}"`, err);
    process.exit(1);
  }
}

export async function createGoalCommand(
  title: string,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    json?: boolean;
    description?: string;
    summary?: string;
    targetValue?: string;
    unit?: string;
    status?: string;
    priority?: string;
    dueDate?: string;
    tags?: string;
  }
) {
  try {
    const isAuthed = hasAuth(opts);
    const targetValue = opts.targetValue ? parseFloat(opts.targetValue) : 100;
    const status = normalizeGoalStatus(opts.status) || 'todo';
    const tags = splitTags(opts.tags);
    const description = opts.description || opts.summary;

    let syncStatus = isAuthed ? 'unsynced' : 'local';
    let syncWarning: string | null = null;

    // 1. Create locally first
    const item = LocalStore.createGoal({
      title,
      description,
      targetValue,
      unit: opts.unit,
      status,
      priority: opts.priority?.trim().toLowerCase(),
      dueDate: opts.dueDate,
      tags,
      workspaceId: opts.workspace,
      syncStatus,
    });

    // 2. If authed, push to cloud immediately
    if (isAuthed) {
      try {
        const client = getClient(opts);
        const cloudItem = await client.goals.create({
          id: item.id,
          title,
          description,
          summary: opts.summary,
          status: status as any,
          priority: opts.priority?.trim().toLowerCase() as any,
          dueDate: opts.dueDate ?? null,
          tags,
          workspaceId: opts.workspace,
        });
        LocalStore.markGoalSynced(item.id, cloudItem.id);
        item.syncStatus = 'synced';
        item.cloudId = cloudItem.id;
        item.priority = cloudItem.priority || item.priority;
        item.dueDate = cloudItem.dueDate ?? item.dueDate;
        item.tags = cloudItem.tags || item.tags;
        syncStatus = 'synced';
      } catch (err: any) {
        // Keep the local row unsynced, but surface the failure so it is not
        // mistaken for a successful cloud write.
        syncWarning = err?.message || 'Cloud copy was not created; the goal is stored locally only';
      }
    }

    if (opts.json) {
      printJson({ ...item, ...(syncWarning ? { warning: syncWarning } : {}) });
      return;
    }

    const badge =
      syncStatus === 'synced'
        ? pc.green('● synced')
        : syncStatus === 'unsynced'
          ? pc.yellow('○ unsynced')
          : pc.dim('💻 local');

    printSuccess(`Created goal "${pc.bold(item.title || item.id)}" (ID: ${item.id}) [${badge}]`);
    if (syncWarning) {
      console.log(pc.yellow(`⚠ ${syncWarning}`));
    }
  } catch (err: any) {
    printError('Failed to create goal', err);
    process.exit(1);
  }
}

export async function updateGoalCommand(
  id: string,
  opts: {
    url?: string;
    token?: string;
    json?: boolean;
    title?: string;
    description?: string;
    status?: string;
    currentValue?: string;
    priority?: string;
    dueDate?: string;
    tags?: string;
  }
) {
  try {
    const isAuthed = hasAuth(opts);
    const currentValue = opts.currentValue !== undefined ? parseFloat(opts.currentValue) : undefined;
    const status = normalizeGoalStatus(opts.status);
    const tags = splitTags(opts.tags);
    const item = LocalStore.updateGoal(id, {
      title: opts.title,
      description: opts.description,
      status,
      currentValue,
      priority: opts.priority?.trim().toLowerCase(),
      dueDate: opts.dueDate,
      tags,
    });

    if (isAuthed) {
      try {
        const targetId = item.cloudId || id;
        const cloudItem = await getClient(opts).goals.update(targetId, {
          title: opts.title,
          description: opts.description,
          status: status as any,
          priority: opts.priority?.trim().toLowerCase() as any,
          dueDate: opts.dueDate ?? undefined,
          tags,
        });
        LocalStore.markGoalSynced(id, targetId);
        item.priority = cloudItem.priority || item.priority;
        item.dueDate = cloudItem.dueDate ?? item.dueDate;
        item.tags = cloudItem.tags || item.tags;
      } catch {}
    }

    if (opts.json) {
      printJson(item);
      return;
    }

    printSuccess(`Updated goal "${pc.bold(item.title || item.id)}"`);
  } catch (err: any) {
    printError(`Failed to update goal "${id}"`, err);
    process.exit(1);
  }
}

export async function deleteGoalCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    let targetCloudId: string | null = null;
    try {
      const existing = LocalStore.getGoal(id);
      targetCloudId = existing.cloudId || null;
    } catch {}

    LocalStore.deleteGoal(id);

    if (isAuthed) {
      try {
        await getClient(opts).goals.delete(targetCloudId || id);
      } catch {}
    }

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted goal "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete goal "${id}"`, err);
    process.exit(1);
  }
}
