import { db } from './db/client'

export const UNVERIFIED_RETENTION_DAYS = 183
const UNVERIFIED_RETENTION_MS = UNVERIFIED_RETENTION_DAYS * 24 * 60 * 60 * 1000

type RawRow = Record<string, unknown>

type PurgeResult = {
  cutoff: string
  scanned: number
  purged: number
  skipped: number
  failed: number
  done: boolean
}

const WORKSPACE_SCOPED_TABLES: Array<[table: string, column: string]> = [
  ['workspace_key_envelopes', 'workspace_id'],
  ['workspace_keys', 'workspace_id'],
  ['workspace_members', 'workspace_id'],
  ['workspace_objects', 'workspace_id'],
  ['workspace_scoped_invites', 'workspace_id'],
  ['workspace_invite_uses', 'workspace_id'],
  ['team_audit_logs', 'workspace_id'],
  ['session', 'workspace_id'],
  ['apikey', 'workspace_id'],
  ['ideas', 'workspace_id'],
  ['goals', 'workspace_id'],
  ['events', 'workspace_id'],
  ['forms', 'workspace_id'],
  ['vault_items', 'workspace_id'],
  ['agentic_sessions', 'workspace_id'],
  ['agentic_session_checkpoints', 'workspace_id'],
  ['contexts', 'workspace_id'],
  ['conversations', 'workspace_id'],
  ['external_contexts', 'workspace_id'],
  ['flow_runs', 'workspace_id'],
  ['knowledge_graph', 'workspace_id'],
  ['patterns', 'workspace_id'],
  ['realtime_events', 'workspace_id'],
  ['source_control', 'project_id'],
]

