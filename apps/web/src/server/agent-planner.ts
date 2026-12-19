import type { AgentToolDescriptor } from './agent-tool-types'

export type AgentPlan =
  | { type: 'reply'; reply: string }
  | { type: 'tools'; query: string; tools: AgentToolDescriptor[] }
  | { type: 'tool'; tool: string; args: Record<string, unknown> }

type ParsedBody = { title: string; body: string }

function splitTitleBody(raw: string): ParsedBody {
  const trimmed = raw.trim()
  const match = trimmed.match(/^([^\n|]+)(?:[\n|]+([\s\S]+))?$/)
  const title = (match?.[1] ?? trimmed).trim().slice(0, 200)
  const body = (match?.[2] ?? '').trim()
  return { title: title || 'Untitled', body }
}

function parseEventArgs(raw: string): Record<string, unknown> {
  const parts = raw
    .split(/\s*\|\s*|\n+/)
    .map((part) => part.trim())
    .filter(Boolean)
  const title = (parts.shift() ?? 'Untitled event').slice(0, 200)
  let startMs = Date.now() + 60 * 60_000
  if (parts.length > 0) {
    const candidate = parts[0]
    const lower = candidate.toLowerCase()
    if (lower === 'tomorrow') {
      startMs = Date.now() + 24 * 60 * 60_000
      parts.shift()
    } else if (lower === 'today') {
      startMs = Date.now() + 60 * 60_000
      parts.shift()
    } else if (/\d/.test(candidate)) {
      const parsed = Date.parse(candidate)
      if (Number.isFinite(parsed)) {
        startMs = parsed
        parts.shift()
      }
    }
  }
  const description = parts.join('\n').trim()
  return {
    title,
    startTime: new Date(startMs).toISOString(),
    ...(description ? { description } : {}),
  }
}

const HELP_MARKDOWN = `**Sidekick commands**

- \`/idea Title | details\` — create an idea or note
- \`/goal Title | details\` — create a goal
- \`/event Title | tomorrow | details\` — create a calendar event
- \`/search words\` — search your ideas, goals, and events
- \`/list <ideas|goals|events|forms|flows|vault|authenticators|sessions|chats|workspaces|tags|trash>\` — list any object type
- \`/vault\` — list vault item names
- \`/tools <query>\` — find any of the available object and action tools
- \`/help\` — show this help

You can also just ask in plain English. Every object and action in Kylrix is exposed as a tool, so Sidekick can create, read, update, delete, search, run flows, manage workspaces, and more.`

function mapListKind(kindRaw: string): string | null {
  const kind = kindRaw.toLowerCase().replace(/s$/, '')
  switch (kind) {
    case 'idea':
    case 'note':
      return 'list_ideas'
    case 'goal':
    case 'task':
      return 'list_goals'
    case 'event':
    case 'calendar':
      return 'list_events'
    case 'form':
      return 'list_forms'
    case 'flow':
    case 'automation':
      return 'list_flows'
    case 'vault':
    case 'secret':
    case 'password':
    case 'env':
      return 'list_vault_items'
    case 'authenticator':
    case 'totp':
    case '2fa':
      return 'list_authenticators'
    case 'session':
    case 'agent':
      return 'list_agent_sessions'
    case 'chat':
      return 'list_chats'
    case 'workspace':
      return 'list_workspaces'
    case 'tag':
      return 'list_tags'
    case 'trash':
      return 'list_trash'
    case 'thread':
      return 'list_threads'
    default:
      return null
  }
}

function listArgsFor(tool: string, filterRaw: string): Record<string, unknown> {
  const filter = filterRaw.trim().toLowerCase()
  switch (tool) {
    case 'list_ideas':
    case 'list_events':
    case 'list_forms':
    case 'list_trash':
      return { limit: 25 }
    case 'list_goals': {
      const status = /in[\s_-]?progress/.test(filter)
        ? 'in_progress'
        : /\bblocked\b/.test(filter)
          ? 'blocked'
          : /\bdone\b|\bcompleted\b/.test(filter)
            ? 'done'
            : /\btodo\b/.test(filter)
              ? 'todo'
              : undefined
      return { limit: 25, ...(status ? { status } : {}) }
    }
    case 'list_flows':
    case 'list_authenticators':
      return { limit: 25 }
    case 'list_vault_items':
      return { format: 'names', limit: 50 }
    case 'list_agent_sessions':
      return { limit: 25 }
    default:
      return {}
  }
}

