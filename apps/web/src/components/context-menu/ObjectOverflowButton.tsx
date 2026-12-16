import { MoreHorizontal } from 'lucide-react'
import { useContextMenu } from './ContextMenuProvider'
import { buildObjectMenuItems } from './ObjectMenu'
import type { ObjectMenuKind } from './ObjectMenu'
import { useObjectSidebar } from '../sidebar/ObjectSidebarProvider'

export function ObjectOverflowButton({
  kind,
  id,
  title,
  onDelete,
  onOpen,
  disabled,
  className,
  iconSize = 14,
}: {
  kind: ObjectMenuKind
  id: string
  title: string
  onDelete: () => void | Promise<void>
  onOpen?: () => void
  disabled?: boolean
  className?: string
  iconSize?: number
}) {
  const { openMenu } = useContextMenu()
  const { confirmDelete } = useObjectSidebar()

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
        'flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white disabled:opacity-40'
      }
    >
      <MoreHorizontal size={iconSize} />
    </button>
  )
}
