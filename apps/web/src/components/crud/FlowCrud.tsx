import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { FlowComposer } from '../flows/FlowComposer'
import { FlowDetailSidebar } from '../flows/FlowDetailSidebar'

export function FlowCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <FlowDetailSidebar api={api} id={id} />
  }
  return (
    <FlowComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      onSaved={props.onSaved}
      templateId={props.templateId}
    />
  )
}
