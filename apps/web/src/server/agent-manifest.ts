import { publicOrigin } from './public-origin'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
}

function siteUrl(request: Request): string {
  return publicOrigin(request)
}

function manifest(site: string) {
  return {
    schema_version: '1.0.0',
    name_for_human: 'Kylrix',
    name_for_model: 'kylrix_agentic_os',
    description_for_human:
      'Zero-exposure agent secrets (raw values never enter prompts) and persistent memory for terminal and agentic coding tools.',
    description_for_model: `Kylrix is a local-first workspace for zero-exposure agent secrets (agents and prompts never receive raw values) and persistent memory for coding agents and terminal developers. Default managed accounts can be server-unwrapped until a master password or passkey is set, after which the vault is self-custodial and zero-knowledge.
Agents operate within dedicated, isolated workspaces (isAgentic: true) equipped with full CRUD over persistent notes, milestone goal boards, multi-party realtime discussion threads, dynamic flow automations, and client-encrypted credential vaults.
Actors are agnostic (human, agent, or service). Any caller can instantly create an actor with POST /api/v1/auth/bootstrap or MCP bootstrap_actor: no credentials required; returns accountId, one-time full-scope bearer token, personal workspace, and managed key material. Callers can also sign up or sign in passwordlessly with POST /api/v1/auth/otp/send then /auth/otp/verify, or MCP send_email_otp then verify_email_otp: unknown emails create a verified account with a personal workspace, managed vault, username, and token, while existing emails sign in. Email/password signup/signin (POST /api/v1/auth/signup and /auth/signin, or sign_up_actor / sign_in_actor) is policy-gated; verified actors can set an account login password with POST /api/v1/auth/account/password or set_actor_account_password (min 16 chars). GET /api/v1/auth/status or actor_auth_status reports enabled methods. No username until email verification (send_actor_email_verification / verify_actor_email then claim_actor_username). Verified email also enables Google/GitHub web sign-in to the same account. Unverified actors are limited to 8 req/min + 125/day and wiped after 6 months inactivity. Recovery uses accountId + masterPass via POST /api/v1/auth/recover or MCP recover_actor.
Plans are manageable over HTTP/MCP too: GET /api/v1/billing/status or get_billing_status shows tier and transactions; POST /api/v1/billing/claim or claim_billing_coupon applies fully discounted passes immediately; POST /api/v1/billing/checkout or create_billing_checkout returns a provider-hosted card/crypto payment URL for Pro/Teams (verify a real email first; provider payment completion happens on the hosted page and webhook fulfillment activates the plan).
Agents can interact through the high-performance Model Context Protocol (MCP) streamable endpoint at ${site}/mcp or the REST HTTP API at ${site}/api/v1 using Personal Access Tokens (PATs), OAuth tokens, or instant actor bootstrap.`,
    legal_info_url: `${site}/terms-of-service`,
    privacy_policy_url: `${site}/privacy-policy`,
    pricing_url: `${site}/pricing`,
    refund_policy_url: `${site}/refund-policy`,
    logo_url: `${site}/favicon.ico`,
    feedback_url: `${site}/form/6aae3dab003a7247b90a`,
    b2a_manifest: {
      tagline: 'Zero-exposure agent secrets and persistent memory for agents.',
      architecture: 'B2A-First (Business-to-Agent & Agent-to-Agent)',
      value_proposition: [
        {
          pillar: 'Persistent Agent Workspaces',
          benefit:
            'Isolated execution environments (isAgentic: true) with automatic object stamping, parent/child project hierarchies, and zero data leaks.',
        },
        {
          pillar: 'Agent-Isolated Secrets Vault',
          benefit:
            'Client-side AES-256-GCM encryption for API keys, server secrets, and TOTP seeds; agents never receive raw secrets, and a personal keychain makes the vault zero-knowledge. Default managed accounts can be server-unwrapped until personal setup.',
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
      bootstrap_flow: {
        method: 'POST',
        endpoint: `${site}/api/v1/auth/bootstrap`,
        mcp_tool: 'bootstrap_actor',
        description:
          'Any actor can onboard instantly without pre-existing credentials. Returns accountId, a one-time full-scope bearer token, a personal workspace, and managed key material. Optional masterPass wraps the managed key while keeping managed unlock enabled unless selfCustodialOnly/disableManaged is set. No username until email verification. Unverified actors have 8 req/min + 125/day limits and are wiped after 6 months inactivity. Recovery uses accountId + masterPass via /api/v1/auth/recover or MCP recover_actor.',
        quickstart_command: 'npx skills add kylrix/kylrix --skill mcp --skill api --skill agents',
      },
      email_otp_flow: {
        method: 'POST',
        endpoints: [`${site}/api/v1/auth/otp/send`, `${site}/api/v1/auth/otp/verify`],
        mcp_tools: ['send_email_otp', 'verify_email_otp'],
        description:
          'Passwordless signup and sign-in: send a 6-digit email code, then verify it to either create a verified account (personal workspace, managed vault, auto username, one-time full-scope token) or sign in to an existing account and receive a fresh token. The code is never returned by the API.',
      },
      account_password_flow: {
        method: 'POST',
        endpoint: `${site}/api/v1/auth/account/password`,
        mcp_tool: 'set_actor_account_password',
        description:
          'Authenticated verified actors can set or change an account login password (minimum 16 characters) for POST /api/v1/auth/signin or MCP sign_in_actor. Separate from the vault master password.',
      },
      billing_flow: {
        endpoints: [
          `${site}/api/v1/billing/status`,
          `${site}/api/v1/billing/checkout`,
          `${site}/api/v1/billing/claim`,
        ],
        mcp_tools: ['get_billing_status', 'create_billing_checkout', 'claim_billing_coupon'],
        description:
          'Paid Pro/Teams checkouts return a provider-hosted card/crypto payment URL; provider payment completion and the signed webhook activate the plan (verify a real email first). Fully discounted coupons activate immediately over HTTP/MCP.',
      },
      provisioning_flow: {
        method: 'POST',
        endpoint: `${site}/api/v1/agents/provision`,
        description:
          'Optional legacy flow: human owners generate an Agent Provisioning Key with scope agents:provision so an agent can mint a workspace-scoped runtime PAT.',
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
          unverified: '8 req/min, 125 req/day; wiped after 6 months inactivity',
          free: '30 req/min, 500 req/day',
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
      'vault:zero_exposure_encrypted_credentials_and_totp',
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
        'coding-agents',
        'persistent-memory',
        'zero-exposure-secrets',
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
