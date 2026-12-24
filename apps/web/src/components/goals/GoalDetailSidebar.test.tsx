// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Goal } from '../../server/goals'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { toDateInputValue } from '../sidebar/SidebarChrome'

type GoalView = Goal & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  shareChanged?: boolean
  pendingDelete?: boolean
}

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  openShare: vi.fn(),
  getLocalGoal: vi.fn(),
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  getGoal: vi.fn(),
  saveLocalGoal: vi.fn(),
  deleteLocalGoal: vi.fn(),
  buildPendingGoalUpdate: vi.fn(),
  buildPendingGoalDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  liveGoal: null as GoalView | null,
  datePickerProps: null as null | Record<string, unknown>,
  tagPickerProps: null as null | Record<string, unknown>,
  overflowProps: null as null | Record<string, unknown>,
  metadataProps: null as null | Record<string, unknown>,
  listeners: [] as Array<(payload: unknown) => void>,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ push: mocks.push }),
}))

vi.mock('../share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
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

vi.mock('../context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: {
    onDelete: () => void | Promise<void>
    disabled?: boolean
    [key: string]: unknown
  }) => {
    mocks.overflowProps = props
    return (
      <button
        type="button"
        data-testid="overflow-button"
        disabled={props.disabled}
        onClick={() => void props.onDelete()}
      >
        overflow
      </button>
    )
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
      aria-label="Goal Description"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../common/SyncStatusDot', () => ({
  SyncStatusDot: ({ kind, id }: { kind: string; id: string }) => (
    <span data-testid="sync-dot">
      {kind}:{id}
    </span>
  ),
}))

vi.mock('../common/ObjectMetadataCard', () => ({
  ObjectMetadataCard: (props: Record<string, unknown>) => {
    mocks.metadataProps = props
    return <div data-testid="metadata-card" />
  },
}))

vi.mock('../../lib/local-first/hooks', () => ({
  useLiveObjectRow: () => mocks.liveGoal,
}))

vi.mock('../../server/goals', () => ({
  getGoal: mocks.getGoal,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  readCacheEntry: mocks.readCacheEntry,
}))

