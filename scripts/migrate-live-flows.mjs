#!/usr/bin/env node
/**
 * Additive live migration for the flow plugin system.
 * Safe to run repeatedly: only adds missing columns/tables/indexes.
 * Never prints credentials.
 */
import fs from 'node:fs';
import { createClient } from '@libsql/client';

function loadEnvLocal() {
  const path = '.env.local';
  if (!fs.existsSync(path)) {
    console.error('Missing .env.local');
    process.exit(1);
  }
  const env = {};
  for (const line of fs.readFileSync(path, 'utf-8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[match[1]] = value;
  }
  return env;
}

const env = loadEnvLocal();
const url = env.TURSO_DATABASE_URL;
const authToken = env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  console.error('Missing Turso credentials in .env.local');
  process.exit(1);
}

const turso = createClient({ url, authToken });

async function columns(table) {
  try {
    const res = await turso.execute(`PRAGMA table_info(${table})`);
    return new Set(res.rows.map((row) => String(row.name)));
  } catch {
    return new Set();
  }
}

async function addColumn(table, column, definition) {
  const existing = await columns(table);
  if (existing.has(column)) {
    console.log(`skip ${table}.${column} (exists)`);
    return;
  }
  if (existing.size === 0) {
    console.log(`skip ${table}.${column} (table missing)`);
    return;
  }
  await turso.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  console.log(`added ${table}.${column}`);
}

async function main() {
  console.log('=== Live flow plugin migration ===');

  await addColumn('workflows', 'manifest', 'TEXT');
  await addColumn('workflows', 'surfaces', `TEXT DEFAULT '["web","mcp","api"]'`);
  await addColumn('workflows', 'triggers', `TEXT DEFAULT '[]'`);
  await addColumn('flow_installs', 'user_id', 'TEXT');
  await addColumn('flow_installs', 'installed_at', 'TEXT');
  await addColumn('flow_installs', 'config', 'TEXT');

  await turso.execute(`CREATE TABLE IF NOT EXISTS flow_bindings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    flow_id TEXT NOT NULL,
    scope_type TEXT NOT NULL DEFAULT 'user',
    scope_key TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    surfaces TEXT,
    config TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await turso.execute(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_flow_bindings_unique ON flow_bindings (user_id, flow_id, scope_type, scope_key)`
  );
  await turso.execute(
    `CREATE INDEX IF NOT EXISTS idx_flow_bindings_user ON flow_bindings (user_id, enabled)`
  );
  await turso.execute(
    `CREATE INDEX IF NOT EXISTS idx_flow_bindings_scope ON flow_bindings (user_id, scope_type, scope_key)`
  );

  await turso.execute(`CREATE TABLE IF NOT EXISTS flow_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    flow_id TEXT NOT NULL,
    trigger TEXT NOT NULL,
    surface TEXT NOT NULL DEFAULT 'web',
    status TEXT NOT NULL DEFAULT 'ok',
    entity_kind TEXT,
    entity_id TEXT,
    workspace_id TEXT,
    input TEXT,
    output TEXT,
    error TEXT,
    duration_ms INTEGER,
    created_at TEXT NOT NULL
  )`);
  await turso.execute(
    `CREATE INDEX IF NOT EXISTS idx_flow_runs_user ON flow_runs (user_id, created_at)`
  );
  await turso.execute(
    `CREATE INDEX IF NOT EXISTS idx_flow_runs_flow ON flow_runs (flow_id, created_at)`
  );

  const verify = await columns('workflows');
  console.log(`workflows columns: ${verify.size}`);
  const bindings = await columns('flow_bindings');
  const runs = await columns('flow_runs');
  console.log(`flow_bindings columns: ${bindings.size}`);
  console.log(`flow_runs columns: ${runs.size}`);
  console.log('=== Done ===');
}

main().catch((err) => {
  console.error('Migration failed:', err?.message || err);
  process.exit(1);
});
