import type { ObjectCrudProps } from './types'
import { ObjectCrudDelete } from './ObjectCrudDelete'
import { GoalComposer } from '../goals/GoalComposer'
import { GoalDetailSidebar } from '../goals/GoalDetailSidebar'

export function GoalCrud(props: ObjectCrudProps) {
  const { api, id, mode } = props
  if (mode === 'delete') return <ObjectCrudDelete {...props} />
  if (api && id && (mode === 'read' || mode === 'update')) {
    return <GoalDetailSidebar api={api} id={id} />
  }
  return (
    <GoalComposer
      open={props.open ?? false}
      onClose={props.onClose ?? (() => {})}
      workspaceId={props.workspaceId ?? null}
    />
  )
}
