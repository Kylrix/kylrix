export const PAT_SCOPES = [
  'profile:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'forms:read',
  'forms:write',
  'events:read',
  'events:write',
  'flows:read',
  'flows:write',
  'flows:install',
  'vault:read',
  'vault:write',
  'objects:read',
  'objects:write',
  'tools:execute',
  'pats:read',
  'pats:write',
  'workspaces:read',
  'workspaces:write',
  'collaborators:read',
  'collaborators:write',
  'security:read',
  'security:write',
  'chats:read',
  'chats:write',
  'agents:read',
  'agents:write',
  'agents:harness',
  'agents:provision',
  'moments:read',
  'moments:write',
  'tags:read',
  'tags:write',
  'trash:read',
  'trash:write',
  'billing:read',
  'billing:write',
] as const

export type PatScope = (typeof PAT_SCOPES)[number]

// Scopes requested by Google Gemini connected apps. Gemini rejects servers
// that do not accept these in dynamic client registration / authorize.
export const GEMINI_COMPATIBILITY_SCOPES = [
  'ACCESS_VIEW_MANAGE_MCP_CONTENT',
  'SHARE_THROUGH_MCP_CONVERSATION_INFO',
  'TRIGGER_TOOLS_AND_FUNCTION',
] as const

export type GeminiCompatibilityScope = (typeof GEMINI_COMPATIBILITY_SCOPES)[number]

// OAuth tokens carrying Gemini compatibility scopes get only first-party
// workspace content access. Secrets, tokens, collaborators, security, billing,
// admin, and destructive tools require an explicit user consent on their own
// scopes — a vendor compatibility label is never authority to grant them.
export const MCP_COMPATIBILITY_PAT_SCOPES: PatScope[] = [
  'profile:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'events:read',
  'events:write',
  'forms:read',
  'forms:write',
  'flows:read',
  'flows:write',
  'chats:read',
  'chats:write',
  'tags:read',
  'tags:write',
  'moments:read',
  'moments:write',
  'objects:read',
  'workspaces:read',
  'agents:read',
]
