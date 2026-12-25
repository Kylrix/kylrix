import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listWorkspaces_handler,
  __serverFn_createWorkspace_validator,
  __serverFn_createWorkspace_handler,
  __serverFn_listWorkspaceMembers_validator,
  __serverFn_listWorkspaceMembers_handler,
  __serverFn_addWorkspaceMember_validator,
  __serverFn_addWorkspaceMember_handler,
  __serverFn_updateWorkspaceMember_validator,
  __serverFn_updateWorkspaceMember_handler,
  __serverFn_removeWorkspaceMember_validator,
  __serverFn_removeWorkspaceMember_handler,
  __serverFn_getWorkspaceInvite_validator,
  __serverFn_getWorkspaceInvite_handler,
  __serverFn_listWorkspaceScopedInvites_validator,
  __serverFn_listWorkspaceScopedInvites_handler,
  __serverFn_ensureWorkspaceInviteForPermissions_validator,
  __serverFn_ensureWorkspaceInviteForPermissions_handler,
  __serverFn_updateWorkspaceScopedInvite_validator,
  __serverFn_updateWorkspaceScopedInvite_handler,
  __serverFn_updateWorkspaceDefaultInvite_validator,
  __serverFn_updateWorkspaceDefaultInvite_handler,
  __serverFn_revokeWorkspaceScopedInvite_validator,
  __serverFn_revokeWorkspaceScopedInvite_handler,
  __serverFn_getWorkspaceJoinPreview_validator,
  __serverFn_getWorkspaceJoinPreview_handler,
  __serverFn_joinWorkspaceByCode_validator,
  __serverFn_joinWorkspaceByCode_handler,
  __serverFn_updateWorkspace_validator,
  __serverFn_updateWorkspace_handler,
  __serverFn_deleteWorkspace_validator,
  __serverFn_deleteWorkspace_handler,
  __serverFn_leaveWorkspace_validator,
  __serverFn_leaveWorkspace_handler,
} from './workspaces.server'

export type {
  WorkspaceAccessScope,
  Workspace,
  WorkspaceAccess,
  WorkspaceInviteUseView,
  WorkspaceInvite,
  WorkspaceScopedInviteView,
  WorkspaceInviteLink,
  EnsureWorkspaceInviteResult,
  PersonalWorkspaceGrants,
  WorkspaceMemberView,
  WorkspaceCollaboratorCandidate,
  WorkspaceJoinPreview,
} from './workspaces.server'

export const listWorkspaces = createServerFn({ method: 'GET' }).handler(__serverFn_listWorkspaces_handler)
export const createWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_createWorkspace_validator).handler(__serverFn_createWorkspace_handler)
export const listWorkspaceMembers = createServerFn({ method: 'GET' }).validator(__serverFn_listWorkspaceMembers_validator).handler(__serverFn_listWorkspaceMembers_handler)
export const addWorkspaceMember = createServerFn({ method: 'POST' }).validator(__serverFn_addWorkspaceMember_validator).handler(__serverFn_addWorkspaceMember_handler)
export const updateWorkspaceMember = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspaceMember_validator).handler(__serverFn_updateWorkspaceMember_handler)
export const removeWorkspaceMember = createServerFn({ method: 'POST' }).validator(__serverFn_removeWorkspaceMember_validator).handler(__serverFn_removeWorkspaceMember_handler)
export const getWorkspaceInvite = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceInvite_validator).handler(__serverFn_getWorkspaceInvite_handler)
export const listWorkspaceScopedInvites = createServerFn({ method: 'GET' }).validator(__serverFn_listWorkspaceScopedInvites_validator).handler(__serverFn_listWorkspaceScopedInvites_handler)
export const ensureWorkspaceInviteForPermissions = createServerFn({ method: 'POST' }).validator(__serverFn_ensureWorkspaceInviteForPermissions_validator).handler(__serverFn_ensureWorkspaceInviteForPermissions_handler)
export const updateWorkspaceScopedInvite = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspaceScopedInvite_validator).handler(__serverFn_updateWorkspaceScopedInvite_handler)
export const updateWorkspaceDefaultInvite = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspaceDefaultInvite_validator).handler(__serverFn_updateWorkspaceDefaultInvite_handler)
export const revokeWorkspaceScopedInvite = createServerFn({ method: 'POST' }).validator(__serverFn_revokeWorkspaceScopedInvite_validator).handler(__serverFn_revokeWorkspaceScopedInvite_handler)
export const getWorkspaceJoinPreview = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceJoinPreview_validator).handler(__serverFn_getWorkspaceJoinPreview_handler)
export const joinWorkspaceByCode = createServerFn({ method: 'POST' }).validator(__serverFn_joinWorkspaceByCode_validator).handler(__serverFn_joinWorkspaceByCode_handler)
export const updateWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspace_validator).handler(__serverFn_updateWorkspace_handler)
export const deleteWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_deleteWorkspace_validator).handler(__serverFn_deleteWorkspace_handler)
export const leaveWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_leaveWorkspace_validator).handler(__serverFn_leaveWorkspace_handler)