vi.mock('../../lib/offline/goal-store', () => ({
  buildPendingGoalUpdate: mocks.buildPendingGoalUpdate,
  buildPendingGoalDelete: mocks.buildPendingGoalDelete,
  deleteLocalGoal: mocks.deleteLocalGoal,
  getLocalGoal: mocks.getLocalGoal,
  saveLocalGoal: mocks.saveLocalGoal,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { GoalDetailSidebar } from './GoalDetailSidebar'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(times = 10) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

const DUE_DATE = '2026-02-15T12:00:00.000Z'

function expectedDueDate(value: string) {
  const input = toDateInputValue(value)
  return input.length === 10 ? new Date(`${input}T12:00:00`).toISOString() : value
}

function makeGoal(overrides: Partial<GoalView> = {}): GoalView {
  return {
    id: 'goal-1',
    title: 'Original Goal',
    description: 'Original description',
    status: 'in_progress',
    priority: 'high',
    dueDate: DUE_DATE,
    completedAt: null,
    workspaceId: 'workspace-1',
    tags: ['alpha', 'beta'],
    isPublic: false,
    isEncrypted: false,
    reminderEnabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function freshEntry(goal: GoalView, savedAt = new Date().toISOString()) {
  return { name: 'goals', items: [goal], savedAt }
}

function useFreshCache(goal: GoalView, savedAt = new Date().toISOString()) {
  const entry = freshEntry(goal, savedAt)
  mocks.readCacheSync.mockReturnValue(entry)
  mocks.readCacheEntry.mockResolvedValue(entry)
  return entry
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'goal-detail',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn((listener: (payload: unknown) => void) => {
      mocks.listeners.push(listener)
      return vi.fn()
    }),
  }
}

function renderSidebar(id = 'goal-1', api = makeApi()) {
  const view = render(<GoalDetailSidebar api={api} id={id} />)
  return {
    api,
    ...view,
    rerenderSidebar: (nextId = id) => view.rerender(<GoalDetailSidebar api={api} id={nextId} />),
  }
}

function sendPickerMessage(payload: unknown) {
  act(() => {
    for (const listener of mocks.listeners) listener(payload)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.liveGoal = null
  mocks.datePickerProps = null
  mocks.tagPickerProps = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.listeners = []
  mocks.readCacheSync.mockReturnValue(null)
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.getLocalGoal.mockResolvedValue(null)
  mocks.getGoal.mockResolvedValue(null)
  mocks.saveLocalGoal.mockResolvedValue(undefined)
  mocks.deleteLocalGoal.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.buildPendingGoalUpdate.mockImplementation(
    (base: GoalView, patch: Partial<Goal>, shareChanged = false) => ({
      ...base,
      ...patch,
      ...(shareChanged ? { shareChanged: true } : {}),
      localOnly: true,
      pendingAction: base.localOnly && base.pendingAction === 'create' ? 'create' : 'update',
    }),
  )
  mocks.buildPendingGoalDelete.mockImplementation((goal: GoalView) => ({
    ...goal,
    pendingDelete: true,
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GoalDetailSidebar', () => {
  it('renders cached goal details, metadata, pickers, public state, and close controls', async () => {
    const goal = makeGoal({
      isPublic: true,
      completedAt: '2026-01-10T03:00:00.000Z',
    })
    useFreshCache(goal)
    const { api, unmount } = renderSidebar()
    await flush()

    expect(screen.getByRole('heading', { name: 'Original Goal' })).toBeInTheDocument()
    expect(screen.getByDisplayValue('Original Goal')).toBeInTheDocument()
    expect(screen.getByLabelText('Goal Description')).toHaveValue('Original description')
    expect(screen.getByText(/^Completed /)).toBeInTheDocument()
    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()
    expect(screen.getByText('Anyone with the public link can view this goal.')).toBeInTheDocument()
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('goal:goal-1')
    expect(screen.getByText('Change')).toBeInTheDocument()
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByTitle('Turn off reminder')).toBeInTheDocument()
    expect(screen.getByTitle('Manage sharing')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeEnabled()
    expect(mocks.metadataProps).toMatchObject({
      id: 'goal-1',
      workspaceId: 'workspace-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })

    const pickerApi = {
      key: 'picker',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }

    fireEvent.click(screen.getByText('Change'))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const dateLayer = mocks.push.mock.calls[0][0]
    expect(dateLayer).toMatchObject({
      key: 'date-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const dateView = render(<>{dateLayer.render(pickerApi)}</>)
    expect(mocks.datePickerProps).toMatchObject({
      api: pickerApi,
      parentKey: 'goal-detail',
      value: DUE_DATE,
      title: 'Target due date',
      accent: '#A855F7',
    })
    dateView.unmount()

    mocks.push.mockClear()
    fireEvent.click(screen.getByText('Add Tag'))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const tagLayer = mocks.push.mock.calls[0][0]
    expect(tagLayer).toMatchObject({
      key: 'tag-picker',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const tagView = render(<>{tagLayer.render(pickerApi)}</>)
    expect(mocks.tagPickerProps).toMatchObject({
      api: pickerApi,
      parentKey: 'goal-detail',
      value: ['alpha', 'beta'],
      accent: '#A855F7',
    })
    tagView.unmount()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalled()
    unmount()
  })

  it('renders loading, not-found, blank-title, and empty field fallbacks', async () => {
    const local = deferred<GoalView | null>()
    mocks.getLocalGoal.mockReturnValueOnce(local.promise)
    const loading = renderSidebar()
    expect(screen.getByText('Loading goal...')).toBeInTheDocument()
    await act(async () => {
      local.resolve(null)
    })
    await flush()
    expect(screen.getByText('This goal could not be found.')).toBeInTheDocument()
    loading.unmount()

    mocks.getLocalGoal.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getGoal.mockResolvedValueOnce(null)
    const notFound = renderSidebar()
    await flush()
    expect(screen.getByText('This goal could not be found.')).toBeInTheDocument()
    notFound.unmount()

    useFreshCache(
      makeGoal({
        title: '',
        description: '',
        status: 'todo',
        priority: 'low',
        dueDate: null,
        completedAt: null,
        workspaceId: null,
        tags: [],
        isPublic: false,
        reminderEnabled: false,
      }),
    )
    const blank = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Goal' })).toBeInTheDocument()
    expect(screen.getByText('Goal details')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Goal title')).toHaveValue('')
    expect(screen.getByText('Pick')).toBeInTheDocument()
    expect(screen.queryByText('Clear')).not.toBeInTheDocument()
    expect(screen.getByText('No tags selected. Tap to add tags...')).toBeInTheDocument()
    expect(screen.queryByText('Anyone with the public link can view this goal.')).not.toBeInTheDocument()
    expect(screen.getByTitle('Remind me before due date')).toBeInTheDocument()
    expect(screen.getByTitle('Share publicly')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeDisabled()
    expect(mocks.overflowProps).toMatchObject({
      title: 'Untitled',
      workspaceId: null,
    })

    fireEvent.click(screen.getByText('Pick'))
    const dateLayer = mocks.push.mock.calls[0][0]
    const pickerApi = {
      key: 'picker',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }
    const dateView = render(<>{dateLayer.render(pickerApi)}</>)
    expect(mocks.datePickerProps).toMatchObject({ value: null })
    dateView.unmount()

    mocks.push.mockClear()
    fireEvent.click(screen.getByText('No tags selected. Tap to add tags...'))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    expect(mocks.push.mock.calls[0][0]).toMatchObject({ key: 'tag-picker' })

    mocks.openShare.mockClear()
    fireEvent.click(screen.getByTitle('Share publicly'))
    expect(mocks.openShare).toHaveBeenCalledWith(expect.objectContaining({ title: 'Untitled' }))
    blank.unmount()
  })

  it('handles pending-delete, local, cache, freshness, remote, and failure loads', async () => {
    mocks.getLocalGoal.mockResolvedValueOnce(makeGoal({ pendingDelete: true }))
    const pendingDelete = renderSidebar()
    await flush()
    expect(screen.getByText('This goal could not be found.')).toBeInTheDocument()
    pendingDelete.unmount()

    const localOnly = makeGoal({ title: 'Local Only', localOnly: true, pendingAction: 'create' })
    mocks.getLocalGoal.mockResolvedValueOnce(localOnly)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const localView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Local Only')).toBeInTheDocument()
    expect(mocks.getGoal).not.toHaveBeenCalled()
    localView.unmount()

    const localFresh = makeGoal({ title: 'Local Fresh' })
    mocks.getLocalGoal.mockResolvedValueOnce(localFresh)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [],
      savedAt: new Date().toISOString(),
    })
    const localFreshView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Local Fresh')).toBeInTheDocument()
    expect(mocks.getGoal).not.toHaveBeenCalled()
    localFreshView.unmount()

    const remote = makeGoal({ title: 'Remote Goal' })
    mocks.getLocalGoal.mockRejectedValueOnce(new Error('local fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache fail'))
    mocks.getGoal.mockResolvedValueOnce(remote)
    const remoteView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Remote Goal')).toBeInTheDocument()
    remoteView.unmount()

    useFreshCache(makeGoal({ title: 'Cached Fresh' }))
    mocks.getGoal.mockClear()
    const cached = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Cached Fresh')).toBeInTheDocument()
    expect(mocks.getGoal).not.toHaveBeenCalled()
    cached.unmount()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [makeGoal({ title: 'Cached Stale' })],
      savedAt: '',
    })
    mocks.getGoal.mockResolvedValueOnce(makeGoal({ title: 'Remote Wins' }))
    const falsyStamp = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Remote Wins')).toBeInTheDocument()
    falsyStamp.unmount()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [makeGoal({ title: 'Cached Invalid' })],
      savedAt: 'not-a-date',
    })
    mocks.getGoal.mockRejectedValueOnce(new Error('network down'))
    const invalidStamp = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Cached Invalid')).toBeInTheDocument()
    invalidStamp.unmount()

    const old = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [makeGoal({ title: 'Cached Old' })],
      savedAt: old,
    })
    mocks.getGoal.mockImplementationOnce(() => {
      throw new Error('sync boom')
    })
    const oldView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Cached Old')).toBeInTheDocument()
    oldView.unmount()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [makeGoal({ title: 'Fresh No Cached' })],
      savedAt: new Date().toISOString(),
    })
    const freshCached = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Fresh No Cached')).toBeInTheDocument()
    freshCached.unmount()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [],
      savedAt: new Date().toISOString(),
    })
    mocks.getGoal.mockResolvedValueOnce(makeGoal({ title: 'Fresh Remote' }))
    const freshNoRow = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Fresh Remote')).toBeInTheDocument()
    freshNoRow.unmount()

    const remoteDeferred = deferred<GoalView | null>()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'goals',
      items: [makeGoal({ title: 'Cached Before Remote' })],
      savedAt: '2000-01-01T00:00:00.000Z',
    })
    mocks.getGoal.mockReturnValueOnce(remoteDeferred.promise)
    const dirtyView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Local Edit' },
    })
    await flush()
    await act(async () => {
      remoteDeferred.resolve(makeGoal({ title: 'Late Remote' }))
    })
    await flush()
    expect(screen.getByDisplayValue('Local Edit')).toBeInTheDocument()
    dirtyView.unmount()
  })

  it('cancels in-flight loads after unmount at each async checkpoint', async () => {
    const local = deferred<GoalView | null>()
    mocks.getLocalGoal.mockReturnValueOnce(local.promise)
    const first = renderSidebar()
    first.unmount()
    await act(async () => {
      local.resolve(null)
    })
    await flush()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()

    const cache = deferred<unknown>()
    mocks.getLocalGoal.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockReturnValueOnce(cache.promise)
    const second = renderSidebar()
    await flush()
    second.unmount()
    await act(async () => {
      cache.resolve(null)
    })
    await flush()
    expect(mocks.getGoal).not.toHaveBeenCalled()

    const remote = deferred<GoalView | null>()
    mocks.getLocalGoal.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getGoal.mockReturnValueOnce(remote.promise)
    const third = renderSidebar()
    await flush()
    third.unmount()
    await act(async () => {
      remote.resolve(makeGoal({ title: 'Too Late' }))
    })
    await flush()
    expect(mocks.getGoal).toHaveBeenCalled()
  })

  it('applies live row updates for null, stale, clean newer, and dirty branches', async () => {
    mocks.liveGoal = makeGoal({ title: 'Live First' })
    const first = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Live First')).toBeInTheDocument()
    first.unmount()

    useFreshCache(makeGoal({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }))
    mocks.liveGoal = makeGoal({ title: 'Older Live', updatedAt: '2026-01-01T00:00:00.000Z' })
    const stale = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Current')).toBeInTheDocument()
    stale.unmount()

    useFreshCache(makeGoal({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }))
    mocks.liveGoal = makeGoal({
      title: 'Fresh Live',
      description: 'Live description',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const fresh = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Fresh Live')).toBeInTheDocument()
    expect(screen.getByLabelText('Goal Description')).toHaveValue('Live description')
    fresh.unmount()

    useFreshCache(makeGoal())
    mocks.liveGoal = null
    const dirty = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Draft Title' },
    })
    mocks.liveGoal = makeGoal({
      title: 'Live During Draft',
      updatedAt: '2026-04-01T00:00:00.000Z',
    })
    dirty.rerenderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Draft Title')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Live During Draft' })).toBeInTheDocument()
    dirty.unmount()
    await flush()

    mocks.liveGoal = null
    useFreshCache(makeGoal({ title: '' }))
    const blankDirty = renderSidebar()
    await flush()
    mocks.liveGoal = makeGoal({
      title: 'Live Blank',
      updatedAt: '2026-05-01T00:00:00.000Z',
    })
    blankDirty.rerenderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Live Blank' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Goal title')).toHaveValue('')
    blankDirty.unmount()
  })

  it('applies date and tag picker messages and resets saved state', async () => {
    useFreshCache(makeGoal({ dueDate: null, tags: [] }))
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(screen.getByText('Saved')).toBeInTheDocument()

    sendPickerMessage({ type: 'date-picked', value: '2026-03-01' })
    await flush()
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByText('Change')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ dueDate: expectedDueDate('2026-03-01') }),
      false,
    )

    sendPickerMessage({ type: 'tags-picked', tags: ['gamma', 'delta'] })
    await flush()
    expect(screen.getByText('gamma')).toBeInTheDocument()
    expect(screen.getByText('delta')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    sendPickerMessage({ type: 'date-picked', value: null })
    await flush()
    expect(screen.getByText('Pick')).toBeInTheDocument()
    unmount()
  })

  it('keeps pending edits across debounce, in-flight guards, unmount, and clean unmount', async () => {
    useFreshCache(makeGoal({ shareChanged: true }))
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Debounced Title' },
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230))
    })
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Original Goal' }),
      expect.objectContaining({ title: 'Debounced Title' }),
      true,
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith(
      'goal',
      'goal-1',
      'upsert',
      { typing: true },
    )
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })
    expect(screen.getByText('Saved')).toBeInTheDocument()

    const pendingSave = deferred<void>()
    mocks.saveLocalGoal.mockReturnValueOnce(pendingSave.promise)
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'In Flight One' },
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230))
    })
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'In Flight Two' },
    })
    await act(async () => {
      pendingSave.resolve(undefined)
    })
    await flush()
    expect(screen.getByDisplayValue('In Flight Two')).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230))
    })
    await flush()
    expect(mocks.saveLocalGoal).toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Unmounted Title' },
    })
    unmount()
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'In Flight Two' }),
      expect.objectContaining({ title: 'Unmounted Title' }),
      true,
    )

    // Unmounting a clean goal flushes nothing.
    mocks.buildPendingGoalUpdate.mockClear()
    useFreshCache(makeGoal())
    const clean = renderSidebar()
    await flush()
    clean.unmount()
    await flush()
    expect(mocks.buildPendingGoalUpdate).not.toHaveBeenCalled()
  })

  it('saves through the button with due-date and timer variants', async () => {
    useFreshCache(makeGoal({ shareChanged: true }))
    const pendingSave = deferred<void>()
    mocks.saveLocalGoal.mockReturnValueOnce(pendingSave.promise)
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Saved Directly' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(mocks.overflowProps?.disabled).toBe(true)
    await act(async () => {
      pendingSave.resolve(undefined)
    })
    await flush()
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeEnabled()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Original Goal' }),
      expect.objectContaining({
        title: 'Saved Directly',
        dueDate: expectedDueDate(DUE_DATE),
      }),
      true,
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'goal-1', 'upsert', {})
    expect(screen.getByText('Saved')).toBeInTheDocument()
    unmount()

    // Clean save without a pending timer, null due date.
    useFreshCache(makeGoal({ dueDate: null, shareChanged: false }))
    const clean = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ dueDate: null }),
      false,
    )
    clean.unmount()

    // Invalid due-date strings keep the raw value in both the effect patch and save patch.
    mocks.buildPendingGoalUpdate.mockClear()
    useFreshCache(makeGoal({ dueDate: 'not-a-date', title: 'Invalid Due' }))
    const invalidDue = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ dueDate: 'not-a-date' }),
      false,
    )
    invalidDue.unmount()
  })

  it('updates status, priority, due date, tags, and covers changed comparisons', async () => {
    useFreshCache(makeGoal())
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.change(screen.getByLabelText('Goal Description'), {
      target: { value: 'Updated description' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(screen.getByRole('button', { name: 'low' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    fireEvent.click(screen.getByRole('button', { name: 'alpha' }))
    await flush()
    expect(screen.getByText('Pick')).toBeInTheDocument()
    expect(screen.queryByText('alpha')).not.toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        description: 'Updated description',
        status: 'done',
        priority: 'low',
        dueDate: null,
        tags: ['beta'],
      }),
      false,
    )
    unmount()

    // In-progress and medium defaults cover other active option combos.
    useFreshCache(makeGoal({ status: 'blocked', priority: 'medium' }))
    const defaultView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'In progress' }))
    fireEvent.click(screen.getByRole('button', { name: 'medium' }))
    fireEvent.click(screen.getByRole('button', { name: 'high' }))
    fireEvent.click(screen.getByRole('button', { name: 'low' }))
    defaultView.unmount()

    // No changes leaves no pending patch and clears timers.
    const expectNoPatch = async (goal: GoalView) => {
      mocks.buildPendingGoalUpdate.mockClear()
      mocks.readCacheSync.mockReturnValue(null)
      mocks.readCacheEntry.mockResolvedValue(freshEntry(goal))
      mocks.getLocalGoal.mockResolvedValue(null)
      const view = renderSidebar()
      await flush()
      view.unmount()
      await flush()
      expect(mocks.buildPendingGoalUpdate).not.toHaveBeenCalled()
    }
    await expectNoPatch(makeGoal())
    await expectNoPatch(makeGoal({ dueDate: null, tags: [] }))
    await expectNoPatch(makeGoal({ dueDate: 'not-a-date' }))

    // Reverting a draft back to the saved value clears the pending timer path.
    useFreshCache(makeGoal())
    const revert = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Temporary' },
    })
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Original Goal' },
    })
    await flush()
    revert.unmount()
    expect(mocks.buildPendingGoalUpdate).not.toHaveBeenCalled()
  })

  it('toggles reminders and opens the share panel with public and private callbacks', async () => {
    useFreshCache(makeGoal({ shareChanged: true }))
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Turn off reminder'))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.anything(),
      { reminderEnabled: false },
      true,
    )
    expect(screen.getByTitle('Remind me before due date')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Remind me before due date'))
    await flush()
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      { reminderEnabled: true },
      true,
    )
    expect(screen.getByTitle('Turn off reminder')).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Share publicly'))
    const privateShare = mocks.openShare.mock.calls[0][0]
    expect(privateShare).toMatchObject({
      resourceType: 'goal',
      resourceId: 'goal-1',
      title: 'Original Goal',
      isPublic: false,
      accentColor: '#A855F7',
      description: 'Share this goal with a public link. Stop sharing anytime from this panel.',
    })
    expect(await privateShare.getShareUrl()).toBe(`${window.location.origin}/goal/goal-1`)
    expect(await privateShare.enableShare()).toBe(`${window.location.origin}/goal/goal-1`)
    expect(await privateShare.disableShare()).toBeUndefined()
    unmount()

    useFreshCache(makeGoal({ isPublic: true, title: 'Public Goal' }))
    const publicView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Manage sharing'))
    const publicShare = mocks.openShare.mock.calls[1][0]
    expect(await publicShare.getShareUrl()).toBe(`${window.location.origin}/goal/goal-1`)
    expect(await publicShare.disableShare()).toBeUndefined()
    expect(await publicShare.enableShare()).toBe(`${window.location.origin}/goal/goal-1`)
    publicView.unmount()
  })

  it('deletes local-only and regular goals, clearing timers and closing the sidebar', async () => {
    useFreshCache(makeGoal({ localOnly: true, pendingAction: 'create' }))
    mocks.deleteLocalGoal.mockRejectedValueOnce(new Error('delete failed'))
    const local = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('goal-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('goal', 'goal-1')
    expect(local.api.close).toHaveBeenCalled()
    local.unmount()

    useFreshCache(makeGoal())
    const pendingDelete = deferred<void>()
    mocks.saveLocalGoal.mockReturnValueOnce(pendingDelete.promise)
    const regular = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Goal title'), {
      target: { value: 'Delete Draft' },
    })
    fireEvent.click(screen.getByTestId('overflow-button'))
    expect(mocks.overflowProps?.disabled).toBe(true)
    await act(async () => {
      pendingDelete.resolve(undefined)
    })
    await flush()
    expect(mocks.buildPendingGoalDelete).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'goal-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(regular.api.close).toHaveBeenCalled()
    regular.unmount()
  })

  it('ignores stale share callbacks when the current goal row is gone', async () => {
    useFreshCache(makeGoal())
    const view = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Share publicly'))
    const share = mocks.openShare.mock.calls[0][0]

    mocks.getLocalGoal.mockResolvedValueOnce(makeGoal({ pendingDelete: true }))
    view.rerenderSidebar('other-goal')
    await flush()
    expect(screen.getByText('This goal could not be found.')).toBeInTheDocument()
    mocks.buildPendingGoalUpdate.mockClear()
    expect(await share.getShareUrl()).toBe(`${window.location.origin}/goal/goal-1`)
    expect(mocks.buildPendingGoalUpdate).not.toHaveBeenCalled()
    view.unmount()
  })
})
