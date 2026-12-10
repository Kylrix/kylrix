import { sql } from 'drizzle-orm';
import { db } from './index';

const COLUMNS: Array<[string, string]> = [
  ['storage_version', 'INTEGER NOT NULL DEFAULT 1'],
  ['username', 'TEXT'],
  ['password', 'TEXT'],
  ['url', 'TEXT'],
  ['notes', 'TEXT'],
  ['custom_fields', 'TEXT'],
  ['card_number', 'TEXT'],
  ['cardholder_name', 'TEXT'],
  ['card_expiry', 'TEXT'],
  ['card_cvv', 'TEXT'],
  ['card_pin', 'TEXT'],
];

let ready: Promise<void> | null = null;

async function tolerate(ddl: string, pattern: RegExp): Promise<void> {
  try {
    await db.run(sql.raw(ddl));
  } catch (err: any) {
    const message = [err?.message, err?.cause?.message, err?.code, err?.cause?.code]
      .filter(Boolean)
      .join(' | ');
    if (!pattern.test(message)) throw err;
  }
}

export async function ensureVaultV2Columns(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      for (const [name, definition] of COLUMNS) {
        await tolerate(
          `ALTER TABLE vault_items ADD COLUMN ${name} ${definition}`,
          /duplicate column|already exists/i,
        );
      }
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}
