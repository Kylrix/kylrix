-- Additive security parity tables for the GO_ARCH backend seam.
-- Production remains TanStack Start + Turso/libSQL + Cloudflare.

CREATE TABLE IF NOT EXISTS two_factor (
  id TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  backup_codes TEXT NOT NULL DEFAULT '[]',
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  failed_verification_count INTEGER NOT NULL DEFAULT 0,
  locked_until BIGINT
);
CREATE INDEX IF NOT EXISTS two_factor_user_idx ON two_factor (user_id);

CREATE TABLE IF NOT EXISTS passkey_challenges (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'login',
  user_id TEXT,
  session_id TEXT,
  challenge TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS passkey_challenges_expires_idx ON passkey_challenges (expires_at);
