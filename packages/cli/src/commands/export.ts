import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printInfo, printJson, printSuccess } from '../formatter';

const ALL_CATEGORIES = [
  'notes',
  'goals',
  'forms',
  'events',
  'secrets',
  'codes',
  'workspaces',
  'profile',
] as const;

export async function exportDataCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  categories?: string;
  out?: string;
}) {
  try {
    const client = requireAuthClient(opts);

    const categories = opts.categories
      ? opts.categories
          .split(',')
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean)
      : [...ALL_CATEGORIES];

    const unknown = categories.filter(
      (item) => !(ALL_CATEGORIES as readonly string[]).includes(item),
    );
    if (unknown.length > 0) {
      printError(`Unknown export categories: ${unknown.join(', ')}`);
      printInfo(`Valid categories: ${ALL_CATEGORIES.join(', ')}`);
      process.exit(1);
    }

    const bundle = await client.request<any>('POST', '/export', {
      body: {
        categories,
        workspaceId: opts.workspace || undefined,
      },
    });

    if (opts.out === '-' || opts.out === 'stdout') {
      printJson(bundle);
      return;
    }

    const date = new Date().toISOString().slice(0, 10);
    const fileName = opts.out || `kylrix_export_${date}.json`;
    const filePath = resolve(process.cwd(), fileName);
    writeFileSync(filePath, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');

    printSuccess(`Exported ${categories.length} categories to ${pc.bold(filePath)}`);
    printInfo(
      `Vault secrets stay in raw encrypted form. Decrypt on import in the app with your MasterPass.`,
    );
  } catch (err: any) {
    printError('Export failed', err);
    process.exit(1);
  }
}
