import pc from 'picocolors';
import { getClient, hasAuth, requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import { LocalStore } from '../local/store';

function resolveCloudId(id: string): string {
  try {
    return LocalStore.getForm(id)?.cloudId || id;
  } catch {
    return id;
  }
}

export async function listFormsCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  json?: boolean;
  limit?: string;
  all?: boolean;
}) {
  try {
    const isAuthed = hasAuth(opts);
    const limit = opts.all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 50);
    const res = isAuthed
      ? await getClient(opts).forms.list({ limit: limit || 100, workspaceId: opts.workspace })
      : LocalStore.listForms();

    if (opts.json) {
      printJson(res);
      return;
    }

    const allItems = res.items || [];
    const sliced = limit > 0 ? allItems.slice(0, limit) : allItems;
    const rows = sliced.map((f: any) => ({
      id: f.id,
      title: f.title || '(Untitled Form)',
      status: f.status || 'active',
      fields: typeof f.fieldCount === 'number' ? f.fieldCount : (Array.isArray(f.schema) ? f.schema.length : 0),
      mode: isAuthed ? (f.workspaceId || 'cloud') : pc.dim('local'),
    }));

    printTable(rows, ['id', 'title', 'status', 'fields', 'mode']);
    if (allItems.length > rows.length) {
      console.log(pc.dim(`\nShowing ${rows.length} of ${allItems.length} forms. Use --limit <number> or --all to view more.`));
    }
  } catch (err: any) {
    printError('Failed to list forms', err);
    process.exit(1);
  }
}

export async function getFormCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    const item = isAuthed
      ? await getClient(opts).forms.get(resolveCloudId(id))
      : LocalStore.getForm(id);

    if (opts.json) {
      printJson(item);
      return;
    }

    console.log('\n' + pc.bold(item.title || '(Untitled Form)'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`ID:        ${item.id}`);
    console.log(`Status:    ${item.status || 'active'}`);
    console.log(`Mode:      ${isAuthed ? 'Cloud' : 'Local-First'}`);
    console.log(`Fields:    ${typeof item.fieldCount === 'number' ? item.fieldCount : (Array.isArray(item.schema) ? item.schema.length : 0)}`);
    console.log();
  } catch (err: any) {
    printError(`Failed to get form "${id}"`, err);
    process.exit(1);
  }
}

export async function createFormCommand(
  title: string,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    json?: boolean;
    description?: string;
  }
) {
  try {
    const isAuthed = hasAuth(opts);
    const payload = {
      title,
      description: opts.description,
      workspaceId: opts.workspace,
      schema: [],
    };

    let syncStatus = isAuthed ? 'unsynced' : 'local';

    // 1. Create locally first
    const item = LocalStore.createForm({
      ...payload,
      syncStatus,
    });

    // 2. If authed, push to cloud immediately
    if (isAuthed) {
      try {
        const client = getClient(opts);
        const cloudItem = await client.forms.create({ ...payload, id: item.id });
        LocalStore.markFormSynced(item.id, cloudItem.id);
        item.syncStatus = 'synced';
        item.cloudId = cloudItem.id;
        syncStatus = 'synced';
      } catch {}
    }

    if (opts.json) {
      printJson(item);
      return;
    }

    printSuccess(`Created form "${pc.bold(item.title || item.id)}" (ID: ${item.id}) [${isAuthed ? 'Cloud' : 'Local'}]`);
  } catch (err: any) {
    printError('Failed to create form', err);
    process.exit(1);
  }
}

export async function deleteFormCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    if (isAuthed) {
      await getClient(opts).forms.delete(resolveCloudId(id));
    }
    LocalStore.deleteForm(id);

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted form "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete form "${id}"`, err);
    process.exit(1);
  }
}

