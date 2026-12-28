import type { ReactNode } from 'react'
import type { ObjectKind } from './object-sidebar-context'
import type { ObjectCrudProps } from '../crud/types'
import { OBJECT_KIND_LABELS } from '../crud/types'
import { IdeaCrud } from '../crud/IdeaCrud'
import { GoalCrud } from '../crud/GoalCrud'
import { EventCrud } from '../crud/EventCrud'
import { FormCrud } from '../crud/FormCrud'
import { FlowCrud } from '../crud/FlowCrud'
import { AgentCrud } from '../crud/AgentCrud'
import { VaultCrud } from '../crud/VaultCrud'
import { TotpCrud } from '../crud/TotpCrud'
import { FeedCrud } from '../crud/FeedCrud'

export type { ObjectCrudMode, ObjectCrudProps } from '../crud/types'
export { OBJECT_KIND_LABELS } from '../crud/types'

const CRUD_BY_KIND: Record<ObjectKind, (props: ObjectCrudProps) => ReactNode> = {
  idea: IdeaCrud,
  goal: GoalCrud,
  event: EventCrud,
  form: FormCrud,
  flow: FlowCrud,
  agent: AgentCrud,
  vault: VaultCrud,
  totp: TotpCrud,
  feed: FeedCrud,
}

export function ObjectCrudSidebar(props: ObjectCrudProps) {
  const Component = CRUD_BY_KIND[props.kind]
  return <Component {...props} />
}
