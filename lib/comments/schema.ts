import { client } from '@/lib/db';

/**
 * Object tables that carry a `comments_enabled` flag. Fresh installs get the
 * column from `turso-schema.sql`; existing databases receive it through the
 * additive ALTERs below. The column intentionally stays out of
 * `lib/db/schema.ts`: declaring it there would make every Drizzle select emit
 * it before the live table has it, which breaks the whole table's queries.
 */
const COMMENTABLE_TABLES = [
  'ideas',
  'goals',
  'events',
  'forms',
  'workflows',
  'agentic_sessions',
  'vault_items',
  'totp_secrets',
  'workspaces',
] as const;

let ensurePromise: Promise<void> | null = null;

async function addColumn(sql: string): Promise<void> {
  await client.execute(sql).catch(() => {});
}

export function ensureCommentsSchema(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      for (const table of COMMENTABLE_TABLES) {
        await addColumn(`ALTER TABLE ${table} ADD COLUMN comments_enabled INTEGER DEFAULT 1`);
      }
      // Legacy comment rows predate resource_id/resource_type/parent_comment_id.
      await addColumn('ALTER TABLE comments ADD COLUMN resource_id TEXT');
      await addColumn('ALTER TABLE comments ADD COLUMN resource_type TEXT');
      await addColumn('ALTER TABLE comments ADD COLUMN parent_comment_id TEXT');
      await addColumn('ALTER TABLE comments ADD COLUMN is_public INTEGER DEFAULT 1');
      await addColumn('ALTER TABLE comments ADD COLUMN is_guest INTEGER DEFAULT 0');
      await addColumn('ALTER TABLE comments ADD COLUMN is_trash INTEGER DEFAULT 0');
      await addColumn('ALTER TABLE comments ADD COLUMN is_voice INTEGER DEFAULT 0');
      await addColumn('ALTER TABLE comments ADD COLUMN is_encrypted INTEGER DEFAULT 0');
      await addColumn('ALTER TABLE comments ADD COLUMN note_id TEXT');
      await addColumn('ALTER TABLE comments ADD COLUMN target_id TEXT');
      await addColumn('ALTER TABLE comments ADD COLUMN target_type TEXT');
      await addColumn(
        'CREATE INDEX IF NOT EXISTS idx_comments_resource ON comments (resource_id, resource_type, created_at)',
      );
      // Reactions predate the canonical resource_id/resource_type/emoji triple.
      await addColumn('ALTER TABLE reactions ADD COLUMN emoji TEXT');
      await addColumn('ALTER TABLE reactions ADD COLUMN resource_id TEXT');
      await addColumn('ALTER TABLE reactions ADD COLUMN resource_type TEXT');
      await addColumn('ALTER TABLE reactions ADD COLUMN target_id TEXT');
      await addColumn('ALTER TABLE reactions ADD COLUMN target_type TEXT');
      await addColumn('ALTER TABLE reactions ADD COLUMN reaction TEXT');
      await addColumn('ALTER TABLE reactions ADD COLUMN metadata TEXT');
      await addColumn(
        'CREATE INDEX IF NOT EXISTS idx_reactions_resource ON reactions (resource_id, resource_type, user_id)',
      );
    })().catch(() => {});
  }
  return ensurePromise;
}
