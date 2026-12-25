import { useCallback } from 'react'
import { FolderInput, FolderKanban, User } from 'lucide-react'
import type { ContextMenuItem } from './ContextMenuProvider'
import type { ObjectMenuKind } from './ObjectMenu'
import { useWorkspace } from '../workspace/WorkspaceProvider'
import { useVaultSession } from '../vault/vault-session-context'
import { moveObjectLocalFirst } from '../../lib/local-first/move'
import {
  MovePreparationCancelled,
  reencryptEncryptedRowForMove,
} from '../../lib/vault-move'

export type WorkspaceMoveInput = {
  kind: ObjectMenuKind
  id: string
  title?: string
  row?: Record<string, unknown> | null
  sourceWorkspaceId?: string | null
}

function normalizeWorkspaceId(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const trimmed = String(value).trim()
  if (!trimmed) return null
  const lowered = trimmed.toLowerCase()
  if (
    lowered === 'personal' ||
    lowered === 'inbox' ||
    lowered === 'default' ||
    lowered === 'guest'
  ) {
    return null
  }
  return trimmed
}

export function useWorkspaceMove() {
  const { workspaces, defaultWorkspaceName } = useWorkspace()
  const {
    unlockVaultForAction,
    prepareWorkspaceKeyForAction,
    resolveScopeKey,
  } = useVaultSession()

  return useCallback(
    (input: WorkspaceMoveInput): ContextMenuItem[] | undefined => {
      const rowWorkspace =
        input.row && typeof input.row.workspaceId === 'string'
          ? input.row.workspaceId
          : input.row && input.row.workspaceId === null
            ? null
            : undefined
      const source = normalizeWorkspaceId(
        input.sourceWorkspaceId !== undefined
          ? input.sourceWorkspaceId
          : rowWorkspace !== undefined
            ? rowWorkspace
            : null,
      )

      const targets: Array<{ id: string | null; label: string }> = []
      if (source) {
        targets.push({
          id: null,
          label: defaultWorkspaceName || 'My workspace',
        })
      }
      for (const workspace of Array.isArray(workspaces) ? workspaces : []) {
        if (!workspace.id || workspace.id === source) continue
        targets.push({
          id: workspace.id,
          label: workspace.name.trim() || 'Untitled workspace',
        })
      }
      if (targets.length === 0) return undefined

      return [
        {
          label: 'Move to workspace',
          icon: <FolderInput size={16} />,
          submenu: targets.map((target) => ({
            label: target.label,
            icon: target.id ? <FolderKanban size={16} /> : <User size={16} />,
            onClick: () => {
              const encryptedKind =
                input.kind === 'vault' || input.kind === 'totp' ? input.kind : null
              void moveObjectLocalFirst({
                kind: input.kind,
                id: input.id,
                targetWorkspaceId: target.id,
                sourceWorkspaceId: source,
                row: input.row ?? null,
                title: input.title,
                prepareRow: encryptedKind
                  ? async (base, context) => {
                      const unlocked = await unlockVaultForAction(
                        'Unlock your vault to move this item',
                      )
                      if (!unlocked) throw new MovePreparationCancelled()
                      if (context.targetWorkspaceId) {
                        await prepareWorkspaceKeyForAction(
                          context.targetWorkspaceId,
                          'Unlock your vault to move this item',
                        )
                      }
                      return reencryptEncryptedRowForMove({
                        kind: encryptedKind,
                        id: input.id,
                        row: base,
                        sourceWorkspaceId: context.sourceWorkspaceId,
                        targetKeyScopeId: context.targetWorkspaceId,
                        resolveScopeKey,
                      })
                    }
                  : undefined,
              }).catch((error) => {
                if (error instanceof MovePreparationCancelled) return
              })
            },
          })),
        },
      ]
    },
    [workspaces, defaultWorkspaceName, unlockVaultForAction, prepareWorkspaceKeyForAction, resolveScopeKey],
  )
}
