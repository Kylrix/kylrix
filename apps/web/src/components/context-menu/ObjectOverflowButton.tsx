import { MoreHorizontal } from 'lucide-react'
import { useContextMenu } from './ContextMenuProvider'
import { buildObjectMenuItems } from './ObjectMenu'
import type { ObjectMenuKind } from './ObjectMenu'
import { useObjectSidebar } from '../sidebar/object-sidebar-context'
import { useWorkspaceMove } from './WorkspaceMoveMenu'
import { CACHE_BY_KIND, getLocalRowSync } from '../../lib/local-first/registry'
import { readCacheSync } from '../../lib/offline/store'
import { openObjectSidekick } from '../../lib/agents/open-object-sidekick'

export function ObjectOverflowButton({
  kind,
  id,
  title,
  onDelete,
  onOpen,
  disabled,
  className,
  iconSize = 14,
  workspaceId,
  row,
}: {
  kind: ObjectMenuKind
  id: string
  title: string
  onDelete: () => void | Promise<void>
  onOpen?: () => void
  disabled?: boolean
  className?: string
  iconSize?: number
  workspaceId?: string | null
  row?: Record<string, unknown> | null
}) {
  const { openMenu } = useContextMenu()
  const { confirmDelete, openCrudLogs } = useObjectSidebar()
  const supportsObjectSessions = kind !== 'agent' && kind !== 'vault' && kind !== 'totp'
  const getMoveItems = useWorkspaceMove()
  const localRow = getLocalRowSync(kind, id) as Record<string, unknown> | null
  const detailCache =
    kind === 'form'
      ? `form:${id}`
      : kind === 'flow'
        ? `flow:${id}`
        : kind === 'agent'
          ? `agent:session:${id}`
          : null
  const detailRow = detailCache
    ? (readCacheSync<Record<string, unknown>>(detailCache)?.items.find((item) => item.id === id) ??
      null)
    : null
  const cachedRow =
    readCacheSync<Record<string, unknown>>(CACHE_BY_KIND[kind])?.items.find(
      (item) => item.id === id,
    ) ?? null
  const resolvedRow = row ?? localRow ?? detailRow ?? cachedRow
  const resolvedWorkspaceId =
    workspaceId !== undefined
      ? workspaceId
      : resolvedRow && typeof resolvedRow.workspaceId === 'string'
        ? resolvedRow.workspaceId
        : resolvedRow && resolvedRow.workspaceId === null
          ? null
          : undefined
  const moveItems =
    kind === 'feed'
      ? undefined
      : getMoveItems({
          kind,
          id,
          title,
          row: resolvedRow,
          sourceWorkspaceId: resolvedWorkspaceId,
        })

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label="More actions"
      title="More actions"
      onClick={(event) => {
        event.stopPropagation()
        openMenu({
          title,
          items: buildObjectMenuItems({
            kind,
            title,
            onOpen,
            onAskSidekick: supportsObjectSessions
              ? () =>
                  openObjectSidekick({
                    targetType: kind,
                    targetId: id,
                    title,
                    workspaceId: resolvedWorkspaceId ?? null,
                  })
              : undefined,
            onChatLogs: supportsObjectSessions
              ? () =>
                  openCrudLogs(kind, id, {
                    title: title || 'Untitled',
                    workspaceId: resolvedWorkspaceId ?? null,
                  })
              : undefined,
            moveItems,
            onDelete: () =>
              confirmDelete({
                kind,
                id,
                title: title || 'Untitled',
                onConfirm: onDelete,
              }),
          }),
        })
      }}
      className={
        className ??
        'flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-all hover:border-[var(--ob-border-strong)] hover:text-white disabled:opacity-40'
      }
    >
      <MoreHorizontal size={iconSize} />
    </button>
  )
}
