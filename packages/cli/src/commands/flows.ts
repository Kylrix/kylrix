import fs from 'node:fs';
import pc from 'picocolors';
import { getClient, hasAuth } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import { LocalStore } from '../local/store';

type FlowOptions = {
  url?: string;
  token?: string;
  json?: boolean;
};

type FlowWriteOptions = FlowOptions & {
  description?: string;
  kind?: string;
  template?: string;
  workspace?: string;
  steps?: string;
  triggers?: string;
};

function resolveCloudId(id: string): string {
  try {
    return LocalStore.getFlow(id)?.cloudId || id;
  } catch {
    return id;
  }
}

function parseJsonList(raw: string | undefined, label: string): unknown[] | undefined {
  if (!raw) return undefined;
  let text = raw;
  if (raw.startsWith('@')) {
    const path = raw.slice(1);
    const stat = fs.statSync(path);
    if (stat.size > 512 * 1024) throw new Error(`${label} file is too large (max 512KB)`);
    text = fs.readFileSync(path, 'utf8');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${label} must be valid JSON (pass JSON inline or @path/to/file.json)`);
  }
  if (!Array.isArray(parsed)) throw new Error(`${label} must be a JSON array`);
  return parsed;
}

function workspaceValue(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed || null;
}

export async function listFlowsCommand(opts: FlowOptions & { limit?: string; all?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    const limit = opts.all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 50);
    const res = isAuthed
      ? await getClient(opts).flows.list(limit || 100)
      : LocalStore.listFlows();

    if (opts.json) {
      printJson(res);
      return;
    }

    const allItems = res.items || [];
    const sliced = limit > 0 ? allItems.slice(0, limit) : allItems;
    const rows = sliced.map((f: any) => ({
      id: f.id,
      title: f.title || f.name || '(Untitled Flow)',
      status: f.status || 'draft',
      description: f.description || '',
      mode: isAuthed ? 'cloud' : pc.dim('local'),
    }));

    printTable(rows, ['id', 'title', 'status', 'description', 'mode']);
    if (allItems.length > rows.length) {
      console.log(pc.dim(`\nShowing ${rows.length} of ${allItems.length} flows. Use --limit <number> or --all to view more.`));
    }
  } catch (err: any) {
    printError('Failed to list flows', err);
    process.exit(1);
  }
}

export async function getFlowCommand(id: string, opts: FlowOptions) {
  try {
    const isAuthed = hasAuth(opts);
    const item = isAuthed
      ? await getClient(opts).flows.get(resolveCloudId(id))
      : LocalStore.getFlow(id);

    if (opts.json) {
      printJson(item);
      return;
    }

    console.log('\n' + pc.bold(item.title || item.name || '(Untitled Flow)'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`ID:        ${item.id}`);
    console.log(`Status:    ${item.status || 'draft'}`);
    console.log(`Kind:      ${item.kind || 'automation'}`);
    console.log(`Mode:      ${isAuthed ? 'Cloud' : 'Local-First'}`);
    console.log(`Summary:   ${item.description || 'N/A'}`);
    const steps = Array.isArray(item.steps) ? item.steps : [];
    const triggers = Array.isArray(item.triggers) ? item.triggers : [];
    if (triggers.length > 0) {
      console.log('\nTriggers:');
      for (const trigger of triggers) {
        console.log(`  • ${trigger.type || trigger.title || 'trigger'}`);
      }
    }
    if (steps.length > 0) {
      console.log('\nSteps:');
      steps.forEach((step: any, index: number) => {
        console.log(`  ${index + 1}. ${step.actionId || step.title || 'step'}`);
      });
    }
    console.log();
  } catch (err: any) {
    printError(`Failed to get flow "${id}"`, err);
    process.exit(1);
  }
}

export async function createFlowCommand(title: string | undefined, opts: FlowWriteOptions) {
  try {
    const steps = parseJsonList(opts.steps, 'steps');
    const triggers = parseJsonList(opts.triggers, 'triggers');
    if (!title && !opts.template) {
      throw new Error('Provide a title or --template <id>');
    }
    const isAuthed = hasAuth(opts);
    const payload: Record<string, unknown> = {};
    if (title) {
      payload.title = title;
      payload.name = title;
    }
    if (opts.description) payload.description = opts.description;
    if (opts.kind) payload.kind = opts.kind;
    if (opts.template) payload.templateId = opts.template;
    const workspaceId = workspaceValue(opts.workspace);
    if (workspaceId !== undefined) payload.workspaceId = workspaceId;
    if (steps) payload.steps = steps;
    if (triggers) payload.triggers = triggers;

    const localTitle = title || opts.template || 'Untitled flow';
    const item = LocalStore.createFlow({
      title: localTitle,
      description: opts.description || '',
      syncStatus: isAuthed ? 'unsynced' : 'local',
      ...payload,
      name: title,
    });

    let cloudWarning: string | null = null;
    if (isAuthed) {
      try {
        const cloudItem = await getClient(opts).flows.create({ ...payload, id: item.id } as any);
        LocalStore.markFlowSynced(item.id, cloudItem.id);
        item.syncStatus = 'synced';
        item.cloudId = cloudItem.id;
        item.title = cloudItem.title || cloudItem.name || item.title;
      } catch (err: any) {
        cloudWarning = err?.message || 'Cloud sync failed; the flow is saved locally.';
      }
    }

    if (opts.json) {
      printJson({ ...item, cloudWarning });
      return;
    }

    printSuccess(
      `Created flow "${pc.bold(item.title || item.id)}" (ID: ${item.id}) [${isAuthed && !cloudWarning ? 'Cloud' : 'Local'}]`,
    );
    if (cloudWarning) {
      console.log(pc.yellow(`Cloud sync deferred: ${cloudWarning}`));
      console.log(pc.dim('Run `kylrix sync` after fixing connectivity.'));
    }
  } catch (err: any) {
    printError('Failed to create flow', err);
    process.exit(1);
  }
}

export async function updateFlowCommand(id: string, opts: FlowWriteOptions & { name?: string; status?: string }) {
  try {
    const steps = parseJsonList(opts.steps, 'steps');
    const triggers = parseJsonList(opts.triggers, 'triggers');
    const patch: Record<string, unknown> = {};
    if (opts.name) patch.name = opts.name;
    if (opts.description !== undefined) patch.description = opts.description;
    if (opts.kind) patch.kind = opts.kind;
    if (steps) patch.steps = steps;
    if (triggers) patch.triggers = triggers;
    const workspaceId = workspaceValue(opts.workspace);
    if (workspaceId !== undefined) patch.workspaceId = workspaceId;
    if (opts.status) patch.status = opts.status;
    if (Object.keys(patch).length === 0) {
      throw new Error('Nothing to update. Pass --name, --description, --steps, --triggers, --kind, or --workspace.');
    }

    const isAuthed = hasAuth(opts);
    const cloudId = resolveCloudId(id);
    let item: any;
    if (isAuthed) {
      const cloudPatch: Record<string, unknown> = { ...patch };
      delete cloudPatch.status;
      if (opts.name) cloudPatch.name = opts.name;
      item = await getClient(opts).flows.update(cloudId, cloudPatch as any);
    }
    try {
      const localItem = LocalStore.updateFlow(id, patch);
      item = item || localItem;
    } catch {
      item = item || { id: cloudId, ...patch };
    }

    if (opts.json) {
      printJson(item);
      return;
    }
    printSuccess(`Updated flow "${pc.bold(item.title || item.name || id)}" (ID: ${cloudId})`);
  } catch (err: any) {
    printError(`Failed to update flow "${id}"`, err);
    process.exit(1);
  }
}

export async function deleteFlowCommand(id: string, opts: FlowOptions) {
  try {
    const isAuthed = hasAuth(opts);
    if (isAuthed) {
      await getClient(opts).flows.delete(resolveCloudId(id));
    }
    LocalStore.deleteFlow(id);

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted flow "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete flow "${id}"`, err);
    process.exit(1);
  }
}

