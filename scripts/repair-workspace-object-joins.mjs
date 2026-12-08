import crypto from 'node:crypto';
import fs from 'node:fs';
import { createClient } from '@libsql/client';

// One-off repair for rows stamped to a workspace whose workspace_objects join was
// never written: linkObjectToWorkspace omitted the NOT NULL user_id, so the insert
// failed silently (caught + console.warn) for every API/CLI/MCP workspace create.
// Safe to re-run: only missing (workspace_id, entity_id) pairs are inserted.

const env = fs.readFileSync('.env.local', 'utf-8');
const clean = (v) => v?.trim().replace(/^['"]|['"]$/g, '');
const url = clean(env.match(/TURSO_DATABASE_URL=(.+)/)?.[1]);
const authToken = clean(env.match(/TURSO_AUTH_TOKEN=(.+)/)?.[1]);
if (!url || !authToken) {
  console.error('Missing Turso credentials in .env.local');
  process.exit(1);
}

const userIdArg = process.argv.find((a) => a.startsWith('--user='))?.split('=')[1] || null;

const TABLES = [
  { table: 'ideas', kind: 'note', userCol: 'user_id', trashCol: 'is_trashed' },
  { table: 'goals', kind: 'goal', userCol: 'user_id', trashCol: 'is_trashed' },
  { table: 'events', kind: 'event', userCol: 'creator_id', trashCol: 'is_trash' },
  { table: 'forms', kind: 'form', userCol: 'user_id', trashCol: 'is_trash' },
  { table: 'vault_items', kind: 'credential', userCol: 'user_id', trashCol: 'is_trashed' },
];

const db = createClient({ url, authToken });

async function main() {
  let inserted = 0;

  for (const def of TABLES) {
    const userCol = def.userCol;
    const where = userIdArg
      ? `t.${userCol} = ? and t.workspace_id is not null and t.workspace_id <> '' and (t.${def.trashCol} is null or t.${def.trashCol} = 0)`
      : `t.workspace_id is not null and t.workspace_id <> '' and (t.${def.trashCol} is null or t.${def.trashCol} = 0)`;
    const args = userIdArg ? [userIdArg] : [];
    const rows = (
      await db.execute({
        sql: `select t.id as id, t.workspace_id as wid, t.${userCol} as uid from ${def.table} t where ${where}`,
        args,
      })
    ).rows;

    for (const row of rows) {
      if (!row.id || !row.wid || !row.uid) continue;
      const existing = await db.execute({
        sql: 'select 1 from workspace_objects where workspace_id = ? and entity_id = ? limit 1',
        args: [row.wid, row.id],
      });
      if (existing.rows.length > 0) continue;

      const id = `wo_${crypto.randomBytes(10).toString('hex')}`;
      await db.execute({
        sql: `insert into workspace_objects (id, workspace_id, entity_kind, entity_id, user_id, created_at, role, is_public, is_guest, is_general)
              values (?, ?, ?, ?, ?, ?, 'member', 0, 0, 0)`,
        args: [id, row.wid, def.kind, row.id, row.uid, new Date().toISOString()],
      });
      inserted += 1;
    }
    console.log(`${def.kind}: scanned ${rows.length}, missing joins repaired so far ${inserted}`);
  }

  console.log(`Done. Inserted ${inserted} workspace_objects join row(s).`);
}

main().catch((err) => {
  console.error('Repair failed:', err?.message || err);
  process.exit(1);
});
