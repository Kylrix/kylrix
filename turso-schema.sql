-- Turso Database Schema Dump
-- Generated on: 2026-10-22T10:39:40.075Z

-- ==========================================
-- TABLES (73)
-- ==========================================

CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);

CREATE TABLE account_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  attention_balance TEXT DEFAULT '0',
  success_tax_rate TEXT DEFAULT '0',
  reputation_score TEXT DEFAULT '0',
  last_peak_velocity TEXT DEFAULT '0',
  thermal_cache_score TEXT DEFAULT '0',
  updated_at TEXT
);

CREATE TABLE agentic_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  context TEXT,
  seen INTEGER DEFAULT 0,
  chat_history TEXT,
  is_memory INTEGER DEFAULT 0,
  is_public INTEGER DEFAULT 0,
  is_guest INTEGER DEFAULT 0,
  is_pinned INTEGER DEFAULT 0,
  harness TEXT,
  target_type TEXT,
  target_id TEXT,
  is_workspace INTEGER DEFAULT 0,
  project_id TEXT,
  created_at TEXT,
  updated_at TEXT
, agent_id TEXT, agentic_meta TEXT, session_title TEXT, status TEXT, workspace_id TEXT, metadata TEXT, comments_enabled INTEGER DEFAULT 1, is_trash INTEGER DEFAULT 0, deleted_at TEXT);

