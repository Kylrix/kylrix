import {
  Copy,
  ExternalLink,
  Filter,
  History,
  KeyRound,
  Pin,
  PinOff,
  Share2,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react'
import type { ContextMenuItem } from './ContextMenuProvider'

export type ObjectMenuKind = 'idea' | 'goal' | 'event' | 'form' | 'flow' | 'feed' | 'vault' | 'totp' | 'agent'

export type ObjectMenuOptions = {
  kind: ObjectMenuKind
  title: string
  isPublic?: boolean
  isPinned?: boolean
  signedIn?: boolean
  onOpen?: () => void
  onAskSidekick?: () => void
  onChatLogs?: () => void
  onCopyText?: () => void | Promise<void>
  onCollaboratorKeys?: () => void | Promise<void>
  onPruneEnv?: () => void | Promise<void>
  onToggleShare?: () => void | Promise<void>
  onTogglePin?: () => void | Promise<void>
  onToggleStatus?: () => void | Promise<void>
  statusLabel?: string
  extra?: ContextMenuItem[]
  moveItems?: ContextMenuItem[]
  onDelete?: () => void | Promise<void>
}

const KIND_LABEL: Record<ObjectMenuKind, string> = {
  idea: 'Idea',
  goal: 'Goal',
  event: 'Event',
  form: 'Form',
  flow: 'Flow',
  feed: 'Post',
  vault: 'Vault item',
  totp: 'Smart code',
  agent: 'Session',
}

export function buildObjectMenuItems(options: ObjectMenuOptions): ContextMenuItem[] {
  const label = KIND_LABEL[options.kind]
  const items: ContextMenuItem[] = []

  if (options.onOpen) {
    items.push({
      label: `Open ${label}`,
      icon: <ExternalLink size={16} />,
      onClick: options.onOpen,
    })
  }

  const supportsObjectSessions =
    options.kind !== 'agent' && options.kind !== 'vault' && options.kind !== 'totp'

  if (options.onAskSidekick && supportsObjectSessions) {
    items.push({
      label: 'Ask Sidekick',
      icon: <Sparkles size={16} />,
      onClick: options.onAskSidekick,
    })
  }

  if (options.onChatLogs && supportsObjectSessions) {
    items.push({
      label: 'Chat logs',
      icon: <History size={16} />,
      onClick: options.onChatLogs,
    })
  }

  if (options.onCopyText) {
    items.push({
      label: options.kind === 'totp' ? 'Copy Code' : 'Copy Content',
      icon: <Copy size={16} />,
      onClick: options.onCopyText,
    })
  }

  if (options.onCollaboratorKeys) {
    items.push({
      label: 'Scoped keys',
      icon: <KeyRound size={16} />,
      onClick: options.onCollaboratorKeys,
    })
  }

  if (options.onPruneEnv) {
    items.push({
      label: 'Prune variables',
      icon: <Filter size={16} />,
      onClick: options.onPruneEnv,
    })
  }

  if (options.extra?.length) {
    items.push(...options.extra)
  }

  if (options.moveItems?.length) {
    items.push(...options.moveItems)
  }

  if (options.onTogglePin) {
    items.push({
      label: options.isPinned ? 'Unpin' : 'Pin to top',
      icon: options.isPinned ? <PinOff size={16} /> : <Pin size={16} />,
      onClick: options.onTogglePin,
    })
  }

  if (options.onToggleStatus && options.statusLabel) {
    items.push({
      label: options.statusLabel,
      icon: <Target size={16} />,
      onClick: options.onToggleStatus,
    })
  }

  if (options.onToggleShare) {
    items.push({
      label: options.isPublic ? 'Manage sharing' : 'Share',
      icon: <Share2 size={16} />,
      onClick: options.onToggleShare,
    })
  }

  if (options.onDelete) {
    items.push({
      label: `Move ${label.toLowerCase()} to trash`,
      icon: <Trash2 size={16} />,
      variant: 'destructive',
      onClick: options.onDelete,
    })
  }

  return items
}

