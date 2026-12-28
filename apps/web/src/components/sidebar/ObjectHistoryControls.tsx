import { useEffect, useRef, useState } from 'react'
import { Redo2, Undo2 } from 'lucide-react'
import {
  loadObjectHistory,
  revertObjectHistoryStep,
  stepObjectHistory,
  subscribeObjectHistory,
} from '../../lib/offline/object-history'
import type {
  ObjectHistoryKind,
  ObjectHistoryRecord,
} from '../../lib/offline/object-history'
import { restoreObjectHistorySnapshot } from '../../lib/local-first/object-history-restore'

export function ObjectHistoryControls({
  kind,
  id,
  current,
  disabled = false,
  onRestored,
}: {
  kind: ObjectHistoryKind
  id: string
  current?: unknown
  disabled?: boolean
  onRestored?: (row: Record<string, unknown>) => void
}) {
  const [record, setRecord] = useState<ObjectHistoryRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const currentRef = useRef(current)
  currentRef.current = current
  const onRestoredRef = useRef(onRestored)
  onRestoredRef.current = onRestored

  useEffect(() => {
    let cancelled = false
    setRecord(null)
    void loadObjectHistory(kind, id).then((loaded) => {
      if (!cancelled) setRecord(loaded)
    })
    const unsubscribe = subscribeObjectHistory(kind, id, (next) => {
      if (!cancelled) setRecord(next)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [kind, id])

  const canUndo = Boolean(record && record.past.length > 0)
  const canRedo = Boolean(record && record.future.length > 0)

  const step = async (direction: -1 | 1) => {
    if (busy) return
    if (direction < 0 ? !canUndo : !canRedo) return
    setBusy(true)
    try {
      const target = await stepObjectHistory(kind, id, direction, currentRef.current)
      if (!target) return
      try {
        const restored = await restoreObjectHistorySnapshot(
          kind,
          id,
          target,
          currentRef.current,
        )
        if (!restored) {
          await revertObjectHistoryStep(kind, id, direction, target)
          return
        }
        onRestoredRef.current?.(restored)
      } catch (error) {
        await revertObjectHistoryStep(kind, id, direction, target)
        throw error
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          time: new Date().toISOString(),
          level: 'error',
          event: 'object_history.restore_failed',
          kind,
          id,
          message: error instanceof Error ? error.message : String(error),
        }),
      )
    } finally {
      setBusy(false)
    }
  }

  const buttonClass =
    'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:cursor-not-allowed disabled:border-[var(--ob-border)] disabled:bg-transparent disabled:opacity-40 md:w-auto md:px-2.5'

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => void step(-1)}
        disabled={disabled || busy || !canUndo}
        title="Undo"
        aria-label="Undo"
        className={buttonClass}
      >
        <Undo2 size={14} />
        <span className="hidden text-[11px] leading-none font-bold [font-family:var(--font-satoshi)] md:inline">
          Undo
        </span>
      </button>
      <button
        type="button"
        onClick={() => void step(1)}
        disabled={disabled || busy || !canRedo}
        title="Redo"
        aria-label="Redo"
        className={buttonClass}
      >
        <Redo2 size={14} />
        <span className="hidden text-[11px] leading-none font-bold [font-family:var(--font-satoshi)] md:inline">
          Redo
        </span>
      </button>
    </div>
  )
}
