import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { planAgentTurn } from './agent-planner'

describe('planAgentTurn', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-10T12:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns null for blank, malformed, and unrecognized input', () => {
    expect(planAgentTurn('')).toBeNull()
    expect(planAgentTurn('   ')).toBeNull()
    expect(planAgentTurn('/')).toBeNull()
    expect(planAgentTurn('/unknown thing')).toBeNull()
    expect(planAgentTurn('/vault dump stuff')).toBeNull()
    expect(planAgentTurn('unrelated plain text')).toBeNull()
  })

  it('handles slash help, tools, idea, and goal commands', () => {
    const help = planAgentTurn('/help')
    expect(help?.type).toBe('reply')
    expect((help as { reply: string }).reply).toContain('Sidekick commands')
    expect(planAgentTurn('/?')).toBeNull()
    expect(planAgentTurn('/commands')).toEqual(help)

    expect(planAgentTurn('/tools find ideas')).toEqual({
      type: 'tools',
      query: 'find ideas',
      tools: [],
    })
    expect(planAgentTurn('/tool')).toEqual({ type: 'tools', query: '', tools: [] })

    expect(planAgentTurn('/idea')).toEqual({
      type: 'reply',
      reply: 'Give me a title: `/idea Title | details`',
    })
    expect(planAgentTurn('/note Title | details')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Title', content: 'details' },
    })
    expect(planAgentTurn('/ideas Title\nline one\nline two')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Title', content: 'line one\nline two' },
    })
    expect(planAgentTurn('/notes Just title')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Just title' },
    })
    expect(planAgentTurn('/idea | body')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: '| body' },
    })

    expect(planAgentTurn('/goal')).toEqual({
      type: 'reply',
      reply: 'Give me a title: `/goal Title | details`',
    })
    expect(planAgentTurn('/task Goal | desc')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal', description: 'desc' },
    })
    expect(planAgentTurn('/goals Goal')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal' },
    })
    expect(planAgentTurn('/tasks Goal')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal' },
    })
  })

  it('parses event arguments across relative, absolute, invalid, and empty parts', () => {
    expect(planAgentTurn('/event')).toEqual({
      type: 'reply',
      reply: 'Give me a title: `/event Title | tomorrow | details`',
    })
    expect(planAgentTurn('/event Meeting')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Meeting',
        startTime: '2026-05-10T13:00:00.000Z',
      },
    })
    expect(planAgentTurn('/meeting Sync | tomorrow | notes')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Sync',
        startTime: '2026-05-11T12:00:00.000Z',
        description: 'notes',
      },
    })
    expect(planAgentTurn('/event Today | today')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Today',
        startTime: '2026-05-10T13:00:00.000Z',
      },
    })
    expect(planAgentTurn('/event Launch | 2026-06-01T09:30:00Z | agenda')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Launch',
        startTime: '2026-06-01T09:30:00.000Z',
        description: 'agenda',
      },
    })
    expect(planAgentTurn('/event Launch | 99-not-a-date | agenda')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Launch',
        startTime: '2026-05-10T13:00:00.000Z',
        description: '99-not-a-date\nagenda',
      },
    })
    expect(planAgentTurn('/event Launch | next week | agenda')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Launch',
        startTime: '2026-05-10T13:00:00.000Z',
        description: 'next week\nagenda',
      },
    })
    expect(planAgentTurn('/event ||')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: {
        title: 'Untitled event',
        startTime: '2026-05-10T13:00:00.000Z',
      },
    })
  })

  it('handles search, list, vault, and whoami slash commands', () => {
    expect(planAgentTurn('/search')).toEqual({
      type: 'reply',
      reply: 'What should I search for? `/search words`',
    })
    expect(planAgentTurn('/find alpha beta')).toEqual({
      type: 'tool',
      tool: 'search',
      args: { q: 'alpha beta' },
    })
    expect(planAgentTurn('/search words')).toEqual({
      type: 'tool',
      tool: 'search',
      args: { q: 'words' },
    })

    expect(planAgentTurn('/list')).toEqual({
      type: 'reply',
      reply:
        'Choose what to list: `/list ideas`, `/list goals`, `/list events`, `/list forms`, `/list flows`, `/list vault`, `/list authenticators`, `/list sessions`, `/list chats`, `/list workspaces`, `/list tags`, or `/list trash`.',
    })
    expect(planAgentTurn('/list unknown')).toEqual(planAgentTurn('/list'))

    const kinds: Array<[string, string, Record<string, unknown>]> = [
      ['ideas', 'list_ideas', { limit: 25 }],
      ['ideas', 'list_ideas', { limit: 25 }],
      ['notes', 'list_ideas', { limit: 25 }],
      ['goals', 'list_goals', { limit: 25 }],
      ['tasks', 'list_goals', { limit: 25 }],
      ['events', 'list_events', { limit: 25 }],
      ['calendars', 'list_events', { limit: 25 }],
      ['forms', 'list_forms', { limit: 25 }],
      ['flows', 'list_flows', { limit: 25 }],
      ['automations', 'list_flows', { limit: 25 }],
      ['vault', 'list_vault_items', { format: 'names', limit: 50 }],
      ['secrets', 'list_vault_items', { format: 'names', limit: 50 }],
      ['passwords', 'list_vault_items', { format: 'names', limit: 50 }],
      ['env', 'list_vault_items', { format: 'names', limit: 50 }],
      ['authenticators', 'list_authenticators', { limit: 25 }],
      ['totp', 'list_authenticators', { limit: 25 }],
      ['2fa', 'list_authenticators', { limit: 25 }],
      ['sessions', 'list_agent_sessions', { limit: 25 }],
      ['agents', 'list_agent_sessions', { limit: 25 }],
      ['chats', 'list_chats', {}],
      ['workspaces', 'list_workspaces', {}],
      ['tags', 'list_tags', {}],
      ['trash', 'list_trash', { limit: 25 }],
      ['threads', 'list_threads', {}],
    ]
    for (const [kind, tool, args] of kinds) {
      expect(planAgentTurn(`/list ${kind}`)).toEqual({ type: 'tool', tool, args })
    }

    expect(planAgentTurn('/list goals in progress')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'in_progress' },
    })
    expect(planAgentTurn('/list goals in_progress')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'in_progress' },
    })
    expect(planAgentTurn('/list goals blocked')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'blocked' },
    })
    expect(planAgentTurn('/list goals done')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'done' },
    })
    expect(planAgentTurn('/list goals completed')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'done' },
    })
    expect(planAgentTurn('/list goals todo')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'todo' },
    })

    expect(planAgentTurn('/vault')).toEqual({
      type: 'tool',
      tool: 'list_vault_items',
      args: { format: 'names', limit: 50 },
    })
    expect(planAgentTurn('/vaults list')).toEqual({
      type: 'tool',
      tool: 'list_vault_items',
      args: { format: 'names', limit: 50 },
    })
    expect(planAgentTurn('/whoami')).toEqual({ type: 'tool', tool: 'whoami', args: {} })
    expect(planAgentTurn('/profile')).toEqual({ type: 'tool', tool: 'whoami', args: {} })
    expect(planAgentTurn('/me')).toEqual({ type: 'tool', tool: 'whoami', args: {} })
  })

  it('handles plain English help, whoami, search, create, and list intents', () => {
    const help = planAgentTurn('what can you do?')
    expect(help?.type).toBe('reply')
    expect(planAgentTurn('help') ).toEqual(help)
    expect(planAgentTurn('show capabilities')).toEqual(help)
    expect(planAgentTurn('Show me Sidekick do?')).toBeNull()
    expect(planAgentTurn('show your tools!')).toEqual(help)
    expect(planAgentTurn('what can sidekick do')).toEqual(help)

    expect(planAgentTurn('whoami?')).toEqual({ type: 'tool', tool: 'whoami', args: {} })
    expect(planAgentTurn('who am i')).toEqual({ type: 'tool', tool: 'whoami', args: {} })
    expect(planAgentTurn('show me my profile')).toEqual({
      type: 'tool',
      tool: 'whoami',
      args: {},
    })
    expect(planAgentTurn('my profile')).toEqual({ type: 'tool', tool: 'whoami', args: {} })
    expect(planAgentTurn('my account')).toEqual({ type: 'tool', tool: 'whoami', args: {} })

    expect(planAgentTurn('search for cats')).toEqual({
      type: 'tool',
      tool: 'search',
      args: { q: 'cats' },
    })
    expect(planAgentTurn('find dogs')).toEqual({
      type: 'tool',
      tool: 'search',
      args: { q: 'dogs' },
    })
    expect(planAgentTurn('look for birds')).toEqual({
      type: 'tool',
      tool: 'search',
      args: { q: 'birds' },
    })
    expect(planAgentTurn('look up fish')).toEqual({
      type: 'tool',
      tool: 'search',
      args: { q: 'fish' },
    })

    expect(planAgentTurn('create an idea Alpha | body')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Alpha', content: 'body' },
    })
    expect(planAgentTurn('add note Beta')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Beta' },
    })
    expect(planAgentTurn('new idea: Gamma')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Gamma' },
    })
    expect(planAgentTurn('make an idea Delta')).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'Delta' },
    })

    expect(planAgentTurn('create a goal Goal | desc')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal', description: 'desc' },
    })
    expect(planAgentTurn('add task Goal')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal' },
    })
    expect(planAgentTurn('new goal Goal')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal' },
    })
    expect(planAgentTurn('make a task Goal')).toEqual({
      type: 'tool',
      tool: 'create_goal',
      args: { title: 'Goal' },
    })

    expect(planAgentTurn('schedule an event Meeting')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: { title: 'Meeting', startTime: '2026-05-10T13:00:00.000Z' },
    })
    expect(planAgentTurn('create a meeting Meeting | tomorrow')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: { title: 'Meeting', startTime: '2026-05-11T12:00:00.000Z' },
    })
    expect(planAgentTurn('add reminder Meeting')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: { title: 'Meeting', startTime: '2026-05-10T13:00:00.000Z' },
    })
    expect(planAgentTurn('new event Meeting')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: { title: 'Meeting', startTime: '2026-05-10T13:00:00.000Z' },
    })
    expect(planAgentTurn('make an event Meeting')).toEqual({
      type: 'tool',
      tool: 'create_event',
      args: { title: 'Meeting', startTime: '2026-05-10T13:00:00.000Z' },
    })

    expect(planAgentTurn('list my ideas')).toEqual({
      type: 'tool',
      tool: 'list_ideas',
      args: { limit: 25 },
    })
    expect(planAgentTurn('show all goals blocked')).toEqual({
      type: 'tool',
      tool: 'list_goals',
      args: { limit: 25, status: 'blocked' },
    })
    expect(planAgentTurn('view the events')).toEqual({
      type: 'tool',
      tool: 'list_events',
      args: { limit: 25 },
    })
    expect(planAgentTurn('see notes')).toEqual({
      type: 'tool',
      tool: 'list_ideas',
      args: { limit: 25 },
    })
    expect(planAgentTurn('list forms')).toEqual({ type: 'tool', tool: 'list_forms', args: { limit: 25 } })
    expect(planAgentTurn('list flows')).toEqual({ type: 'tool', tool: 'list_flows', args: { limit: 25 } })
    expect(planAgentTurn('list vault')).toEqual({
      type: 'tool',
      tool: 'list_vault_items',
      args: { format: 'names', limit: 50 },
    })
    expect(planAgentTurn('list authenticators')).toEqual({
      type: 'tool',
      tool: 'list_authenticators',
      args: { limit: 25 },
    })
    expect(planAgentTurn('list sessions')).toEqual({
      type: 'tool',
      tool: 'list_agent_sessions',
      args: { limit: 25 },
    })
    expect(planAgentTurn('list chats')).toEqual({ type: 'tool', tool: 'list_chats', args: {} })
    expect(planAgentTurn('list workspaces')).toEqual({
      type: 'tool',
      tool: 'list_workspaces',
      args: {},
    })
    expect(planAgentTurn('list tags')).toEqual({ type: 'tool', tool: 'list_tags', args: {} })
    expect(planAgentTurn('list trash')).toEqual({
      type: 'tool',
      tool: 'list_trash',
      args: { limit: 25 },
    })
    expect(planAgentTurn('list threads')).toEqual({ type: 'tool', tool: 'list_threads', args: {} })
  })

  it('clips long titles to 200 characters', () => {
    const long = 'x'.repeat(250)
    const plan = planAgentTurn(`/idea ${long}`)
    expect(plan).toEqual({
      type: 'tool',
      tool: 'create_idea',
      args: { title: 'x'.repeat(200) },
    })
  })
})