CREATE TABLE agentic_session_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT,
  author TEXT,
  metadata TEXT,
  blocks TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE agentic_session_checkpoints (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  seq INTEGER NOT NULL,
  kind TEXT DEFAULT 'progress',
  title TEXT,
  summary TEXT NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_seq ON agentic_session_checkpoints (session_id, seq);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_dedupe ON agentic_session_checkpoints (session_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_session ON agentic_session_checkpoints (session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agentic_session_checkpoints_repo ON agentic_session_checkpoints (user_id, repo, created_at);

CREATE TABLE agentic_telemetry (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  zone TEXT,
  pointers TEXT,
  metadata TEXT,
  timestamp TEXT NOT NULL
, session_id TEXT, niche TEXT, app TEXT, intent TEXT, thread_id TEXT, tokens_used INTEGER DEFAULT 0, duration_ms INTEGER DEFAULT 0, created_at TEXT);

CREATE TABLE agents (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    parent_id TEXT,
    public_key TEXT NOT NULL,
    config TEXT NOT NULL,
    status TEXT DEFAULT 'idle',
    is_public INTEGER DEFAULT 0,
    is_guest INTEGER DEFAULT 0,
    username TEXT,
    display_name TEXT,
    email TEXT,
    bio TEXT,
    avatar_url TEXT,
    agent_type TEXT,
    is_standalone INTEGER NOT NULL DEFAULT 0,
    owner_linked INTEGER NOT NULL DEFAULT 1,
    detached_at TEXT,
    last_seen_at TEXT,
    created_at TEXT,
    updated_at TEXT
  );

CREATE TABLE api_user_rate_state (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    minute_key TEXT NOT NULL,
    minute_count INTEGER DEFAULT 0,
    hour_key TEXT NOT NULL,
    hour_count INTEGER DEFAULT 0,
    updated_at TEXT
  );

CREATE TABLE apikey (
    id TEXT PRIMARY KEY,
    name TEXT,
    start TEXT,
    prefix TEXT,
    key TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    refill_interval INTEGER,
    refill_amount INTEGER,
    last_refill_at INTEGER,
    enabled INTEGER DEFAULT 1,
    rate_limit_enabled INTEGER DEFAULT 0,
    rate_limit_time_window INTEGER,
    rate_limit_max INTEGER,
    request_count INTEGER DEFAULT 0,
    remaining INTEGER,
    last_request INTEGER,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    permissions TEXT,
    metadata TEXT,
    category TEXT NOT NULL DEFAULT 'user_pat',
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    is_workspace INTEGER DEFAULT 0,
    display_in_sessions INTEGER DEFAULT 0,
    client_name TEXT,
    last_used_at INTEGER
  );

CREATE TABLE billing_transactions (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  amount_usd TEXT NOT NULL,
  status TEXT DEFAULT 'completed',
  provider TEXT DEFAULT 'crypto',
  coupon_id TEXT,
  metadata TEXT,
  created_at TEXT,
  updated_at TEXT
, amount REAL, currency TEXT);

CREATE TABLE billing_webhook_logs (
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

CREATE TABLE collaborators (
    id TEXT PRIMARY KEY,
    resource_id TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    user_id TEXT NOT NULL,
    permission TEXT NOT NULL DEFAULT 'read',
    inviter_id TEXT,
    status TEXT DEFAULT 'pending',
    invited_at TEXT,
    accepted INTEGER DEFAULT 0,
    expires_at TEXT,
    role TEXT,
    metadata TEXT
  );

CREATE TABLE comments (
      id TEXT PRIMARY KEY,
      target_id TEXT,
      target_type TEXT,
      user_id TEXT,
      content TEXT,
      metadata TEXT,
      is_public INTEGER DEFAULT 0,
      is_guest INTEGER DEFAULT 0,
      is_trash INTEGER DEFAULT 0,
      created_at TEXT,
      updated_at TEXT
    , parent_comment_id TEXT, is_voice INTEGER DEFAULT 0, is_encrypted INTEGER DEFAULT 0, note_id TEXT, resource_id TEXT, resource_type TEXT);

CREATE TABLE compute_balances (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    tier TEXT NOT NULL DEFAULT 'free',
    last_reset_at TEXT,
    balance INTEGER DEFAULT 0,
    updated_at TEXT
  );

CREATE TABLE compute_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tokens_consumed INTEGER NOT NULL DEFAULT 0,
  timestamp TEXT NOT NULL
, tokens INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);

CREATE TABLE conversation_members (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT DEFAULT 'member',
  joined_at INTEGER,
  member_kind TEXT NOT NULL DEFAULT 'user',
  agent_id TEXT,
  last_read_at TEXT,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_muted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'direct',
  name TEXT,
  last_message_id TEXT,
  last_message_at TEXT,
  last_message_text TEXT,
  last_message_sender_id TEXT,
  unread_count TEXT DEFAULT '0',
  participants TEXT,
  admins TEXT,
  description TEXT,
  avatar_url TEXT,
  avatar_file_id TEXT,
  avatar TEXT,
  participant_count INTEGER DEFAULT 1,
  max_participants INTEGER DEFAULT 100,
  is_encrypted INTEGER DEFAULT 0,
  encryption_version TEXT,
  encryption_key TEXT,
  is_pinned TEXT DEFAULT '',
  is_muted TEXT DEFAULT '',
  is_archived TEXT DEFAULT '',
  settings TEXT,
  is_public INTEGER DEFAULT 0,
  invite_link TEXT,
  invite_link_expiry TEXT,
  category TEXT,
  tags TEXT DEFAULT '',
  context_type TEXT,
  context_id TEXT,
  invite_meta TEXT,
  is_workspace INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
, title TEXT, is_deleted INTEGER DEFAULT 0, project_id TEXT, workspace_id TEXT, metadata TEXT,
  inbox_type TEXT NOT NULL DEFAULT 'direct', dm_key TEXT, interaction_count INTEGER NOT NULL DEFAULT 0);

CREATE TABLE coupons (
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
  updated_at TEXT
, code TEXT, max_uses INTEGER DEFAULT 100, used_count INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1);

CREATE TABLE epochs (
    id TEXT PRIMARY KEY,
    resource_id TEXT NOT NULL,
    epoch_number INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT
  );

CREATE TABLE event_guests (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  user_id TEXT,
  email TEXT,
  status TEXT DEFAULT 'pending',
  role TEXT DEFAULT 'attendee',
  is_public INTEGER DEFAULT 0,
  is_guest INTEGER DEFAULT 0
, created_at INTEGER);

CREATE TABLE events (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    location TEXT,
    is_all_day INTEGER DEFAULT 0,
    is_public INTEGER DEFAULT 0,
    is_workspace INTEGER DEFAULT 0,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , status TEXT, meeting_url TEXT, visibility TEXT, cover_image_id TEXT, recurrence_rule TEXT, calendar_id TEXT, is_deleted INTEGER DEFAULT 0, is_trash INTEGER DEFAULT 0, attendee_count INTEGER DEFAULT 0, is_pinned TEXT, source TEXT, dek TEXT, comments_enabled INTEGER DEFAULT 1, deleted_at TEXT, is_guest INTEGER DEFAULT 0);

CREATE TABLE external_contexts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  client TEXT NOT NULL,
  directory TEXT,
  workspace_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  summary TEXT,
  payload TEXT,
  status TEXT DEFAULT 'connected',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE flow_installs (
  id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL,
  installer_id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  grants TEXT,
  status TEXT DEFAULT 'installed',
  pinned_version INTEGER DEFAULT 1,
  auto_update INTEGER DEFAULT 1,
  installed_hash TEXT,
  created_at TEXT,
  updated_at TEXT
, user_id TEXT, installed_at TEXT, config TEXT);

CREATE TABLE flow_reviews (
  id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  session_id TEXT,
  verdict TEXT DEFAULT 'pass',
  tool_tier_max TEXT,
  findings TEXT,
  pii_summary TEXT,
  created_at TEXT,
  updated_at TEXT
, user_id TEXT, rating REAL, review TEXT);

CREATE TABLE follows (
    id TEXT PRIMARY KEY,
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    status TEXT DEFAULT 'accepted',
    is_close_friend INTEGER DEFAULT 0,
    notifications_enabled INTEGER DEFAULT 1,
    created_at TEXT NOT NULL
  );

CREATE TABLE form_responses (
    id TEXT PRIMARY KEY,
    form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
    respondent_id TEXT REFERENCES user(id) ON DELETE SET NULL,
    data_json TEXT NOT NULL,
    device_key TEXT,
    client_key TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL
  );

CREATE TABLE form_submissions (
  id TEXT PRIMARY KEY,
  form_id TEXT NOT NULL,
  submitter_id TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT DEFAULT 'submitted',
  metadata TEXT,
  is_public INTEGER DEFAULT 0,
  is_guest INTEGER DEFAULT 0,
  source TEXT,
  is_trash INTEGER DEFAULT 0,
  created_at TEXT
, respondent_id TEXT, was_draft INTEGER DEFAULT 0, responses TEXT);

CREATE TABLE forms (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    schema_json TEXT NOT NULL,
    is_public INTEGER DEFAULT 1,
    is_closed INTEGER DEFAULT 0,
    is_workspace INTEGER DEFAULT 0,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , creator_id TEXT, visibility TEXT, is_pinned INTEGER DEFAULT 0, is_trash INTEGER DEFAULT 0, source TEXT, dek TEXT, is_multiple INTEGER DEFAULT 0, fields TEXT, is_published INTEGER DEFAULT 1, is_guest INTEGER DEFAULT 0, metadata TEXT, status TEXT, settings TEXT, comments_enabled INTEGER DEFAULT 1, deleted_at TEXT, is_poll INTEGER NOT NULL DEFAULT 0, poll_public_votes INTEGER NOT NULL DEFAULT 0, poll_public_identity INTEGER NOT NULL DEFAULT 0, allow_response_edit INTEGER DEFAULT 1, allow_multiple_submissions INTEGER DEFAULT 0, closes_at TEXT);

CREATE TABLE goals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo',
    priority TEXT DEFAULT 'medium',
    due_date TEXT,
    completed_at TEXT,
    is_workspace INTEGER DEFAULT 0,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    tags TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , project_id TEXT, metadata TEXT, is_trashed INTEGER DEFAULT 0, comments_enabled INTEGER DEFAULT 1, deleted_at TEXT, is_encrypted INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0);

CREATE TABLE ideas (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    summary TEXT,
    is_locked INTEGER DEFAULT 0,
    is_published INTEGER DEFAULT 0,
    is_pinned INTEGER DEFAULT 0,
    is_trashed INTEGER DEFAULT 0,
    is_workspace INTEGER DEFAULT 0,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    category TEXT,
    tags TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , project_id TEXT, metadata TEXT, format TEXT, is_public INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0, is_encrypted INTEGER DEFAULT 0, is_agentic INTEGER DEFAULT 0, dek TEXT, article TEXT, crdt TEXT, attachments TEXT, parent_note_id TEXT, status TEXT, comments_enabled INTEGER DEFAULT 1, deleted_at TEXT);

CREATE TABLE join_requests (
    id TEXT PRIMARY KEY,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    requester_id TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at TEXT,
    resolved_at TEXT,
    resolved_by TEXT
  );

CREATE TABLE jwks (
    id TEXT PRIMARY KEY,
    public_key TEXT NOT NULL,
    private_key TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    alg TEXT,
    crv TEXT
  );

CREATE TABLE key_mapping (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      key_id TEXT,
      public_key TEXT,
      metadata TEXT,
      created_at TEXT
    , resource_id TEXT, resource_type TEXT, grantee TEXT, wrapped_key TEXT, is_public INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0, is_shared INTEGER DEFAULT 0, encrypted_key TEXT, key_hash TEXT);

CREATE TABLE IF NOT EXISTS identities (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    identity_type TEXT NOT NULL DEFAULT 'e2e_connect',
    label TEXT,
    public_key TEXT,
    passkey_blob TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_identities_user_type ON identities(user_id, identity_type);

CREATE TABLE keychain (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    account TEXT NOT NULL,
    type TEXT NOT NULL,
    encrypted_payload TEXT NOT NULL,
    nonce TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'text',
  content TEXT DEFAULT '',
  attachments TEXT,
  reply_to TEXT,
  read_by TEXT,
  is_pinned INTEGER DEFAULT 0,
  is_voice INTEGER DEFAULT 0,
  metadata TEXT,
  is_bookmark INTEGER DEFAULT 0,
  channel_id TEXT,
  sender_kind TEXT NOT NULL DEFAULT 'user',
  is_encrypted INTEGER NOT NULL DEFAULT 0,
  thread_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE inbox_channels (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  kind TEXT DEFAULT 'custom',
  created_by TEXT,
  position INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE notifications (
    id TEXT PRIMARY KEY,
    originator_id TEXT NOT NULL,
    targets TEXT NOT NULL,
    target_pointer TEXT,
    type TEXT DEFAULT 'direct',
    metadata TEXT,
    is_read INTEGER DEFAULT 0,
    created_at TEXT
  );

-- Cross-device user state: active workspace/section, open object, drafts,
-- search history, active agent session and any other UI preference. Values are
-- JSON strings; readers treat a missing row as "unset".
CREATE TABLE user_sync_state (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE INDEX idx_user_sync_updated ON user_sync_state (user_id, updated_at);

CREATE TABLE oauth_access_token (
    id TEXT PRIMARY KEY,
    token TEXT UNIQUE,
    client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
    session_id TEXT REFERENCES session(id) ON DELETE SET NULL,
    user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
    reference_id TEXT,
    authorization_code_id TEXT,
    resources TEXT,
    requested_user_info_claims TEXT,
    refresh_id TEXT REFERENCES oauth_refresh_token(id) ON DELETE CASCADE,
    expires_at INTEGER,
    created_at INTEGER,
    revoked INTEGER,
    confirmation TEXT,
    scopes TEXT NOT NULL
  );

CREATE TABLE oauth_client (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL UNIQUE,
    client_secret TEXT,
    client_discovery_id TEXT,
    disabled INTEGER DEFAULT 0,
    skip_consent INTEGER,
    enable_end_session INTEGER,
    subject_type TEXT,
    scopes TEXT,
    client_credentials_scopes TEXT DEFAULT '[]',
    user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
    created_at INTEGER,
    updated_at INTEGER,
    name TEXT,
    uri TEXT,
    icon TEXT,
    contacts TEXT,
    tos TEXT,
    policy TEXT,
    software_id TEXT,
    software_version TEXT,
    software_statement TEXT,
    redirect_uris TEXT NOT NULL,
    post_logout_redirect_uris TEXT,
    backchannel_logout_uri TEXT,
    backchannel_logout_session_required INTEGER,
    token_endpoint_auth_method TEXT,
    application_type TEXT,
    jwks TEXT,
    jwks_uri TEXT,
    grant_types TEXT,
    response_types TEXT,
    require_pkce INTEGER,
    dpop_bound_access_tokens INTEGER DEFAULT 0,
    reference_id TEXT,
    metadata TEXT
  );

CREATE TABLE oauth_client_assertion (
    id TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );

CREATE TABLE oauth_client_resource (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
    resource_id TEXT NOT NULL REFERENCES oauth_resource(identifier) ON DELETE CASCADE,
    metadata TEXT,
    created_at INTEGER
  );

CREATE TABLE oauth_consent (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
    user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
    reference_id TEXT,
    resources TEXT,
    requested_user_info_claims TEXT,
    scopes TEXT NOT NULL,
    created_at INTEGER,
    updated_at INTEGER
  , consent_given INTEGER DEFAULT 1, redirect_uri TEXT, requested_scopes TEXT, state TEXT, nonce TEXT, response_type TEXT, status TEXT, request_meta TEXT, expires_at TEXT);

CREATE TABLE oauth_workspace_grant (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    access_mode TEXT NOT NULL DEFAULT 'all',
    workspace_ids TEXT NOT NULL DEFAULT '[]',
    created_workspace_ids TEXT NOT NULL DEFAULT '[]',
    can_create_workspaces INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

CREATE UNIQUE INDEX oauthWorkspaceGrant_clientId_userId_uidx
  ON oauth_workspace_grant (client_id, user_id);
CREATE INDEX oauthWorkspaceGrant_userId_idx ON oauth_workspace_grant (user_id);

CREATE TABLE oauth_refresh_token (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
    session_id TEXT REFERENCES session(id) ON DELETE SET NULL,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    reference_id TEXT,
    authorization_code_id TEXT,
    resources TEXT,
    requested_user_info_claims TEXT,
    expires_at INTEGER,
    created_at INTEGER,
    revoked INTEGER,
    rotated_at INTEGER,
    rotation_replay_response TEXT,
    rotation_replay_expires_at INTEGER,
    auth_time INTEGER,
    confirmation TEXT,
    scopes TEXT NOT NULL
  );

CREATE TABLE oauth_resource (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    access_token_ttl INTEGER,
    refresh_token_ttl INTEGER,
    signing_algorithm TEXT,
    signing_key_id TEXT,
    allowed_scopes TEXT,
    custom_claims TEXT,
    dpop_bound_access_tokens_required INTEGER DEFAULT 0,
    disabled INTEGER DEFAULT 0,
    created_at INTEGER,
    updated_at INTEGER,
    policy_version INTEGER DEFAULT 1,
    metadata TEXT
  );

CREATE TABLE objects (
    id TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL,
    parent_kind TEXT NOT NULL,
    child_id TEXT NOT NULL,
    child_kind TEXT NOT NULL,
    metadata TEXT,
    user_id TEXT NOT NULL,
    created_at TEXT,
    updated_at TEXT,
    is_public INTEGER DEFAULT 0,
    is_guest INTEGER DEFAULT 0,
    is_general INTEGER DEFAULT 0
  );

CREATE TABLE pat_rate_state (
    id TEXT PRIMARY KEY,
    pat_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    minute_key TEXT NOT NULL,
    minute_count INTEGER DEFAULT 0,
    hour_key TEXT NOT NULL,
    hour_count INTEGER DEFAULT 0,
    updated_at TEXT
  );

CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  display_name TEXT,
  bio TEXT,
  avatar TEXT,
  public_key TEXT,
  status TEXT DEFAULT 'active',
  preferences TEXT,
  is_public INTEGER DEFAULT 1,
  is_guest INTEGER DEFAULT 0,
  is_avatar INTEGER DEFAULT 0,
  is_contact INTEGER DEFAULT 0,
  is_online_visible INTEGER DEFAULT 1,
  created_at TEXT,
  updated_at TEXT
, avatar_url TEXT, banner_url TEXT, website TEXT, social_links TEXT, metadata TEXT);

CREATE TABLE reactions (
      id TEXT PRIMARY KEY,
      target_id TEXT,
      target_type TEXT,
      user_id TEXT,
      reaction TEXT,
      metadata TEXT,
      created_at TEXT
    , emoji TEXT, resource_id TEXT, resource_type TEXT);

CREATE TABLE referrals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  referrer_id TEXT NOT NULL,
  ref_code TEXT,
  src TEXT,
  origin TEXT,
  status TEXT DEFAULT 'completed',
  tokens_rewarded INTEGER DEFAULT 0,
  created_at TEXT
, referred_id TEXT, invited_user_id TEXT, referral_token TEXT, code TEXT, reward_claimed INTEGER DEFAULT 0);

CREATE TABLE resource_tags (
  id TEXT PRIMARY KEY,
  tag_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  user_id TEXT,
  metadata TEXT,
  is_public INTEGER DEFAULT 0,
  is_guest INTEGER DEFAULT 0,
  is_pinned INTEGER DEFAULT 0,
  is_deleted INTEGER DEFAULT 0,
  created_at TEXT
);

CREATE TABLE session (
    id TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    token_type TEXT NOT NULL DEFAULT 'web',
    client_name TEXT DEFAULT 'Web Browser',
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    scopes TEXT,
    last_active_at INTEGER
  );

CREATE TABLE session_objects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  object_id TEXT NOT NULL,
  object_type TEXT NOT NULL
, entity_kind TEXT, title TEXT, tool_key TEXT, created_at TEXT, entity_id TEXT);

CREATE TABLE source_control (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    repo_name TEXT,
    owner_name TEXT,
    access_token TEXT,
    enabled INTEGER DEFAULT 1,
    metadata TEXT,
    created_at TEXT,
    updated_at TEXT
  );

CREATE TABLE sponsorships (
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
  is_public INTEGER DEFAULT 1,
  is_anonymous INTEGER DEFAULT 0,
  badge_award INTEGER DEFAULT 0,
  metadata TEXT,
  created_at TEXT
);

CREATE TABLE subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      tier TEXT NOT NULL DEFAULT 'free',
      status TEXT NOT NULL DEFAULT 'active',
      referral_code TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    , current_period_end TEXT, plan TEXT, seats INTEGER DEFAULT 1, current_period_start TEXT);

CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_lower TEXT NOT NULL,
  user_id TEXT,
  metadata TEXT,
  is_public INTEGER DEFAULT 0,
  is_guest INTEGER DEFAULT 0,
  usage_count INTEGER DEFAULT 0,
  is_trash INTEGER DEFAULT 0,
  created_at TEXT
, tag TEXT, color TEXT);

CREATE TABLE telegram_connections (
  id TEXT PRIMARY KEY,
  pair_code TEXT,
  tg_chat_id TEXT,
  tg_username TEXT,
  is_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT
, user_id TEXT, telegram_user_id TEXT, username TEXT);

CREATE TABLE discord_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  discord_name TEXT,
  active_workspace_id TEXT,
  active_workspace_name TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE tool_calls (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  tool_key TEXT NOT NULL,
  specifier TEXT,
  args TEXT,
  status TEXT DEFAULT 'success',
  result_summary TEXT,
  created_at TEXT
, tool_name TEXT, arguments TEXT, result TEXT);

CREATE TABLE totp_secrets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    account TEXT NOT NULL,
    encrypted_secret TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL,
    comments_enabled INTEGER DEFAULT 1,
    is_trashed INTEGER DEFAULT 0,
    deleted_at TEXT
  );

CREATE TABLE two_factor (
      id TEXT PRIMARY KEY,
      secret TEXT NOT NULL,
      backup_codes TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      verified INTEGER DEFAULT 1,
      failed_verification_count INTEGER DEFAULT 0,
      locked_until INTEGER
    );

CREATE TABLE unorganic_emails (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    source_app TEXT NOT NULL,
    actor_id TEXT,
    recipient_id TEXT,
    recipient_email TEXT,
    resource_type TEXT,
    resource_id TEXT,
    template_key TEXT NOT NULL,
    priority INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    dedupe_key TEXT NOT NULL UNIQUE,
    attempts INTEGER DEFAULT 0,
    sent_at TEXT,
    expires_at TEXT,
    processed_at TEXT,
    blocked_reason TEXT,
    metadata TEXT
  );

CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
, tier1_synced INTEGER DEFAULT 0, tier2_synced INTEGER DEFAULT 0, appwrite_synced_at TEXT, has_appwrite_account INTEGER DEFAULT NULL, appwrite_account_id TEXT DEFAULT NULL, appwrite_fully_synced INTEGER DEFAULT 0, appwrite_password_synced INTEGER DEFAULT 0, username TEXT, display_username TEXT, two_factor_enabled INTEGER DEFAULT 0, is_contributor INTEGER DEFAULT 0, contributor_last_checked_at TEXT, contributor_pr_count INTEGER DEFAULT 0, masterpass INTEGER DEFAULT 0, twofa TEXT, twofa_secret TEXT, backup_codes TEXT, is_passkey INTEGER DEFAULT 0, session_fingerprint TEXT, last_login_at TEXT, last_password_change_at TEXT, passkey_reminder_at TEXT, display_name TEXT, labels TEXT, prefs TEXT);