export async function updateFormCommand(
  id: string,
  jsonArg: string | undefined,
  opts: { url?: string; token?: string; json?: boolean; title?: string; description?: string; status?: string },
) {
  try {
    const client = requireAuthClient(opts);
    const data: Record<string, unknown> = jsonArg ? JSON.parse(jsonArg) : {};
    if (opts.title !== undefined) data.title = opts.title;
    if (opts.description !== undefined) data.description = opts.description;
    if (opts.status !== undefined) data.status = opts.status;
    const cloudId = resolveCloudId(id);
    const res = await client.forms.update(cloudId, data);
    if (opts.json) return printJson(res);
    printSuccess(`Updated form "${pc.bold(res.title || id)}"`);
  } catch (err: any) {
    printError(`Failed to update form "${id}"`, err);
    process.exit(1);
  }
}

export async function listFormResponsesCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await getClient(opts).forms.listResponses(resolveCloudId(id));
    if (opts.json) return printJson(res);
    const items = Array.isArray(res) ? res : res?.items || res?.responses || [];
    printTable(items.map((r: any) => ({
      id: r.id,
      respondent: r.userId || r.visitorId || 'anonymous',
      createdAt: r.createdAt || '',
    })), ['id', 'respondent', 'createdAt']);
  } catch (err: any) {
    printError(`Failed to list responses for form "${id}"`, err);
    process.exit(1);
  }
}

export async function submitFormResponseCommand(
  id: string,
  jsonArg: string | undefined,
  opts: { url?: string; token?: string; json?: boolean; visitorId?: string; responseId?: string; answers?: string },
) {
  try {
    const data: Record<string, unknown> = jsonArg ? JSON.parse(jsonArg) : {};
    if (opts.answers) data.answers = JSON.parse(opts.answers);
    if (opts.visitorId) data.visitorId = opts.visitorId;
    if (opts.responseId) data.responseId = opts.responseId;
    const res = await getClient(opts).forms.submitResponse(resolveCloudId(id), {
      answers: (data.answers as Record<string, string>) || {},
      visitorId: data.visitorId as string | undefined,
      responseId: data.responseId as string | undefined,
    });
    if (opts.json) return printJson(res);
    printSuccess(`Submitted response to form "${id}"`);
  } catch (err: any) {
    printError(`Failed to submit response to form "${id}"`, err);
    process.exit(1);
  }
}

export async function formSubmissionCommand(
  id: string,
  opts: { url?: string; token?: string; json?: boolean; visitorId?: string },
) {
  try {
    const res = await getClient(opts).forms.getSubmission(resolveCloudId(id), opts.visitorId);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to fetch submission for form "${id}"`, err);
    process.exit(1);
  }
}

export async function publicFormCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const res = await getClient(opts).forms.getPublic(id);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to fetch public form "${id}"`, err);
    process.exit(1);
  }
}

export async function publicFormSubmissionCommand(
  id: string,
  opts: { url?: string; token?: string; json?: boolean; visitorId?: string },
) {
  try {
    const res = await getClient(opts).forms.getPublicSubmission(id, opts.visitorId);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to fetch public submission for form "${id}"`, err);
    process.exit(1);
  }
}

export async function submitPublicFormCommand(
  id: string,
  jsonArg: string | undefined,
  opts: { url?: string; token?: string; json?: boolean; visitorId?: string; responseId?: string; answers?: string },
) {
  try {
    const data: Record<string, unknown> = jsonArg ? JSON.parse(jsonArg) : {};
    if (opts.answers) data.answers = JSON.parse(opts.answers);
    if (opts.visitorId) data.visitorId = opts.visitorId;
    if (opts.responseId) data.responseId = opts.responseId;
    const res = await getClient(opts).forms.submitPublic(id, {
      answers: (data.answers as Record<string, string>) || {},
      visitorId: data.visitorId as string | undefined,
      responseId: data.responseId as string | undefined,
    });
    if (opts.json) return printJson(res);
    printSuccess(`Submitted public response to form "${id}"`);
  } catch (err: any) {
    printError(`Failed to submit public response to form "${id}"`, err);
    process.exit(1);
  }
}
