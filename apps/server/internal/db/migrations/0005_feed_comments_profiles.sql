-- Additive compatibility tables for GO_ARCH backend. Production TanStack + Turso + Cloudflare remains untouched.

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  target_id TEXT,
  target_type TEXT,
  note_id TEXT,
  resource_id TEXT,
  resource_type TEXT,
  user_id TEXT,
  content TEXT,
  metadata TEXT,
  parent_comment_id TEXT,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  is_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
  is_trash BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS comments_resource_idx ON comments (resource_id, resource_type);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  display_name TEXT,
  bio TEXT,
  avatar TEXT,
  avatar_url TEXT,
  banner_url TEXT,
  website TEXT,
  social_links TEXT,
  public_key TEXT,
  status TEXT DEFAULT 'active',
  preferences TEXT,
  metadata TEXT,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  is_avatar BOOLEAN NOT NULL DEFAULT FALSE,
  is_contact BOOLEAN NOT NULL DEFAULT FALSE,
  is_online_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS profiles_username_idx ON profiles (username);

ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS tool_id TEXT;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS params TEXT NOT NULL DEFAULT '{}';
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS next_run_at BIGINT;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS interval_seconds BIGINT;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 5;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS lease_until BIGINT;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS last_error TEXT;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS result TEXT;
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS completed_at BIGINT;
UPDATE scheduled_jobs SET tool_id = COALESCE(tool_id, kind), next_run_at = COALESCE(next_run_at, (EXTRACT(EPOCH FROM scheduled_for) * 1000)::BIGINT, (EXTRACT(EPOCH FROM created_at) * 1000)::BIGINT) WHERE tool_id IS NULL OR next_run_at IS NULL;
UPDATE scheduled_jobs SET params = COALESCE(params, payload, '{}') WHERE params IS NULL OR params = '{}';

ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS risk_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS risk_level TEXT NOT NULL DEFAULT 'low';
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS first_seen_at TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS last_seen_at TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS last_ip TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS last_user_agent TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS last_path TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS request_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS window_started_at TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS window_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS recent_ips TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS indicators TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS leak_detected_at TEXT;
ALTER TABLE token_security_states ADD COLUMN IF NOT EXISTS scopes_before_restriction TEXT;

ALTER TABLE token_security_events ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'info';
ALTER TABLE token_security_events ADD COLUMN IF NOT EXISTS message TEXT;
ALTER TABLE token_security_events ADD COLUMN IF NOT EXISTS path TEXT;
ALTER TABLE token_security_events ADD COLUMN IF NOT EXISTS ip TEXT;
ALTER TABLE token_security_events ADD COLUMN IF NOT EXISTS user_agent TEXT;

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  title TEXT,
  note TEXT,
  target_user_id TEXT,
  status TEXT DEFAULT 'active',
  discount_percent INTEGER DEFAULT 0,
  discount_percentage INTEGER DEFAULT 0,
  redemption_limit INTEGER DEFAULT 1,
  redemption_count INTEGER DEFAULT 0,
  seats INTEGER DEFAULT 1,
  expires_at TEXT,
  metadata TEXT,
  created_at TEXT,
  updated_at TEXT,
  code TEXT,
  max_uses INTEGER DEFAULT 100,
  used_count INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS sponsorships (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  sponsor_name TEXT,
  sponsor_url TEXT,
  sponsor_email TEXT,
  sponsor_message TEXT,
  amount TEXT NOT NULL DEFAULT '0',
  currency TEXT DEFAULT 'USD',
  provider TEXT DEFAULT 'crypto',
  tier TEXT NOT NULL DEFAULT 'supporter',
  status TEXT DEFAULT 'completed',
  tx_hash TEXT,
  is_public BOOLEAN DEFAULT TRUE,
  is_anonymous BOOLEAN DEFAULT FALSE,
  badge_award BOOLEAN DEFAULT FALSE,
  metadata TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS user_badges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  badge_type TEXT,
  tier TEXT,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  is_public BOOLEAN DEFAULT TRUE,
  awarded_at TEXT,
  sponsorship_id TEXT,
  metadata TEXT,
  badge_name TEXT
);

CREATE TABLE IF NOT EXISTS admin_email_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  preview_text TEXT NOT NULL DEFAULT '',
  from_name TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  reply_to_email TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'announcement',
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  loops_campaign_id TEXT,
  loops_email_message_id TEXT,
  loops_campaign_url TEXT,
  loops_revision_id TEXT,
  loops_synced_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_email_templates_updated ON admin_email_templates (updated_at);
