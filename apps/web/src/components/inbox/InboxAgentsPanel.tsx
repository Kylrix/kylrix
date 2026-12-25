import { useEffect, useMemo, useState } from 'react'
import {
  Bot,
  Brain,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import type { AgentIdentity, AgentMemoryRecord } from '../../lib/inbox'
import {
  deleteAgentIdentityFn,
  listAgentContextsFn,
  listAgentMemoriesFn,
  mintAgentIdentityFn,
  rotateAgentKeychainFn,
  setAgentContextFn,
  setAgentMemoryFn,
  upgradeAgentToStandaloneFn,
} from '../../server/agent-identity'

type Props = {
  agents: AgentIdentity[]
  loading: boolean
  onRefresh: () => Promise<void> | void
  onClose: () => void
  onStartDm: (agent: AgentIdentity) => void
}

export function InboxAgentsPanel({ agents, loading, onRefresh, onClose, onStartDm }: Props) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [agentType, setAgentType] = useState('assistant')
  const [bio, setBio] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = useMemo(
    () => agents.find((agent) => agent.id === selectedId) ?? null,
    [agents, selectedId],
  )
  const [memories, setMemories] = useState<AgentMemoryRecord[]>([])
  const [contexts, setContexts] = useState<AgentMemoryRecord[]>([])
  const [memoryKey, setMemoryKey] = useState('')
  const [memoryContent, setMemoryContent] = useState('')
  const [contextKey, setContextKey] = useState('')
  const [contextContent, setContextContent] = useState('')
  const [standaloneEmail, setStandaloneEmail] = useState('')

  useEffect(() => {
    if (!selected) {
      setMemories([])
      setContexts([])
      return
    }
    let cancelled = false
    setStandaloneEmail(selected.email ?? '')
    void Promise.all([
      listAgentMemoriesFn({ data: { agentId: selected.id, limit: 20 } }).catch(() => []),
      listAgentContextsFn({ data: { agentId: selected.id, limit: 20 } }).catch(() => []),
    ]).then(([memoryRows, contextRows]) => {
      if (cancelled) return
      setMemories(Array.isArray(memoryRows) ? memoryRows : [])
      setContexts(Array.isArray(contextRows) ? contextRows : [])
    })
    return () => {
      cancelled = true
    }
  }, [selected])

  const handleMint = async () => {
    if (!name.trim() || !username.trim() || busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await mintAgentIdentityFn({
        data: {
          name: name.trim(),
          username: username.trim(),
          email: email.trim() || null,
          agentType: agentType.trim() || 'assistant',
          bio: bio.trim() || null,
        },
      })
      setName('')
      setUsername('')
      setEmail('')
      setBio('')
      setNotice('Agent identity minted.')
      await onRefresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not mint agent')
    } finally {
      setBusy(false)
    }
  }

  const mutate = async (run: () => Promise<unknown>, success: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await run()
      setNotice(success)
      await onRefresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  const saveMemory = async () => {
    if (!selected || !memoryKey.trim() || !memoryContent.trim()) return
    await mutate(
      () =>
        setAgentMemoryFn({
          data: { agentId: selected.id, key: memoryKey.trim(), content: memoryContent.trim() },
        }),
      'Memory saved.',
    )
    setMemoryKey('')
    setMemoryContent('')
    const rows = await listAgentMemoriesFn({ data: { agentId: selected.id, limit: 20 } }).catch(
      () => [],
    )
    setMemories(Array.isArray(rows) ? rows : [])
  }

  const saveContext = async () => {
    if (!selected || !contextKey.trim() || !contextContent.trim()) return
    await mutate(
      () =>
        setAgentContextFn({
          data: { agentId: selected.id, key: contextKey.trim(), content: contextContent.trim() },
        }),
      'Context saved.',
    )
    setContextKey('')
    setContextContent('')
    const rows = await listAgentContextsFn({ data: { agentId: selected.id, limit: 20 } }).catch(
      () => [],
    )
    setContexts(Array.isArray(rows) ? rows : [])
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-surface)] md:w-[360px] md:shrink-0 md:border-l md:border-white/15">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 px-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
          <Bot size={16} />
          Agent identities
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white hover:border-white/30"
            aria-label="Refresh agents"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white hover:border-white/30"
            aria-label="Close agents panel"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        <section className="rounded-2xl border border-white/10 bg-black p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-white">
            Mint a new agent
          </p>
          <div className="grid gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Display name (Sam)"
              className="h-9 rounded-xl border border-white/10 bg-[var(--ob-surface)] px-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
            />
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Username (sam)"
              className="h-9 rounded-xl border border-white/10 bg-[var(--ob-surface)] px-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={agentType}
                onChange={(event) => setAgentType(event.target.value)}
                placeholder="Type"
                className="h-9 rounded-xl border border-white/10 bg-[var(--ob-surface)] px-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
              />
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Email (optional)"
                className="h-9 rounded-xl border border-white/10 bg-[var(--ob-surface)] px-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
              />
            </div>
            <input
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="Short bio (optional)"
              className="h-9 rounded-xl border border-white/10 bg-[var(--ob-surface)] px-3 text-sm text-white outline-none focus:border-[var(--ob-primary)]"
            />
            <button
              type="button"
              disabled={busy || !name.trim() || !username.trim()}
              onClick={() => void handleMint()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3 text-sm font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
            >
              <Plus size={14} /> Mint agent
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-white">{error}</p>}
          {notice && <p className="mt-2 text-xs text-white">{notice}</p>}
        </section>

        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-white">
            Your agents ({agents.length})
          </p>
          {agents.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/15 p-3 text-xs text-white">
              No agent identities yet. Mint one here or from Claude Code / Cursor over MCP.
            </p>
          ) : (
            agents.map((agent) => (
              <div
                key={agent.id}
                className={`rounded-xl border p-2.5 ${
                  selectedId === agent.id
                    ? 'border-[var(--ob-primary)] bg-black'
                    : 'border-white/10 bg-[var(--ob-surface)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(selectedId === agent.id ? null : agent.id)}
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ob-surface)] text-white">
                    <Bot size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                      {agent.name}
                    </span>
                    <span className="block truncate font-mono text-[10px] text-white">
                      @{agent.username ?? agent.id.slice(0, 10)} · {agent.agentType}
                    </span>
                  </span>
                  {agent.isStandalone && (
                    <span className="rounded-full border border-white/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                      standalone
                    </span>
                  )}
                </button>

                {selectedId === agent.id && (
                  <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-white">
                      <div className="rounded-lg border border-white/10 p-2">
                        <span className="block text-[9px] uppercase tracking-wide">Virtual ID</span>
                        <span className="block truncate font-mono">{agent.virtualId}</span>
                      </div>
                      <div className="rounded-lg border border-white/10 p-2">
                        <span className="block text-[9px] uppercase tracking-wide">Keychain</span>
                        <span className="block truncate font-mono">
                          {agent.keychain?.keyId ?? 'vaulted'}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStartDm(agent)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11px] font-medium text-white hover:border-white/35"
                      >
                        <Bot size={12} /> Message
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void mutate(
                            () => rotateAgentKeychainFn({ data: { agentId: agent.id } }),
                            'Agent keychain rotated.',
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11px] font-medium text-white hover:border-white/35"
                      >
                        <KeyRound size={12} /> Rotate key
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Discard agent ${agent.name}? This cannot be undone.`)) return
                          void mutate(
                            () => deleteAgentIdentityFn({ data: { agentId: agent.id } }),
                            'Agent discarded.',
                          )
                          setSelectedId(null)
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11px] font-medium text-white hover:border-red-400/60"
                      >
                        <Trash2 size={12} /> Discard
                      </button>
                    </div>

                    {!agent.isStandalone && (
                      <div className="rounded-lg border border-white/10 p-2">
                        <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-white">
                          <UserCheck size={12} /> Upgrade to standalone account
                        </p>
                        <div className="flex gap-1.5">
                          <input
                            value={standaloneEmail}
                            onChange={(event) => setStandaloneEmail(event.target.value)}
                            placeholder="agent@example.com"
                            className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
                          />
                          <button
                            type="button"
                            disabled={busy || !standaloneEmail.trim()}
                            onClick={() =>
                              void mutate(
                                () =>
                                  upgradeAgentToStandaloneFn({
                                    data: { agentId: agent.id, email: standaloneEmail.trim() },
                                  }),
                                'Agent upgraded to standalone.',
                              )
                            }
                            className="rounded-lg bg-[var(--ob-primary)] px-2.5 text-[11px] font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
                          >
                            Upgrade
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="rounded-lg border border-white/10 p-2">
                      <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-white">
                        <Brain size={12} /> Memory
                      </p>
                      <div className="mb-1.5 flex flex-wrap gap-1">
                        {memories.slice(0, 6).map((memory) => (
                          <span
                            key={memory.id}
                            title={memory.content}
                            className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[9px] text-white"
                          >
                            {memory.key}
                          </span>
                        ))}
                        {memories.length === 0 && (
                          <span className="text-[10px] text-white">No memories yet</span>
                        )}
                      </div>
                      <div className="grid gap-1.5">
                        <input
                          value={memoryKey}
                          onChange={(event) => setMemoryKey(event.target.value)}
                          placeholder="memory key"
                          className="h-8 rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
                        />
                        <textarea
                          value={memoryContent}
                          onChange={(event) => setMemoryContent(event.target.value)}
                          placeholder="Memory content"
                          rows={2}
                          className="rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2 py-1.5 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
                        />
                        <button
                          type="button"
                          disabled={busy || !memoryKey.trim() || !memoryContent.trim()}
                          onClick={() => void saveMemory()}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                        >
                          Save memory
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-white/10 p-2">
                      <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-white">
                        <ShieldCheck size={12} /> Context
                      </p>
                      <div className="mb-1.5 flex flex-wrap gap-1">
                        {contexts.slice(0, 6).map((context) => (
                          <span
                            key={context.id}
                            title={context.content}
                            className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[9px] text-white"
                          >
                            {context.key}
                          </span>
                        ))}
                        {contexts.length === 0 && (
                          <span className="text-[10px] text-white">No context yet</span>
                        )}
                      </div>
                      <div className="grid gap-1.5">
                        <input
                          value={contextKey}
                          onChange={(event) => setContextKey(event.target.value)}
                          placeholder="context key"
                          className="h-8 rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
                        />
                        <textarea
                          value={contextContent}
                          onChange={(event) => setContextContent(event.target.value)}
                          placeholder="Context content"
                          rows={2}
                          className="rounded-lg border border-white/10 bg-[var(--ob-surface)] px-2 py-1.5 text-xs text-white outline-none focus:border-[var(--ob-primary)]"
                        />
                        <button
                          type="button"
                          disabled={busy || !contextKey.trim() || !contextContent.trim()}
                          onClick={() => void saveContext()}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                        >
                          Save context
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  )
}
