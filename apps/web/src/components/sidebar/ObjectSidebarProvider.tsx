import { useCallback, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNativeSidebar } from './NativeSidebar'
import { ObjectSidebarContext } from './object-sidebar-context'
import type { ConfirmDeleteOptions, ObjectKind, OpenDetailOptions } from './object-sidebar-context'
import { IdeaDetailSidebar } from '../ideas/IdeaDetailSidebar'
import { FeedDetailSidebar } from '../feed/FeedDetailSidebar'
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

const DETAIL_WIDTHS: Record<ObjectKind, number> = {
  idea: 480,
  goal: 480,
  event: 480,
  form: 560,
  flow: 480,
  agent: 480,
  vault: 520,
  totp: 480,
  feed: 540,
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
  feed: 'Feed post',
}

export function ObjectSidebarProvider({ children }: { children: ReactNode }) {
  const sidebar = useNativeSidebar()

  const openDetail = useCallback(
    (kind: ObjectKind, id: string, options?: OpenDetailOptions) => {
      sidebar.open({
        key: `${kind}-detail-${id}${options?.focusComments ? '-comments' : ''}`,
        width: DETAIL_WIDTHS[kind],
        presentation: 'bottom',
        mobileHeight: 92,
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
            case 'feed':
              return (
                <FeedDetailSidebar
                  api={api}
                  id={id}
                  initialFocusComments={options?.focusComments}
                />
              )
          }
        },
      })
    },
    [sidebar],
  )

  const openCollaboratorKeys = useCallback(
    (resourceType: string, resourceId: string, title?: string) => {
      const key = `collaborator-keys-${resourceType}-${resourceId}`
      sidebar.push({
        key,
        width: 520,
        presentation: 'bottom',
        mobileHeight: 88,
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
      sidebar.push({
        key: `vault-prune-${id}`,
        width: 520,
        presentation: 'bottom',
        mobileHeight: 88,
        render: (api) => <VaultEnvPruneSidebar api={api} id={id} title={title} />,
      })
    },
    [sidebar],
  )

  const confirmDelete = useCallback(
    (options: ConfirmDeleteOptions) => {
      sidebar.push({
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