CREATE TABLE user_badges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  badge_type TEXT,
  tier TEXT,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  is_public INTEGER DEFAULT 1,
  awarded_at TEXT,
  sponsorship_id TEXT,
  metadata TEXT
, badge_name TEXT);

CREATE TABLE user_resource_pins (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      resource_id TEXT,
      resource_type TEXT,
      created_at TEXT
    , pinned_at TEXT);

CREATE TABLE user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE,
      preferences TEXT,
      security_flags TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    , theme TEXT, currency TEXT, language TEXT, auto_lock INTEGER DEFAULT 0, clipboard_timeout INTEGER DEFAULT 30, metadata TEXT, locale TEXT, notifications TEXT, security_preferences TEXT);

CREATE TABLE vault_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    type TEXT NOT NULL,
    encrypted_data TEXT NOT NULL,
    iv TEXT,
    metadata TEXT,
    is_trashed INTEGER DEFAULT 0,
    is_workspace INTEGER DEFAULT 0,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    -- v2 per-field storage. v1 rows keep using encrypted_data + metadata.
    storage_version INTEGER NOT NULL DEFAULT 1,
    username TEXT,
    password TEXT,
    url TEXT,
    notes TEXT,
    custom_fields TEXT,
    card_number TEXT,
    cardholder_name TEXT,
    card_expiry TEXT,
    card_cvv TEXT,
    card_pin TEXT,
    comments_enabled INTEGER DEFAULT 1,
    deleted_at TEXT,
    public_suspended INTEGER NOT NULL DEFAULT 0,
    public_suspended_at TEXT,
    public_suspension_report_count INTEGER NOT NULL DEFAULT 0,
    public_suspension_reason TEXT
  );

CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer,
	`updated_at` integer
);

CREATE TABLE workflows (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  niche TEXT NOT NULL DEFAULT 'general',
  is_public INTEGER DEFAULT 0,
  is_anonymized INTEGER DEFAULT 0,
  steps TEXT NOT NULL DEFAULT '[]',
  metadata TEXT,
  is_guest INTEGER DEFAULT 0,
  owner_id TEXT,
  install_count INTEGER DEFAULT 0,
  flow_kind TEXT DEFAULT 'automation',
  tool_tier_max TEXT,
  review_status TEXT DEFAULT 'approved',
  publisher_handle TEXT,
  verified_kind TEXT,
  version INTEGER DEFAULT 1,
  content_hash TEXT,
  manifest TEXT,
  surfaces TEXT DEFAULT '["web","mcp","api"]',
  triggers TEXT DEFAULT '[]',
  created_at TEXT,
  updated_at TEXT,
  comments_enabled INTEGER DEFAULT 1,
  is_trash INTEGER DEFAULT 0,
  deleted_at TEXT
);

CREATE TABLE workspace_members (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',
    access_scope TEXT NOT NULL DEFAULT 'write',
    keychain_scope INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

CREATE TABLE workspace_scoped_invites (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    label TEXT,
    access_scope TEXT NOT NULL DEFAULT 'read',
    keychain_scope INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    revoked_at TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

CREATE TABLE workspace_invite_uses (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    invite_id TEXT,
    invite_code TEXT NOT NULL,
    user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
    visitor_key TEXT NOT NULL,
    first_viewed_at TEXT NOT NULL,
    last_viewed_at TEXT NOT NULL,
    joined_at TEXT,
    view_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

CREATE TABLE workspace_objects (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    entity_kind TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  , role TEXT, is_public INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0, is_general INTEGER DEFAULT 0, updated_at TEXT);

CREATE TABLE user_identity_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    key_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    algorithm TEXT NOT NULL DEFAULT 'X25519',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    revoked_at TEXT
  );

CREATE UNIQUE INDEX IF NOT EXISTS user_identity_keys_user_key_idx ON user_identity_keys(user_id, key_id);
CREATE INDEX IF NOT EXISTS user_identity_keys_user_status_idx ON user_identity_keys(user_id, status);

CREATE TABLE workspace_keys (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    epoch INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    rotated_at TEXT
  );

CREATE UNIQUE INDEX IF NOT EXISTS workspace_keys_workspace_epoch_idx ON workspace_keys(workspace_id, epoch);
CREATE INDEX IF NOT EXISTS workspace_keys_workspace_status_idx ON workspace_keys(workspace_id, status);

CREATE TABLE workspace_key_envelopes (
    id TEXT PRIMARY KEY,
    workspace_key_id TEXT NOT NULL REFERENCES workspace_keys(id) ON DELETE CASCADE,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    recipient_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    recipient_key_id TEXT NOT NULL,
    wrapped_wdek TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT
  );

CREATE UNIQUE INDEX IF NOT EXISTS workspace_key_envelopes_recipient_idx ON workspace_key_envelopes(workspace_key_id, recipient_user_id, recipient_key_id);
CREATE INDEX IF NOT EXISTS workspace_key_envelopes_workspace_user_idx ON workspace_key_envelopes(workspace_id, recipient_user_id);

CREATE TABLE workspaces (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    slug TEXT,
    invite_code TEXT,
    invite_access_scope TEXT NOT NULL DEFAULT 'read',
    invite_keychain_scope INTEGER NOT NULL DEFAULT 0,
    invite_expires_at TEXT,
    key_scheme TEXT NOT NULL DEFAULT 'pending',
    is_public INTEGER DEFAULT 0,
    is_agentic INTEGER DEFAULT 0,
    is_locked INTEGER DEFAULT 0,
    privacy_mode INTEGER DEFAULT 0,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , title TEXT, owner_id TEXT, summary TEXT, status TEXT, visibility TEXT, parent_project_id TEXT, kind TEXT, dek TEXT, comments_enabled INTEGER DEFAULT 1);

-- Trash retention indexes (30-day auto-purge)
CREATE INDEX IF NOT EXISTS idx_ideas_deleted_at ON ideas (deleted_at);
CREATE INDEX IF NOT EXISTS idx_goals_deleted_at ON goals (deleted_at);
CREATE INDEX IF NOT EXISTS idx_events_deleted_at ON events (deleted_at);
CREATE INDEX IF NOT EXISTS idx_forms_deleted_at ON forms (deleted_at);
CREATE INDEX IF NOT EXISTS idx_vault_items_deleted_at ON vault_items (deleted_at);
CREATE INDEX IF NOT EXISTS idx_totp_secrets_deleted_at ON totp_secrets (deleted_at);
CREATE INDEX IF NOT EXISTS idx_workflows_deleted_at ON workflows (deleted_at);
CREATE INDEX IF NOT EXISTS idx_agentic_sessions_deleted_at ON agentic_sessions (deleted_at);

-- ==========================================
-- INDEXES (88)
-- ==========================================

CREATE INDEX idx_account_user_id ON account(user_id);

CREATE INDEX idx_agentic_sessions_target_created ON agentic_sessions (target_id, created_at DESC);

CREATE INDEX idx_agentic_session_messages_session ON agentic_session_messages (session_id, created_at);

CREATE INDEX idx_agentic_session_messages_user ON agentic_session_messages (user_id, created_at DESC);

CREATE INDEX idx_agents_owner ON agents(owner_id);

CREATE INDEX idx_agents_parent ON agents(parent_id);

CREATE INDEX idx_apikey_category ON apikey(category);

CREATE INDEX idx_apikey_display_sessions ON apikey(display_in_sessions);

CREATE INDEX idx_apikey_key ON apikey(key);

CREATE INDEX idx_apikey_user_id ON apikey(user_id);

CREATE UNIQUE INDEX idx_collaborators_resource_user ON collaborators(resource_id, user_id);

CREATE INDEX idx_collaborators_user ON collaborators(user_id);

CREATE INDEX idx_conversation_members_conv ON conversation_members(conversation_id);

CREATE INDEX idx_conversation_members_user ON conversation_members(user_id);

CREATE INDEX idx_conversations_context ON conversations(context_type, context_id);

CREATE INDEX idx_conversations_creator ON conversations(creator_id);

CREATE INDEX idx_conversations_type ON conversations(type);

CREATE UNIQUE INDEX idx_epochs_resource_epoch ON epochs(resource_id, epoch_number);

CREATE INDEX idx_events_creator_id ON events(creator_id);

CREATE INDEX idx_events_start_time ON events(start_time);

CREATE INDEX idx_events_workspace_id ON events(workspace_id);

CREATE INDEX idx_follows_following ON follows(following_id);

CREATE UNIQUE INDEX idx_follows_pair ON follows(follower_id, following_id);

CREATE INDEX idx_form_responses_created_at ON form_responses(created_at);

CREATE INDEX idx_form_responses_form_id ON form_responses(form_id);

CREATE INDEX idx_form_responses_respondent ON form_responses(respondent_id);

CREATE INDEX idx_form_responses_form_device ON form_responses(form_id, device_key);

CREATE INDEX idx_form_responses_form_client ON form_responses(form_id, client_key);

CREATE INDEX idx_form_responses_form_respondent ON form_responses(form_id, respondent_id);

CREATE INDEX idx_forms_public ON forms(is_public);

CREATE INDEX idx_forms_user_id ON forms(user_id);

CREATE INDEX idx_forms_workspace_id ON forms(workspace_id);

CREATE INDEX idx_goals_created_at ON goals(created_at);

CREATE INDEX idx_goals_due_date ON goals(due_date);

CREATE INDEX idx_goals_priority ON goals(priority);

CREATE INDEX idx_goals_status ON goals(status);

CREATE INDEX idx_goals_user_id ON goals(user_id);

CREATE INDEX idx_goals_workspace_id ON goals(workspace_id);
CREATE INDEX idx_goals_user_trash ON goals(user_id, is_trashed);

CREATE INDEX idx_ideas_created_at ON ideas(created_at);

CREATE INDEX idx_ideas_pinned ON ideas(is_pinned);

CREATE INDEX idx_ideas_trashed ON ideas(is_trashed);

CREATE INDEX idx_ideas_updated_at ON ideas (updated_at);

CREATE INDEX idx_ideas_user_id ON ideas(user_id);

CREATE INDEX idx_ideas_user_trash ON ideas (user_id, is_trashed);

CREATE INDEX idx_ideas_user_updated ON ideas (user_id, updated_at, created_at);

CREATE INDEX idx_ideas_workspace_id ON ideas(workspace_id);

CREATE INDEX idx_join_requests_requester ON join_requests(requester_id, status);

CREATE INDEX idx_join_requests_resource ON join_requests(resource_type, resource_id, status);

CREATE UNIQUE INDEX idx_join_requests_unique ON join_requests(resource_type, resource_id, requester_id);

CREATE INDEX idx_keychain_account ON keychain(account);

CREATE INDEX idx_keychain_user_id ON keychain(user_id);

CREATE INDEX idx_messages_conv ON messages(conversation_id);

CREATE INDEX idx_messages_conv_channel ON messages(conversation_id, channel_id, created_at);

CREATE INDEX idx_messages_created ON messages(created_at);

CREATE INDEX idx_messages_sender ON messages(sender_id);

CREATE INDEX idx_inbox_channels_conv ON inbox_channels(conversation_id, position);

CREATE UNIQUE INDEX idx_inbox_channels_conv_slug ON inbox_channels(conversation_id, slug);

CREATE INDEX idx_notifications_originator ON notifications(originator_id);

CREATE INDEX idx_objects_child ON objects(child_id, child_kind);

CREATE INDEX idx_objects_parent ON objects(parent_id, parent_kind);

CREATE INDEX idx_objects_user_parent ON objects(user_id, parent_id);

CREATE INDEX idx_pat_rate_state_user ON pat_rate_state(user_id);

CREATE INDEX idx_session_token ON session(token);

CREATE INDEX idx_session_token_type ON session(token_type);

CREATE INDEX idx_session_user_id ON session(user_id);

CREATE INDEX idx_source_control_project ON source_control(project_id);

CREATE INDEX idx_totp_user_id ON totp_secrets(user_id);

CREATE INDEX idx_unorganic_emails_recipient ON unorganic_emails(recipient_id, status, sent_at);

CREATE INDEX idx_unorganic_emails_status ON unorganic_emails(status, priority);

CREATE INDEX idx_vault_items_trashed ON vault_items(is_trashed);

CREATE INDEX idx_vault_items_user_id ON vault_items(user_id);

CREATE INDEX idx_vault_items_workspace_id ON vault_items(workspace_id);

CREATE INDEX idx_wo_entity ON workspace_objects(entity_kind, entity_id);

CREATE INDEX idx_wo_user_id ON workspace_objects(user_id);

CREATE INDEX idx_wo_workspace_id ON workspace_objects(workspace_id);

CREATE INDEX IF NOT EXISTS idx_wo_workspace_kind ON workspace_objects(workspace_id, entity_kind);

CREATE UNIQUE INDEX idx_workspace_members_pair ON workspace_members(workspace_id, user_id);

CREATE INDEX idx_workspace_members_user ON workspace_members(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_scoped_invites_code ON workspace_scoped_invites(code);

CREATE INDEX IF NOT EXISTS idx_workspace_scoped_invites_workspace ON workspace_scoped_invites(workspace_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invite_uses_identity ON workspace_invite_uses(invite_code, visitor_key);

CREATE INDEX IF NOT EXISTS idx_workspace_invite_uses_workspace ON workspace_invite_uses(workspace_id);

CREATE INDEX IF NOT EXISTS idx_workspace_invite_uses_code ON workspace_invite_uses(invite_code);

CREATE INDEX idx_workspaces_agentic ON workspaces(is_agentic);

CREATE INDEX idx_workspaces_creator ON workspaces(creator_id);

CREATE INDEX idx_workspaces_invite_code ON workspaces(invite_code);

CREATE INDEX oauthAccessToken_authorizationCodeId_idx ON oauth_access_token(authorization_code_id);

CREATE INDEX oauthAccessToken_clientId_idx ON oauth_access_token(client_id);

CREATE INDEX oauthAccessToken_refreshId_idx ON oauth_access_token(refresh_id);

CREATE INDEX oauthAccessToken_sessionId_idx ON oauth_access_token(session_id);

CREATE INDEX oauthAccessToken_userId_idx ON oauth_access_token(user_id);

CREATE INDEX oauthClientResource_clientId_idx ON oauth_client_resource(client_id);

CREATE UNIQUE INDEX oauthClientResource_clientId_resourceId_uidx ON oauth_client_resource(client_id, resource_id);

CREATE INDEX oauthClientResource_resourceId_idx ON oauth_client_resource(resource_id);

CREATE INDEX oauthClient_userId_idx ON oauth_client(user_id);

CREATE INDEX oauthConsent_clientId_idx ON oauth_consent(client_id);

CREATE INDEX oauthConsent_userId_idx ON oauth_consent(user_id);

CREATE INDEX oauthRefreshToken_authorizationCodeId_idx ON oauth_refresh_token(authorization_code_id);

CREATE INDEX oauthRefreshToken_clientId_idx ON oauth_refresh_token(client_id);

CREATE INDEX oauthRefreshToken_sessionId_idx ON oauth_refresh_token(session_id);

CREATE INDEX oauthRefreshToken_userId_idx ON oauth_refresh_token(user_id);

CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);
CREATE UNIQUE INDEX IF NOT EXISTS `user_username_unique` ON `user` (`username`);

-- ========================================================
-- Late additive tables (were declared in Drizzle but missing live)
-- ========================================================
CREATE TABLE IF NOT EXISTS passkey (
  id TEXT PRIMARY KEY,
  name TEXT,
  public_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL,
  counter INTEGER NOT NULL,
  device_type TEXT NOT NULL,
  backed_up INTEGER NOT NULL,
  transports TEXT,
  created_at INTEGER,
  aaguid TEXT
);
CREATE INDEX IF NOT EXISTS passkey_userId_idx ON passkey (user_id);
CREATE INDEX IF NOT EXISTS passkey_credentialId_idx ON passkey (credential_id);

CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  target_kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  title TEXT,
  is_locked INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS thread_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_kind TEXT NOT NULL DEFAULT 'user',
  content TEXT NOT NULL,
  metadata TEXT,
  is_encrypted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_thread_messages_thread ON thread_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT 'Personal',
  color TEXT DEFAULT '#6366F1',
  is_default INTEGER DEFAULT 1,
  is_public INTEGER DEFAULT 0,
  is_guest INTEGER DEFAULT 0,
  is_pinned INTEGER DEFAULT 0,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_calendars_user ON calendars (user_id);

CREATE TABLE IF NOT EXISTS call_signals (
  id TEXT PRIMARY KEY,
  call_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_call_signals_call ON call_signals (call_id, created_at);

CREATE TABLE IF NOT EXISTS contexts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  project_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  type TEXT DEFAULT 'memory',
  metadata TEXT,
  is_public INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contexts_user ON contexts (user_id, updated_at);

CREATE TABLE IF NOT EXISTS knowledge_graph (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  subject TEXT NOT NULL,
  predicate TEXT NOT NULL,
  object TEXT NOT NULL,
  confidence TEXT DEFAULT '1.0',
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_knowledge_graph_user ON knowledge_graph (user_id, updated_at);

CREATE TABLE IF NOT EXISTS patterns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workspace_id TEXT,
  name TEXT NOT NULL,
  pattern TEXT NOT NULL,
  category TEXT DEFAULT 'general',
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_patterns_user ON patterns (user_id, updated_at);

CREATE TABLE IF NOT EXISTS agent_byok_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  key_hash TEXT,
  key_hint TEXT,
  encrypted_key TEXT NOT NULL,
  iv TEXT,
  status TEXT DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_byok_keys_user ON agent_byok_keys (user_id, provider);

CREATE TABLE IF NOT EXISTS user_convenience_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT,
  public_key TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_user_convenience_sessions_user ON user_convenience_sessions (user_id);

CREATE TABLE IF NOT EXISTS security_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  status TEXT DEFAULT 'success',
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_security_logs_user ON security_logs (user_id, created_at);

-- Team audit trail: workspace-scoped activity readable by admins and
-- Teams-tier owners. Kept separate from security_logs on purpose.
CREATE TABLE IF NOT EXISTS team_audit_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT,
  user_id TEXT NOT NULL,
  actor_email TEXT,
  actor_user_id TEXT,
  actor_type TEXT,
  actor_id TEXT,
  on_behalf_of_user_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  status TEXT DEFAULT 'success',
  source TEXT,
  method TEXT,
  path TEXT,
  ip TEXT,
  user_agent TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_team_audit_workspace ON team_audit_logs (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_user ON team_audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_action ON team_audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_actor_cursor ON team_audit_logs (actor_user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_on_behalf_cursor ON team_audit_logs (on_behalf_of_user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_resource_cursor ON team_audit_logs (resource_type, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_audit_created ON team_audit_logs (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS extensions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  version TEXT DEFAULT '1.0.0',
  manifest TEXT,
  enabled INTEGER DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_extensions_user ON extensions (user_id);

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_id TEXT,
  resource_type TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_log_user ON activity_log (user_id, created_at);

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  params TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  next_run_at INTEGER NOT NULL,
  interval_seconds INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  lease_until INTEGER,
  last_error TEXT,
  result TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due ON scheduled_jobs (status, next_run_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_user ON scheduled_jobs (user_id, status, next_run_at);

-- ========================================================
-- Live flow plugin system (bindings, per-scope toggles, run log)
-- ========================================================

CREATE TABLE IF NOT EXISTS flow_bindings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  flow_id TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'user',
  scope_key TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  surfaces TEXT,
  config TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_flow_bindings_unique
  ON flow_bindings (user_id, flow_id, scope_type, scope_key);
CREATE INDEX IF NOT EXISTS idx_flow_bindings_user ON flow_bindings (user_id, enabled);
CREATE INDEX IF NOT EXISTS idx_flow_bindings_scope ON flow_bindings (user_id, scope_type, scope_key);

CREATE TABLE IF NOT EXISTS flow_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  flow_id TEXT NOT NULL,
  trigger TEXT NOT NULL,
  surface TEXT NOT NULL DEFAULT 'web',
  status TEXT NOT NULL DEFAULT 'ok',
  entity_kind TEXT,
  entity_id TEXT,
  workspace_id TEXT,
  input TEXT,
  output TEXT,
  error TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_flow_runs_user ON flow_runs (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_flow_runs_flow ON flow_runs (flow_id, created_at);

-- Convenience mode: managed escrow of the user MEK (default on, opt-out).
CREATE TABLE IF NOT EXISTS convenience_settings (
  user_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Server seal root key ring. Roots are random 256-bit keys sealed under the
-- env-provided KYLRIX_MEK. Each row is sealed under the env key whose fingerprint
-- it records, so env rotation keeps old and new servers working until finalize.
-- Seal roots are sealed under the KYLRIX_MEK env root (AAD-bound per version).
-- `origin` records whether the root was generated server-side or supplied by
-- the operator through Settings -> Admin -> Seal Keys.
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

-- Per-user seal key (SEK), sealed under a seal root. Managed wrappers are
-- sealed with the user's SEK so rotating KYLRIX_MEK never touches vault data.
CREATE TABLE IF NOT EXISTS user_seal_keys (
  user_id TEXT PRIMARY KEY,
  encrypted_seal_key TEXT NOT NULL,
  root_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Managed master passwords sealed under the user's SEK. The wrapped MEK itself
-- lives in the keychain row (type = 'managed'), so deletes revoke escrow.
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

-- Better Auth API key plugin storage for personal, agent, workspace and
-- collaborator tokens. Domain fields (category, workspace, agent, envelope)
-- live in the plugin metadata JSON.
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  config_id TEXT NOT NULL DEFAULT 'default',
  name TEXT,
  start TEXT,
  prefix TEXT,
  key TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  refill_interval INTEGER,
  refill_amount INTEGER,
  last_refill_at INTEGER,
  enabled INTEGER DEFAULT 1,
  rate_limit_enabled INTEGER DEFAULT 1,
  rate_limit_time_window INTEGER,
  rate_limit_max INTEGER,
  request_count INTEGER DEFAULT 0,
  remaining INTEGER,
  last_request INTEGER,
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  permissions TEXT,
  metadata TEXT
);
CREATE INDEX IF NOT EXISTS api_keys_reference_idx ON api_keys(reference_id);
CREATE INDEX IF NOT EXISTS api_keys_key_idx ON api_keys(key);
CREATE INDEX IF NOT EXISTS api_keys_config_idx ON api_keys(config_id);

-- Object-scoped collaborator token grants. A token bound by a grant may only
-- touch the exact listed resource with the granted permission.
CREATE TABLE IF NOT EXISTS token_grants (
  id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL UNIQUE REFERENCES api_keys(id) ON DELETE CASCADE,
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
CREATE INDEX IF NOT EXISTS token_grants_owner_idx ON token_grants(owner_id);
CREATE INDEX IF NOT EXISTS token_grants_resource_idx ON token_grants(resource_type, resource_id);

-- Teams Security Manager: per-token risk telemetry and incident trail.
CREATE TABLE IF NOT EXISTS token_security_states (
  token_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'healthy',
  risk_score INTEGER NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL DEFAULT 'low',
  reason TEXT,
  first_seen_at TEXT,
  last_seen_at TEXT,
  last_ip TEXT,
  last_user_agent TEXT,
  last_path TEXT,
  request_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT,
  window_count INTEGER NOT NULL DEFAULT 0,
  recent_ips TEXT,
  indicators TEXT,
  leak_detected_at TEXT,
  restricted_at TEXT,
  revoked_at TEXT,
  scopes_before_restriction TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS token_security_states_owner_idx ON token_security_states(owner_id);
CREATE INDEX IF NOT EXISTS token_security_states_status_idx ON token_security_states(status);

CREATE TABLE IF NOT EXISTS token_security_events (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  token_id TEXT,
  token_name TEXT,
  token_prefix TEXT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  path TEXT,
  ip TEXT,
  user_agent TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS token_security_events_owner_idx ON token_security_events(owner_id, created_at);
CREATE INDEX IF NOT EXISTS token_security_events_token_idx ON token_security_events(token_id, created_at);


-- Account lockdown: blocks all operations on an account while preserving the
-- current browser session for a restricted recovery/unlock screen.
CREATE TABLE IF NOT EXISTS account_lockdowns (
  user_id TEXT PRIMARY KEY,
  locked_at TEXT NOT NULL,
  locked_by_session_id TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  attempt_window_started_at TEXT,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);

-- Recent authorization verification (sudo gate) per browser session.
CREATE TABLE IF NOT EXISTS authorize_gate_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  verified_at TEXT,
  expires_at TEXT,
  method TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  attempt_window_started_at TEXT,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS authorize_gate_verifications_user_session_uidx ON authorize_gate_verifications(user_id, session_id);
CREATE INDEX IF NOT EXISTS authorize_gate_verifications_user_expires_idx ON authorize_gate_verifications(user_id, expires_at);

-- Reports submitted by unrelated visitors on a publicly shared vault item.
-- Repeats from the same reporter key collapse via the unique index so only
-- distinct clients count toward suspension.
CREATE TABLE IF NOT EXISTS public_vault_reports (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES vault_items(id) ON DELETE CASCADE,
  reporter_key TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_vault_reports_item_reporter_idx ON public_vault_reports(item_id, reporter_key);
CREATE INDEX IF NOT EXISTS public_vault_reports_item_idx ON public_vault_reports(item_id);

-- Short-lived, one-time encrypted payloads backing temporary TOTP share links.
-- The decryption key stays in the URL fragment and never reaches the server.
CREATE TABLE IF NOT EXISTS totp_temp_shares (
  id TEXT PRIMARY KEY,
  totp_id TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS totp_temp_shares_expires_idx ON totp_temp_shares(expires_at);

-- Lightweight durable realtime feed. Used as a polling fallback when the
-- WebSocket relay is unreachable or disabled (self-hosted).
CREATE TABLE IF NOT EXISTS realtime_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  kind TEXT NOT NULL,
  row_id TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT 'update',
  workspace_id TEXT,
  table_id TEXT,
  payload TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS realtime_events_user_seq_idx ON realtime_events(user_id, seq);
CREATE INDEX IF NOT EXISTS realtime_events_workspace_seq_idx ON realtime_events(workspace_id, seq);
CREATE INDEX IF NOT EXISTS realtime_events_created_idx ON realtime_events(created_at);

-- Tracks completion of the managed encryption-at-rest backfill for legacy plaintext rows.
CREATE TABLE IF NOT EXISTS at_rest_backfill_state (
  id TEXT PRIMARY KEY,
  completed_at TEXT,
  updated_at TEXT NOT NULL
);

-- Admin email templates and small key/value state for one-time seeding.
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
  is_seeded INTEGER NOT NULL DEFAULT 0,
  loops_campaign_id TEXT,
  loops_email_message_id TEXT,
  loops_campaign_url TEXT,
  loops_revision_id TEXT,
  loops_synced_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_email_templates_updated ON admin_email_templates(updated_at);
CREATE INDEX IF NOT EXISTS idx_admin_email_templates_campaign ON admin_email_templates(loops_campaign_id);

CREATE TABLE IF NOT EXISTS admin_email_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);


-- Inbox / agent identity extensions
CREATE INDEX IF NOT EXISTS conversations_rank_idx ON conversations(interaction_count, last_message_at);
CREATE INDEX IF NOT EXISTS conversations_dm_key_idx ON conversations(dm_key);
CREATE INDEX IF NOT EXISTS inbox_channels_conversation_idx ON inbox_channels(conversation_id);
CREATE INDEX IF NOT EXISTS threads_target_idx ON threads(target_kind, target_id);
CREATE INDEX IF NOT EXISTS messages_conversation_channel_created_idx ON messages(conversation_id, channel_id, created_at);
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
CREATE UNIQUE INDEX IF NOT EXISTS agent_memories_agent_key_idx ON agent_memories(agent_id, key);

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
CREATE UNIQUE INDEX IF NOT EXISTS agent_contexts_agent_key_idx ON agent_contexts(agent_id, key);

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
CREATE UNIQUE INDEX IF NOT EXISTS agent_permissions_principal_idx ON agent_permissions(agent_id, principal_id, principal_kind);
CREATE INDEX IF NOT EXISTS agent_permissions_agent_idx ON agent_permissions(agent_id);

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
CREATE INDEX IF NOT EXISTS agent_ownership_events_agent_idx ON agent_ownership_events(agent_id, status);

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
CREATE INDEX IF NOT EXISTS agent_keychains_agent_idx ON agent_keychains(agent_id, status);


-- Feed: first-class posts that can source or attach any publishable object.
CREATE TABLE IF NOT EXISTS feed_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  actor_kind TEXT NOT NULL DEFAULT 'user',
  actor_id TEXT,
  actor_name TEXT,
  actor_handle TEXT,
  actor_avatar_url TEXT,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  summary TEXT,
  category TEXT NOT NULL DEFAULT 'update',
  source_kind TEXT,
  source_id TEXT,
  href TEXT,
  cover_color TEXT,
  format TEXT NOT NULL DEFAULT 'markdown',
  metadata TEXT,
  status TEXT NOT NULL DEFAULT 'published',
  is_published INTEGER NOT NULL DEFAULT 1,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feed_items_user_published_idx ON feed_items(user_id, is_published, published_at);
CREATE INDEX IF NOT EXISTS feed_items_published_idx ON feed_items(is_published, published_at);
CREATE INDEX IF NOT EXISTS feed_items_source_idx ON feed_items(source_kind, source_id);
CREATE UNIQUE INDEX IF NOT EXISTS feed_items_source_unique_idx ON feed_items(source_kind, source_id) WHERE source_kind IS NOT NULL AND source_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS feed_item_objects (
  id TEXT PRIMARY KEY,
  feed_item_id TEXT NOT NULL,
  entity_kind TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  summary TEXT,
  href TEXT,
  image_url TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feed_item_objects_item_idx ON feed_item_objects(feed_item_id, position);
CREATE UNIQUE INDEX IF NOT EXISTS feed_item_objects_unique_idx ON feed_item_objects(feed_item_id, entity_kind, entity_id);

CREATE TABLE IF NOT EXISTS article_chapters (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  label TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS article_chapters_article_idx ON article_chapters(article_id, position);
CREATE UNIQUE INDEX IF NOT EXISTS article_chapters_unique_idx ON article_chapters(article_id, chapter_id);

ALTER TABLE ideas ADD COLUMN is_article INTEGER NOT NULL DEFAULT 0;
ALTER TABLE goals ADD COLUMN is_published INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN is_published INTEGER NOT NULL DEFAULT 0;
ALTER TABLE workflows ADD COLUMN is_published INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agents ADD COLUMN is_published INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agentic_sessions ADD COLUMN is_published INTEGER NOT NULL DEFAULT 0;

-- Feed interactions: likes, comments, and reposts.
CREATE TABLE IF NOT EXISTS feed_likes (
  id TEXT PRIMARY KEY,
  feed_item_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS feed_likes_unique_idx ON feed_likes(feed_item_id, user_id);
CREATE INDEX IF NOT EXISTS feed_likes_user_idx ON feed_likes(user_id);

CREATE TABLE IF NOT EXISTS feed_saves (
  id TEXT PRIMARY KEY,
  feed_item_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS feed_saves_unique_idx ON feed_saves(feed_item_id, user_id);
CREATE INDEX IF NOT EXISTS feed_saves_user_idx ON feed_saves(user_id);

CREATE TABLE IF NOT EXISTS feed_comments (
  id TEXT PRIMARY KEY,
  feed_item_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feed_comments_item_idx ON feed_comments(feed_item_id, created_at);

CREATE TABLE IF NOT EXISTS feed_reposts (
  id TEXT PRIMARY KEY,
  feed_item_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  repost_item_id TEXT,
  repost_kind TEXT NOT NULL DEFAULT 'repost',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS feed_reposts_unique_idx ON feed_reposts(feed_item_id, user_id);
CREATE INDEX IF NOT EXISTS feed_reposts_user_idx ON feed_reposts(user_id);

CREATE TABLE IF NOT EXISTS inbox_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'main',
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS inbox_drafts_user_conversation_scope_idx ON inbox_drafts(user_id, conversation_id, scope);
CREATE INDEX IF NOT EXISTS inbox_drafts_conversation_idx ON inbox_drafts(conversation_id);

CREATE TABLE IF NOT EXISTS kylrix_schema_versions (
  key TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

-- Harnesses, machine instances, advisory driving claims, and explicit instructors.
CREATE TABLE IF NOT EXISTS harnesses (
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
);
CREATE UNIQUE INDEX IF NOT EXISTS harnesses_identity_idx ON harnesses(user_id, name, instance_id, machine_id);
CREATE INDEX IF NOT EXISTS harnesses_user_last_seen_idx ON harnesses(user_id, last_seen_at);

CREATE TABLE IF NOT EXISTS agent_driver_claims (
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
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_driver_claims_identity_idx ON agent_driver_claims(user_id, harness_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS agent_driver_claims_target_idx ON agent_driver_claims(user_id, target_type, target_id, status);
CREATE INDEX IF NOT EXISTS agent_driver_claims_expiry_idx ON agent_driver_claims(status, lease_expires_at);

CREATE TABLE IF NOT EXISTS agent_instructors (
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
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_instructors_identity_idx ON agent_instructors(owner_user_id, target_type, target_id, principal_kind, principal_id);
CREATE INDEX IF NOT EXISTS agent_instructors_lookup_idx ON agent_instructors(owner_user_id, target_type, target_id, status);
