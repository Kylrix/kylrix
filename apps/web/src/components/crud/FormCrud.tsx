import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { FormComposer } from '../forms/FormComposer'
import { FormDetailSidebar } from '../forms/FormDetailSidebar'

export function FormCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <FormDetailSidebar api={api} id={id} />
  }
  return (
    <FormComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      workspaceId={props.workspaceId ?? null}
      onLocalSaved={props.onLocalSaved}
      editForm={mode === 'update' ? props.editForm ?? null : null}
    />
  )
}