const USER_OWNED_DELETES: Array<[table: string, column: string]> = [
  ['account', 'user_id'],
  ['account_ledger', 'user_id'],
  ['account_lockdowns', 'user_id'],
  ['activity_log', 'user_id'],
  ['agent_byok_keys', 'user_id'],
  ['agentic_session_checkpoints', 'user_id'],
  ['agentic_session_messages', 'user_id'],
  ['agentic_sessions', 'user_id'],
  ['agentic_telemetry', 'user_id'],
  ['agents', 'owner_id'],
  ['api_keys', 'reference_id'],
  ['api_user_rate_state', 'user_id'],
  ['apikey', 'user_id'],
  ['authorize_gate_verifications', 'user_id'],
  ['billing_transactions', 'user_id'],
  ['calendars', 'user_id'],
  ['call_signals', 'sender_id'],
  ['collaborators', 'user_id'],
  ['collaborators', 'inviter_id'],
  ['comments', 'user_id'],
  ['compute_balances', 'user_id'],
  ['compute_ledger', 'user_id'],
  ['contexts', 'user_id'],
  ['convenience_settings', 'user_id'],
  ['conversation_members', 'user_id'],
  ['conversations', 'creator_id'],
  ['conversations', 'last_message_sender_id'],
  ['coupons', 'created_by'],
  ['coupons', 'target_user_id'],
  ['discord_connections', 'user_id'],
  ['epochs', 'created_by'],
  ['event_guests', 'user_id'],
  ['events', 'creator_id'],
  ['extensions', 'user_id'],
  ['external_contexts', 'user_id'],
  ['flow_bindings', 'user_id'],
  ['flow_installs', 'user_id'],
  ['flow_reviews', 'actor_id'],
  ['flow_reviews', 'user_id'],
  ['flow_runs', 'user_id'],
  ['follows', 'follower_id'],
  ['follows', 'following_id'],
  ['form_responses', 'respondent_id'],
  ['form_submissions', 'submitter_id'],
  ['form_submissions', 'respondent_id'],
  ['forms', 'user_id'],
  ['forms', 'creator_id'],
  ['goals', 'user_id'],
  ['ideas', 'user_id'],
  ['identities', 'user_id'],
  ['inbox_channels', 'created_by'],
  ['join_requests', 'requester_id'],
  ['join_requests', 'resolved_by'],
  ['key_mapping', 'user_id'],
  ['keychain', 'user_id'],
  ['knowledge_graph', 'user_id'],
  ['managed_key_seals', 'user_id'],
  ['messages', 'sender_id'],
  ['oauth_access_token', 'user_id'],
  ['oauth_access_token', 'reference_id'],
  ['oauth_client', 'user_id'],
  ['oauth_client', 'reference_id'],
  ['oauth_consent', 'user_id'],
  ['oauth_consent', 'reference_id'],
  ['oauth_refresh_token', 'user_id'],
  ['oauth_refresh_token', 'reference_id'],
  ['objects', 'user_id'],
  ['passkey', 'user_id'],
  ['pat_rate_state', 'user_id'],
  ['patterns', 'user_id'],
  ['profiles', 'user_id'],
  ['reactions', 'user_id'],
  ['realtime_events', 'user_id'],
  ['referrals', 'user_id'],
  ['referrals', 'referred_id'],
  ['referrals', 'invited_user_id'],
  ['resource_tags', 'user_id'],
  ['scheduled_jobs', 'user_id'],
  ['security_logs', 'user_id'],
  ['session', 'user_id'],
  ['session_objects', 'user_id'],
  ['sponsorships', 'user_id'],
  ['subscriptions', 'user_id'],
  ['tags', 'user_id'],
  ['team_audit_logs', 'user_id'],
  ['team_audit_logs', 'actor_user_id'],
  ['team_audit_logs', 'actor_id'],
  ['team_audit_logs', 'on_behalf_of_user_id'],
  ['telegram_connections', 'user_id'],
  ['thread_messages', 'sender_id'],
  ['threads', 'creator_id'],
  ['token_grants', 'owner_id'],
  ['token_grants', 'created_by'],
  ['token_security_events', 'owner_id'],
  ['token_security_states', 'owner_id'],
  ['tool_calls', 'user_id'],
  ['totp_secrets', 'user_id'],
  ['two_factor', 'user_id'],
  ['unorganic_emails', 'actor_id'],
  ['unorganic_emails', 'recipient_id'],
  ['user_badges', 'user_id'],
  ['user_convenience_sessions', 'user_id'],
  ['user_identity_keys', 'user_id'],
  ['user_resource_pins', 'user_id'],
  ['user_seal_keys', 'user_id'],
  ['user_settings', 'user_id'],
  ['user_sync_state', 'user_id'],
  ['vault_items', 'user_id'],
  ['workflows', 'owner_id'],
  ['workspace_invite_uses', 'user_id'],
  ['workspace_key_envelopes', 'recipient_user_id'],
  ['workspace_members', 'user_id'],
  ['workspace_objects', 'user_id'],
  ['workspace_scoped_invites', 'created_by'],
  ['workspaces', 'creator_id'],
  ['workspaces', 'owner_id'],
]

function parseTime(value: unknown): number | null {
  if (value == null) return null
  if (value instanceof Date) {
    const ms = value.getTime()
    return Number.isFinite(ms) ? ms : null
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null
    return value < 1e11 ? value * 1000 : value
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return parseTime(Number(trimmed))
    const ms = Date.parse(trimmed)
    return Number.isFinite(ms) ? ms : null
  }
  return null
}

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /no such (?:table|column)/i.test(message)
}

async function queryRows(sql: string, args: unknown[] = []): Promise<RawRow[]> {
  try {
    const result = await db.$client.execute({ sql, args: args as never[] })
    return result.rows.map((row) => ({ ...row }))
  } catch (error) {
    if (isMissingSchemaError(error)) return []
    throw error
  }
}

async function deleteWhere(table: string, column: string, value: unknown): Promise<number> {
  try {
    const result = await db.$client.execute({
      sql: `DELETE FROM "${table}" WHERE "${column}" = ?`,
      args: [value as never],
    })
    return Number(result.rowsAffected)
  } catch (error) {
    if (isMissingSchemaError(error)) return 0
    throw error
  }
}

