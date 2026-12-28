import { listNotificationsForUser } from './notifications.server'
import type { Notification } from './notifications.server'
import { loadCurrentSession } from './session.server'
import type { SessionUser } from './session.server'
import { listWorkspacesForUser } from './workspaces.server'
import type { Workspace } from './workspaces.server'

export type ShellSnapshotPayload = {
  user: SessionUser | null
  workspaces: Workspace[]
  notifications: Notification[]
}

export const __serverFn_getShellSnapshot_handler = async (): Promise<ShellSnapshotPayload> => {
  const user = await loadCurrentSession()
  if (!user) return { user: null, workspaces: [], notifications: [] }
  if (user.locked) return { user, workspaces: [], notifications: [] }
  const [workspaces, notifications] = await Promise.all([
    listWorkspacesForUser(user.id),
    listNotificationsForUser(user.id),
  ])
  return {
    user,
    workspaces: Array.isArray(workspaces) ? workspaces : [],
    notifications: Array.isArray(notifications) ? notifications : [],
  }
}
