import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { VaultComposer } from '../vault/VaultComposer'
import { VaultDetailSidebar } from '../vault/VaultDetailSidebar'

export function VaultCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <VaultDetailSidebar api={api} id={id} />
  }
  return (
    <VaultComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      onSaved={props.onSaved}
    />
  )
}
