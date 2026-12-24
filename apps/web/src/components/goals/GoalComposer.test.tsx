// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: Record<string, unknown>) => ReactNode
  },
  api: null as null | {
    key: string
    close: ReturnType<typeof vi.fn>
    subscribe: ReturnType<typeof vi.fn>
    back: ReturnType<typeof vi.fn>
    send: ReturnType<typeof vi.fn>
  },
  push: vi.fn(),
  buildLocalGoal: vi.fn(),
  saveLocalGoal: vi.fn(),
  deleteLocalGoal: vi.fn(),
  readCacheSync: vi.fn(),
  enqueuePending: vi.fn(),
  cancelPending: vi.fn(),
  nudgeSync: vi.fn(),
  datePickerProps: null as null | Record<string, unknown>,
  tagPickerProps: null as null | Record<string, unknown>,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ push: mocks.push }),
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

vi.mock('../sidebar/SidebarPickers', () => ({
  DatePickerLayer: (props: Record<string, unknown>) => {
    mocks.datePickerProps = props
    return <div data-testid="date-picker-layer" />
  },
  TagPickerLayer: (props: Record<string, unknown>) => {
    mocks.tagPickerProps = props
    return <div data-testid="tag-picker-layer" />
  },
}))

vi.mock('../../lib/offline/goal-store', () => ({
  buildLocalGoal: mocks.buildLocalGoal,
  deleteLocalGoal: mocks.deleteLocalGoal,
  saveLocalGoal: mocks.saveLocalGoal,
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

import { GoalComposer } from './GoalComposer'

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const makeApi = () => ({
  key: 'goal-composer',
  close: vi.fn(),
  subscribe: vi.fn(),
  back: vi.fn(),
  send: vi.fn(),
})

const renderComposer = (props: {
  workspaceId?: string | null
  onLocalSaved?: (goal: unknown) => void
  onClose?: () => void
} = {}) => {
  const onClose = props.onClose ?? vi.fn()
  const api = makeApi()
  mocks.api = api
  const outer = render(
    <GoalComposer
      open
      onClose={onClose}
      workspaceId={props.workspaceId === undefined ? 'ws-1' : props.workspaceId}
      onLocalSaved={props.onLocalSaved}
    />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(api as unknown as Record<string, unknown>)}</>)
  return {
    outer,
    content,
    panel,
    onClose,
    api,
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

const baseGoal = (overrides: Record<string, unknown> = {}) => ({
  id: 'goal-1',
  title: '',
  description: '',
  priority: 'medium',
  dueDate: null,
  tags: [],
  workspaceId: 'ws-1',
  status: 'todo',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  localOnly: true,
  pendingAction: 'create',
  ...overrides,
})

const editor = () => screen.getByLabelText('Description editor')
const titleField = () => screen.getByPlaceholderText('What do you want to accomplish?')
const datePickerButton = () =>
  screen.getByRole('button', { name: /Select a due date|Change/ })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.resetAllMocks()
  mocks.panelConfig = null
  mocks.datePickerProps = null
  mocks.tagPickerProps = null
  mocks.buildLocalGoal.mockImplementation((input: Record<string, unknown>) =>
    baseGoal({
      id: 'goal-1',
      title: input.title,
      description: input.description,
      priority: input.priority,
      dueDate: input.dueDate,
      tags: input.tags,
      workspaceId: input.workspaceId,
    }),
  )
  mocks.saveLocalGoal.mockResolvedValue(undefined)
  mocks.deleteLocalGoal.mockResolvedValue(undefined)
  mocks.readCacheSync.mockReturnValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.nudgeSync.mockReturnValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('GoalComposer', () => {
  it('configures the panel, validates empty submissions, edits fields, and opens pickers', async () => {
    const view = renderComposer({ workspaceId: null })
    expect(view.panel).toMatchObject({
      key: 'goal-composer',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 92,
    })
    expect(screen.getByText('Create Goal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeDisabled()
    expect(screen.queryByPlaceholderText('What do you want to accomplish?')).not.toBeInTheDocument()
    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalGoal).not.toHaveBeenCalled()

    fireEvent.change(editor(), { target: { value: 'Ship release' } })
    expect(titleField()).toHaveValue('Ship release')
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeEnabled()

    fireEvent.change(titleField(), { target: { value: '' } })
    expect(screen.getByText('Edited')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeDisabled()
    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalGoal).not.toHaveBeenCalled()
    fireEvent.change(titleField(), { target: { value: 'My goal' } })

    fireEvent.click(screen.getByRole('button', { name: 'low' }))
    expect(screen.getByRole('button', { name: 'low' }).style.backgroundColor).toBe(
      'var(--ob-tone-green)',
    )
    fireEvent.click(screen.getByRole('button', { name: 'high' }))
    expect(screen.getByRole('button', { name: 'high' }).style.backgroundColor).toBe(
      'var(--ob-tone-amber)',
    )
    fireEvent.click(screen.getByRole('button', { name: 'medium' }))

    fireEvent.click(datePickerButton())
    const dateLayer = mocks.push.mock.calls[0]![0]
    expect(dateLayer).toMatchObject({
      key: 'date-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const pickerApi = { key: 'date-picker' }
    const dateView = render(dateLayer.render(pickerApi))
    expect(mocks.datePickerProps).toMatchObject({
      api: pickerApi,
      parentKey: 'goal-composer',
      value: null,
      title: 'Target due date',
      accent: '#A855F7',
    })
    dateView.unmount()

    fireEvent.click(screen.getByRole('button', { name: /No tags selected/ }))
    const tagLayer = mocks.push.mock.calls[1]![0]
    expect(tagLayer).toMatchObject({
      key: 'tag-picker',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const tagView = render(tagLayer.render(pickerApi))
    expect(mocks.tagPickerProps).toMatchObject({
      api: pickerApi,
      parentKey: 'goal-composer',
      value: [],
      accent: '#A855F7',
    })
    tagView.unmount()

    const subscriber = view.api.subscribe.mock.calls[0]![0] as (payload: unknown) => void
    subscriber(null)
    subscriber('bad')
    subscriber({ type: 'other' })
    subscriber({ type: 'tags-picked', tags: 'nope' })
    subscriber({ type: 'date-picked', value: '2026-05-10' })
    await flush()
    expect(datePickerButton()).toHaveTextContent('Sun, May 10, 2026')
    expect(screen.getAllByRole('button', { name: 'Clear' })).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' }).at(-1)!)
    expect(datePickerButton()).toHaveTextContent('Select a due date')

    subscriber({ type: 'date-picked', value: '' })
    subscriber({ type: 'tags-picked', tags: ['alpha', 'beta'] })
    await flush()
    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.queryByText('No tags selected. Tap to add tags...')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /alpha/ }))
    expect(screen.queryByText('alpha')).not.toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
    expect(mocks.push).toHaveBeenCalledTimes(3)
    expect(mocks.push.mock.calls[2]![0]).toMatchObject({ key: 'tag-picker' })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(view.api.close).toHaveBeenCalledTimes(2)
  })

  it('derives titles from tags and persists debounced drafts with all fields', async () => {
    mocks.buildLocalGoal.mockReturnValueOnce(baseGoal({ id: 'draft-1' }))
    const view = renderComposer()
    const subscriber = view.api.subscribe.mock.calls[0]![0] as (payload: unknown) => void
    subscriber({ type: 'tags-picked', tags: ['work', 'urgent'] })
    await flush()
    expect(titleField()).toHaveValue('work urgent')

    fireEvent.change(editor(), { target: { value: 'Description' } })
    fireEvent.click(screen.getByRole('button', { name: 'high' }))
    subscriber({ type: 'date-picked', value: '2026-05-10' })
    await flush()
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    expect(mocks.buildLocalGoal).toHaveBeenCalledWith({
      title: 'Description',
      description: 'Description',
      priority: 'high',
      dueDate: new Date('2026-05-10T12:00:00').toISOString(),
      workspaceId: 'ws-1',
      tags: ['work', 'urgent'],
    })
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)
    const first = mocks.saveLocalGoal.mock.calls[0]![0]
    expect(first).toMatchObject({
      id: 'draft-1',
      title: 'Description',
      priority: 'high',
      tags: ['work', 'urgent'],
      localOnly: true,
      pendingAction: 'create',
    })
    expect(first.dueDate).toBe(new Date('2026-05-10T12:00:00').toISOString())
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'draft-1', 'upsert', {
      typing: true,
    })
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })

    fireEvent.change(editor(), { target: { value: 'x'.repeat(20_050) } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    const second = mocks.saveLocalGoal.mock.calls[1]![0]
    expect(second.id).toBe('draft-1')
    expect(second.description).toHaveLength(20_000)
    expect(second.title).toHaveLength(206)

    fireEvent.change(titleField(), { target: { value: '' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(3)
    expect(mocks.cancelPending).toHaveBeenCalledWith('goal', 'draft-1')

    subscriber({ type: 'tags-picked', tags: [] })
    subscriber({ type: 'date-picked', value: '' })
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(3)
  })

  it('cancels queued sync when an existing draft becomes empty', async () => {
    mocks.buildLocalGoal.mockReturnValueOnce(baseGoal({ id: 'draft-1' }))
    renderComposer()
    fireEvent.change(editor(), { target: { value: 'Body' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.cancelPending.mockClear()
    mocks.saveLocalGoal.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.saveLocalGoal).not.toHaveBeenCalled()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('draft-1')
  })

  it('discards synced and unsynced drafts on clear and survives delete errors', async () => {
    mocks.buildLocalGoal.mockReturnValueOnce(baseGoal({ id: 'draft-1' }))
    mocks.readCacheSync.mockReturnValue({ items: [{ id: 'draft-1' }] })
    renderComposer()
    fireEvent.change(editor(), { target: { value: 'Draft' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()

    fireEvent.change(editor(), { target: { value: 'Updated draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.readCacheSync).toHaveBeenCalledWith('goals')
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('draft-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('goal', 'draft-1')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'draft-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(editor()).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledTimes(1)

    mocks.deleteLocalGoal.mockRejectedValueOnce(new Error('gone'))
    mocks.readCacheSync.mockReturnValue(undefined)
    fireEvent.change(editor(), { target: { value: 'Second draft' } })
    mocks.buildLocalGoal.mockReturnValueOnce(baseGoal({ id: 'draft-2' }))
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.enqueuePending.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('draft-2')
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
  })

  it('submits once, ignores reentrant submits, and skips cleanup', async () => {
    let resolveSave!: () => void
    mocks.saveLocalGoal.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveSave = resolve
      }),
    )
    const view = renderComposer()
    fireEvent.change(editor(), { target: { value: 'Goal body' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(screen.getByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)

    await act(async () => resolveSave())
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'goal-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(view.api.close).toHaveBeenCalledTimes(1)
    expect(editor()).toHaveValue('')

    view.unmount()
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)
  })

  it('renders errors and success with onLocalSaved', async () => {
    const onLocalSaved = vi.fn()
    mocks.saveLocalGoal.mockRejectedValueOnce(new Error('Disk full'))
    const view = renderComposer({ onLocalSaved })
    fireEvent.change(editor(), { target: { value: 'Body' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(screen.getByText('Disk full')).toBeInTheDocument()

    mocks.saveLocalGoal.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(screen.getByText('Could not save the goal')).toBeInTheDocument()

    mocks.saveLocalGoal.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(onLocalSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'goal-1' }))
    view.unmount()
  })

  it('persists pending edits on unmount and skips empty unmounts', async () => {
    const first = renderComposer()
    fireEvent.change(editor(), { target: { value: 'Pending' } })
    first.unmount()
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)

    const second = renderComposer()
    fireEvent.change(editor(), { target: { value: 'Temporary' } })
    fireEvent.change(editor(), { target: { value: '' } })
    second.unmount()
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalledTimes(1)
  })
})
