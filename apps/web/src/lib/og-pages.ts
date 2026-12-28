export type OgVisual =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'code'
  | 'vault'
  | 'agent'
  | 'workspace'
  | 'settings'
  | 'tags'
  | 'trash'
  | 'plan'
  | 'docs'
  | 'sponsor'
  | 'coupon'
  | 'legal'
  | 'auth'
  | 'profile'
  | 'search'

export type OgPageConfig = {
  title: string
  description: string
  path: string
  ogTitle: string
  eyebrow: string
  headline: string
  blurb: string
  chips: string[]
  accent: [string, string]
  visual: OgVisual
  noindex?: boolean
}

export const OG_PAGES = {
  feed: {
    title: 'Feed · Kylrix',
    description: 'Articles, forms, progress, and updates shared on Kylrix.',
    path: '/feed',
    ogTitle: 'Public updates on Kylrix',
    eyebrow: 'FEED',
    headline: 'What the community is shipping.',
    blurb: 'Articles, forms, events, and progress shared publicly on Kylrix.',
    chips: ['Articles', 'Forms', 'Public updates'],
    accent: ['#F59E0B', '#EC4899'],
    visual: 'tags',
  },
  inbox: {
    title: 'Inbox · Kylrix',
    description: 'Chats with people, agents, workspace channels, and group inboxes.',
    path: '/inbox',
    ogTitle: 'Kylrix Inbox',
    eyebrow: 'INBOX',
    headline: 'Conversations, in one inbox.',
    blurb: 'Chat with teammates and long-running agents with shared memory and context.',
    chips: ['People', 'Agents', 'Workspace channels'],
    accent: ['#8B5CF6', '#3B82F6'],
    visual: 'agent',
    noindex: true,
  },
  ideas: {
    title: 'Ideas · Kylrix',
    description: 'Persistent memory for agents: capture, organize, and share ideas in a local-first workspace.',
    path: '/ideas',
    ogTitle: 'Ideas that stay with you',
    eyebrow: 'IDEAS',
    headline: 'Capture ideas before they disappear.',
    blurb:
      'Rich notes with tags, comments, search, and shareable links — synced when you are ready.',
    chips: ['Local-first', 'Tags & search', 'Share links'],
    accent: ['#A855F7', '#6366F1'],
    visual: 'idea',
  },
  goals: {
    title: 'Goals · Kylrix',
    description: 'Track goals from to-do to done across personal and shared workspaces.',
    path: '/goals',
    ogTitle: 'Goals in motion',
    eyebrow: 'GOALS',
    headline: 'Turn intentions into finished work.',
    blurb:
      'Prioritize what matters, track status and due dates, and keep shared work moving.',
    chips: ['Status tracking', 'Due dates', 'Workspaces'],
    accent: ['#14B8A6', '#22D3EE'],
    visual: 'goal',
  },
  events: {
    title: 'Events · Kylrix',
    description: 'Plan events, schedules, and moments with shareable event pages.',
    path: '/events',
    ogTitle: 'Events, beautifully in place',
    eyebrow: 'EVENTS',
    headline: 'Every moment, in its place.',
    blurb: 'Calendar-ready events with locations, meeting links, and public share pages.',
    chips: ['All-day events', 'Locations', 'Share links'],
    accent: ['#F59E0B', '#FB7185'],
    visual: 'event',
  },
  forms: {
    title: 'Forms · Kylrix',
    description: 'Build forms, collect responses, and share polished public forms.',
    path: '/forms',
    ogTitle: 'Forms that feel effortless',
    eyebrow: 'FORMS',
    headline: 'Ask better. Collect cleaner answers.',
    blurb: 'Multi-step forms with structured fields, public links, and responses in one place.',
    chips: ['Multi-step', 'Structured fields', 'Responses'],
    accent: ['#22D3EE', '#3B82F6'],
    visual: 'form',
  },
  flows: {
    title: 'Flows · Kylrix',
    description: 'Automate your workspace with triggers, steps, and shareable flows.',
    path: '/flows',
    ogTitle: 'Automations that keep running',
    eyebrow: 'FLOWS',
    headline: 'Automations that run while you are away.',
    blurb: 'Compose triggers and steps, install shared flows, and watch them work.',
    chips: ['Triggers', 'Steps', 'Discover'],
    accent: ['#8B5CF6', '#EC4899'],
    visual: 'flow',
  },
  codes: {
    title: 'Auth codes · Kylrix',
    description: 'Keep one-time authenticator codes alongside your workspace.',
    path: '/codes',
    ogTitle: 'One-time codes, without the clutter',
    eyebrow: 'AUTH CODES',
    headline: 'One-time codes, without the clutter.',
    blurb:
      'Keep authenticator codes alongside your workspace — share them securely when needed.',
    chips: ['TOTP', 'Live codes', 'Secure shares'],
    accent: ['#10B981', '#22D3EE'],
    visual: 'code',
  },
  vault: {
    title: 'Vault · Kylrix',
    description:
      'Zero-exposure agent secrets: credentials stay encrypted on your device and never reach agent prompts. Default managed accounts can be server-unwrapped until you set a master password or passkey, then zero-knowledge.',
    path: '/vault',
    ogTitle: 'Secrets agents never see',
    eyebrow: 'VAULT',
    headline: 'Secrets that stay on your side.',
    blurb:
      'API keys, tokens, and one-time codes with private share links and zero-exposure to agents; personal-key vaults are zero-knowledge.',
    chips: ['Argon2id', 'AES-256-GCM', 'Personal key'],
    accent: ['#10B981', '#6366F1'],
    visual: 'vault',
  },
  agents: {
    title: 'Agent Inbox · Kylrix',
    description: 'Persistent memory and an inbox for long-running coding agents.',
    path: '/agents',
    ogTitle: 'Persistent memory for agents',
    eyebrow: 'AGENT INBOX',
    headline: 'Long-running agent work, all in one place.',
    blurb:
      'Keep persistent memory, checkpoints, and shared conversations across Claude Code, Codex, Cursor, and VS Code.',
    chips: ['Persistent memory', 'Checkpoints', 'MCP'],
    accent: ['#8B5CF6', '#3B82F6'],
    visual: 'agent',
  },
  workspaces: {
    title: 'Workspaces · Kylrix',
    description: 'Shared persistent memory and secrets for teams shipping with agents.',
    path: '/workspaces',
    ogTitle: 'Shared memory and secrets',
    eyebrow: 'WORKSPACES',
    headline: 'Shared context that travels with your team.',
    blurb:
      'Keep persistent memory, ideas, goals, flows, and secrets aligned in one shared space.',
    chips: ['Shared memory', 'Members', 'Invites'],
    accent: ['#3B82F6', '#22D3EE'],
    visual: 'workspace',
  },
  settings: {
    title: 'Settings · Kylrix',
    description: 'Manage your profile, agent keys, workspace preferences, and billing.',
    path: '/settings',
    ogTitle: 'Your Kylrix settings',
    eyebrow: 'SETTINGS',
    headline: 'Tune your workspace to work your way.',
    blurb: 'Profiles, agent keys, integrations, security, and billing in one place.',
    chips: ['Agent keys', 'Profile', 'Preferences'],
    accent: ['#6366F1', '#A855F7'],
    visual: 'settings',
  },
  tags: {
    title: 'Tags · Kylrix',
    description: 'Browse and organize tags across ideas and goals.',
    path: '/tags',
    ogTitle: 'Tags and organization',
    eyebrow: 'TAGS',
    headline: 'Find related work at a glance.',
    blurb: 'Browse every tag across ideas and goals, then jump straight into the context.',
    chips: ['Ideas', 'Goals', 'Quick filters'],
    accent: ['#EC4899', '#8B5CF6'],
    visual: 'tags',
  },
  trash: {
    title: 'Trash · Kylrix',
    description: 'Review and recover recently deleted items.',
    path: '/trash',
    ogTitle: 'Trash and recovery',
    eyebrow: 'TRASH',
    headline: 'A safety net for deleted work.',
    blurb: 'Review recently deleted items, restore them, or clear them out for good.',
    chips: ['Restore', 'Purge', 'Recoverable'],
    accent: ['#F59E0B', '#EC4899'],
    visual: 'trash',
  },
  pricing: {
    title: 'Pricing · Kylrix',
    description:
      'Simple plans for secrets agents never receive and persistent memory for terminal agents. Start free; upgrade for higher limits.',
    path: '/pricing',
    ogTitle: 'Kylrix pricing',
    eyebrow: 'PRICING',
    headline: 'Secrets agents never see and persistent memory, priced for builders.',
    blurb:
      'Start free with a personal-key vault, sync, and MCP access. Pro and Teams add higher limits, flows, and security controls.',
    chips: ['Free forever', 'Pro $12/mo', 'Teams $60/mo'],
    accent: ['#6366F1', '#22D3EE'],
    visual: 'plan',
  },
  docs: {
    title: 'Docs · Kylrix',
    description:
      'Give terminal agents zero-exposure agent secrets and persistent memory with the REST API, MCP server, CLI, and OAuth 2.1.',
    path: '/docs',
    ogTitle: 'Kylrix developer docs',
    eyebrow: 'DEVELOPERS',
    headline: 'Secrets agents never see and persistent memory for every agent.',
    blurb:
      'Connect Claude Code, Codex, Cursor, VS Code, or your own daemon through REST, native MCP, PATs, scoped keys, and OAuth 2.1.',
    chips: ['REST API', 'MCP server', 'OAuth 2.1'],
    accent: ['#22D3EE', '#6366F1'],
    visual: 'docs',
  },
  sponsor: {
    title: 'Sponsor Kylrix',
    description:
      'Back open-source agent-isolated secrets and persistent memory for terminal agents.',
    path: '/sponsor',
    ogTitle: 'Sponsor Kylrix',
    eyebrow: 'SPONSOR',
    headline: 'Back open-source agent memory and secrets.',
    blurb:
      'Sponsorship keeps Kylrix independent and funds agent-isolated secrets, persistent memory, and MCP features the community needs.',
    chips: ['Open source', 'AGPL-3.0', 'Community'],
    accent: ['#EC4899', '#F59E0B'],
    visual: 'sponsor',
  },
  privacy: {
    title: 'Privacy · Kylrix',
    description: 'How Kylrix handles data across hosted cloud and self-hosted deployments.',
    path: '/privacy-policy',
    ogTitle: 'Kylrix privacy policy',
    eyebrow: 'LEGAL',
    headline: 'Privacy, written plainly.',
    blurb: 'How data is handled across hosted cloud and self-hosted Kylrix deployments.',
    chips: ['Cloud vs self-host', 'Encrypted vault', 'Your control'],
    accent: ['#6366F1', '#14B8A6'],
    visual: 'legal',
  },
  terms: {
    title: 'Terms · Kylrix',
    description: 'The terms for using Kylrix software and hosted services.',
    path: '/terms-of-service',
    ogTitle: 'Kylrix terms of service',
    eyebrow: 'LEGAL',
    headline: 'Clear terms for using Kylrix.',
    blurb: 'The agreement covering Kylrix software, cloud services, and self-hosting.',
    chips: ['Cloud service', 'Self-hosting', 'Fair use'],
    accent: ['#6366F1', '#14B8A6'],
    visual: 'legal',
  },
  refunds: {
    title: 'Refunds · Kylrix',
    description: 'Refund and billing policies for Kylrix paid plans.',
    path: '/refund-policy',
    ogTitle: 'Kylrix refund policy',
    eyebrow: 'LEGAL',
    headline: 'Billing without surprises.',
    blurb: 'Refund and billing policies for Kylrix paid plans and sponsorship.',
    chips: ['14-day window', 'Card & crypto', 'Support'],
    accent: ['#6366F1', '#14B8A6'],
    visual: 'legal',
  },
  signin: {
    title: 'Sign in · Kylrix',
    description:
      'Sign in to sync your persistent agent memory and agent-isolated vault across terminals and editors.',
    path: '/login',
    ogTitle: 'Sign in to Kylrix',
    eyebrow: 'WELCOME BACK',
    headline: 'Step into your agent workspace.',
    blurb:
      'Sign in to sync your persistent memory and personal-key secrets across terminals and editors.',
    chips: ['Passkeys', 'OAuth', 'Email'],
    accent: ['#6366F1', '#A855F7'],
    visual: 'auth',
  },
  signup: {
    title: 'Sign in · Kylrix',
    description:
      'Sign in to sync your persistent agent memory and agent-isolated vault across terminals and editors.',
    path: '/sign-in',
    ogTitle: 'Sign in to Kylrix',
    eyebrow: 'WELCOME BACK',
    headline: 'Step into your agent workspace.',
    blurb:
      'Sign in to sync your persistent memory and personal-key secrets across terminals and editors.',
    chips: ['Passkeys', 'OAuth', 'Email'],
    accent: ['#6366F1', '#A855F7'],
    visual: 'auth',
  },
  pair: {
    title: 'Pair a device · Kylrix',
    description:
      'Securely connect the Kylrix CLI, VS Code extension, or terminal agent to your persistent memory and vault.',
    path: '/pair',
    ogTitle: 'Pair a device with Kylrix',
    eyebrow: 'DEVICE PAIRING',
    headline: 'Connect your editor in seconds.',
    blurb:
      'Approve a device from your account, then let the Kylrix CLI or VS Code extension sync your memory and secrets.',
    chips: ['CLI', 'VS Code', 'Secure approval'],
    accent: ['#22D3EE', '#6366F1'],
    visual: 'auth',
  },
  connectDiscord: {
    title: 'Connect Discord · Kylrix',
    description: 'Bring Kylrix ideas, goals, and notifications into Discord.',
    path: '/connect/discord',
    ogTitle: 'Connect Kylrix to Discord',
    eyebrow: 'DISCORD',
    headline: 'Your workspace, inside Discord.',
    blurb: 'Capture and search Kylrix context from the servers where your team already talks.',
    chips: ['Slash commands', 'Notifications', 'Server tools'],
    accent: ['#5865F2', '#8B5CF6'],
    visual: 'auth',
  },
  connectTelegram: {
    title: 'Connect Telegram · Kylrix',
    description: 'Capture ideas and check goals from Telegram.',
    path: '/connect/telegram',
    ogTitle: 'Connect Kylrix to Telegram',
    eyebrow: 'TELEGRAM',
    headline: 'Your workspace, one message away.',
    blurb: 'Capture ideas, track goals, and search context without leaving Telegram.',
    chips: ['Quick capture', 'Search', 'Token pairing'],
    accent: ['#0088CC', '#22D3EE'],
    visual: 'auth',
  },
  consent: {
    title: 'Allow access · Kylrix',
    description: 'Review an application request before granting OAuth access.',
    path: '/oauth/consent',
    ogTitle: 'Review OAuth access',
    eyebrow: 'OAUTH CONSENT',
    headline: 'Review access before you approve.',
    blurb: 'See exactly which scopes an application is requesting before granting access.',
    chips: ['Scoped access', 'PKCE', 'Revocable'],
    accent: ['#6366F1', '#22D3EE'],
    visual: 'auth',
  },
  checkout: {
    title: 'Checkout · Kylrix',
    description: 'Upgrade your Kylrix workspace with Pro or Teams.',
    path: '/billing/checkout',
    ogTitle: 'Upgrade Kylrix',
    eyebrow: 'CHECKOUT',
    headline: 'More room for your workspace.',
    blurb: 'Unlock higher limits, automations, managed AI, and team security controls.',
    chips: ['Pro', 'Teams', 'Card & crypto'],
    accent: ['#6366F1', '#22D3EE'],
    visual: 'plan',
  },
  subscription: {
    title: 'Subscription · Kylrix',
    description: 'Your Kylrix plan and billing status.',
    path: '/billing/success',
    ogTitle: 'Your Kylrix subscription',
    eyebrow: 'SUBSCRIPTION',
    headline: 'Your workspace is ready for more.',
    blurb: 'Review your plan, understand what is included, and jump back into your workspace.',
    chips: ['Plan status', 'Receipts', 'Manage billing'],
    accent: ['#6366F1', '#22D3EE'],
    visual: 'plan',
  },
  coupon: {
    title: 'Access pass · Kylrix',
    description: 'Redeem a Kylrix access pass for a paid plan.',
    path: '/billing/coupon',
    ogTitle: 'Kylrix access pass',
    eyebrow: 'ACCESS PASS',
    headline: 'A pass to unlock more Kylrix.',
    blurb: 'Redeem an access pass on your account to unlock a Kylrix plan.',
    chips: ['Plans', 'Access pass', 'Account'],
    accent: ['#EC4899', '#F59E0B'],
    visual: 'coupon',
  },
  join: {
    title: 'Join workspace · Kylrix',
    description: 'You are invited to a shared workspace on Kylrix.',
    path: '/join',
    ogTitle: 'Join a workspace on Kylrix',
    eyebrow: 'WORKSPACE INVITE',
    headline: 'You have been invited to a workspace.',
    blurb: 'Open the link, sign in, and join the team’s ideas, goals, and flows.',
    chips: ['Shared workspace', 'Ideas', 'Goals'],
    accent: ['#3B82F6', '#22D3EE'],
    visual: 'workspace',
  },
  workspace: {
    title: 'Workspace · Kylrix',
    description: 'Shared persistent memory and agent-isolated secrets on Kylrix.',
    path: '/workspace',
    ogTitle: 'A shared workspace on Kylrix',
    eyebrow: 'SHARED WORKSPACE',
    headline: 'Shared memory and secrets for your agents.',
    blurb:
      'Bring persistent memory, ideas, goals, events, flows, and secrets together with your team.',
    chips: ['Shared memory', 'Local-first', 'Private'],
    accent: ['#3B82F6', '#22D3EE'],
    visual: 'workspace',
  },
  app: {
    title: 'Opening workspace · Kylrix',
    description:
      'Opening your Kylrix workspace for agent-isolated secrets and persistent memory.',
    path: '/app',
    ogTitle: 'Kylrix workspace',
    eyebrow: 'KYLRIX',
    headline: 'Opening your agent workspace.',
    blurb:
      'Persistent memory, ideas, goals, forms, flows, and secrets in one local-first workspace for agents.',
    chips: ['Zero-exposure to agents', 'Persistent memory', 'Local-first'],
    accent: ['#6366F1', '#22D3EE'],
    visual: 'workspace',
  },
  admin: {
    title: 'Admin · Kylrix',
    description: 'Kylrix administration console.',
    path: '/admin',
    ogTitle: 'Kylrix admin',
    eyebrow: 'ADMIN',
    headline: 'Workspace administration.',
    blurb: 'Operational controls for the hosted Kylrix service.',
    chips: ['Admin', 'Operations', 'Restricted'],
    accent: ['#F59E0B', '#EC4899'],
    visual: 'settings',
    noindex: true,
  },
} as const satisfies Record<string, OgPageConfig>

export type OgPageKey = keyof typeof OG_PAGES

export const OG_PAGE_SLUGS = Object.keys(OG_PAGES) as OgPageKey[]
