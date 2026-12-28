import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import type { ObjectKind } from '../sidebar/object-sidebar-context'
import type { FormComposerEditTarget } from '../forms/FormComposer'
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

export type ObjectCrudProps = {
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
