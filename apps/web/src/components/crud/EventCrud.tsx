import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { EventComposer } from '../events/EventComposer'
import { EventDetailSidebar } from '../events/EventDetailSidebar'

export function EventCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <EventDetailSidebar api={api} id={id} />
  }
  return (
    <EventComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      workspaceId={props.workspaceId ?? null}
    />
  )
}
