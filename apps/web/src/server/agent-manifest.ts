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
Actors are agnostic (human, agent, or service). Authentication mirrors the web app's closed methods and is discoverable: call GET /api/v1/auth/status (or MCP actor_auth_status) first to see enabled methods and, with an email, per-account availability such as Telegram sign-in. There is no bootstrap, password signup, Telegram signup, public account-password setup, or public masterPass recovery. Signup uses passwordless email OTP (POST /api/v1/auth/otp/send then /auth/otp/verify; MCP send_email_otp + verify_email_otp): unknown emails create a verified account with personal workspace, managed vault, username, and a one-time full-scope bearer token; existing emails sign in. Existing accounts with a verified Telegram chat can use Telegram OTP sign-in (POST /api/v1/auth/telegram/send then /auth/telegram/verify; MCP send_telegram_otp + verify_telegram_otp). Existing email/password sign-in (POST /api/v1/auth/signin or sign_in_actor) is available only when status reports emailPasswordSignin=true, and password signup is never available. OAuth 2.1 / OIDC (/oauth/authorize with human approval) and device pairing (/api/v1/pairing/request, /verify, /approve, /exchange) work programmatically. Recovery uses email OTP or owner-approved pairing/OAuth.
Payments are fully manageable over HTTP/MCP with platform-owned normalized state: GET /api/v1/billing/status or get_billing_status shows tier and payment summaries; POST /api/v1/billing/claim or claim_billing_coupon applies fully discounted passes immediately; POST /api/v1/billing/checkout or create_billing_checkout starts a provider-hosted card/crypto checkout and returns a payment intent with status, nextAction, hosted url/instructions, amountRemainingUsd, expiresAt, and pollAfterMs. Agents can list/get/refresh/cancel/resume payments via GET /api/v1/billing/payments, GET /api/v1/billing/payments/:id, POST /api/v1/billing/payments/:id/refresh, /cancel, and /resume (MCP list_billing_payments, get_billing_payment, refresh_billing_payment, cancel_billing_payment, resume_billing_payment). Signed provider webhooks are authoritative and idempotent; clients can never mark a payment paid. Follow nextAction and pollAfterMs until the status reaches completed, or handle underpaid/expired/failed/cancelled and resume.
Agents can interact through the high-performance Model Context Protocol (MCP) streamable endpoint at ${site}/mcp or the REST HTTP API at ${site}/api/v1 using Personal Access Tokens (PATs), OAuth tokens, or public email-OTP onboarding.`,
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
      discovery_flow: {
        method: 'GET',
        endpoint: `${site}/api/v1/auth/status`,
        mcp_tool: 'actor_auth_status',
        description:
          'Call first. Reports available signup/signin methods, endpoints and MCP tools, Telegram bot readiness, and (when email is provided) whether an account exists plus availableSigninMethods/availableSignupMethods, Telegram connection state, and a recommended method.',
      },
      email_otp_flow: {
        method: 'POST',
        endpoints: [`${site}/api/v1/auth/otp/send`, `${site}/api/v1/auth/otp/verify`],
        mcp_tools: ['send_email_otp', 'verify_email_otp'],
        description:
          'The only signup method. Sends a 6-digit email code, then verifies it to create a verified account (personal workspace, managed vault, auto username, one-time full-scope token) or sign in an existing account and receive a fresh token. The code is never returned by the API. Recovery works the same way.',
      },
      telegram_otp_flow: {
        method: 'POST',
        endpoints: [`${site}/api/v1/auth/telegram/send`, `${site}/api/v1/auth/telegram/verify`],
        aliases: ['POST /api/v1/auth/otp/send { channel: "telegram" }', 'POST /api/v1/auth/otp/verify { channel: "telegram" }'],
        mcp_tools: ['send_telegram_otp', 'verify_telegram_otp'],
        description:
          'Sign-in only for an existing account with a verified Telegram connection. Sends a hashed, throttled 6-digit code directly to the linked Telegram chat (bypassing notification preferences) and returns a bearer token on verification. Never creates accounts; use actor_auth_status to discover availability.',
      },
      email_password_flow: {
        method: 'POST',
        endpoint: `${site}/api/v1/auth/signin`,
        mcp_tool: 'sign_in_actor',
        description:
          'Existing-account sign-in only, and only when actor_auth_status reports emailPasswordSignin=true. Password signup and account-password setup are permanently disabled; account creation is email OTP only.',
      },
      oauth_pairing_flow: {
        endpoints: [
          `${site}/oauth/authorize`,
          `${site}/api/v1/pairing/request`,
          `${site}/api/v1/pairing/verify`,
          `${site}/api/v1/pairing/approve`,
          `${site}/api/v1/pairing/exchange`,
        ],
        description:
          'Human-approved signup/sign-in/recovery via OAuth 2.1 authorization code + PKCE or device pairing. Approval requires the human owner in a browser session or an authorized token; exchange is one-time.',
      },
      billing_flow: {
        endpoints: [
          `${site}/api/v1/billing/status`,
          `${site}/api/v1/billing/checkout`,
          `${site}/api/v1/billing/claim`,
          `${site}/api/v1/billing/payments`,
          `${site}/api/v1/billing/payments/:id`,
          `${site}/api/v1/billing/payments/:id/refresh`,
          `${site}/api/v1/billing/payments/:id/cancel`,
          `${site}/api/v1/billing/payments/:id/resume`,
        ],
        mcp_tools: [
          'get_billing_status',
          'create_billing_checkout',
          'claim_billing_coupon',
          'list_billing_payments',
          'get_billing_payment',
          'refresh_billing_payment',
          'cancel_billing_payment',
          'resume_billing_payment',
        ],
        description:
          'Normalized platform-owned payment lifecycle wrapping providers (BlockBee crypto, Bachs/Kelviq card, stub): statuses awaiting_payment, confirming, completed, underpaid, expired, failed, cancelled with nextAction, amountRemainingUsd, expiresAt, pollAfterMs, provider/method, hosted url or payment instructions. Signed webhooks are authoritative and idempotent; no client mark-paid path. Agents poll with pollAfterMs, refresh, cancel locally, and resume expired/cancelled checkouts.',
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
        github_docs_url: 'https://github.com/kylrix/kylrix/tree/run/docs',
        rate_limits: {
          unverified: 'legacy unverified accounts only: 8 req/min, 125 req/day; wiped after 6 months inactivity',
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
