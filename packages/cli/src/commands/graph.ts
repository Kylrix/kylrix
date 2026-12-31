import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';

export async function listObjectsCommand(opts: { url?: string; token?: string; workspace?: string; json?: boolean; limit?: string }) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 50;
    const res = await client.objects.list(limit, opts.workspace);

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = (res.items || []).map((o: any) => ({
      id: o.id,
      parent: `${o.parentKind || '?'}:${o.parentId || ''}`,
      child: `${o.childKind || '?'}:${o.childId || ''}`,
      createdAt: (o.createdAt || '').substring(0, 10),
    }));
    printTable(rows, ['id', 'parent', 'child', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list objects', err);
    process.exit(1);
  }
}

export async function listIdentitiesCommand(opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.identities.list();

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = (res.items || []).map((i: any) => ({
      id: i.id,
      provider: i.provider || i.type || '',
      accountId: i.accountId || i.handle || '',
      connected: i.connected === false ? 'no' : 'yes',
      createdAt: (i.createdAt || '').substring(0, 10),
    }));
    printTable(rows, ['id', 'provider', 'accountId', 'connected', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list identities', err);
    process.exit(1);
  }
}


export async function moveObjectCommand(
  opts: {
    url?: string;
    token?: string;
    json?: boolean;
    kind?: string;
    id?: string;
    targetWorkspace?: string;
    sourceWorkspace?: string;
    personal?: boolean;
    jsonData?: string;
  },
) {
  try {
    const data: Record<string, unknown> = opts.jsonData ? JSON.parse(opts.jsonData) : {};
    if (opts.kind) data.kind = opts.kind;
    if (opts.id) data.id = opts.id;
    if (opts.targetWorkspace !== undefined) data.targetWorkspaceId = opts.targetWorkspace || null;
    if (opts.personal) data.targetWorkspaceId = null;
    if (opts.sourceWorkspace !== undefined) data.sourceWorkspaceId = opts.sourceWorkspace || null;
    const res = await requireAuthClient(opts).objects.move(data as any);
    if (opts.json) return printJson(res);
    printSuccess('Moved object');
  } catch (err: any) {
    printError('Failed to move object', err);
    process.exit(1);
  }
}

export async function attachWorkspaceObjectCommand(
  workspaceId: string,
  jsonArg: string | undefined,
  opts: { url?: string; token?: string; json?: boolean; kind?: string; id?: string },
) {
  try {
    const data: Record<string, unknown> = jsonArg ? JSON.parse(jsonArg) : {};
    if (opts.kind) data.kind = opts.kind;
    if (opts.id) data.id = opts.id;
    const res = await requireAuthClient(opts).objects.attachToWorkspace(workspaceId, data);
    if (opts.json) return printJson(res);
    printSuccess(`Attached object to workspace ${workspaceId}`);
  } catch (err: any) {
    printError('Failed to attach workspace object', err);
    process.exit(1);
  }
}