export async function listFlowTemplatesCommand(opts: FlowOptions) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to browse flow templates');
    const res = await getClient(opts).flows.templates();
    if (opts.json) {
      printJson(res);
      return;
    }
    const rows = (res.items || []).map((template: any) => ({
      id: template.id,
      name: template.name,
      category: template.category || 'general',
      steps: Array.isArray(template.steps) ? template.steps.length : 0,
      triggers: Array.isArray(template.triggers) ? template.triggers.length : 0,
    }));
    printTable(rows, ['id', 'name', 'category', 'steps', 'triggers']);
  } catch (err: any) {
    printError('Failed to list flow templates', err);
    process.exit(1);
  }
}

export async function listFlowPrimitivesCommand(opts: FlowOptions) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to browse flow primitives');
    const res = await getClient(opts).flows.primitives();
    if (opts.json) {
      printJson(res);
      return;
    }
    const actions = (res.actions || []).map((action: any) => ({
      id: action.id,
      category: action.category,
      label: action.label,
      params: (action.params || []).map((param: any) => `${param.key}${param.required ? '*' : ''}`).join(' '),
    }));
    const triggers = (res.triggers || []).map((trigger: any) => ({
      id: trigger.id,
      category: trigger.category || 'trigger',
      label: trigger.label,
      kinds: (trigger.entityKinds || []).join(' '),
    }));
    console.log(pc.bold('\nActions'));
    printTable(actions, ['id', 'category', 'label', 'params']);
    console.log(pc.bold('\nTriggers'));
    printTable(triggers, ['id', 'category', 'label', 'kinds']);
  } catch (err: any) {
    printError('Failed to list flow primitives', err);
    process.exit(1);
  }
}

