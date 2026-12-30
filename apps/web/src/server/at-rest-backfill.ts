import { db } from './db/client'
import {
  decryptAtRestValue,
  encryptAtRestValue,
  isCurrentAtRestEncrypted,
  isLegacyAtRestEncrypted,
} from './at-rest'
import { ensureAtRestKeyReady } from './at-rest-init'

const STATE_ID = 'columns_v2'
const PREFIX_PATTERN = 'kenc2:%'

type TableSpec = {
  table: string
  key: string
  columns: string[]
}

const ENCRYPTED_COLUMNS: TableSpec[] = [
  { table: 'ideas', key: 'id', columns: ['title', 'content', 'summary', 'category', 'tags', 'format', 'metadata'] },
  { table: 'goals', key: 'id', columns: ['title', 'description', 'tags', 'metadata'] },
  { table: 'events', key: 'id', columns: ['title', 'description', 'location', 'metadata', 'meeting_url', 'recurrence_rule'] },
  { table: 'forms', key: 'id', columns: ['title', 'description', 'schema_json', 'fields', 'metadata'] },
  { table: 'form_responses', key: 'id', columns: ['data_json'] },
  { table: 'conversations', key: 'id', columns: ['name', 'title', 'last_message_text'] },
  { table: 'messages', key: 'id', columns: ['content', 'metadata'] },
  { table: 'workflows', key: 'id', columns: ['name', 'description', 'niche', 'steps', 'triggers', 'metadata'] },
  { table: 'flow_installs', key: 'id', columns: ['grants', 'config'] },
  { table: 'flow_bindings', key: 'id', columns: ['surfaces', 'config'] },
  { table: 'flow_runs', key: 'id', columns: ['input', 'output', 'error'] },
  { table: 'scheduled_jobs', key: 'id', columns: ['params', 'result', 'last_error'] },
  { table: 'agentic_sessions', key: 'id', columns: ['chat_history', 'session_title', 'metadata'] },
  { table: 'agentic_session_messages', key: 'id', columns: ['content', 'author', 'metadata'] },
  {
    table: 'agentic_session_checkpoints',
    key: 'id',
    columns: ['title', 'summary', 'state', 'refs', 'branch', 'commit_ref', 'author'],
  },
  { table: 'notifications', key: 'id', columns: ['metadata'] },
  { table: 'comments', key: 'id', columns: ['content', 'metadata'] },
  { table: 'threads', key: 'id', columns: ['title'] },
  { table: 'thread_messages', key: 'id', columns: ['content', 'metadata'] },
  { table: 'inbox_channels', key: 'id', columns: ['name'] },
  { table: 'workspaces', key: 'id', columns: ['name', 'description'] },
  { table: 'workspace_scoped_invites', key: 'id', columns: ['label'] },
  { table: 'agents', key: 'id', columns: ['config'] },
  { table: 'collaborators', key: 'id', columns: ['metadata'] },
  {
    table: 'profiles',
    key: 'id',
    columns: [
      'bio',
      'avatar',
      'avatar_url',
      'banner_url',
      'website',
      'social_links',
      'preferences',
      'metadata',
    ],
  },
  {
    table: 'user_settings',
    key: 'id',
    columns: ['preferences', 'security_flags', 'metadata', 'notifications', 'security_preferences'],
  },
  { table: 'billing_webhook_logs', key: 'id', columns: ['payload', 'headers', 'error_message', 'metadata'] },
  { table: 'billing_transactions', key: 'id', columns: ['metadata'] },
  { table: 'coupons', key: 'id', columns: ['title', 'note', 'metadata'] },
  {
    table: 'sponsorships',
    key: 'id',
    columns: ['sponsor_name', 'sponsor_url', 'sponsor_email', 'sponsor_message', 'tx_hash', 'metadata'],
  },
  { table: 'user_badges', key: 'id', columns: ['description', 'metadata'] },
  { table: 'subscriptions', key: 'id', columns: ['metadata'] },
  { table: 'realtime_events', key: 'seq', columns: ['payload'] },
  { table: 'discord_connections', key: 'id', columns: ['discord_name', 'active_workspace_name'] },
  {
    table: 'token_security_states',
    key: 'token_id',
    columns: [
      'reason',
      'last_ip',
      'last_user_agent',
      'last_path',
      'recent_ips',
      'indicators',
      'scopes_before_restriction',
    ],
  },
  {
    table: 'token_security_events',
    key: 'id',
    columns: ['token_name', 'token_prefix', 'message', 'path', 'ip', 'user_agent', 'metadata'],
  },
  { table: 'tags', key: 'id', columns: ['metadata'] },
  { table: 'team_audit_logs', key: 'id', columns: ['actor_email', 'path', 'ip', 'user_agent', 'metadata'] },
]

