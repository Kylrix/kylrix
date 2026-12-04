import { requireAuthClient } from '../client';
import { printError, printJson, printTable } from '../formatter';

export async function listObjectsCommand(opts: { url?: string; token?: string; json?: boolean; limit?: string }) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 50;
    const res = await client.objects.list(limit);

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