async function executeDelete(sql: string, args: unknown[] = []): Promise<number> {
  try {
    const result = await db.$client.execute({ sql, args: args as never[] })
    return Number(result.rowsAffected)
  } catch (error) {
    if (isMissingSchemaError(error)) return 0
    throw error
  }
}

async function latestTimestamp(
  table: string,
  columns: string[],
  whereColumn: string,
  userId: string,
): Promise<number | null> {
  for (const column of columns) {
    const rows = await queryRows(
      `SELECT "${column}" AS ts FROM "${table}" WHERE "${whereColumn}" = ? AND "${column}" IS NOT NULL ORDER BY "${column}" DESC LIMIT 1`,
      [userId],
    )
    for (const row of rows) {
      const ms = parseTime(row.ts)
      if (ms != null) return ms
    }
  }
  return null
}

async function lastActivityMs(row: RawRow): Promise<number> {
  const userId = String(row.id)
  let latest = 0
  const consider = (value: unknown) => {
    const ms = parseTime(value)
    if (ms != null && ms > latest) latest = ms
  }
  consider(row.created_at)
  consider(row.updated_at)
  consider(row.last_login_at)

  const sources: Array<[string, string[], string]> = [
    ['session', ['updated_at', 'last_active_at', 'created_at'], 'user_id'],
    ['account', ['updated_at', 'created_at'], 'user_id'],
    ['apikey', ['last_request', 'last_used_at', 'updated_at', 'created_at'], 'user_id'],
    ['api_keys', ['last_request', 'updated_at', 'created_at'], 'reference_id'],
    ['managed_key_seals', ['last_used_at', 'rotated_at', 'created_at'], 'user_id'],
    ['user_seal_keys', ['updated_at', 'created_at'], 'user_id'],
    ['security_logs', ['created_at'], 'user_id'],
    ['agentic_sessions', ['updated_at', 'created_at'], 'user_id'],
  ]
  for (const [table, columns, whereColumn] of sources) {
    const ts = await latestTimestamp(table, columns, whereColumn, userId)
    if (ts != null && ts > latest) latest = ts
  }
  return latest
}

