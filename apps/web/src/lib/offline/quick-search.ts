import type { EventItem } from '../../server/events'
import type { Flow } from '../../server/flows'
import type { Form } from '../../server/forms'
import type { Goal } from '../../server/goals'
import type { Idea } from '../../server/ideas'
import { readCache } from './store'
import { listLocalAgentSessions } from './agent-store'
import type { LocalAgentSession } from './agent-store'
import { listLocalEvents } from './event-store'
import { listLocalFlows } from './flow-store'
import { listLocalForms } from './form-store'
import { listLocalGoals } from './goal-store'
import { listLocalIdeas } from './idea-store'

export type QuickHitKind = 'idea' | 'goal' | 'event' | 'form' | 'flow' | 'agent_session'

export type QuickHit = {
  id: string
  kind: QuickHitKind
  title: string
  snippet: string
  updatedAt: string
  workspaceId?: string | null
}

type Candidate = QuickHit & { haystack: string }

function normalize(value: string): string {
  return value.toLowerCase()
}

function mergeById<T extends { id: string }>(local: T[], cached: T[]): T[] {
  const seen = new Set(local.map((row) => row.id))
  return [...local, ...cached.filter((row) => !seen.has(row.id))]
}

export async function searchLocalEverything(raw: string): Promise<QuickHit[]> {
  const query = normalize(raw.trim())
  if (query.length < 2) return []

  const [
    localIdeas,
    cachedIdeas,
    localGoals,
    cachedGoals,
    localEvents,
    cachedEvents,
    localForms,
    cachedForms,
    localFlows,
    cachedFlows,
    localSessions,
    cachedSessions,
  ] = await Promise.all([
    listLocalIdeas(),
    readCache<Idea>('ideas'),
    listLocalGoals(),
    readCache<Goal>('goals'),
    listLocalEvents(),
    readCache<EventItem>('events'),
    listLocalForms(),
    readCache<Form>('forms'),
    listLocalFlows(),
    readCache<Flow>('flows'),
    listLocalAgentSessions(),
    readCache<LocalAgentSession>('agent-sessions'),
  ])

  const candidates: Candidate[] = []

  const add = (hit: QuickHit, extra: string[]) => {
    candidates.push({ ...hit, haystack: normalize([hit.title, hit.snippet, ...extra].join(' ')) })
  }

  for (const idea of mergeById(localIdeas, cachedIdeas)) {
    add(
      {
        id: idea.id,
        kind: 'idea',
        title: idea.title || 'Untitled idea',
        snippet: idea.summary ?? idea.content,
        updatedAt: idea.updatedAt,
        workspaceId: idea.workspaceId,
      },
      idea.tags,
    )
  }

  for (const goal of mergeById(localGoals, cachedGoals)) {
    add(
      {
        id: goal.id,
        kind: 'goal',
        title: goal.title || 'Untitled goal',
        snippet: goal.description,
        updatedAt: goal.updatedAt,
        workspaceId: goal.workspaceId,
      },
      goal.tags,
    )
  }

  for (const event of mergeById(localEvents, cachedEvents)) {
    add(
      {
        id: event.id,
        kind: 'event',
        title: event.title || 'Untitled event',
        snippet: event.location || event.description,
        updatedAt: event.startTime,
        workspaceId: event.workspaceId,
      },
      [],
    )
  }

  for (const form of mergeById(localForms, cachedForms)) {
    add(
      {
        id: form.id,
        kind: 'form',
        title: form.title || 'Untitled form',
        snippet: form.description,
        updatedAt: form.updatedAt,
        workspaceId: form.workspaceId,
      },
      [],
    )
  }

  for (const flow of mergeById(localFlows, cachedFlows)) {
    add(
      {
        id: flow.id,
        kind: 'flow',
        title: flow.name || 'Untitled flow',
        snippet: flow.description,
        updatedAt: flow.updatedAt ?? '',
      },
      [],
    )
  }

  for (const session of mergeById(localSessions, cachedSessions)) {
    if (session.pendingDelete) continue
    add(
      {
        id: session.id,
        kind: 'agent_session',
        title: session.title || 'Untitled session',
        snippet: session.harness ?? '',
        updatedAt: session.updatedAt ?? '',
        workspaceId: session.workspaceId,
      },
      [],
    )
  }

  return candidates
    .filter((row) => row.haystack.includes(query))
    .sort((a, b) => {
      const aStarts = normalize(a.title).startsWith(query) ? 1 : 0
      const bStarts = normalize(b.title).startsWith(query) ? 1 : 0
      if (aStarts !== bStarts) return bStarts - aStarts
      return b.updatedAt < a.updatedAt ? -1 : 1
    })
    .slice(0, 8)
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      snippet: row.snippet,
      updatedAt: row.updatedAt,
      workspaceId: row.workspaceId,
    }))
}
