-- Additive runtime columns/tables needed for the remaining GO_ARCH RPC parity.
-- Production remains TanStack Start + Turso/libSQL + Cloudflare.

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS workspace_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_email TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_user_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_type TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS on_behalf_of_user_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS resource_type TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'success';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS source TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS method TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS path TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS target_type TEXT;
CREATE INDEX IF NOT EXISTS audit_logs_user_created_idx ON audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx ON audit_logs (action);

CREATE TABLE IF NOT EXISTS oauth_client_resource (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS oauth_client_resource_client_resource_idx
  ON oauth_client_resource (client_id, resource_id);
CREATE INDEX IF NOT EXISTS oauth_client_resource_resource_idx ON oauth_client_resource (resource_id);

CREATE TABLE IF NOT EXISTS compat_verification_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT,
  scope TEXT NOT NULL,
  identifier TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'email_code',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS compat_verification_codes_lookup_idx
  ON compat_verification_codes (user_id, scope, identifier);

CREATE TABLE IF NOT EXISTS security_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  event_type TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'info',
  message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_audit_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_user_rate_state (
  user_id TEXT PRIMARY KEY,
  hour_key TEXT NOT NULL DEFAULT '',
  hour_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_ai_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  prompt TEXT,
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS actor_email TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS actor_user_id TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS actor_type TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS actor_id TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS on_behalf_of_user_id TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS resource_type TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS resource_id TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'success';
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS source TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS method TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS path TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS ip TEXT;
ALTER TABLE team_audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;
ALTER TABLE team_audit_logs ALTER COLUMN metadata DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_team_audit_workspace ON team_audit_logs (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_user ON team_audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_action ON team_audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_user_cursor ON team_audit_logs (user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_workspace_cursor ON team_audit_logs (workspace_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_actor_cursor ON team_audit_logs (actor_user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_on_behalf_cursor ON team_audit_logs (on_behalf_of_user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_module_action_idx ON team_audit_logs (action, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_source_cursor ON team_audit_logs (source, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_resource_cursor ON team_audit_logs (resource_type, resource_id, created_at DESC);

ALTER TABLE authorize_gate_verifications ADD COLUMN IF NOT EXISTS attempt_window_started_at TEXT;
ALTER TABLE authorize_gate_verifications ADD COLUMN IF NOT EXISTS locked_until TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS authorize_gate_verifications_user_session_uidx ON authorize_gate_verifications (user_id, session_id);
CREATE INDEX IF NOT EXISTS authorize_gate_verifications_user_expires_idx ON authorize_gate_verifications (user_id, expires_at);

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
