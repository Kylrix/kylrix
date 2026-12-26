-- Additional additive compatibility tables/columns for the GO_ARCH backend seam.
-- Production remains TanStack Start + Turso/libSQL + Cloudflare.

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS creator_id TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'direct';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_message_id TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_message_text TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_message_sender_id TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS participant_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_workspace BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS inbox_type TEXT NOT NULL DEFAULT 'direct';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS dm_key TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS interaction_count INTEGER NOT NULL DEFAULT 0;
UPDATE conversations SET creator_id = user_id WHERE creator_id IS NULL;
UPDATE conversations SET type = kind WHERE type = 'direct' AND kind <> 'direct';

ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS joined_at BIGINT;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS member_kind TEXT NOT NULL DEFAULT 'user';
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS agent_id TEXT;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS last_read_at TEXT;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS is_muted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'text';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS content TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender_kind TEXT NOT NULL DEFAULT 'user';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_encrypted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS thread_count INTEGER NOT NULL DEFAULT 0;
UPDATE messages SET content = COALESCE(NULLIF(content, ''), body) WHERE content IS NULL OR content = '';

ALTER TABLE inbox_channels ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE inbox_channels ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'custom';
ALTER TABLE inbox_channels ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0;
UPDATE inbox_channels SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')) WHERE slug IS NULL OR slug = '';

ALTER TABLE personal_access_tokens ADD COLUMN IF NOT EXISTS "grant" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE personal_access_tokens ADD COLUMN IF NOT EXISTS first_party_client BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE personal_access_tokens ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE workflows ADD COLUMN IF NOT EXISTS is_trash BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE workflows SET is_trash = is_trashed WHERE is_trash = FALSE AND is_trashed = TRUE;

CREATE TABLE IF NOT EXISTS collaborators (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  user_id TEXT NOT NULL,
  permission TEXT NOT NULL DEFAULT 'read',
  inviter_id TEXT,
  status TEXT DEFAULT 'pending',
  invited_at TIMESTAMPTZ,
  accepted BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,
  role TEXT,
  metadata TEXT
);
CREATE INDEX IF NOT EXISTS collaborators_resource_idx ON collaborators (resource_type, resource_id);
CREATE INDEX IF NOT EXISTS collaborators_user_idx ON collaborators (user_id);

CREATE TABLE IF NOT EXISTS agentic_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chat_history TEXT,
  session_title TEXT,
  harness TEXT,
  status TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  is_workspace BOOLEAN NOT NULL DEFAULT FALSE,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
  project_id TEXT,
  target_type TEXT,
  target_id TEXT,
  agent_id TEXT,
  metadata TEXT,
  is_trash BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS agentic_sessions_user_updated_idx ON agentic_sessions (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS agentic_session_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES agentic_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  source TEXT,
  author TEXT,
  metadata TEXT,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS agentic_msgs_session_idx ON agentic_session_messages (session_id, created_at);

CREATE TABLE IF NOT EXISTS agentic_session_checkpoints (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES agentic_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id TEXT,
  seq INTEGER NOT NULL DEFAULT 0,
  kind TEXT DEFAULT 'progress',
  title TEXT,
  summary TEXT NOT NULL DEFAULT '',
  state TEXT,
  refs TEXT,
  repo TEXT,
  branch TEXT,
  commit_ref TEXT,
  harness TEXT,
  author TEXT,
  dedupe_key TEXT,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS agentic_checkpoints_session_idx ON agentic_session_checkpoints (session_id, seq);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id TEXT,
  public_key TEXT NOT NULL DEFAULT '',
  config TEXT NOT NULL DEFAULT '{}',
  status TEXT DEFAULT 'idle',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  username TEXT,
  display_name TEXT,
  email TEXT,
  bio TEXT,
  avatar_url TEXT,
  agent_type TEXT,
  is_standalone BOOLEAN NOT NULL DEFAULT FALSE,
  owner_linked BOOLEAN NOT NULL DEFAULT TRUE,
  detached_at TEXT,
  last_seen_at TEXT,
  created_at TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS agent_memories (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  key TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_contexts (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  key TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_permissions (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  principal_id TEXT NOT NULL,
  principal_kind TEXT NOT NULL DEFAULT 'user',
  permission TEXT NOT NULL DEFAULT 'read',
  granted_by TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS agent_ownership_events (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  action TEXT NOT NULL DEFAULT 'detach',
  requested_by TEXT NOT NULL,
  requester_kind TEXT NOT NULL DEFAULT 'user',
  owner_consent_at TEXT,
  agent_consent_at TEXT,
  owner_consent_by TEXT,
  target_owner_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS agent_keychains (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  key_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  sealed_mek TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'X25519',
  mode TEXT NOT NULL DEFAULT 'managed',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  rotated_at TEXT
);
CREATE TABLE IF NOT EXISTS passkey (
  id TEXT PRIMARY KEY,
  name TEXT,
  public_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL DEFAULT '',
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  transports TEXT,
  created_at TEXT,
  aaguid TEXT
);
CREATE TABLE IF NOT EXISTS account_lockdowns (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  locked_at TEXT NOT NULL,
  locked_by_session_id TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  attempt_window_started_at TEXT,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS authorize_gate_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  verified_at TEXT,
  expires_at TEXT,
  method TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS token_security_states (
  token_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  reason TEXT,
  restricted_scopes TEXT,
  restricted_at TEXT,
  revoked_at TEXT,
  revoked_reason TEXT,
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS token_security_events (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  token_id TEXT,
  token_name TEXT,
  token_prefix TEXT,
  event_type TEXT NOT NULL,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public_suspensions (
  resource_kind TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  suspended_at TEXT,
  report_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (resource_kind, resource_id)
);
CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  payload TEXT,
  scheduled_for TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled',
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'keychain_user_id_type_key') THEN
    ALTER TABLE keychain DROP CONSTRAINT keychain_user_id_type_key;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS keychain_user_type_account_idx ON keychain (user_id, type, account);

ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS public_suspended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS public_suspended_at TIMESTAMPTZ;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS public_suspension_report_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS public_suspension_reason TEXT;

CREATE TABLE IF NOT EXISTS convenience_settings (
  user_id TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seal_roots (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  sealed_root TEXT NOT NULL,
  env_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  origin TEXT NOT NULL DEFAULT 'generated',
  created_at TEXT NOT NULL,
  rotated_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_seal_roots_version ON seal_roots(version);
CREATE INDEX IF NOT EXISTS idx_seal_roots_status ON seal_roots(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_seal_roots_active ON seal_roots(status) WHERE status = 'active';
CREATE TABLE IF NOT EXISTS user_seal_keys (
  user_id TEXT PRIMARY KEY,
  encrypted_seal_key TEXT NOT NULL,
  root_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS managed_key_seals (
  user_id TEXT PRIMARY KEY,
  keychain_id TEXT NOT NULL,
  encrypted_password TEXT NOT NULL,
  encrypted_mek TEXT,
  root_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  rotated_at TEXT,
  last_used_at TEXT
);
CREATE TABLE IF NOT EXISTS user_convenience_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT,
  public_key TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