export function planAgentTurn(prompt: string): AgentPlan | null {
  const raw = prompt.trim()
  if (!raw) return null

  if (raw.startsWith('/')) {
    const match = raw.match(/^\/([a-z?-]+)\b([\s\S]*)$/i)
    if (!match) return null
    const command = match[1].toLowerCase()
    const [, , restPart] = match
    const rest = restPart.trim()

    if (command === 'help' || command === '?' || command === 'commands') {
      return { type: 'reply', reply: HELP_MARKDOWN }
    }
    if (command === 'tools' || command === 'tool') {
      return { type: 'tools', query: rest, tools: [] }
    }
    if (command === 'idea' || command === 'note' || command === 'ideas' || command === 'notes') {
      if (!rest) {
        return { type: 'reply', reply: 'Give me a title: `/idea Title | details`' }
      }
      const parsed = splitTitleBody(rest)
      return {
        type: 'tool',
        tool: 'create_idea',
        args: { title: parsed.title, ...(parsed.body ? { content: parsed.body } : {}) },
      }
    }
    if (command === 'goal' || command === 'task' || command === 'goals' || command === 'tasks') {
      if (!rest) {
        return { type: 'reply', reply: 'Give me a title: `/goal Title | details`' }
      }
      const parsed = splitTitleBody(rest)
      return {
        type: 'tool',
        tool: 'create_goal',
        args: { title: parsed.title, ...(parsed.body ? { description: parsed.body } : {}) },
      }
    }
    if (command === 'event' || command === 'meeting') {
      if (!rest) {
        return {
          type: 'reply',
          reply: 'Give me a title: `/event Title | tomorrow | details`',
        }
      }
      return { type: 'tool', tool: 'create_event', args: parseEventArgs(rest) }
    }
    if (command === 'search' || command === 'find') {
      if (!rest) return { type: 'reply', reply: 'What should I search for? `/search words`' }
      return { type: 'tool', tool: 'search', args: { q: rest } }
    }
    if (command === 'list') {
      const [kind = '', ...restTokens] = rest.split(/\s+/)
      const tool = mapListKind(kind)
      if (!tool) {
        return {
          type: 'reply',
          reply:
            'Choose what to list: `/list ideas`, `/list goals`, `/list events`, `/list forms`, `/list flows`, `/list vault`, `/list authenticators`, `/list sessions`, `/list chats`, `/list workspaces`, `/list tags`, or `/list trash`.',
        }
      }
      return { type: 'tool', tool, args: listArgsFor(tool, restTokens.join(' ')) }
    }
    if (command === 'vault' || command === 'vaults') {
      if (rest.toLowerCase().startsWith('list') || !rest) {
        return { type: 'tool', tool: 'list_vault_items', args: { format: 'names', limit: 50 } }
      }
    }
    if (command === 'whoami' || command === 'profile' || command === 'me') {
      return { type: 'tool', tool: 'whoami', args: {} }
    }
    return null
  }

  if (
    /^(help|what can (you|sidekick) do|show (me )?(your )?(capabilities|commands|tools))[?.!]*$/i.test(
      raw,
    )
  ) {
    return { type: 'reply', reply: HELP_MARKDOWN }
  }

  if (/^(whoami|who am i|show (me )?my profile|my profile|my account)[?.!]*$/i.test(raw)) {
    return { type: 'tool', tool: 'whoami', args: {} }
  }

  const searchMatch = raw.match(/^(?:search|find|look\s+for|look\s+up)\s+(?:for\s+)?(.+)$/i)
  if (searchMatch) {
    return { type: 'tool', tool: 'search', args: { q: searchMatch[1].trim() } }
  }

  const createIdeaMatch = raw.match(
    /^(?:create|add|new|make)\s+(?:an?\s+)?(?:idea|note)\s*[:-]?\s*([\s\S]+)$/i,
  )
  if (createIdeaMatch) {
    const parsed = splitTitleBody(createIdeaMatch[1])
    return {
      type: 'tool',
      tool: 'create_idea',
      args: { title: parsed.title, ...(parsed.body ? { content: parsed.body } : {}) },
    }
  }

  const createGoalMatch = raw.match(
    /^(?:create|add|new|make)\s+(?:a\s+)?(?:goal|task)\s*[:-]?\s*([\s\S]+)$/i,
  )
  if (createGoalMatch) {
    const parsed = splitTitleBody(createGoalMatch[1])
    return {
      type: 'tool',
      tool: 'create_goal',
      args: { title: parsed.title, ...(parsed.body ? { description: parsed.body } : {}) },
    }
  }

  const createEventMatch = raw.match(
    /^(?:create|add|schedule|new|make)\s+(?:an?\s+)?(?:event|meeting|reminder)\s*[:-]?\s*([\s\S]+)$/i,
  )
  if (createEventMatch) {
    return { type: 'tool', tool: 'create_event', args: parseEventArgs(createEventMatch[1]) }
  }

  const listMatch = raw.match(
    /^(?:list|show|view|see)\s+(?:me\s+)?(?:all\s+|my\s+|the\s+)?(ideas?|notes?|goals?|tasks?|events?|calendar|forms?|flows?|automations?|vault|secrets?|passwords?|env|authenticators?|totp|2fa|sessions?|agents?|chats?|workspaces?|tags?|trash|threads?)(?:\s+(.*))?$/i,
  )
  if (listMatch) {
    const tool = mapListKind(listMatch[1])
    if (tool) {
      const [, , filter = ''] = listMatch
      return { type: 'tool', tool, args: listArgsFor(tool, filter) }
    }
  }

  return null
}