export type AtRestBackfillResult = {
  completed: boolean
  scanned: number
  updated: number
  skipped: number
}

let stateTableReady: Promise<void> | null = null

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /no such (?:table|column)/i.test(message)
}

async function ensureStateTable(): Promise<void> {
  if (!stateTableReady) {
    stateTableReady = (async () => {
      await db.$client.execute(
        `CREATE TABLE IF NOT EXISTS at_rest_backfill_state (
          id TEXT PRIMARY KEY,
          completed_at TEXT,
          updated_at TEXT NOT NULL
        )`,
      )
    })().catch((error) => {
      stateTableReady = null
      throw error
    })
  }
  return stateTableReady
}

async function stateRow(): Promise<Record<string, unknown> | null> {
  try {
    const result = await db.$client.execute({
      sql: `SELECT id, completed_at, updated_at FROM at_rest_backfill_state WHERE id = ? LIMIT 1`,
      args: [STATE_ID],
    })
    return result.rows.length > 0 ? { ...result.rows[0] } : null
  } catch (error) {
    if (isMissingSchemaError(error)) return null
    throw error
  }
}

async function markCompleted(): Promise<void> {
  const now = new Date().toISOString()
  await db.$client.execute({
    sql: `INSERT INTO at_rest_backfill_state (id, completed_at, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET completed_at = excluded.completed_at, updated_at = excluded.updated_at`,
    args: [STATE_ID, now, now],
  })
}

async function queryRows(sql: string, args: unknown[] = []): Promise<Array<Record<string, unknown>>> {
  const result = await db.$client.execute({ sql, args: args as never[] })
  return result.rows.map((row) => ({ ...row }))
}

export async function backfillEncryptedAtRestValues(
  options: { budgetMs?: number; batchLimit?: number } = {},
): Promise<AtRestBackfillResult> {
  await ensureStateTable()
  const state = await stateRow()
  if (state?.completed_at) {
    return { completed: true, scanned: 0, updated: 0, skipped: 0 }
  }
  await ensureAtRestKeyReady()

  const budgetMs = Math.min(30_000, Math.max(500, options.budgetMs ?? 5_000))
  const batchLimit = Math.min(500, Math.max(1, options.batchLimit ?? 100))
  const started = Date.now()
  let scanned = 0
  let updated = 0
  let skipped = 0
  let moreWork = false

  for (const spec of ENCRYPTED_COLUMNS) {
    if (Date.now() - started >= budgetMs) {
      moreWork = true
      break
    }
    const conditions = spec.columns
      .map(
        (column) =>
          `("${column}" IS NOT NULL AND "${column}" <> '' AND "${column}" NOT LIKE '${PREFIX_PATTERN}')`,
      )
      .join(' OR ')
    let rows: Array<Record<string, unknown>> = []
    try {
      rows = await queryRows(
        `SELECT rowid AS "__rowid", ${[spec.key, ...spec.columns].map((column) => `"${column}"`).join(', ')}
         FROM "${spec.table}"
         WHERE ${conditions}
         LIMIT ?`,
        [batchLimit],
      )
    } catch (error) {
      if (isMissingSchemaError(error)) continue
      throw error
    }
    if (rows.length >= batchLimit) moreWork = true

    for (const row of rows) {
      if (Date.now() - started >= budgetMs) {
        moreWork = true
        break
      }
      scanned += 1
      for (const column of spec.columns) {
        const value = row[column]
        if (typeof value !== 'string' || value === '' || isCurrentAtRestEncrypted(value)) continue
        const plaintext = isLegacyAtRestEncrypted(value) ? decryptAtRestValue(value) : value
        const encrypted = encryptAtRestValue(plaintext)
        const update = await db.$client.execute({
          sql: `UPDATE "${spec.table}" SET "${column}" = ? WHERE rowid = ? AND "${column}" = ?`,
          args: [encrypted, row.__rowid, value] as never[],
        })
        if (Number(update.rowsAffected) > 0) updated += 1
        else skipped += 1
      }
    }
    if (moreWork && Date.now() - started >= budgetMs) break
  }

  if (!moreWork) {
    await markCompleted()
    return { completed: true, scanned, updated, skipped }
  }

  const now = new Date().toISOString()
  await db.$client.execute({
    sql: `INSERT INTO at_rest_backfill_state (id, completed_at, updated_at)
      VALUES (?, NULL, ?)
      ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at`,
    args: [STATE_ID, now],
  })
  return { completed: false, scanned, updated, skipped }
}
