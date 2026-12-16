import { useState } from 'react'
import { Settings2, UserPlus } from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import type { Workspace } from '../../server/workspaces'
import { addWorkspaceMember, updateWorkspace } from '../../server/workspaces'

const INDIGO = '#6366F1'
const TEAL = '#14B8A6'

export function WorkspaceDetailsSidebar({
  open,
  workspace,
  onClose,
  onSaved,
}: {
  open: boolean
  workspace: Workspace
  onClose: () => void
  onSaved: (notice: string) => void
}) {
  useSidebarPanel(open, {
    key: `workspace-details-${workspace.id}`,
    width: 460,
    presentation: 'bottom',
    mobileHeight: 70,
    onClose,
    render: (api) => (
      <WorkspaceDetailsContent api={api} workspace={workspace} onSaved={onSaved} />
    ),
  })
  return null
}

function WorkspaceDetailsContent({
  api,
  workspace,
  onSaved,
}: {
  api: SidebarLayerApi
  workspace: Workspace
  onSaved: (notice: string) => void
}) {
  const router = useRouter()
  const [name, setName] = useState(workspace.name)
  const [description, setDescription] = useState(workspace.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = name.trim() !== workspace.name || description.trim() !== workspace.description

  const save = async () => {
    if (busy || !dirty || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await updateWorkspace({
        data: { id: workspace.id, name: name.trim(), description: description.trim() },
      })
      await router.invalidate()
      onSaved('Workspace details updated.')
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the workspace')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Settings2 size={15} />}
      accent={INDIGO}
      title="Edit workspace"
      subtitle={workspace.name}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void save()}
            disabled={busy || !dirty || !name.trim()}
            accent={INDIGO}
            className="flex-[1.4]"
          >
            {busy ? 'Saving…' : 'Save changes'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Workspace name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Workspace name"
            maxLength={120}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>What is this workspace for?</SidebarLabel>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Describe the team, project, or shared work."
            maxLength={500}
            rows={4}
            className={SIDEBAR_TEXTAREA}
          />
          <span className="text-right font-mono text-[10px] text-white/30">
            {description.length}/500
          </span>
        </label>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

export function AddCollaboratorSidebar({
  open,
  workspaceId,
  onClose,
  onAdded,
}: {
  open: boolean
  workspaceId: string
  onClose: () => void
  onAdded: (notice: string) => void
}) {
  useSidebarPanel(open, {
    key: `workspace-add-collaborator-${workspaceId}`,
    width: 440,
    presentation: 'bottom',
    mobileHeight: 56,
    onClose,
    render: (api) => (
      <AddCollaboratorContent
        api={api}
        workspaceId={workspaceId}
        onAdded={onAdded}
      />
    ),
  })
  return null
}

function AddCollaboratorContent({
  api,
  workspaceId,
  onAdded,
}: {
  api: SidebarLayerApi
  workspaceId: string
  onAdded: (notice: string) => void
}) {
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const value = identifier.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      await addWorkspaceMember({ data: { workspaceId, identifier: value } })
      onAdded('Collaborator added.')
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that collaborator')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<UserPlus size={15} />}
      accent={TEAL}
      title="Add collaborator"
      subtitle="Invite someone to this workspace"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void submit()}
            disabled={busy || !identifier.trim()}
            accent={TEAL}
            className="flex-[1.4]"
          >
            {busy ? 'Adding…' : 'Add collaborator'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Email or username</SidebarLabel>
          <input
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value)
              setError(null)
            }}
            placeholder="name@example.com or @handle"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>
        <p className="text-xs leading-5 font-medium text-white/45">
          The person must already have a Kylrix account. They will gain access to this workspace
          and its shared items right away.
        </p>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-red-300">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
