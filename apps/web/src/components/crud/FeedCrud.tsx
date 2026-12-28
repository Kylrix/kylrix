import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { FeedComposer } from '../feed/FeedComposer'
import { FeedDetailSidebar } from '../feed/FeedDetailSidebar'

export function FeedCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return (
      <FeedDetailSidebar
        api={api}
        id={id}
        initialFocusComments={props.initialFocusComments}
      />
    )
  }
  return (
    <FeedComposer
      open={props.open ?? false}
      mode={props.feedMode ?? 'post'}
      onClose={props.onClose ?? (() => {})}
      workspaceId={props.workspaceId ?? null}
      onLocalCreated={props.onLocalCreated}
      onSwitchMode={props.onSwitchMode}
    />
  )
}
