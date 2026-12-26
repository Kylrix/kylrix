-- Additional additive compatibility tables for the GO_ARCH backend seam.
-- Production remains TanStack Start + Turso/libSQL + Cloudflare.

CREATE TABLE IF NOT EXISTS pairing_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_code TEXT NOT NULL,
  user_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  granted_scopes JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS pairing_requests_user_code_idx ON pairing_requests (user_code);
CREATE INDEX IF NOT EXISTS pairing_requests_device_code_idx ON pairing_requests (device_code);

CREATE TABLE IF NOT EXISTS identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_account_id TEXT NOT NULL,
  email TEXT,
  name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS identities_provider_account_idx ON identities (provider, provider_account_id);

CREATE TABLE IF NOT EXISTS user_oauth_clients (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  client_secret TEXT NOT NULL,
  redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
