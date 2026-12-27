import { DeleteConfirmSidebar } from './DeleteConfirmSidebar'
import type { SidebarLayerApi } from './NativeSidebar'
import type { ObjectKind } from './object-sidebar-context'
import { IdeaComposer } from '../ideas/IdeaComposer'
import { IdeaDetailSidebar } from '../ideas/IdeaDetailSidebar'
import { GoalComposer } from '../goals/GoalComposer'
import { GoalDetailSidebar } from '../goals/GoalDetailSidebar'
import { EventComposer } from '../events/EventComposer'
import { EventDetailSidebar } from '../events/EventDetailSidebar'
import { FormComposer } from '../forms/FormComposer'
import type { FormComposerEditTarget } from '../forms/FormComposer'
import { FormDetailSidebar } from '../forms/FormDetailSidebar'
import { FlowComposer } from '../flows/FlowComposer'
import { FlowDetailSidebar } from '../flows/FlowDetailSidebar'
import { AgentComposer } from '../agents/AgentComposer'
import { AgentDetailSidebar } from '../agents/AgentDetailSidebar'
import { VaultComposer } from '../vault/VaultComposer'
import { VaultDetailSidebar } from '../vault/VaultDetailSidebar'
import { TotpComposer } from '../vault/TotpComposer'
import { TotpDetailSidebar } from '../vault/TotpDetailSidebar'
import { FeedComposer } from '../feed/FeedComposer'
import { FeedDetailSidebar } from '../feed/FeedDetailSidebar'
import type { LocalForm } from '../../lib/offline/form-store'

export type ObjectCrudMode = 'create' | 'read' | 'update' | 'delete'

export const OBJECT_KIND_LABELS: Record<ObjectKind, string> = {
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

export type ObjectCrudSidebarProps = {
  mode: ObjectCrudMode
  kind: ObjectKind
  api?: SidebarLayerApi
  id?: string
  open?: boolean
  onClose?: () => void
  workspaceId?: string | null
  editForm?: FormComposerEditTarget | null
  onLocalSaved?: (form: LocalForm) => void
  onSaved?: () => void
  templateId?: string | null
  onSelect?: (id: string) => void
  signedIn?: boolean
  feedMode?: 'post' | 'article'
  onLocalCreated?: (kind: 'feed' | 'article', id: string) => void
  onSwitchMode?: (mode: 'post' | 'article') => void
  initialFocusComments?: boolean
  title?: string
  onConfirm?: () => void | Promise<void>
}

function renderDetail(props: ObjectCrudSidebarProps) {
  const api = props.api
  const id = props.id
  if (!api || !id) return null
  switch (props.kind) {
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
          initialFocusComments={props.initialFocusComments}
        />
      )
  }
}

function renderComposer(props: ObjectCrudSidebarProps) {
  const open = props.open ?? false
  const onClose = props.onClose ?? (() => {})
  const workspaceId = props.workspaceId ?? null
  switch (props.kind) {
    case 'idea':
      return <IdeaComposer open={open} onClose={onClose} workspaceId={workspaceId} />
    case 'goal':
      return <GoalComposer open={open} onClose={onClose} workspaceId={workspaceId} />
    case 'event':
      return <EventComposer open={open} onClose={onClose} workspaceId={workspaceId} />
    case 'form':
      return (
        <FormComposer
          open={open}
          onClose={onClose}
          workspaceId={workspaceId}
          onLocalSaved={props.onLocalSaved}
          editForm={props.mode === 'update' ? props.editForm ?? null : null}
        />
      )
    case 'flow':
      return (
        <FlowComposer
          open={open}
          onClose={onClose}
          onSaved={props.onSaved}
          templateId={props.templateId}
        />
      )
    case 'agent':
      return (
        <AgentComposer
          open={open}
          onClose={onClose}
          signedIn={props.signedIn ?? true}
          workspaceId={props.workspaceId}
          onSelect={props.onSelect}
        />
      )
    case 'vault':
      return <VaultComposer open={open} onClose={onClose} onSaved={props.onSaved} />
    case 'totp':
      return <TotpComposer open={open} onClose={onClose} onSaved={props.onSaved} />
    case 'feed':
      return (
        <FeedComposer
          open={open}
          mode={props.feedMode ?? 'post'}
          onClose={onClose}
          workspaceId={workspaceId}
          onLocalCreated={props.onLocalCreated}
          onSwitchMode={props.onSwitchMode}
        />
      )
  }
}

export function ObjectCrudSidebar(props: ObjectCrudSidebarProps) {
  if (props.mode === 'delete') {
    const api = props.api
    if (!api) return null
    return (
      <DeleteConfirmSidebar
        api={api}
        title={props.title ?? ''}
        kindLabel={OBJECT_KIND_LABELS[props.kind]}
        onConfirm={props.onConfirm ?? (() => undefined)}
      />
    )
  }
  if (props.mode === 'read' || (props.mode === 'update' && props.api)) {
    return renderDetail(props)
  }
  return renderComposer(props)
}
