import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Bot, Pin, Plus } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import type { AgentSession } from '../../server/agents'
import { createAgentSession, listAgentSessions } from '../../server/agents'
import {
  buildLocalAgentSession,
  listLocalAgentSessions,
  saveLocalAgentSession,
} from '../../lib/offline/agent-store'
import type { LocalAgentSession } from '../../lib/offline/agent-store'
import { readCache, writeCache } from '../../lib/offline/store'

type SessionRow = AgentSession & { localOnly?: boolean }

export function AgentComposer({
  open,
  onClose,
  signedIn,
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
    render: (api) => (
      <AgentComposerContent
        api={api}
        onClose={onClose}
        signedIn={signedIn}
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
  signedIn,
  workspaceId,
  onSelect,
}: {
  api: SidebarLayerApi
  onClose: () => void
  signedIn: boolean
  workspaceId?: string | null
  onSelect?: (id: string) => void
}) {
  const router = useRouter()
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const state = { cancelled: false }
    void (async () => {
      let remote: AgentSession[] = []
      try {
        if (signedIn) {
          remote = await listAgentSessions()
          if (!state.cancelled) void writeCache('agent-sessions', remote)
        }
      } catch {
        remote = []
      }
      const local: LocalAgentSession[] = await listLocalAgentSessions().catch(() => [])
      if (!state.cancelled && remote.length === 0) {
        const cached = await readCache<AgentSession>('agent-sessions').catch(() => [])
        remote = cached
      }
      if (state.cancelled) return
      const localById = new Map(local.map((row) => [row.id, row]))
      const merged: SessionRow[] = remote
        .filter((row) => !localById.get(row.id)?.pendingDelete)
        .map((row) => localById.get(row.id) ?? row)
      const seen = new Set(merged.map((row) => row.id))
      for (const row of local) {
        if (seen.has(row.id) || row.pendingDelete) continue
        merged.push(row)
      }
      merged.sort((a, b) => ((a.updatedAt ?? '') < (b.updatedAt ?? '') ? 1 : -1))
      setSessions(merged)
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [signedIn])

  const pick = (id: string) => {
    onClose()
    api.close()
    if (onSelect) onSelect(id)
    else void router.navigate({ to: '/agents/$id', params: { id } })
  }

  const create = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    const title = name.trim() || 'New session'
    try {
      if (signedIn) {
        try {
          const created = await createAgentSession({
            data: { title, workspaceId: workspaceId ?? null },
          })
          if (goal.trim()) {
            const { postAgentMessage } = await import('../../server/agents')
            await postAgentMessage({
              data: { sessionId: created.id, content: goal.trim() },
            }).catch(() => {})
          }
          await router.invalidate()
          setName('')
          setGoal('')
          pick(created.id)
          return
        } catch {
          // fall back to local session below
        }
      }
      const local = buildLocalAgentSession({ title, workspaceId: workspaceId ?? null })
      await saveLocalAgentSession(local)
      if (goal.trim()) {
        const { buildLocalAgentMessage, saveLocalAgentMessage } = await import(
          '../../lib/offline/agent-store'
        )
        await saveLocalAgentMessage(buildLocalAgentMessage(local.id, goal.trim()))
      }
      setSessions((rows) => [local, ...rows])
      setName('')
      setGoal('')
      pick(local.id)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Bot size={15} />}
      accent="#F59E0B"
      title="New Agent"
      subtitle="Select an existing session or start a new one"
      onBack={() => {
        onClose()
        api.close()
      }}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton
            onClick={() => {
              onClose()
              api.close()
            }}
          >
            Cancel
          </SidebarGhostButton>
          <SidebarDoneButton
            onClick={() => void create()}
            busy={busy}
            label="Create Agent"
            accent="#F59E0B"
          />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-[22px] border-2 border-white/20 bg-black p-4">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="New agent name"
            maxLength={120}
            autoFocus
            className="w-full border-b border-white/10 bg-transparent pb-2 text-lg font-black tracking-tight text-white outline-none placeholder:text-white/25 focus:border-white/30 [font-family:var(--font-display)]"
          />
          <textarea
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            rows={2}
            placeholder="Optional: what this agent should focus on"
            className="w-full resize-none bg-transparent text-sm leading-6 text-white/75 outline-none placeholder:text-white/25"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void create()}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-xl bg-[#F59E0B] px-3.5 py-2 text-xs font-extrabold text-black transition-all hover:brightness-110 disabled:opacity-45"
            >
              <Plus size={14} />
              {busy ? 'Creating...' : 'Create Agent'}
            </button>
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <SidebarLabel>Existing sessions</SidebarLabel>
          {loading ? (
            <p className="py-4 text-center text-xs text-white/35">Loading sessions...</p>
          ) : sessions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 py-8 text-center text-xs text-white/35">
              No existing agents yet.
            </p>
          ) : (
            sessions.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => pick(row.id)}
                className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 text-left transition-colors hover:border-[#F59E0B]/30 hover:bg-[#F59E0B]/10"
              >
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#F59E0B]/25 bg-[#F59E0B]/10 text-[#FBBF24]">
                  <Bot size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-white">
                    {row.title || 'Untitled session'}
                  </p>
                  <p className="truncate font-mono text-[10px] text-white/35">
                    {row.harness || 'kylrix'}
                    {row.localOnly ? ' · on this device' : ''}
                  </p>
                </div>
                {row.isPinned && <Pin size={12} className="shrink-0 text-[#FBBF24]" />}
              </button>
            ))
          )}
        </div>
      </div>
    </SidebarFrame>
  )
}
