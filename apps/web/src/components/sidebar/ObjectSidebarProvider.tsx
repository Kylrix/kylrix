import { createContext, useCallback, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNativeSidebar } from './NativeSidebar'
import { IdeaDetailSidebar } from '../ideas/IdeaDetailSidebar'
import { GoalDetailSidebar } from '../goals/GoalDetailSidebar'
import { EventDetailSidebar } from '../events/EventDetailSidebar'
import { FormDetailSidebar } from '../forms/FormDetailSidebar'
import { FlowDetailSidebar } from '../flows/FlowDetailSidebar'
import { AgentDetailSidebar } from '../agents/AgentDetailSidebar'
import { VaultDetailSidebar } from '../vault/VaultDetailSidebar'
import { VaultEnvPruneSidebar } from '../vault/VaultEnvPruneSidebar'
import { TotpDetailSidebar } from '../vault/TotpDetailSidebar'
import { CollaboratorKeysSidebar } from '../collaborators/CollaboratorKeysSidebar'
import { DeleteConfirmSidebar } from './DeleteConfirmSidebar'

export type ObjectKind =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent'
  | 'vault'
  | 'totp'

const DETAIL_WIDTHS: Record<ObjectKind, number> = {
  idea: 480,
  goal: 480,
  event: 480,
  form: 560,
  flow: 480,
  agent: 480,
  vault: 520,
  totp: 480,
}

const KIND_LABELS: Record<ObjectKind, string> = {
  idea: 'Idea',
  goal: 'Goal',
  event: 'Event',
  form: 'Form',
  flow: 'Flow',
  agent: 'Agent session',
  vault: 'Vault item',
  totp: 'Smart code',
}

export type ConfirmDeleteOptions = {
  kind: ObjectKind
  id: string
  title: string
  onConfirm: () => void | Promise<void>
}

type ObjectSidebarContextValue = {
  openDetail: (kind: ObjectKind, id: string) => void
  openCollaboratorKeys: (resourceType: string, resourceId: string, title?: string) => void
  openEnvPrune: (id: string, title?: string) => void
  confirmDelete: (options: ConfirmDeleteOptions) => void
}

const ObjectSidebarContext = createContext<ObjectSidebarContextValue | null>(null)

export function ObjectSidebarProvider({ children }: { children: ReactNode }) {
  const sidebar = useNativeSidebar()

  const openDetail = useCallback(
    (kind: ObjectKind, id: string) => {
      sidebar.open({
        key: `${kind}-detail-${id}`,
        width: DETAIL_WIDTHS[kind],
        render: (api) => {
          switch (kind) {
            case 'idea':
              return <IdeaDetailSidebar api={api} id={id} />
            case 'goal':
              return <GoalDetailSidebar api={api} id={id} />
            case 'event':
              return <EventDetailSidebar api={api} id={id} />
            case 'form':
              return <FormDetailSidebar api={api} id={id} />
            case 'flow':
              return <FlowDetailSidebar api={api} id={id} />
            case 'agent':
              return <AgentDetailSidebar api={api} id={id} />
            case 'vault':
              return <VaultDetailSidebar api={api} id={id} />
            case 'totp':
              return <TotpDetailSidebar api={api} id={id} />
          }
        },
      })
    },
    [sidebar],
  )

  const openCollaboratorKeys = useCallback(
    (resourceType: string, resourceId: string, title?: string) => {
      const key = `collaborator-keys-${resourceType}-${resourceId}`
      sidebar.open({
        key,
        width: 520,
        render: (api) => (
          <CollaboratorKeysSidebar
            api={api}
            resourceType={resourceType}
            resourceId={resourceId}
            title={title}
          />
        ),
      })
    },
    [sidebar],
  )

  const openEnvPrune = useCallback(
    (id: string, title?: string) => {
      sidebar.open({
        key: `vault-prune-${id}`,
        width: 520,
        render: (api) => <VaultEnvPruneSidebar api={api} id={id} title={title} />,
      })
    },
    [sidebar],
  )

  const confirmDelete = useCallback(
    (options: ConfirmDeleteOptions) => {
      sidebar.open({
        key: `delete-confirm-${options.kind}-${options.id}`,
        width: 420,
        presentation: 'bottom',
        mobileHeight: 42,
        render: (api) => (
          <DeleteConfirmSidebar
            api={api}
            title={options.title}
            kindLabel={KIND_LABELS[options.kind]}
            onConfirm={options.onConfirm}
          />
        ),
      })
    },
    [sidebar],
  )

  const value = useMemo(
    () => ({ openDetail, openCollaboratorKeys, openEnvPrune, confirmDelete }),
    [openDetail, openCollaboratorKeys, openEnvPrune, confirmDelete],
  )

  return <ObjectSidebarContext.Provider value={value}>{children}</ObjectSidebarContext.Provider>
}

export function useObjectSidebar(): ObjectSidebarContextValue {
  const context = useContext(ObjectSidebarContext)
  if (!context) throw new Error('useObjectSidebar must be used inside ObjectSidebarProvider')
  return context
}
