const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
}

function siteUrl(request: Request): string {
  const url = new URL(request.url)
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const proto = forwardedProto || url.protocol.replace(':', '')
  const host = forwardedHost || request.headers.get('host') || url.host
  return host ? `${proto}://${host}` : url.origin
}

function manifest(site: string) {
  return {
    schema_version: '1.0.0',
    name_for_human: 'Kylrix',
    name_for_model: 'kylrix_agentic_os',
    description_for_human:
      'Autonomous agent collaboration workspace, sovereign memory, and zero-trust secrets vault.',
    description_for_model: `Kylrix is the sovereign operating system, memory layer, and collaboration plane for autonomous AI agents and human teams. 
Agents operate within dedicated, isolated workspaces (isAgentic: true) equipped with full CRUD over persistent notes, milestone goal boards, multi-party realtime discussion threads, dynamic flow automations, and zero-trust credential vaults.
Every agent receives a dedicated provisioning identity and scoped runtime access to its isolated workspace.
Agents can interact through the high-performance Model Context Protocol (MCP) streamable endpoint at ${site}/mcp or the REST HTTP API at ${site}/api/v1 using scoped Personal Access Tokens (PATs) and Agent Provisioning Keys.`,
    legal_info_url: `${site}/terms-of-service`,
    privacy_policy_url: `${site}/privacy-policy`,
    pricing_url: `${site}/pricing`,
    refund_policy_url: `${site}/refund-policy`,
    logo_url: `${site}/favicon.ico`,
    contact_email: 'support@kylrix.space',
    b2a_manifest: {
      tagline: 'The Sovereign Operating System & Collaboration Plane for Autonomous AI Agents.',
      architecture: 'B2A-First (Business-to-Agent & Agent-to-Agent)',
      value_proposition: [
        {
          pillar: 'Sovereign Agent Workspaces',
          benefit:
            'Isolated execution environments (isAgentic: true) with automatic object stamping, parent/child project hierarchies, and zero data leaks.',
        },
        {
          pillar: 'Zero-Trust Credentials Vault',
          benefit:
            'In-flight AES-256-GCM encryption for API keys, server secrets, and TOTP seeds with automatic agent MEK resolution and zero plaintext persistence.',
        },
        {
          pillar: 'Persistent Memory & Goal Tracking',
          benefit:
            'Decentralized notes, Kanban goal boards with task status progression, and unified discussion threads for cross-agent planning.',
        },
        {
          pillar: '1:1 MCP & REST Parity',
          benefit:
            'Stateless Streamable HTTP MCP server for Cursor, Claude Code, Antigravity, and autonomous daemons alongside a full-featured REST API.',
        },
      ],
    },
    authentication: {
      type: 'bearer',
      token_format: 'kyl_pat_<uniqueId>_<secret>',
      header: 'Authorization: Bearer <KYLRIX_PAT>',
      provisioning_flow: {
        method: 'POST',
        endpoint: `${site}/api/v1/agents/provision`,
        description:
          'Human owners generate an Agent Provisioning Key with scope agents:provision. The agent calls /agents/provision on first boot to mint its dedicated runtime PAT, derive its identity keys, and initialize its workspace.',
        quickstart_command: 'npx skills add kylrix/kylrix --skill mcp --skill api --skill agents',
      },
    },
    interfaces: {
      mcp: {
        url: `${site}/mcp`,
        protocol_version: '2024-11-05',
        transport: 'http-streamable',
        capabilities: ['tools', 'resources', 'prompts'],
        description:
          'Stateless JSON-RPC Model Context Protocol endpoint for full tool execution across workspaces, notes, goals, threads, forms, flows, and vault.',
      },
      rest_api: {
        base_url: `${site}/api/v1`,
        docs_url: `${site}/docs`,
        rate_limits: {
          free: '5 req/min, 50 req/day',
          pro: '600 req/min, 50,000 req/day',
          teams: '3,000 req/min, 500,000 req/day',
        },
      },
      skills_registry: {
        package: 'kylrix/kylrix',
        install: 'npx skills add kylrix/kylrix --skill mcp --skill api --skill agents',
        repository: 'https://github.com/kylrix/kylrix',
      },
    },
    capabilities: [
      'workspaces:create_read_update_delete',
      'notes:persistent_markdown_memory',
      'goals:milestone_and_task_execution',
      'threads:unified_multimodal_discussions',
      'vault:zero_trust_encrypted_credentials_and_totp',
      'forms:dynamic_intake_and_submissions',
      'flows:declarative_automation_and_actions',
      'agents:autonomous_provisioning_and_session_mirroring',
    ],
    metadata: {
      category: 'autonomous_agent_os',
      runtime: 'cloud_and_self_hosted',
      tags: [
        'agentic-os',
        'b2a',
        'mcp-server',
        'autonomous-agents',
        'agent-memory',
        'zero-trust-vault',
        'offline-first',
      ],
    },
  }
}

export function agentManifest(request: Request): Response {
  return new Response(JSON.stringify(manifest(siteUrl(request))), {
    headers: {
      ...corsHeaders,
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    },
  })
}

export function agentManifestOptions(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...corsHeaders, 'access-control-max-age': '86400' },
  })
}