CREATE INDEX IF NOT EXISTS idx_admin_email_templates_campaign ON admin_email_templates (loops_campaign_id);

CREATE TABLE IF NOT EXISTS admin_email_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telegram_connections (
  id TEXT PRIMARY KEY,
  pair_code TEXT,
  tg_chat_id TEXT,
  tg_username TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS discord_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  discord_name TEXT,
  active_workspace_id TEXT,
  active_workspace_name TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS oauth_client (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL UNIQUE,
  client_secret TEXT,
  client_discovery_id TEXT,
  disabled BOOLEAN DEFAULT FALSE,
  skip_consent BOOLEAN,
  enable_end_session BOOLEAN,
  subject_type TEXT,
  scopes JSONB,
  client_credentials_scopes JSONB,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT,
  updated_at BIGINT,
  name TEXT,
  uri TEXT,
  icon TEXT,
  contacts JSONB,
  tos TEXT,
  policy TEXT,
  software_id TEXT,
  software_version TEXT,
  software_statement TEXT,
  redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
  post_logout_redirect_uris JSONB,
  backchannel_logout_uri TEXT,
  backchannel_logout_session_required BOOLEAN,
  token_endpoint_auth_method TEXT,
  application_type TEXT,
  jwks TEXT,
  jwks_uri TEXT,
  grant_types JSONB,
  response_types JSONB,
  require_pkce BOOLEAN,
  dpop_bound_access_tokens BOOLEAN DEFAULT FALSE,
  reference_id TEXT,
  metadata JSONB
);
CREATE INDEX IF NOT EXISTS oauth_client_user_idx ON oauth_client (user_id);

CREATE TABLE IF NOT EXISTS oauth_access_token (
  id TEXT PRIMARY KEY,
  token TEXT UNIQUE,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  session_id TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources JSONB,
  requested_user_info_claims JSONB,
  refresh_id TEXT,
  expires_at BIGINT,
  created_at BIGINT,
  revoked BIGINT,
  confirmation JSONB,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS oauth_access_token_user_idx ON oauth_access_token (user_id);
CREATE INDEX IF NOT EXISTS oauth_access_token_client_idx ON oauth_access_token (client_id);

CREATE TABLE IF NOT EXISTS oauth_refresh_token (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  session_id TEXT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources JSONB,
  requested_user_info_claims JSONB,
  expires_at BIGINT,
  created_at BIGINT,
  revoked BIGINT,
  rotated_at BIGINT,
  rotation_replay_response TEXT,
  rotation_replay_expires_at BIGINT,
  auth_time BIGINT,
  confirmation JSONB,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS oauth_refresh_token_user_idx ON oauth_refresh_token (user_id);
CREATE INDEX IF NOT EXISTS oauth_refresh_token_client_idx ON oauth_refresh_token (client_id);

CREATE TABLE IF NOT EXISTS oauth_consent (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  reference_id TEXT,
  resources JSONB,
  requested_user_info_claims JSONB,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at BIGINT,
  updated_at BIGINT
);
CREATE INDEX IF NOT EXISTS oauth_consent_user_idx ON oauth_consent (user_id);
CREATE INDEX IF NOT EXISTS oauth_consent_client_idx ON oauth_consent (client_id);

CREATE TABLE IF NOT EXISTS token_grants (
  id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  resources TEXT,
  permission TEXT NOT NULL DEFAULT 'viewer',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS token_grants_token_idx ON token_grants (token_id);
CREATE INDEX IF NOT EXISTS token_grants_owner_idx ON token_grants (owner_id);
CREATE INDEX IF NOT EXISTS token_grants_resource_idx ON token_grants (resource_type, resource_id);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active',
  provider TEXT,
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  current_period_start TEXT,
  current_period_end TEXT,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  provider TEXT,
  provider_payment_id TEXT,
  amount TEXT,
  currency TEXT,
  status TEXT DEFAULT 'pending',
  plan TEXT,
  metadata TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS billing_webhook_logs (
  id TEXT PRIMARY KEY,
  payment_id TEXT,
  provider TEXT DEFAULT 'blockbee',
  payload TEXT NOT NULL,
  headers TEXT,
  status TEXT DEFAULT 'processed',
  error_message TEXT,
  metadata TEXT,
  created_at TEXT
);

