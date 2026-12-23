import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  publicOrigin: vi.fn((request: Request) => new URL(request.url).origin),
}))

vi.mock('./public-origin', () => ({ publicOrigin: mocks.publicOrigin }))

import { agentManifest, agentManifestOptions } from './agent-manifest'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('agentManifest', () => {
  it('returns a complete manifest with CORS and cache headers', async () => {
    const response = agentManifest(new Request('https://kylrix.example/api/agent'))
    expect(mocks.publicOrigin).toHaveBeenCalledTimes(1)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS')
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('cache-control')).toContain('max-age=3600')

    const body = await response.json()
    expect(body.schema_version).toBe('1.0.0')
    expect(body.name_for_human).toBe('Kylrix')
    expect(body.name_for_model).toBe('kylrix_agentic_os')
    expect(body.description_for_model).toContain('https://kylrix.example/mcp')
    expect(body.description_for_model).toContain('https://kylrix.example/api/v1')
    expect(body.legal_info_url).toBe('https://kylrix.example/terms-of-service')
    expect(body.privacy_policy_url).toBe('https://kylrix.example/privacy-policy')
    expect(body.pricing_url).toBe('https://kylrix.example/pricing')
    expect(body.refund_policy_url).toBe('https://kylrix.example/refund-policy')
    expect(body.logo_url).toBe('https://kylrix.example/favicon.ico')
    expect(body.feedback_url).toBe('https://kylrix.example/form/6aae3dab003a7247b90a')
    expect(body.b2a_manifest.value_proposition).toHaveLength(4)
    expect(body.authentication.bootstrap_flow.endpoint).toBe(
      'https://kylrix.example/api/v1/auth/bootstrap',
    )
    expect(body.authentication.provisioning_flow.endpoint).toBe(
      'https://kylrix.example/api/v1/agents/provision',
    )
    expect(body.interfaces.mcp.url).toBe('https://kylrix.example/mcp')
    expect(body.interfaces.rest_api.base_url).toBe('https://kylrix.example/api/v1')
    expect(body.interfaces.skills_registry.install).toContain('npx skills add kylrix/kylrix')
    expect(body.metadata.tags).toContain('mcp-server')
  })
})

describe('agentManifestOptions', () => {
  it('returns an empty preflight response', async () => {
    const response = agentManifestOptions()
    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-max-age')).toBe('86400')
    expect(response.headers.get('access-control-allow-headers')).toBe(
      'content-type, authorization',
    )
  })
})
