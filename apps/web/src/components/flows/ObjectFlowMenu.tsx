import { useEffect, useRef, useState } from 'react'
import { Layers } from 'lucide-react'
import type { ObjectFlowToggle } from '../../server/flows'
import { getObjectFlows, setObjectFlowEnabled } from '../../server/flows'

type ObjectFlowMenuProps = {
  kind: string
  id: string
  workspaceId?: string | null
  className?: string
}

/**
 * Per-object flow switchboard: turn an installed flow off for just this item
 * without touching the global activation on the flows page.
 */
export function ObjectFlowMenu({
  kind,
  id,
  workspaceId = null,
  className = '',
}: ObjectFlowMenuProps) {
  const [flows, setFlows] = useState<ObjectFlowToggle[] | null>(null)
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let alive = true
    void getObjectFlows({ data: { kind, id, workspaceId } })
      .then((rows) => {
        if (alive) setFlows(rows)
      })
      .catch(() => {
        if (alive) setFlows([])
      })
    return () => {
      alive = false
    }
  }, [kind, id, workspaceId])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!flows || flows.length === 0) return null

  const activeCount = flows.filter((flow) => flow.enabled).length

  async function toggle(flow: ObjectFlowToggle) {
    const next = !flow.enabled
    setBusyId(flow.id)
    setFlows((prev) =>
      (prev as ObjectFlowToggle[]).map((entry) =>
        entry.id === flow.id ? { ...entry, enabled: next } : entry,
      ),
    )
    try {
      await setObjectFlowEnabled({
        data: { kind, id, flowId: flow.id, enabled: next, workspaceId },
      })
    } catch {
      setFlows((prev) =>
        (prev as ObjectFlowToggle[]).map((entry) =>
          entry.id === flow.id ? { ...entry, enabled: flow.enabled } : entry,
        ),
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Flows on this item"
        className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
      >
        <Layers size={13} />
        Flows
        <span className="rounded-full bg-[var(--ob-canvas)] px-1.5 text-[10px] font-semibold text-white">
          {activeCount}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-[280px] overflow-hidden rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] shadow-xl">
          <div className="border-b border-[var(--ob-border)] px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-white">
            Flows on this item
          </div>
          <div className="max-h-[260px] overflow-y-auto p-1.5">
            {flows.map((flow) => (
              <button
                key={flow.id}
                type="button"
                onClick={() => void toggle(flow)}
                disabled={busyId === flow.id}
                aria-pressed={flow.enabled}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors disabled:opacity-50 ${
                  flow.enabled
                    ? 'border-[var(--ob-primary)] bg-[var(--ob-surface-alt)]'
                    : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)] hover:bg-[var(--ob-surface-alt)]'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-[var(--ob-text-strong)]">
                    {flow.name}
                  </span>
                  <span className="block truncate text-[10px] text-white">
                    {flow.kind}
                  </span>
                </span>
                <span
                  className={`relative h-4 w-7 shrink-0 rounded-full border transition-colors ${
                    flow.enabled
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-primary)]'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-2.5 w-2.5 rounded-full transition-all ${
                      flow.enabled
                        ? 'left-3.5 bg-[var(--ob-primary)]'
                        : 'left-0.5 bg-[var(--ob-text-subtle)]'
                    }`}
                  />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
