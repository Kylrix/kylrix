// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Idea } from '../../server/ideas'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

type IdeaView = Idea & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  openShare: vi.fn(),
  getLocalIdea: vi.fn(),
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  getIdea: vi.fn(),
  saveLocalIdea: vi.fn(),
  deleteLocalIdea: vi.fn(),
  buildPendingIdeaUpdate: vi.fn(),
  buildPendingIdeaDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  liveIdea: null as IdeaView | null,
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
      <button type="button" data-testid="overflow-button" onClick={() => void props.onDelete()}>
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
      aria-label="Markdown Content"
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
  useLiveObjectRow: () => mocks.liveIdea,
}))

vi.mock('../../server/ideas', () => ({
  getIdea: mocks.getIdea,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  readCacheEntry: mocks.readCacheEntry,
}))

vi.mock('../../lib/offline/idea-store', () => ({
  buildPendingIdeaUpdate: mocks.buildPendingIdeaUpdate,
  buildPendingIdeaDelete: mocks.buildPendingIdeaDelete,
  deleteLocalIdea: mocks.deleteLocalIdea,
  getLocalIdea: mocks.getLocalIdea,
  saveLocalIdea: mocks.saveLocalIdea,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { IdeaDetailSidebar } from './IdeaDetailSidebar'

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

async function flush(times = 8) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function makeIdea(overrides: Partial<IdeaView> = {}): IdeaView {
  return {
    id: 'idea-1',
    title: 'Original Title',
    content: 'Original content',
    summary: null,
    tags: ['alpha'],
    isPinned: false,
    isLocked: false,
    isEncrypted: false,
    isPublic: false,
    workspaceId: 'workspace-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function freshEntry(idea: IdeaView, savedAt = new Date().toISOString()) {
  return { name: 'ideas', items: [idea], savedAt }
}

function useFreshCache(idea: IdeaView, savedAt = new Date().toISOString()) {
  const entry = freshEntry(idea, savedAt)
  mocks.readCacheSync.mockReturnValue(entry)
  mocks.readCacheEntry.mockResolvedValue(entry)
  return entry
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'idea-detail',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn((listener: (payload: unknown) => void) => {
      mocks.listeners.push(listener)
      return vi.fn()
    }),
  }
}

function renderSidebar(id = 'idea-1', api = makeApi()) {
  const view = render(<IdeaDetailSidebar api={api} id={id} />)
  return {
    api,
    ...view,
    rerenderSidebar: () => view.rerender(<IdeaDetailSidebar api={api} id={id} />),
  }
}

function fireRemote(detail: unknown) {
  act(() => {
    window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail }))
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.liveIdea = null
  mocks.tagPickerProps = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.listeners = []
  mocks.readCacheSync.mockReturnValue(null)
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.getLocalIdea.mockResolvedValue(null)
  mocks.getIdea.mockResolvedValue(null)
  mocks.saveLocalIdea.mockResolvedValue(undefined)
  mocks.deleteLocalIdea.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.buildPendingIdeaUpdate.mockImplementation((base: IdeaView, patch: Partial<Idea>) => ({
    ...base,
    ...patch,
    localOnly: true,
    pendingAction: base.localOnly && base.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingIdeaDelete.mockImplementation((idea: IdeaView) => ({
    ...idea,
    pendingDelete: true,
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('IdeaDetailSidebar', () => {
  it('renders cached idea details, metadata, tags, save state, and picker', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const { api } = renderSidebar()
    await flush()

    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Original Title')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Original content')
    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('idea:idea-1')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({
      id: 'idea-1',
      workspaceId: 'workspace-1',
      createdAt: idea.createdAt,
      updatedAt: idea.updatedAt,
    })
    expect(mocks.overflowProps).toMatchObject({
      kind: 'idea',
      id: 'idea-1',
      title: 'Original Title',
      workspaceId: 'workspace-1',
      row: idea,
      disabled: false,
    })
    expect(mocks.listeners.length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Changed Title' } })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ Add tag' }))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const layer = mocks.push.mock.calls[0][0]
    expect(layer).toMatchObject({
      key: 'tag-picker',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const pickerApi = { key: 'tag-picker', close: vi.fn(), back: vi.fn(), send: vi.fn(), subscribe: vi.fn() }
    const pickerView = render(<>{layer.render(pickerApi)}</>)
    expect(mocks.tagPickerProps).toMatchObject({
      api: pickerApi,
      parentKey: 'idea-detail',
      value: ['alpha'],
      accent: '#6366F1',
    })
    pickerView.unmount()

    mocks.push.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /alpha/ }))
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'idea-1' }), {
      tags: [],
    })
    expect(api.close).not.toHaveBeenCalled()
    expect(screen.getByText('No tags yet. Tap to add tags...')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /No tags yet/ }))
    expect(mocks.push).toHaveBeenCalledTimes(1)
  })

  it('clears and persists edited title and content through save and debounce', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    renderSidebar()
    await flush()

    await act(async () => {
      vi.useFakeTimers()
    })
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'New Title' } })
    fireEvent.change(screen.getByLabelText('Markdown Content'), { target: { value: 'New content' } })
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Final Title' } })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    await flush()

    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { title: 'Final Title', content: 'New content' },
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith(
      'idea',
      'idea-1',
      'upsert',
      { typing: true },
    )
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })
    expect(screen.getByText('Saved')).toBeInTheDocument()

    // Reverting before debounce clears pending work.
    mocks.buildPendingIdeaUpdate.mockClear()
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Temp' } })
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Final Title' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(mocks.buildPendingIdeaUpdate).not.toHaveBeenCalled()

    // Save with pending changes persists immediately and clears the timer.
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Saved Title' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { title: 'Saved Title' },
    )
    expect(mocks.enqueuePending).toHaveBeenLastCalledWith('idea', 'idea-1', 'upsert', {})
    expect(mocks.nudgeSync).toHaveBeenLastCalledWith({})
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledTimes(1)
  })

  it('keeps dirty state when editing during an in-flight debounce save', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    renderSidebar()
    await flush()

    vi.useFakeTimers()
    const save = deferred<void>()
    mocks.saveLocalIdea.mockImplementationOnce(() => save.promise)

    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'First' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    // First persist is awaiting saveLocalIdea.
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Second' } })
    await act(async () => {
      save.resolve()
    })
    await flush()
    // Second edit has a pending patch, so dirty stays true and next timer persists it.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { title: 'Second' },
    )
  })

  it('persists a pending patch on unmount and skips work when clean', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const first = renderSidebar()
    await flush()

    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Pending Edit' } })
    first.unmount()
    await flush()
    expect(mocks.saveLocalIdea).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'idea-1', 'upsert', { typing: true })
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })

    mocks.saveLocalIdea.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()
    const second = renderSidebar()
    await flush()
    second.unmount()
    await flush()
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()
  })

  it('handles pending delete local rows, local-first short circuit, cache fallback, and remote errors', async () => {
    // Pending delete local row.
    const pendingDelete = makeIdea({ id: 'idea-1', pendingDelete: true } as Partial<IdeaView>)
    mocks.getLocalIdea.mockResolvedValue(pendingDelete)
    const deleted = renderSidebar()
    await flush()
    expect(screen.getByText('Not found')).toBeInTheDocument()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()
    deleted.unmount()

    // getLocalIdea rejects, readCacheEntry rejects, getIdea rejects (inner catch).
    mocks.getLocalIdea.mockRejectedValueOnce(new Error('local fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache fail'))
    mocks.getIdea.mockRejectedValueOnce(new Error('remote fail'))
    const failed = renderSidebar()
    await flush()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    failed.unmount()

    // getIdea throws synchronously (outer catch).
    mocks.getLocalIdea.mockRejectedValueOnce(new Error('local fail'))
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getIdea.mockImplementationOnce(() => {
      throw new Error('sync fail')
    })
    const thrown = renderSidebar()
    await flush()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    thrown.unmount()

    // localOnly local row skips remote and uses local details.
    mocks.getIdea.mockClear()
    const localOnly = makeIdea({ title: 'Local Title', localOnly: true })
    mocks.getLocalIdea.mockResolvedValueOnce(localOnly)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const localView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Local Title')
    expect(mocks.getIdea).not.toHaveBeenCalled()
    localView.unmount()
  })

  it('loads cached rows and evaluates freshness boundaries before remote fetch', async () => {
    const idea = makeIdea()
    // No local, cached cache row, fresh timestamp and cached truthy -> returns.
    const cachedEntry = freshEntry(idea)
    mocks.readCacheSync.mockReturnValueOnce(freshEntry(idea))
    mocks.readCacheEntry.mockResolvedValueOnce(cachedEntry)
    const cachedView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Original Title')
    expect(mocks.getIdea).not.toHaveBeenCalled()
    cachedView.unmount()

    // Local non-localOnly plus fresh cache with no matching cached item: returns via local.
    const local = makeIdea({ title: 'Local Title' })
    mocks.getLocalIdea.mockResolvedValueOnce(local)
    mocks.readCacheEntry.mockResolvedValueOnce(freshEntry(makeIdea({ id: 'other' })))
    const localFresh = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Local Title')
    expect(mocks.getIdea).not.toHaveBeenCalled()
    localFresh.unmount()

    // Fresh cache but no matching cached or local row: still fetches remote.
    const remote = makeIdea({ title: 'Remote Fresh' })
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(freshEntry(makeIdea({ id: 'other' })))
    mocks.getIdea.mockResolvedValueOnce(remote)
    const freshMiss = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Remote Fresh')
    expect(mocks.getIdea).toHaveBeenCalledWith({ data: { id: 'idea-1' } })
    freshMiss.unmount()

    // Missing savedAt -> stale -> fetch remote.
    const missingStamp = makeIdea({ title: 'Missing Stamp' })
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce({ name: 'ideas', items: [idea], savedAt: '' })
    mocks.getIdea.mockResolvedValueOnce(missingStamp)
    const missingView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Missing Stamp')
    missingView.unmount()

    // Invalid savedAt -> stale -> fetch remote.
    const invalidStamp = makeIdea({ title: 'Invalid Stamp' })
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce({ name: 'ideas', items: [idea], savedAt: 'not-a-date' })
    mocks.getIdea.mockResolvedValueOnce(invalidStamp)
    const invalidView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Invalid Stamp')
    invalidView.unmount()

    // Old savedAt -> stale -> fetch remote.
    const oldStamp = makeIdea({ title: 'Old Stamp' })
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'ideas',
      items: [idea],
      savedAt: new Date(Date.now() - 11 * 60_000).toISOString(),
    })
    mocks.getIdea.mockResolvedValueOnce(oldStamp)
    const oldView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Old Stamp')
    oldView.unmount()

    // Local non-localOnly + stale cache: remote exists but local truthy blocks apply.
    const staleRemote = makeIdea({ title: 'Stale Remote' })
    mocks.getLocalIdea.mockResolvedValueOnce(local)
    mocks.readCacheEntry.mockResolvedValueOnce({ name: 'ideas', items: [idea], savedAt: '' })
    mocks.getIdea.mockResolvedValueOnce(staleRemote)
    const staleLocal = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Local Title')
    staleLocal.unmount()

    // Dirty local edits block remote apply when local is absent.
    const pendingRemote = deferred<Idea | null>()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce({ name: 'ideas', items: [idea], savedAt: '' })
    mocks.getIdea.mockReturnValueOnce(pendingRemote.promise)
    const dirtyView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Original Title')
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Dirty Local' } })
    await act(async () => {
      pendingRemote.resolve(makeIdea({ title: 'Remote Blocked' }))
    })
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Dirty Local')
    dirtyView.unmount()
  })

  it('cancels load work after unmount at each await checkpoint', async () => {
    const localPending = deferred<Idea | null>()
    mocks.getLocalIdea.mockReturnValueOnce(localPending.promise)
    const first = renderSidebar()
    first.unmount()
    await act(async () => {
      localPending.resolve(null)
    })
    await flush()

    const cachePending = deferred<unknown>()
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockReturnValueOnce(cachePending.promise)
    const second = renderSidebar()
    await flush()
    second.unmount()
    await act(async () => {
      cachePending.resolve(null)
    })
    await flush()

    const remotePending = deferred<Idea | null>()
    mocks.getLocalIdea.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getIdea.mockReturnValueOnce(remotePending.promise)
    const third = renderSidebar()
    await flush()
    third.unmount()
    await act(async () => {
      remotePending.resolve(makeIdea())
    })
    await flush()
  })

  it('handles remote realtime events across early returns and non-dirty updates', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const first = renderSidebar()
    await flush()

    fireRemote(null)
    fireRemote({ kind: 'goal', id: 'idea-1', payload: { title: 'Wrong kind' } })
    fireRemote({ kind: 'idea', id: 'other', payload: { title: 'Wrong id' } })
    fireRemote({ kind: 'idea', id: 'idea-1', action: 'delete', payload: { title: 'Deleted' } })
    fireRemote({ kind: 'idea', id: 'idea-1', payload: null })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Original Title')

    // Stale remote payload is ignored.
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Stale', updatedAt: '2026-01-01T00:00:00.000Z' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Original Title')

    // Non-string payload updatedAt and full title/content update without dirty state.
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Remote Title', content: 'Remote content', updatedAt: 123 },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Remote Title')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Remote content')
    first.unmount()

    // Current updatedAt empty string and payload updatedAt string.
    mocks.readCacheSync.mockReturnValue(freshEntry(makeIdea({ updatedAt: '' })))
    mocks.readCacheEntry.mockResolvedValue(freshEntry(makeIdea({ updatedAt: '' })))
    const emptyStamp = renderSidebar()
    await flush()
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Empty Stamp Update', updatedAt: '2026-01-01T00:00:00.000Z' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Empty Stamp Update')
    emptyStamp.unmount()

    // Remote update when there is no current row requires string content.
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    const pending = deferred<Idea | null>()
    mocks.getIdea.mockReturnValue(pending.promise)
    const loadingView = renderSidebar()
    await flush()
    fireRemote({ kind: 'idea', id: 'idea-1', payload: { title: 'No content' } })
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'From realtime', content: 'Realtime content', updatedAt: '2026-02-01' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('From realtime')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Realtime content')
    await act(async () => {
      pending.resolve(null)
    })
    await flush()
    loadingView.unmount()
  })

  it('applies remote realtime updates while dirty for title/content pending patches and dirty refs', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const { rerenderSidebar } = renderSidebar()
    await flush()

    // Pending title patch keeps local title, takes remote content.
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Local Title Edit' } })
    await act(async () => {
      vi.useFakeTimers()
    })
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Remote Title', content: 'Remote content', updatedAt: '2026-03-01' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Local Title Edit')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Remote content')

    // Pending content patch keeps local content, takes remote title when string.
    fireEvent.change(screen.getByLabelText('Markdown Content'), { target: { value: 'Local Content Edit' } })
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Remote Title 2', content: 'Remote content 2', updatedAt: '2026-03-02' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Remote Title 2')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Local Content Edit')

    // Pending content patch with missing remote title keeps the title, then a
    // subsequent clean remote update applies fully.
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { content: 'Remote content 3', updatedAt: '2026-03-03' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Remote Title 2')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Remote content 3')

    // Pending content patch with non-string remote title keeps local content.
    fireEvent.change(screen.getByLabelText('Markdown Content'), { target: { value: 'Local Content 4' } })
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 42, content: 'Remote content 4', updatedAt: '2026-03-04' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Remote Title 2')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Local Content 4')
    vi.useRealTimers()

    // Pending title + content patch: both retained.
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Both Title' } })
    fireEvent.change(screen.getByLabelText('Markdown Content'), { target: { value: 'Both Content' } })
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Ignored', content: 'Ignored', updatedAt: '2026-03-04' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Both Title')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Both Content')

    // Dirty ref with no pending patch (blank title) takes remote content when content not dirty.
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: '' } })
    fireRemote({
      kind: 'idea',
      id: 'idea-1',
      payload: { title: 'Should not set title', content: 'Remote via dirty ref', updatedAt: '2026-03-05' },
    })
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Remote via dirty ref')
    rerenderSidebar()
  })

  it('handles live row updates for clean, equal, dirty, and pending-patch branches', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const first = renderSidebar()
    await flush()

    // Same values -> no change.
    mocks.liveIdea = makeIdea()
    first.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Original Title')

    // Clean row with new title applies and clears loading.
    mocks.liveIdea = makeIdea({ title: 'Live Title', updatedAt: '2026-01-03T00:00:00.000Z' })
    first.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Live Title')

    // Clean row with same title/content but different updatedAt applies.
    mocks.liveIdea = makeIdea({
      title: 'Live Title',
      updatedAt: '2026-01-04T00:00:00.000Z',
    })
    first.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Live Title')

    // Clean row with different content applies.
    mocks.liveIdea = makeIdea({
      title: 'Live Title',
      content: 'Live content',
      updatedAt: '2026-01-05T00:00:00.000Z',
    })
    first.rerenderSidebar()
    await flush()
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Live content')

    // Dirty pending title patch: content updates, title stays local.
    vi.useFakeTimers()
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Local Pending' } })
    mocks.liveIdea = makeIdea({
      title: 'Live Ignored',
      content: 'Live new content',
      updatedAt: '2026-01-06T00:00:00.000Z',
    })
    first.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Local Pending')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Live new content')
    vi.useRealTimers()
    first.unmount()

    // Dirty pending content patch: title updates, content stays local.
    mocks.liveIdea = null
    useFreshCache(idea)
    const second = renderSidebar()
    await flush()
    vi.useFakeTimers()
    fireEvent.change(screen.getByLabelText('Markdown Content'), { target: { value: 'Local Content Pending' } })
    mocks.liveIdea = makeIdea({
      title: 'Live Title Pending',
      content: 'Live Ignored Content',
      updatedAt: '2026-01-07T00:00:00.000Z',
    })
    second.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Live Title Pending')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Local Content Pending')
    vi.useRealTimers()

    second.unmount()

    // Dirty ref with no pending patch (empty title): title stays empty, content updates.
    mocks.liveIdea = null
    mocks.readCacheSync.mockReturnValue({ savedAt: '2026-01-01T00:00:00.000Z', items: [makeIdea()] })
    mocks.readCacheEntry.mockResolvedValue({ savedAt: '2026-01-01T00:00:00.000Z', items: [makeIdea()] })
    mocks.getLocalIdea.mockResolvedValue(null)
    const third = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: '' } })
    mocks.liveIdea = makeIdea({
      title: 'Live When Blank',
      content: 'Content from live blank',
      updatedAt: '2026-01-08T00:00:00.000Z',
    })
    third.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Content from live blank')
    third.unmount()

    // Live row appears when there is no current row (current null path).
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getLocalIdea.mockResolvedValue(null)
    mocks.getIdea.mockResolvedValue(null)
    mocks.liveIdea = makeIdea({ title: 'Live From Null', content: 'Live null content' })
    const nullView = renderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('Live From Null')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('Live null content')
    nullView.unmount()
  })

  it('renders loading, not-found, locked, encrypted, and empty-title states', async () => {
    const pending = deferred<Idea | null>()
    mocks.getIdea.mockReturnValue(pending.promise)
    const loadingView = renderSidebar()
    expect(screen.getByText('Loading idea...')).toBeInTheDocument()
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    await act(async () => {
      pending.resolve(null)
    })
    await flush()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    loadingView.unmount()

    const encrypted = makeIdea({ isEncrypted: true })
    useFreshCache(encrypted)
    const encryptedView = renderSidebar()
    await flush()
    expect(screen.getByText('Encrypted idea')).toBeInTheDocument()
    expect(screen.getByTitle('Share publicly')).toBeDisabled()
    encryptedView.unmount()

    const locked = makeIdea({ isLocked: true, title: '' })
    useFreshCache(locked)
    const lockedView = renderSidebar()
    await flush()
    expect(screen.getByText('Encrypted idea')).toBeInTheDocument()
    expect(screen.getByTitle('Share publicly')).toBeDisabled()
    lockedView.unmount()

    const emptyTitle = makeIdea({ title: '' })
    useFreshCache(emptyTitle)
    const shareView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Share publicly'))
    expect(mocks.openShare).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Untitled', isPublic: false }),
    )
    expect(mocks.overflowProps).toMatchObject({ title: 'Untitled' })
    shareView.unmount()
  })

  it('opens sharing and toggles public state through panel callbacks', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const view = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Share publicly'))
    expect(mocks.openShare).toHaveBeenCalledTimes(1)
    const options = mocks.openShare.mock.calls[0][0]
    expect(options).toMatchObject({
      resourceType: 'idea',
      resourceId: 'idea-1',
      title: 'Original Title',
      isPublic: false,
      accentColor: '#EC4899',
      description: 'Share this idea with a public link. Stop sharing anytime from this panel.',
    })

    expect(await options.getShareUrl()).toBe(`${window.location.origin}/idea/idea-1`)
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'idea-1' }), {
      isPublic: true,
    })
    expect(mocks.saveLocalIdea).toHaveBeenCalled()

    expect(await options.enableShare()).toBe(`${window.location.origin}/idea/idea-1`)
    expect(await options.disableShare()).toBeUndefined()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { isPublic: false },
    )
    view.unmount()

    // Existing public idea returns share URL without persisting.
    const publicIdea = makeIdea({ isPublic: true })
    useFreshCache(publicIdea)
    const publicView = renderSidebar()
    await flush()
    expect(screen.getByText('Anyone with the public link can read this idea.')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Manage sharing'))
    const publicOptions = mocks.openShare.mock.calls.at(-1)![0]
    mocks.buildPendingIdeaUpdate.mockClear()
    expect(await publicOptions.getShareUrl()).toBe(`${window.location.origin}/idea/idea-1`)
    expect(mocks.buildPendingIdeaUpdate).not.toHaveBeenCalled()
    publicView.unmount()
  })

  it('pins/unpins and handles tag picker subscription payloads and busy guards', async () => {
    const idea = makeIdea({ isPinned: false })
    useFreshCache(idea)
    const view = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Pin idea'))
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'idea-1' }), {
      isPinned: true,
    })

    // Subscribe callback mutates tags.
    act(() => {
      mocks.listeners.at(-1)!({ tags: ['one', 'two'] })
    })
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { tags: ['one', 'two'] },
    )

    // While busy, mutate calls are ignored.
    const pendingSave = deferred<void>()
    mocks.saveLocalIdea.mockImplementationOnce(() => pendingSave.promise)
    fireEvent.click(screen.getByTitle('Unpin idea'))
    await flush()
    const callsBefore = mocks.buildPendingIdeaUpdate.mock.calls.length
    act(() => {
      mocks.listeners.at(-1)!({ tags: ['busy'] })
    })
    expect(mocks.buildPendingIdeaUpdate.mock.calls.length).toBe(callsBefore)
    await act(async () => {
      pendingSave.resolve()
    })
    await flush()
    expect(view.api.close).not.toHaveBeenCalled()
    view.unmount()
  })

  it('deletes local-only pending creates and regular ideas, covering guard and timer cleanup', async () => {
    // Local-only pending create with deleteLocalIdea error swallowed.
    const localOnly = makeIdea({ localOnly: true, pendingAction: 'create' })
    mocks.getLocalIdea.mockResolvedValueOnce(localOnly)
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.deleteLocalIdea.mockRejectedValueOnce(new Error('delete fail'))
    const localView = renderSidebar()
    await flush()
    vi.useFakeTimers()
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Pending Delete Edit' } })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('idea-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('idea', 'idea-1')
    expect(localView.api.close).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()
    localView.unmount()
    vi.useRealTimers()

    // Local-only update falls through to pending delete path.
    const localUpdate = makeIdea({ localOnly: true, pendingAction: 'update' })
    mocks.getLocalIdea.mockResolvedValueOnce(localUpdate)
    mocks.getIdea.mockResolvedValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    const updateView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingIdeaDelete).toHaveBeenCalledWith(localUpdate)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'idea-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    updateView.unmount()

    // Regular idea removes with busy guard covering second click.
    mocks.buildPendingIdeaDelete.mockClear()
    mocks.saveLocalIdea.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()
    const idea = makeIdea()
    useFreshCache(idea)
    const deletePending = deferred<void>()
    mocks.saveLocalIdea.mockImplementationOnce(() => deletePending.promise)
    const view = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingIdeaDelete).toHaveBeenCalledWith(idea)
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)
    expect(view.api.close).not.toHaveBeenCalled()
    await act(async () => {
      deletePending.resolve()
    })
    await flush()
    expect(view.api.close).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('ignores delete callback after the idea was removed by pending-delete load', async () => {
    const cached = makeIdea()
    mocks.readCacheSync.mockReturnValueOnce(freshEntry(cached))
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getLocalIdea.mockResolvedValueOnce({
      ...cached,
      pendingDelete: true,
    })
    const view = renderSidebar()
    const remove = mocks.overflowProps!.onDelete as () => void | Promise<void>
    await flush()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    await remove()
    expect(mocks.buildPendingIdeaDelete).not.toHaveBeenCalled()
    view.unmount()
  })

  it('clears the timer path when saving changes without a pending debounce and covers close', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const { api } = renderSidebar()
    await flush()

    // Content-only save with an active debounce timer.
    vi.useFakeTimers()
    fireEvent.change(screen.getByLabelText('Markdown Content'), { target: { value: 'Content saved' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { content: 'Content saved' },
    )
    vi.useRealTimers()

    // Blank title skips debounce scheduling, so Save runs with no timer.
    const blank = renderSidebar('idea-1', makeApi())
    await flush()
    fireEvent.change(screen.getAllByPlaceholderText('Untitled idea')[0], { target: { value: ' ' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0])
    await flush()
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'idea-1' }),
      { title: ' ' },
    )
    blank.unmount()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalled()
  })

  it('covers dirty fields when the current row is null and guards persistence after removal', async () => {
    const idea = makeIdea()
    useFreshCache(idea)
    const pendingDelete = makeIdea({ id: 'idea-1', pendingDelete: true } as Partial<IdeaView>)
    const local = deferred<IdeaView | null>()
    mocks.getLocalIdea.mockReturnValue(local.promise)

    const first = renderSidebar()
    await flush()
    vi.useFakeTimers()
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Unsaved' } })
    await act(async () => {
      local.resolve(pendingDelete)
    })
    await flush()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    first.unmount()
    await flush()
    vi.useRealTimers()

    // With a null current row, dirty fields remain local when live data arrives.
    mocks.getLocalIdea.mockReset()
    const localAgain = deferred<IdeaView | null>()
    mocks.getLocalIdea.mockReturnValue(localAgain.promise)
    mocks.liveIdea = null
    const second = renderSidebar()
    await flush()
    vi.useFakeTimers()
    fireEvent.change(screen.getByPlaceholderText('Untitled idea'), { target: { value: 'Keep Local' } })
    await act(async () => {
      localAgain.resolve(pendingDelete)
    })
    await flush()
    expect(screen.getByText('This idea could not be found.')).toBeInTheDocument()
    mocks.liveIdea = makeIdea({ title: 'Live', content: 'Live content', updatedAt: '2026-02-02T00:00:00.000Z' })
    second.rerenderSidebar()
    await flush()
    expect(screen.getByPlaceholderText('Untitled idea')).toHaveValue('')
    expect(screen.getByLabelText('Markdown Content')).toHaveValue('')
    second.unmount()
    vi.useRealTimers()
  })
})
