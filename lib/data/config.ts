/**
 * Canonical database, table, and bucket identifiers.
 * All reads/writes target the single Turso database; these names are the only source of truth.
 */
export const KYLRIX_CONFIG = {
  PROJECT_ID: 'kylrix',
  ENDPOINT: process.env.NEXT_PUBLIC_APP_URL || 'https://kylrix.space',
  SYSTEM: { DOMAIN: 'kylrix.space' },
  DATABASE_ID: 'passwordManagerDb',
  DATABASES: {
    NOTE: 'passwordManagerDb',
    CHAT: 'passwordManagerDb',
    VAULT: 'passwordManagerDb',
    FLOW: 'passwordManagerDb',
    PASSWORD_MANAGER: 'passwordManagerDb',
    CONNECT: 'passwordManagerDb',
    KYLRIXFLOW: 'passwordManagerDb',
  },
  TABLES: {
    NOTES: 'notes',
    TASKS: 'tasks',
    EVENTS: 'events',
    TAGS: 'tags',
    CALENDARS: 'calendars',
    CONTEXTS: 'contexts',
    KNOWLEDGE_GRAPH: 'knowledge_graph',
    PATTERNS: 'patterns',
    NOTE: { NOTES: 'notes', COMMENTS: 'comments', REACTIONS: 'reactions', COLLABORATORS: 'collaborators', NOTE_TAGS: 'note_tags', TAGS: 'tags', SUBSCRIPTIONS: 'subscriptions', COUPONS: 'coupons', THREADS: 'threads' },
    CHAT: { CONVERSATIONS: 'conversations', MESSAGES: 'messages', CALL_LINKS: 'call_links', ACCOUNT_EVENTS: 'account_events', PROFILES: 'profiles', EPOCHS: 'epochs', APP_ACTIVITY: 'app_activity_logs', MESSAGE_REACTIONS: 'message_reactions' },
    VAULT: { CREDENTIALS: 'credentials', USER: 'users', KEYCHAIN: 'keychain', TOTP_SECRETS: 'totp_secrets' },
    FLOW: { TASKS: 'tasks', FORMS: 'forms', EVENTS: 'events', GUESTS: 'guests', OBJECTS: 'objects', COLLABORATORS: 'collaborators', AGENTS: 'agents', OAUTH_CONSENT_REQUESTS: 'oauth_consent_requests' },
    PASSWORD_MANAGER: { WALLETS: 'wallets', IDENTITIES: 'identities', KEY_MAPPING: 'key_mapping' },
    CONNECT: { TELEGRAM_CONNECTIONS: 'telegram_connections', CONVERSATIONS: 'conversations', MESSAGES: 'messages' },
  },
  BUCKETS: {
    GENERAL_STORAGE: 'chat_uploads',
    VOICE: 'voice',
    NOTES_ATTACHMENTS: 'notes_attachments',
    CHAT_UPLOADS: 'chat_uploads',
    FORM_ATTACHMENTS: 'form_attachments',
    EVENT_COVERS: 'event_covers',
    SEND_EPHEMERAL: 'send_ephemeral',
    APP_LOGOS: 'app_logos',
  },
};

export const KYLRIX_DATABASE_ID = KYLRIX_CONFIG.DATABASE_ID;
export const KYLRIX_TABLE_ID_ACTIVITY_LOG = 'activity_logs';
export const KYLRIX_AUTH_URI = KYLRIX_CONFIG.ENDPOINT;
