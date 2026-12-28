import { Bot, History } from 'lucide-react'
import type { ObjectKind } from './object-sidebar-context'
import { useObjectSidebar } from './object-sidebar-context'
import { openObjectSidekick } from '../../lib/agents/open-object-sidekick'

export function ObjectSessionActions({
  kind,
  id,
  title,
  workspaceId,
  className,
}: {
  kind: ObjectKind
  id: string
  title?: string | null
  workspaceId?: string | null
  className?: string
}) {
  const { openCrudLogs } = useObjectSidebar()
  if (kind === 'vault' || kind === 'totp') return null
  const sidekickTarget = kind === 'agent' ? null : kind
  const buttonClass =
    'flex h-8 w-8 items-center justify-center rounded-xl border border-[#6366F1]/35 bg-[#6366F1]/10 text-white transition-all hover:border-[#6366F1] hover:bg-[#6366F1]/20 disabled:opacity-40'
  return (
    <div className={`flex items-center gap-1 ${className ?? ''}`}>
      <button
        type="button"
        onClick={() =>
          openCrudLogs(kind, id, {
            title: title ?? null,
            workspaceId: workspaceId ?? null,
            initialTab: 'crud',
          })
        }
        title="CRUD session"
        aria-label="Open CRUD session"
        className={buttonClass}
      >
        <History size={14} />
      </button>
      {sidekickTarget && (
        <button
          type="button"
          onClick={() =>
            openObjectSidekick({
              targetType: sidekickTarget,
              targetId: id,
              title: title ?? null,
              workspaceId: workspaceId ?? null,
            })
          }
          title="Ask Sidekick"
          aria-label="Open Sidekick session"
          className={buttonClass}
        >
          <Bot size={14} />
        </button>
      )}
    </div>
  )
}
