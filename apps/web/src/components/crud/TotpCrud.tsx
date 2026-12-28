import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { TotpComposer } from '../vault/TotpComposer'
import { TotpDetailSidebar } from '../vault/TotpDetailSidebar'

export function TotpCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <TotpDetailSidebar api={api} id={id} />
  }
  return (
    <TotpComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      onSaved={props.onSaved}
    />
  )
}
