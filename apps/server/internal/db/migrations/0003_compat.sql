-- Additive compatibility columns/tables for the complete GO_ARCH seam.
-- Production remains TanStack Start + Turso/libSQL + Cloudflare.

ALTER TABLE users ADD COLUMN IF NOT EXISTS image TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_username TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_contributor BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS contributor_last_checked_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS contributor_pr_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip_address TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invite_access_scope TEXT NOT NULL DEFAULT 'read';
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invite_keychain_scope BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ;

ALTER TABLE goals ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'scheduled';
ALTER TABLE events ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE events ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN IF NOT EXISTS is_workspace BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE forms ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'draft';

ALTER TABLE workflows ADD COLUMN IF NOT EXISTS workflow_id TEXT;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS niche TEXT NOT NULL DEFAULT 'general';
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS flow_kind TEXT NOT NULL DEFAULT 'automation';
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS install_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
UPDATE workflows SET workflow_id = id WHERE workflow_id IS NULL;
UPDATE workflows SET owner_id = user_id WHERE owner_id IS NULL;
UPDATE workflows SET flow_kind = kind WHERE flow_kind = 'automation' AND kind <> 'automation';

ALTER TABLE flow_runs ADD COLUMN IF NOT EXISTS trigger TEXT;
ALTER TABLE flow_runs ADD COLUMN IF NOT EXISTS surface TEXT NOT NULL DEFAULT 'web';
ALTER TABLE flow_runs ADD COLUMN IF NOT EXISTS entity_kind TEXT;
ALTER TABLE flow_runs ADD COLUMN IF NOT EXISTS entity_id TEXT;
ALTER TABLE flow_runs ADD COLUMN IF NOT EXISTS workspace_id TEXT;
ALTER TABLE flow_runs ADD COLUMN IF NOT EXISTS duration_ms INTEGER;

ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS storage_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS type TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS url TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS custom_fields TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS card_number TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS cardholder_name TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS card_expiry TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS card_cvv TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS card_pin TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS encrypted_data TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS iv TEXT;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS is_workspace BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE vault_items ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
UPDATE vault_items SET title = COALESCE(NULLIF(title, ''), NULLIF(name, ''), '') WHERE title IS NULL OR title = '';
UPDATE vault_items SET type = COALESCE(NULLIF(type, ''), NULLIF(kind, ''), 'login') WHERE type IS NULL OR type = '';
UPDATE vault_items SET encrypted_data = COALESCE(NULLIF(encrypted_data, ''), ciphertext) WHERE encrypted_data IS NULL OR encrypted_data = '';
UPDATE vault_items SET iv = COALESCE(NULLIF(iv, ''), nonce) WHERE iv IS NULL OR iv = '';

ALTER TABLE totp_secrets ADD COLUMN IF NOT EXISTS account TEXT;
ALTER TABLE totp_secrets ADD COLUMN IF NOT EXISTS encrypted_secret TEXT;
ALTER TABLE totp_secrets ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
UPDATE totp_secrets SET account = COALESCE(NULLIF(account, ''), NULLIF(account_name, ''), issuer, '') WHERE account IS NULL OR account = '';
UPDATE totp_secrets SET encrypted_secret = COALESCE(NULLIF(encrypted_secret, ''), secret_ciphertext) WHERE encrypted_secret IS NULL OR encrypted_secret = '';

ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS is_trashed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS user_settings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  preferences TEXT,
  security_flags TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  theme TEXT,
  currency TEXT,
  language TEXT,
  auto_lock INTEGER NOT NULL DEFAULT 0,
  clipboard_timeout INTEGER NOT NULL DEFAULT 30,
  metadata TEXT,
  locale TEXT,
  notifications TEXT,
  security_preferences TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  originator_id TEXT NOT NULL,
  targets TEXT NOT NULL,
  target_pointer TEXT,
  type TEXT DEFAULT 'direct',
  metadata TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS notifications_created_idx ON notifications (created_at);

CREATE TABLE IF NOT EXISTS workspace_scoped_invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label TEXT,
  access_scope TEXT NOT NULL DEFAULT 'read',
  keychain_scope BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS workspace_scoped_invites_code_idx ON workspace_scoped_invites (code);
CREATE INDEX IF NOT EXISTS workspace_scoped_invites_workspace_idx ON workspace_scoped_invites (workspace_id);

CREATE TABLE IF NOT EXISTS workspace_invite_uses (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  invite_id TEXT,
  invite_code TEXT NOT NULL,
  user_id TEXT,
  visitor_key TEXT NOT NULL,
  first_viewed_at TEXT NOT NULL,
  last_viewed_at TEXT NOT NULL,
  joined_at TEXT,
  view_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (invite_code, visitor_key)
);
CREATE INDEX IF NOT EXISTS workspace_invite_uses_workspace_idx ON workspace_invite_uses (workspace_id);
CREATE INDEX IF NOT EXISTS workspace_invite_uses_code_idx ON workspace_invite_uses (invite_code);

CREATE TABLE IF NOT EXISTS user_identity_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  key_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'X25519',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE (user_id, key_id)
);
CREATE INDEX IF NOT EXISTS user_identity_keys_user_status_idx ON user_identity_keys (user_id, status);

CREATE TABLE IF NOT EXISTS workspace_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  epoch INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  rotated_at TEXT,
  UNIQUE (workspace_id, epoch)
);
CREATE INDEX IF NOT EXISTS workspace_keys_workspace_status_idx ON workspace_keys (workspace_id, status);

CREATE TABLE IF NOT EXISTS workspace_key_envelopes (
  id TEXT PRIMARY KEY,
  workspace_key_id TEXT NOT NULL REFERENCES workspace_keys(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  recipient_user_id TEXT NOT NULL,
  recipient_key_id TEXT NOT NULL,
  wrapped_wdek TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE (workspace_key_id, recipient_user_id, recipient_key_id)
);
CREATE INDEX IF NOT EXISTS workspace_key_envelopes_workspace_user_idx ON workspace_key_envelopes (workspace_id, recipient_user_id);

CREATE TABLE IF NOT EXISTS flow_installs (
  id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL,
  installer_id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  grants TEXT,
  status TEXT DEFAULT 'installed',
  pinned_version INTEGER DEFAULT 1,
  auto_update BOOLEAN DEFAULT TRUE,
  installed_hash TEXT,
  created_at TEXT,
  updated_at TEXT,
  user_id TEXT,
  installed_at TEXT,
  config TEXT
);
CREATE INDEX IF NOT EXISTS flow_installs_installer_idx ON flow_installs (installer_id, status);

CREATE TABLE IF NOT EXISTS flow_bindings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  flow_id TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'user',
  scope_key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  surfaces TEXT,
  config TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS flow_bindings_user_idx ON flow_bindings (user_id, enabled);
CREATE INDEX IF NOT EXISTS flow_bindings_scope_idx ON flow_bindings (user_id, scope_type, scope_key);

CREATE TABLE IF NOT EXISTS totp_temp_shares (
  id TEXT PRIMARY KEY,
  totp_id TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  consumed_at BIGINT
);
