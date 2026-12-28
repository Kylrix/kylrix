import { useCallback, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNativeSidebar } from './NativeSidebar'
import { ObjectCrudSidebar } from './ObjectCrudSidebar'
import { ObjectCrudLogsSidebar } from './ObjectCrudLogsSidebar'
import { FormResponseDetailSidebar } from '../forms/FormResponseDetailSidebar'
import { ObjectSidebarContext } from './object-sidebar-context'
import type {
  ConfirmDeleteOptions,
  ObjectKind,
  OpenCrudLogsOptions,
  OpenDetailOptions,
} from './object-sidebar-context'
import { VaultEnvPruneSidebar } from '../vault/VaultEnvPruneSidebar'
import { CollaboratorKeysSidebar } from '../collaborators/CollaboratorKeysSidebar'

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

export function ObjectSidebarProvider({ children }: { children: ReactNode }) {
  const sidebar = useNativeSidebar()

  const openDetail = useCallback(
    (kind: ObjectKind, id: string, options?: OpenDetailOptions) => {
      sidebar.open({
        key: `${kind}-detail-${id}${options?.focusComments ? '-comments' : ''}`,
        width: DETAIL_WIDTHS[kind],
        presentation: 'bottom',
        mobileHeight: 92,
        render: (api) => (
          <ObjectCrudSidebar
            mode="read"
            kind={kind}
            id={id}
            api={api}
            initialFocusComments={options?.focusComments}
          />
        ),
      })
    },
    [sidebar],
  )

  const openCrudLogs = useCallback(
    (kind: ObjectKind, id: string, options?: OpenCrudLogsOptions) => {
      if (kind === 'vault' || kind === 'totp') return
      sidebar.push({
        key: `crud-logs-${kind}-${id}`,
        width: 520,
        presentation: 'bottom',
        mobileHeight: 92,
        render: (api) => (
          <ObjectCrudLogsSidebar
            api={api}
            kind={kind}
            id={id}
            title={options?.title ?? null}
            workspaceId={options?.workspaceId ?? null}
            initialTab={options?.initialTab ?? 'crud'}
          />
        ),
      })
    },
    [sidebar],
  )

  const openFormResponse = useCallback(
    (formId: string, responseId: string) => {
      sidebar.push({
        key: `form-response-${formId}-${responseId}`,
        width: 520,
        presentation: 'bottom',
        mobileHeight: 92,
        render: (api) => (
          <FormResponseDetailSidebar
            api={api}
            formId={formId}
            responseId={responseId}
          />
        ),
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
          <ObjectCrudSidebar
            mode="delete"
            kind={options.kind}
            api={api}
            title={options.title}
            onConfirm={options.onConfirm}
          />
        ),
      })
    },
    [sidebar],
  )

  const value = useMemo(
    () => ({
      openDetail,
      openCrudLogs,
      openFormResponse,
      openCollaboratorKeys,
      openEnvPrune,
      confirmDelete,
    }),
    [
      openDetail,
      openCrudLogs,
      openFormResponse,
      openCollaboratorKeys,
      openEnvPrune,
      confirmDelete,
    ],
  )

  return <ObjectSidebarContext.Provider value={value}>{children}</ObjectSidebarContext.Provider>
}
