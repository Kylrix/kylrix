import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { AgentComposer } from '../agents/AgentComposer'
import { AgentDetailSidebar } from '../agents/AgentDetailSidebar'

export function AgentCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <AgentDetailSidebar api={api} id={id} />
  }
  return (
    <AgentComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      signedIn={props.signedIn ?? true}
      workspaceId={props.workspaceId}
      onSelect={props.onSelect}
    />
  )
}
