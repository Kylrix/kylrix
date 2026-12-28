import { createContext, useContext } from 'react'

export type ObjectKind =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent'
  | 'vault'
  | 'totp'
  | 'feed'

export type ConfirmDeleteOptions = {
  kind: ObjectKind
  id: string
  title: string
  onConfirm: () => void | Promise<void>
}

export type OpenDetailOptions = {
  focusComments?: boolean
}

export type OpenCrudLogsOptions = {
  title?: string | null
  workspaceId?: string | null
  initialTab?: 'crud' | 'sidekick'
}

export type ObjectSidebarContextValue = {
  openDetail: (kind: ObjectKind, id: string, options?: OpenDetailOptions) => void
  openCrudLogs: (kind: ObjectKind, id: string, options?: OpenCrudLogsOptions) => void
  openFormResponse: (formId: string, responseId: string) => void
  openCollaboratorKeys: (resourceType: string, resourceId: string, title?: string) => void
  openEnvPrune: (id: string, title?: string) => void
  confirmDelete: (options: ConfirmDeleteOptions) => void
}

export const ObjectSidebarContext = createContext<ObjectSidebarContextValue | null>(null)

export function useObjectSidebar(): ObjectSidebarContextValue {
  const context = useContext(ObjectSidebarContext)
  if (!context) throw new Error('useObjectSidebar must be used inside ObjectSidebarProvider')
  return context
}