export async function draftFlowCommand(prompt: string, opts: FlowOptions & { workspace?: string; save?: boolean }) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to draft a flow');
    const workspaceId = workspaceValue(opts.workspace) ?? null;
    const res = await getClient(opts).flows.draft(prompt, workspaceId);
    if (opts.json && !opts.save) {
      printJson(res);
      return;
    }
    if (!opts.json) {
      const draft = res.draft;
      console.log('\n' + pc.bold(draft.name || 'Draft flow'));
      console.log(pc.dim('─'.repeat(40)));
      console.log(`Kind:      ${draft.kind || 'automation'}`);
      console.log(`Summary:   ${draft.description || 'N/A'}`);
      console.log(`Source:    ${res.provider === 'ai' ? 'AI' : 'built-in recipes'}`);
      if (res.note) console.log(`Note:      ${res.note}`);
      if (Array.isArray(res.issues) && res.issues.length > 0) {
        console.log(pc.yellow('Issues:'));
        for (const issue of res.issues) console.log(`  • ${issue}`);
      }
      console.log('\nTriggers:');
      for (const trigger of draft.triggers || []) {
        console.log(`  • ${trigger.type || trigger.title || 'trigger'}`);
      }
      console.log('\nSteps:');
      (draft.steps || []).forEach((step: any, index: number) => {
        const paramKeys = step.params && typeof step.params === 'object' ? Object.keys(step.params) : [];
        console.log(`  ${index + 1}. ${step.actionId || step.title || 'step'}${paramKeys.length ? ` (${paramKeys.join(', ')})` : ''}`);
      });
      console.log(pc.dim('\nReview before saving, then run with --save to create it.'));
    }
    if (opts.save) {
      const payload = {
        name: res.draft.name,
        title: res.draft.name,
        description: res.draft.description,
        kind: res.draft.kind,
        steps: res.draft.steps,
        triggers: res.draft.triggers,
        workspaceId: workspaceId ?? undefined,
      };
      const item = await getClient(opts).flows.create(payload as any);
      if (opts.json) printJson(item);
      else printSuccess(`Created flow "${pc.bold(item.title || item.name)}" (ID: ${item.id})`);
    }
  } catch (err: any) {
    printError('Failed to draft flow', err);
    process.exit(1);
  }
}

export async function runFlowCommand(id: string, opts: FlowOptions & { payload?: string }) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to run flows');
    let payload: Record<string, unknown> = {};
    if (opts.payload) {
      const text = opts.payload.startsWith('@') ? fs.readFileSync(opts.payload.slice(1), 'utf8') : opts.payload;
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('payload must be a JSON object');
      }
      payload = parsed as Record<string, unknown>;
    }
    const res = await getClient(opts).flows.run(resolveCloudId(id), payload);
    if (opts.json) {
      printJson(res);
      return;
    }
    printSuccess(`Ran flow "${id}"`);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to run flow "${id}"`, err);
    process.exit(1);
  }
}

export async function installFlowCommand(id: string, opts: FlowOptions) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to install flows');
    const res = await getClient(opts).flows.install(resolveCloudId(id));
    if (opts.json) printJson(res);
    else printSuccess(`Installed flow "${id}"`);
  } catch (err: any) {
    printError(`Failed to install flow "${id}"`, err);
    process.exit(1);
  }
}

export async function uninstallFlowCommand(id: string, opts: FlowOptions) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to uninstall flows');
    const res = await getClient(opts).flows.uninstall(resolveCloudId(id));
    if (opts.json) printJson(res);
    else printSuccess(`Uninstalled flow "${id}"`);
  } catch (err: any) {
    printError(`Failed to uninstall flow "${id}"`, err);
    process.exit(1);
  }
}

export async function listFlowRunsCommand(
  id: string,
  opts: FlowOptions & { limit?: string },
) {
  try {
    if (!hasAuth(opts)) throw new Error('Sign in to view flow runs');
    const limit = opts.limit ? parseInt(opts.limit, 10) : 25;
    const rows = await getClient(opts).flows.runs(resolveCloudId(id), limit);
    if (opts.json) {
      printJson(rows);
      return;
    }
    printTable(
      (rows || []).map((run: any) => ({
        id: run.id,
        status: run.status,
        trigger: run.trigger,
        surface: run.surface,
        duration: run.durationMs == null ? '' : `${run.durationMs}ms`,
        error: run.error || '',
        created: run.createdAt,
      })),
      ['id', 'status', 'trigger', 'surface', 'duration', 'error', 'created'],
    );
  } catch (err: any) {
    printError(`Failed to list runs for flow "${id}"`, err);
    process.exit(1);
  }
}
