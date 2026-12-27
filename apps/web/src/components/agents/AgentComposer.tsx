import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bot, Pin } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import type { AgentSession } from '../../server/agents'
import {
  buildLocalAgentMessage,
  buildLocalAgentSession,
  buildPendingAgentUpdate,
  saveLocalAgentMessage,
  saveLocalAgentSession,
} from '../../lib/offline/agent-store'
import type { LocalAgentSession } from '../../lib/offline/agent-store'
import { readCache } from '../../lib/offline/store'
import { useLocalRows } from '../../lib/local-first/hooks'
import { mergeLocalRows } from '../../lib/local-first/merge'
import { enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

type SessionRow = AgentSession & { localOnly?: boolean }

export function AgentComposer({
  open,
  onClose,
  workspaceId,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  workspaceId?: string | null
  onSelect?: (id: string) => void
}) {
  useSidebarPanel(open, {
    key: 'agent-composer',
    width: 440,
    presentation: 'bottom',
    mobileHeight: 88,
    onClose,
    render: (api) => (
      <AgentComposerContent
        api={api}
        onClose={onClose}
        workspaceId={workspaceId}
        onSelect={onSelect}
      />
    ),
  })
  return null
}

function AgentComposerContent({
  api,
  onClose,
  workspaceId,
  onSelect,
}: {
  api: SidebarLayerApi
  onClose: () => void
  workspaceId?: string | null
  onSelect?: (id: string) => void
}) {
  const router = useRouter()
  const { rows: localSessions, ready } = useLocalRows<LocalAgentSession>('agent')
  const [cachedSessions, setCachedSessions] = useState<AgentSession[]>([])
  const [goal, setGoal] = useState('')
  const draftRef = useRef<LocalAgentSession | null>(null)
  const messageSavedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const {
    title: name,
    visible: titleVisible,
    isManual,
    setTitle: setName,
    resetTitle,
  } = useAutoTitle(goal, TITLE_LIMITS.agent)

  useEffect(() => {
    void readCache<AgentSession>('agent-sessions')
      .then(setCachedSessions)
      .catch(() => {})
  }, [])

  const sessions = useMemo<SessionRow[]>(() => {
    const merged = mergeLocalRows<AgentSession>(cachedSessions, [], localSessions)
    return [...merged].sort((a, b) =>
      (a.updatedAt ?? '') < (b.updatedAt ?? '') ? 1 : -1,
    )
  }, [cachedSessions, localSessions])

  const pick = (id: string) => {
    onClose()
    api.close()
    if (onSelect) onSelect(id)
    else void router.navigate({ to: '/agents/$id', params: { id } })
  }

  const persistDraft = async (typing = true) => {
    if (!name.trim() && !goal.trim()) {
      dirtyRef.current = false
      return
    }
    const title = name.trim().slice(0, TITLE_LIMITS.agent) || 'New session'
    const base =
      draftRef.current ??
      buildLocalAgentSession({ title, workspaceId: workspaceId ?? null })
    const saved =
      base === draftRef.current
        ? buildPendingAgentUpdate(base, { title })
        : base
    draftRef.current = saved
    await saveLocalAgentSession(saved)
    await enqueuePending('agent', saved.id, 'upsert', { typing })
    if (goal.trim() && !messageSavedRef.current) {
      await saveLocalAgentMessage(buildLocalAgentMessage(saved.id, goal.trim()))
      messageSavedRef.current = true
    }
    nudgeSync({ typing })
    dirtyRef.current = false
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    if (!name.trim() && !goal.trim()) return
    dirtyRef.current = true
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 250)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [name, goal])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (dirtyRef.current) void persistRef.current(false)
    }
  }, [])

  return (
    <SidebarFrame
      icon={<Bot size={15} />}
      accent="#F59E0B"
      title="New Agent"
      subtitle="Select an existing session or start a new one"
      onClose={() => api.close()}
      footer={
        <span className="font-mono text-[10px] text-white">
          {name.trim() || goal.trim() ? 'Saved automatically' : 'Changes save automatically'}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        {titleVisible && (
          <SidebarTitleField
            value={name}
            onChange={setName}
            maxLength={TITLE_LIMITS.agent}
            placeholder="New agent name"
            auto={!isManual}
          />
        )}

        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <SidebarLabel>Focus</SidebarLabel>
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1 transition-colors focus-within:border-[#F59E0B]/50">
            <MarkdownEditor
              value={goal}
              onChange={setGoal}
              placeholder="What should this agent focus on?"
              minHeight={72}
              autoFocus
            />
          </div>
        </div>


        <div className="flex flex-col gap-2">
          <SidebarLabel>Existing sessions</SidebarLabel>
          {!ready ? (
            <p className="py-4 text-center text-xs text-white">Loading sessions...</p>
          ) : sessions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-canvas)] py-8 text-center text-xs text-white">
              No existing agents yet.
            </p>
          ) : (
            sessions.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => pick(row.id)}
                className="flex w-full items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5 text-left transition-colors hover:border-[#F59E0B]/50"
              >
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/15 text-white">
                  <Bot size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display truncate text-sm font-black text-white">
                    {row.title || 'Untitled session'}
                  </p>
                  <p className="truncate font-mono text-[10px] text-white">
                    {row.harness || 'kylrix'}
                  </p>
                </div>
                {row.isPinned && <Pin size={12} className="shrink-0 text-white" />}
              </button>
            ))
          )}
        </div>
      </div>
    </SidebarFrame>
  )
}