export async function purgeAccountById(userId: string, email: string | null = null): Promise<number> {
  let deleted = 0
  const ownedWorkspaceRows = await queryRows(
    'SELECT id FROM "workspaces" WHERE "creator_id" = ? OR "owner_id" = ?',
    [userId, userId],
  )
  const ownedWorkspaceIds = new Set<string>()
  for (const row of ownedWorkspaceRows) {
    if (typeof row.id === 'string' && row.id) ownedWorkspaceIds.add(row.id)
  }
  const personalRows = await queryRows('SELECT id FROM "workspaces" WHERE "id" = ?', [userId])
  for (const row of personalRows) {
    if (typeof row.id === 'string' && row.id) ownedWorkspaceIds.add(row.id)
  }

  for (const workspaceId of ownedWorkspaceIds) {
    deleted += await executeDelete(
      'DELETE FROM "form_responses" WHERE "form_id" IN (SELECT "id" FROM "forms" WHERE "workspace_id" = ?)',
      [workspaceId],
    )
    deleted += await executeDelete(
      'DELETE FROM "form_submissions" WHERE "form_id" IN (SELECT "id" FROM "forms" WHERE "workspace_id" = ?)',
      [workspaceId],
    )
    deleted += await executeDelete(
      'DELETE FROM "messages" WHERE "conversation_id" IN (SELECT "id" FROM "conversations" WHERE "workspace_id" = ?)',
      [workspaceId],
    )
    deleted += await executeDelete(
      'DELETE FROM "conversation_members" WHERE "conversation_id" IN (SELECT "id" FROM "conversations" WHERE "workspace_id" = ?)',
      [workspaceId],
    )
    deleted += await executeDelete(
      'DELETE FROM "event_guests" WHERE "event_id" IN (SELECT "id" FROM "events" WHERE "workspace_id" = ?)',
      [workspaceId],
    )
    for (const [table, column] of WORKSPACE_SCOPED_TABLES) {
      deleted += await deleteWhere(table, column, workspaceId)
    }
    deleted += await deleteWhere('workspaces', 'id', workspaceId)
  }

  // Clean rows whose parent is owned by this account before deleting parents.
  deleted += await executeDelete(
    'DELETE FROM "form_responses" WHERE "form_id" IN (SELECT "id" FROM "forms" WHERE "user_id" = ? OR "creator_id" = ?)',
    [userId, userId],
  )
  deleted += await executeDelete(
    'DELETE FROM "form_submissions" WHERE "form_id" IN (SELECT "id" FROM "forms" WHERE "user_id" = ? OR "creator_id" = ?)',
    [userId, userId],
  )
  deleted += await executeDelete(
    'DELETE FROM "messages" WHERE "conversation_id" IN (SELECT "id" FROM "conversations" WHERE "creator_id" = ?)',
    [userId],
  )
  deleted += await executeDelete(
    'DELETE FROM "conversation_members" WHERE "conversation_id" IN (SELECT "id" FROM "conversations" WHERE "creator_id" = ?)',
    [userId],
  )
  deleted += await executeDelete(
    'DELETE FROM "thread_messages" WHERE "thread_id" IN (SELECT "id" FROM "threads" WHERE "creator_id" = ?)',
    [userId],
  )
  deleted += await executeDelete(
    'DELETE FROM "event_guests" WHERE "event_id" IN (SELECT "id" FROM "events" WHERE "creator_id" = ?)',
    [userId],
  )

  for (const [table, column] of USER_OWNED_DELETES) {
    deleted += await deleteWhere(table, column, userId)
  }

  deleted += await deleteWhere('notifications', 'originator_id', userId)
  deleted += await executeDelete(
    'DELETE FROM "notifications" WHERE instr("targets", ?) > 0',
    [JSON.stringify(userId)],
  )
  deleted += await deleteWhere('verification', 'identifier', `actor_email_verify:${userId}`)
  if (email) deleted += await deleteWhere('verification', 'identifier', email)

  // Keep the user row until every child delete has succeeded so a retry can finish.
  deleted += await deleteWhere('user', 'id', userId)
  return deleted
}

export async function purgeInactiveUnverifiedAccounts(
  options: { limit?: number; budgetMs?: number; now?: number } = {},
): Promise<PurgeResult> {
  const limit = Math.min(200, Math.max(1, options.limit ?? 25))
  const budgetMs = Math.min(60_000, Math.max(1_000, options.budgetMs ?? 20_000))
  const now = options.now ?? Date.now()
  const cutoffMs = now - UNVERIFIED_RETENTION_MS
  const started = Date.now()
  const result: PurgeResult = {
    cutoff: new Date(cutoffMs).toISOString(),
    scanned: 0,
    purged: 0,
    skipped: 0,
    failed: 0,
    done: true,
  }

  const candidates = await queryRows(
    'SELECT "id", "email", "created_at", "updated_at", "last_login_at" FROM "user" WHERE COALESCE("email_verified", 0) = 0 ORDER BY "updated_at" ASC LIMIT ?',
    [limit],
  )

  for (const row of candidates) {
    if (Date.now() - started >= budgetMs) {
      result.done = false
      break
    }
    const userId = typeof row.id === 'string' ? row.id : ''
    if (!userId) continue
    result.scanned += 1
    try {
      const baseActivity = Math.max(
        parseTime(row.created_at) ?? 0,
        parseTime(row.updated_at) ?? 0,
        parseTime(row.last_login_at) ?? 0,
      )
      if (baseActivity > cutoffMs) {
        result.skipped += 1
        continue
      }
      const activity = await lastActivityMs(row)
      if (activity > cutoffMs) {
        result.skipped += 1
        continue
      }
      await purgeAccountById(userId, typeof row.email === 'string' ? row.email : null)
      result.purged += 1
    } catch {
      result.failed += 1
      result.done = false
    }
  }

  if (candidates.length >= limit && result.purged + result.skipped + result.failed >= limit) {
    // There may be more candidates; the next maintenance pass will continue.
    result.done = false
  }
  return result
}
