// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  api: { close: vi.fn() },
  ulid: vi.fn(),
  buildLocalForm: vi.fn(),
  saveLocalForm: vi.fn(),
  deleteLocalForm: vi.fn(),
  readCacheSync: vi.fn(),
  enqueuePending: vi.fn(),
  cancelPending: vi.fn(),
  nudgeSync: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder?: string
  }) => (
    <textarea
      aria-label="Description editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../../lib/offline/form-store', () => ({
  buildLocalForm: mocks.buildLocalForm,
  deleteLocalForm: mocks.deleteLocalForm,
  saveLocalForm: mocks.saveLocalForm,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { FormComposer } from './FormComposer'

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const renderComposer = (props: {
  workspaceId?: string | null
  onLocalSaved?: (form: unknown) => void
  onClose?: () => void
} = {}) => {
  const onClose = props.onClose ?? vi.fn()
  const outer = render(
    <FormComposer
      open
      onClose={onClose}
      workspaceId={props.workspaceId === undefined ? 'ws-1' : props.workspaceId}
      onLocalSaved={props.onLocalSaved}
    />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(mocks.api)}</>)
  return {
    outer,
    content,
    panel,
    onClose,
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

const baseForm = (overrides: Record<string, unknown> = {}) => ({
  id: 'form-1',
  title: '',
  description: '',
  isPublished: false,
  isClosed: false,
  status: 'draft',
  workspaceId: 'ws-1',
  fieldCount: 0,
  responseCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  localOnly: true,
  fields: [],
  detailFields: [],
  pendingAction: 'create',
  ...overrides,
})

const descriptionEditor = () => screen.getByLabelText('Description editor')
const questionsBox = () =>
  screen.getByPlaceholderText(/One question per line/)
const titleInput = () => screen.getByPlaceholderText('Untitled form')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.resetAllMocks()
  mocks.panelConfig = null
  let nextId = 0
  mocks.ulid.mockImplementation((prefix?: string) => `${prefix ?? 'id'}-${++nextId}`)
  mocks.buildLocalForm.mockImplementation((input: Record<string, unknown>) =>
    baseForm({
      id: 'form-1',
      title: input.title,
      description: input.description,
      workspaceId: input.workspaceId,
      fields: input.fields,
      detailFields: [],
    }),
  )
  mocks.saveLocalForm.mockResolvedValue(undefined)
  mocks.deleteLocalForm.mockResolvedValue(undefined)
  mocks.readCacheSync.mockReturnValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.nudgeSync.mockReturnValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('FormComposer', () => {
  it('configures the panel, validates empty submissions, and tracks question count', async () => {
    renderComposer({ workspaceId: null })
    const panel = mocks.panelConfig!
    expect(panel).toMatchObject({
      key: 'form-composer',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 92,
    })
    expect(screen.getByText('New Form')).toBeInTheDocument()
    expect(screen.getByText('0 questions')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create form' })).toBeDisabled()
    expect(screen.queryByPlaceholderText('Untitled form')).not.toBeInTheDocument()

    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalForm).not.toHaveBeenCalled()

    fireEvent.change(questionsBox(), { target: { value: 'Your name\n\n  ' } })
    expect(screen.getByText('1 question')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Untitled form')).toHaveValue('Your name')
    expect(screen.getByRole('button', { name: 'Create form' })).toBeEnabled()

    fireEvent.change(titleInput(), { target: { value: '' } })
    expect(screen.getByText('Edited')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create form' })).toBeDisabled()

    fireEvent.change(titleInput(), { target: { value: 'Manual title' } })
    expect(screen.getByRole('button', { name: 'Create form' })).toBeEnabled()

    fireEvent.change(descriptionEditor(), { target: { value: 'Some description' } })
    fireEvent.change(questionsBox(), { target: { value: 'One\nTwo\nThree' } })
    expect(screen.getByText('3 questions')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })

  it('debounces draft saves, preserves field identity, and cancels queued syncs without title or fields', async () => {
    mocks.buildLocalForm.mockReturnValueOnce(
      baseForm({
        id: 'draft-1',
        detailFields: [
          {
            id: 'existing-field',
            label: 'Name',
            type: 'email',
            required: true,
            options: ['x'],
          },
        ],
      }),
    )
    renderComposer()
    expect(screen.getByText('0 questions')).toBeInTheDocument()

    fireEvent.change(descriptionEditor(), { target: { value: 'Intro copy' } })
    fireEvent.change(questionsBox(), { target: { value: 'Name\nEmail' } })
    expect(screen.getByText('2 questions')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(179)
    })
    expect(mocks.saveLocalForm).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    await flush()

    expect(mocks.buildLocalForm).toHaveBeenCalledWith({
      title: 'Intro copy',
      description: 'Intro copy',
      fields: ['Name', 'Email'],
      workspaceId: 'ws-1',
    })
    expect(mocks.saveLocalForm).toHaveBeenCalledTimes(1)
    const firstDraft = mocks.saveLocalForm.mock.calls[0]![0]
    expect(firstDraft.detailFields).toEqual([
      {
        id: 'existing-field',
        label: 'Name',
        type: 'email',
        required: true,
        options: ['x'],
      },
      {
        id: expect.any(String),
        label: 'Email',
        type: 'text',
        required: false,
        options: [],
      },
    ])
    expect(firstDraft.fields).toEqual(['Name', 'Email'])
    expect(firstDraft.fieldCount).toBe(2)
    expect(firstDraft.description).toBe('Intro copy')
    expect(firstDraft.pendingAction).toBe('create')
    expect(firstDraft.localOnly).toBe(true)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', firstDraft.id, 'upsert', {
      typing: true,
    })
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })

    fireEvent.change(questionsBox(), { target: { value: 'Renamed\nEmail\nOther' } })
    fireEvent.change(titleInput(), { target: { value: '  Custom  ' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()

    const secondDraft = mocks.saveLocalForm.mock.calls[1]![0]
    expect(secondDraft.title).toBe('Custom')
    expect(secondDraft.detailFields.map((field: { label: string; id: string }) => [field.label, field.id])).toEqual([
      ['Renamed', 'existing-field'],
      ['Email', firstDraft.detailFields[1].id],
      ['Other', expect.any(String)],
    ])

    fireEvent.change(descriptionEditor(), { target: { value: 'x'.repeat(20_050) } })
    expect(descriptionEditor()).toHaveValue('x'.repeat(20_050))
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    expect(mocks.saveLocalForm.mock.calls[2]![0].description).toHaveLength(20_000)
    expect(mocks.saveLocalForm.mock.calls[2]![0].detailFields[0].required).toBe(true)

    fireEvent.change(titleInput(), { target: { value: '' } })
    fireEvent.change(questionsBox(), { target: { value: '' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    expect(mocks.cancelPending).toHaveBeenCalledWith('form', 'draft-1')
    expect(mocks.saveLocalForm).toHaveBeenCalledTimes(4)
  })

  it('discards a synced draft on clear and enqueues remote deletion', async () => {
    mocks.buildLocalForm.mockReturnValueOnce(baseForm({ id: 'draft-1' }))
    mocks.readCacheSync.mockReturnValue({ items: [{ id: 'draft-1' }] })
    renderComposer()
    fireEvent.change(descriptionEditor(), { target: { value: 'Draft' } })
    fireEvent.change(questionsBox(), { target: { value: 'Name' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.readCacheSync.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()

    fireEvent.change(descriptionEditor(), { target: { value: 'Draft updated' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()

    expect(mocks.readCacheSync).toHaveBeenCalledWith('forms')
    expect(mocks.deleteLocalForm).toHaveBeenCalledWith('draft-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('form', 'draft-1')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'draft-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(screen.getByText('0 questions')).toBeInTheDocument()
    expect(descriptionEditor()).toHaveValue('')
  })

  it('discards an unsynced draft and swallows local delete failures', async () => {
    mocks.buildLocalForm.mockReturnValueOnce(baseForm({ id: 'draft-1' }))
    mocks.deleteLocalForm.mockRejectedValueOnce(new Error('gone'))
    renderComposer()
    fireEvent.change(descriptionEditor(), { target: { value: 'Draft' } })
    fireEvent.change(questionsBox(), { target: { value: 'Name' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalForm).toHaveBeenCalledWith('draft-1')
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.nudgeSync).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalForm).toHaveBeenCalledTimes(1)
  })

  it('submits a form once, calls onLocalSaved, resets state, skips unmount cleanup, and ignores reentrant submits', async () => {
    let resolveSave!: () => void
    const savePromise = new Promise<void>((resolve) => {
      resolveSave = resolve
    })
    mocks.saveLocalForm.mockReturnValueOnce(savePromise)
    const onLocalSaved = vi.fn()
    const view = renderComposer({ onLocalSaved })
    fireEvent.change(descriptionEditor(), { target: { value: 'Collect info' } })
    fireEvent.change(questionsBox(), { target: { value: 'Name\nEmail' } })

    fireEvent.click(screen.getByRole('button', { name: 'Create form' }))
    expect(screen.getByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalForm).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveSave()
    })
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'form-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(onLocalSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'form-1' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(screen.getByText('0 questions')).toBeInTheDocument()
    expect(descriptionEditor()).toHaveValue('')

    view.unmount()
    await flush()
    expect(mocks.saveLocalForm).toHaveBeenCalledTimes(1)
  })

  it('works without onLocalSaved and handles error instances and unknown failures', async () => {
    const withoutDetailFields = baseForm()
    delete (withoutDetailFields as Record<string, unknown>).detailFields
    mocks.buildLocalForm.mockReturnValueOnce(withoutDetailFields)
    mocks.saveLocalForm.mockRejectedValueOnce(new Error('Disk full'))
    const view = renderComposer()
    fireEvent.change(descriptionEditor(), { target: { value: 'Title' } })
    fireEvent.change(questionsBox(), { target: { value: 'Name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create form' }))
    await flush()
    expect(screen.getByText('Disk full')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create form' })).toBeEnabled()

    mocks.saveLocalForm.mockRejectedValueOnce('nope')
    fireEvent.click(screen.getByRole('button', { name: 'Create form' }))
    await flush()
    expect(screen.getByText('Could not save the form')).toBeInTheDocument()

    mocks.saveLocalForm.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Create form' }))
    await flush()
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'form-1', 'upsert')
    view.unmount()
  })

  it('persists pending edits on unmount and clears debounce timers while typing', async () => {
    const view = renderComposer()
    fireEvent.change(descriptionEditor(), { target: { value: 'Unsaved title' } })
    fireEvent.change(descriptionEditor(), { target: { value: 'Unsaved title 2' } })
    fireEvent.change(questionsBox(), { target: { value: 'Question' } })
    view.unmount()
    await flush()
    expect(mocks.saveLocalForm).toHaveBeenCalledTimes(1)
    expect(mocks.saveLocalForm.mock.calls[0]![0].description).toBe('Unsaved title 2')

    const second = renderComposer()
    fireEvent.change(descriptionEditor(), { target: { value: 'Only title' } })
    fireEvent.change(descriptionEditor(), { target: { value: '' } })
    expect(screen.queryByPlaceholderText('Untitled form')).not.toBeInTheDocument()
    second.unmount()
    await flush()
    expect(mocks.saveLocalForm).toHaveBeenCalledTimes(1)
  })
})
