import { db } from './client'
import { withSchemaVersion } from './schema-version'

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS harnesses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    version TEXT NOT NULL DEFAULT '',
    instance_id TEXT NOT NULL DEFAULT 'default',
    machine_id TEXT NOT NULL DEFAULT '',
    machine_label TEXT NOT NULL DEFAULT '',
    platform TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'online',
    metadata TEXT,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS harnesses_identity_idx ON harnesses(user_id, name, instance_id, machine_id)`,
  `CREATE INDEX IF NOT EXISTS harnesses_user_last_seen_idx ON harnesses(user_id, last_seen_at)`,
  `CREATE TABLE IF NOT EXISTS agent_driver_claims (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    harness_id TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'agent',
    target_id TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'shared',
    status TEXT NOT NULL DEFAULT 'active',
    lease_expires_at TEXT NOT NULL,
    last_heartbeat_at TEXT NOT NULL,
    released_at TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agent_driver_claims_identity_idx ON agent_driver_claims(user_id, harness_id, target_type, target_id)`,
  `CREATE INDEX IF NOT EXISTS agent_driver_claims_target_idx ON agent_driver_claims(user_id, target_type, target_id, status)`,
  `CREATE INDEX IF NOT EXISTS agent_driver_claims_expiry_idx ON agent_driver_claims(status, lease_expires_at)`,
  `CREATE TABLE IF NOT EXISTS agent_instructors (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'account',
    target_id TEXT NOT NULL,
    principal_kind TEXT NOT NULL DEFAULT 'user',
    principal_id TEXT NOT NULL,
    label TEXT,
    permission TEXT NOT NULL DEFAULT 'instruct',
    status TEXT NOT NULL DEFAULT 'active',
    granted_by TEXT NOT NULL,
    expires_at TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agent_instructors_identity_idx ON agent_instructors(owner_user_id, target_type, target_id, principal_kind, principal_id)`,
  `CREATE INDEX IF NOT EXISTS agent_instructors_lookup_idx ON agent_instructors(owner_user_id, target_type, target_id, status)`,
]

async function applyHarnessSchema(): Promise<void> {
  for (const sql of STATEMENTS) {
    await db.$client.execute(sql)
  }
}

export function ensureHarnessSchema(): Promise<void> {
  return withSchemaVersion('harnesses', 1, applyHarnessSchema)
}
