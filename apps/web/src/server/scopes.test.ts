import { describe, expect, it } from 'vitest'
import {
  GEMINI_COMPATIBILITY_SCOPES,
  MCP_COMPATIBILITY_PAT_SCOPES,
  PAT_SCOPES,
} from './scopes'

describe('PAT scopes', () => {
  it('defines unique canonical scopes', () => {
    expect(PAT_SCOPES.length).toBeGreaterThan(20)
    expect(new Set(PAT_SCOPES).size).toBe(PAT_SCOPES.length)
    expect(PAT_SCOPES).toContain('notes:read')
    expect(PAT_SCOPES).toContain('vault:write')
    expect(PAT_SCOPES).toContain('billing:write')
  })

  it('keeps Gemini compatibility scopes separate from PAT scopes', () => {
    expect(GEMINI_COMPATIBILITY_SCOPES).toEqual([
      'ACCESS_VIEW_MANAGE_MCP_CONTENT',
      'SHARE_THROUGH_MCP_CONVERSATION_INFO',
      'TRIGGER_TOOLS_AND_FUNCTION',
    ])
    expect(PAT_SCOPES).not.toContain('ACCESS_VIEW_MANAGE_MCP_CONTENT')
  })

  it('limits MCP compatibility scopes to first-party content access', () => {
    expect(MCP_COMPATIBILITY_PAT_SCOPES).toContain('notes:read')
    expect(MCP_COMPATIBILITY_PAT_SCOPES).toContain('workspaces:read')
    expect(MCP_COMPATIBILITY_PAT_SCOPES.every((scope) => PAT_SCOPES.includes(scope))).toBe(true)
    for (const forbidden of [
      'vault:read',
      'vault:write',
      'pats:read',
      'pats:write',
      'collaborators:read',
      'collaborators:write',
      'security:read',
      'security:write',
      'billing:read',
      'billing:write',
      'agents:write',
      'agents:provision',
      'tools:execute',
      'trash:write',
    ]) {
      expect(MCP_COMPATIBILITY_PAT_SCOPES).not.toContain(forbidden as never)
    }
  })
})
