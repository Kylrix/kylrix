import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Check, FileSpreadsheet, RotateCcw } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { createForm } from '../../server/forms'
import { buildLocalForm, saveLocalForm } from '../../lib/offline/form-store'
import type { LocalForm } from '../../lib/offline/form-store'

function FormComposerContent({
  api,
  workspaceId,
  signedIn,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (form: LocalForm) => void
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [questions, setQuestions] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const fields = questions
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const clearAll = () => {
    setTitle('')
    setDescription('')
    setQuestions('')
    setError(null)
  }

  const submit = async () => {
    if (busy) return
    if (!title.trim() || fields.length === 0) return
    setError(null)
    setBusy(true)
    try {
      if (!signedIn) {
        const saved = buildLocalForm({ title, description, fields, workspaceId })
        await saveLocalForm(saved)
        onLocalSaved?.(saved)
      } else {
        try {
          await createForm({ data: { title, description, fields, workspaceId } })
          await router.invalidate()
        } catch {
          const saved = buildLocalForm({ title, description, fields, workspaceId })
          await saveLocalForm(saved)
          onLocalSaved?.(saved)
        }
      }
      clearAll()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the form')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<FileSpreadsheet size={15} />}
      accent="#6366F1"
      title="New Form"
      subtitle={signedIn ? 'Ask questions and collect answers' : 'Saves on this device'}
      onBack={() => api.close()}
      headerActions={
        <>
          <button
            type="button"
            onClick={clearAll}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 px-2.5 py-1.5 text-xs font-bold text-red-400 transition-all hover:bg-white/5 hover:text-red-300"
          >
            <RotateCcw size={13} />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !title.trim() || fields.length === 0}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#6366F1] px-3 py-1.5 text-xs font-extrabold text-white transition-all hover:brightness-110 disabled:opacity-40"
          >
            <Check size={13} strokeWidth={3} />
            <span>{busy ? 'Saving...' : 'Done'}</span>
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <SidebarLabel>Form Title</SidebarLabel>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled form"
            autoFocus
            maxLength={200}
            className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-lg font-bold text-white placeholder-white/20 outline-none transition-colors focus:border-[#6366F1] [font-family:var(--font-display)]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Description</SidebarLabel>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="A short description people see before they start"
            rows={3}
            className={SIDEBAR_TEXTAREA}
          />
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Questions</SidebarLabel>
          <textarea
            value={questions}
            onChange={(event) => setQuestions(event.target.value)}
            placeholder={'One question per line\nYour name\nWhat are you building?\nHow can we help?'}
            rows={7}
            className={`${SIDEBAR_TEXTAREA} min-h-[160px] font-mono text-xs`}
          />
          <span className="font-mono text-[10px] text-white/35">
            {fields.length} {fields.length === 1 ? 'question' : 'questions'} - the form starts as a
            draft you can publish later.
          </span>
        </div>

        {!signedIn && (
          <p className="rounded-xl border border-white/10 bg-[#0A0908] px-3 py-2 text-xs text-white/45">
            This form saves on this device first. Sign in whenever you want it to sync everywhere.
          </p>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

      </form>
    </SidebarFrame>
  )
}

export function FormComposer({
  open,
  onClose,
  workspaceId,
  signedIn,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (form: LocalForm) => void
}) {
  useSidebarPanel(open, {
    key: 'form-composer',
    width: 480,
    render: (api) => (
      <FormComposerContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        workspaceId={workspaceId}
        signedIn={signedIn}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
