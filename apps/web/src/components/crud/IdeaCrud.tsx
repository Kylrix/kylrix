import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { IdeaComposer } from '../ideas/IdeaComposer'
import { IdeaDetailSidebar } from '../ideas/IdeaDetailSidebar'

export function IdeaCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <IdeaDetailSidebar api={api} id={id} />
  }
  return (
    <IdeaComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      workspaceId={props.workspaceId ?? null}
    />
  )
}
