import { DeleteConfirmSidebar } from '../sidebar/DeleteConfirmSidebar'
import { OBJECT_KIND_LABELS } from './types'
import type { ObjectCrudProps } from './types'

export function ObjectCrudDelete(props: Pick<ObjectCrudProps, 'api' | 'kind' | 'title' | 'onConfirm'>) {
  const { api } = props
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

