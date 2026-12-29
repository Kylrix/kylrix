import { useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { FolderKanban } from 'lucide-react'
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
import { createWorkspace } from '../../server/workspaces'

export function CreateWorkspaceSidebar({
  open,
  onClose,
  signedIn,
  onOpenLogin,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  onOpenLogin: () => void
  onCreated: (workspace: { id: string; name: string }) => void
}) {
  useSidebarPanel(open, {
    key: 'workspace-create',
    width: 460,
    presentation: 'top',
    mobileHeight: 60,
    onClose,
    render: (api) => (
      <CreateWorkspaceContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        signedIn={signedIn}
        onOpenLogin={onOpenLogin}
        onCreated={onCreated}
      />
    ),
  })
  return null
}

function CreateWorkspaceContent({
  api,
  signedIn,
  onOpenLogin,
  onCreated,
}: {
  api: SidebarLayerApi
  signedIn: boolean
  onOpenLogin: () => void
  onCreated: (workspace: { id: string; name: string }) => void
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busyRef.current) return
    setError(null)
    if (!signedIn) {
      api.close()
      onOpenLogin()
      return
    }
    busyRef.current = true
    setBusy(true)
    try {
      const created = await createWorkspace({
        data: { name: trimmed, description: description.trim() },
      })
      await router.invalidate()
      onCreated(created)
    } catch {
      setError('Workspaces need a connection. Try again when you are back online.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<FolderKanban size={15} />}
      accent="#6366F1"
      title="New agent workspace"
      subtitle="Create a workspace to organize shared work"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => formRef.current?.requestSubmit()}
            disabled={busy || !name.trim()}
            accent="#6366F1"
            className="flex-[1.4]"
          >
            {busy ? 'Creating…' : 'Create workspace'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form ref={formRef} onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Workspace name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Workspace name"
            autoFocus
            maxLength={120}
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
          <span className="text-right font-mono text-[10px] text-white">
            {description.length}/500
          </span>
        </label>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 font-medium text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
