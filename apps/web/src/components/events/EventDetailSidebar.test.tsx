// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventItem } from '../../server/events'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { formatSidebarClock, formatSidebarDay } from '../sidebar/SidebarChrome'

type EventView = EventItem & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  shareChanged?: boolean
  pendingDelete?: boolean
}

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  openShare: vi.fn(),
  getLocalEvent: vi.fn(),
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  getEvent: vi.fn(),
  saveLocalEvent: vi.fn(),
  deleteLocalEvent: vi.fn(),
  buildPendingEventUpdate: vi.fn(),
  buildPendingEventDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  liveEvent: null as EventView | null,
  datePickerProps: null as null | Record<string, unknown>,
  locationPickerProps: null as null | Record<string, unknown>,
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
  DateTimePickerLayer: (props: Record<string, unknown>) => {
    mocks.datePickerProps = props
    return <div data-testid="datetime-picker-layer" />
  },
  LocationPickerLayer: (props: Record<string, unknown>) => {
    mocks.locationPickerProps = props
    return <div data-testid="location-picker-layer" />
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
      aria-label="Event Description"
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
  useLiveObjectRow: () => mocks.liveEvent,
}))

vi.mock('../../server/events', () => ({
  getEvent: mocks.getEvent,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  readCacheEntry: mocks.readCacheEntry,
}))

vi.mock('../../lib/offline/event-store', () => ({
  buildPendingEventUpdate: mocks.buildPendingEventUpdate,
  buildPendingEventDelete: mocks.buildPendingEventDelete,
  deleteLocalEvent: mocks.deleteLocalEvent,
  getLocalEvent: mocks.getLocalEvent,
  saveLocalEvent: mocks.saveLocalEvent,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { EventDetailSidebar } from './EventDetailSidebar'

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

const BASE_TIME = '2026-01-02T10:00:00.000Z'
const END_TIME = '2026-01-02T11:00:00.000Z'

function makeEvent(overrides: Partial<EventView> = {}): EventView {
  return {
    id: 'event-1',
    title: 'Original Event',
    description: 'Original description',
    startTime: BASE_TIME,
    endTime: END_TIME,
    location: 'Room A',
    meetingUrl: 'https://meet.example/abc',
    isAllDay: false,
    isPublic: false,
    workspaceId: 'workspace-1',
    status: null,
    reminderEnabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function freshEntry(event: EventView, savedAt = new Date().toISOString()) {
  return { name: 'events', items: [event], savedAt }
}

function useFreshCache(event: EventView, savedAt = new Date().toISOString()) {
  const entry = freshEntry(event, savedAt)
  mocks.readCacheSync.mockReturnValue(entry)
  mocks.readCacheEntry.mockResolvedValue(entry)
  return entry
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'event-detail',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn((listener: (payload: unknown) => void) => {
      mocks.listeners.push(listener)
      return vi.fn()
    }),
  }
}

function renderSidebar(id = 'event-1', api = makeApi()) {
  const view = render(<EventDetailSidebar api={api} id={id} />)
  return {
    api,
    ...view,
    rerenderSidebar: () => view.rerender(<EventDetailSidebar api={api} id={id} />),
  }
}

function sendPickerMessage(payload: unknown) {
  act(() => {
    for (const listener of mocks.listeners) listener(payload)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.liveEvent = null
  mocks.datePickerProps = null
  mocks.locationPickerProps = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.listeners = []
  mocks.readCacheSync.mockReturnValue(null)
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.getLocalEvent.mockResolvedValue(null)
  mocks.getEvent.mockResolvedValue(null)
  mocks.saveLocalEvent.mockResolvedValue(undefined)
  mocks.deleteLocalEvent.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.buildPendingEventUpdate.mockImplementation((base: EventView, patch: Partial<EventItem>) => ({
    ...base,
    ...patch,
    localOnly: true,
    pendingAction: base.localOnly && base.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingEventDelete.mockImplementation((event: EventView) => ({
    ...event,
    pendingDelete: true,
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('EventDetailSidebar', () => {
  it('renders cached event details, metadata, pickers, and close controls', async () => {
    const event = makeEvent({ isPublic: true })
    useFreshCache(event)
    const { api, unmount } = renderSidebar()
    await flush()

    expect(screen.getByDisplayValue('Original Event')).toBeInTheDocument()
    expect(screen.getByLabelText('Event Description')).toHaveValue('Original description')
    expect(screen.getAllByText(formatSidebarDay(BASE_TIME)).length).toBeGreaterThanOrEqual(2)
    expect(
      screen.getByText(`${formatSidebarClock(BASE_TIME)} - ${formatSidebarClock(END_TIME)}`),
    ).toBeInTheDocument()
    expect(screen.getByText('Room A')).toBeInTheDocument()
    expect(screen.getByText('https://meet.example/abc')).toBeInTheDocument()
    expect(screen.getByText('Anyone with the public link can view this event.')).toBeInTheDocument()
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('event:event-1')
    expect(mocks.metadataProps).toMatchObject({
      id: 'event-1',
      workspaceId: 'workspace-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save event' })).toBeEnabled()
    expect(screen.getByTitle('Turn off reminder')).toBeInTheDocument()
    expect(screen.getByTitle('Manage sharing')).toBeInTheDocument()

    fireEvent.click(screen.getByText('When'))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const dateLayer = mocks.push.mock.calls[0][0]
    expect(dateLayer).toMatchObject({
      key: 'datetime-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 82,
    })
    const datePickerApi = {
      key: 'datetime-picker',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }
    const dateView = render(<>{dateLayer.render(datePickerApi)}</>)
    expect(mocks.datePickerProps).toMatchObject({
      api: datePickerApi,
      parentKey: 'event-detail',
      start: BASE_TIME,
      end: END_TIME,
      title: 'Event schedule',
      accent: '#22C55E',
    })
    dateView.unmount()

    mocks.push.mockClear()
    fireEvent.click(screen.getByText('Where'))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const locationLayer = mocks.push.mock.calls[0][0]
    expect(locationLayer).toMatchObject({
      key: 'location-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const locationView = render(<>{locationLayer.render(datePickerApi)}</>)
    expect(mocks.locationPickerProps).toMatchObject({
      api: datePickerApi,
      parentKey: 'event-detail',
      location: 'Room A',
      meetingUrl: 'https://meet.example/abc',
      accent: '#22C55E',
    })
    locationView.unmount()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalled()
    unmount()
  })

  it('renders loading, not-found, blank-title, and no-start state fallbacks', async () => {
    const local = deferred<EventView | null>()
    mocks.getLocalEvent.mockReturnValueOnce(local.promise)
    const loading = renderSidebar()
    expect(screen.getByText('Loading event...')).toBeInTheDocument()
    await act(async () => {
      local.resolve(null)
    })
    await flush()
    expect(screen.getByText('This event could not be found.')).toBeInTheDocument()
    loading.unmount()

    mocks.getLocalEvent.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getEvent.mockResolvedValueOnce(null)
    const notFound = renderSidebar()
    await flush()
    expect(screen.getByText('This event could not be found.')).toBeInTheDocument()
    notFound.unmount()

    // Blank title and missing start time disable saving and avoid scheduling a patch.
    useFreshCache(
      makeEvent({
        title: '',
        startTime: '',
        endTime: '',
        location: null,
        meetingUrl: null,
        workspaceId: null,
      }),
    )
    const missing = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Event' })).toBeInTheDocument()
    expect(screen.getByText('No date set')).toBeInTheDocument()
    expect(screen.getByText('Select a date')).toBeInTheDocument()
    expect(screen.getByText('Add a place or meeting link')).toBeInTheDocument()
    expect(mocks.overflowProps?.workspaceId).toBeNull()
    expect(screen.getByRole('button', { name: 'Save event' })).toBeDisabled()
    fireEvent.click(screen.getByText('When'))
    const noDateLayer = mocks.push.mock.calls[0][0]
    const noDatePickerApi = {
      key: 'datetime-picker',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }
    const noDateView = render(<>{noDateLayer.render(noDatePickerApi)}</>)
    expect(mocks.datePickerProps).toMatchObject({ start: null, end: null })
    noDateView.unmount()
    missing.unmount()
    await flush()
    expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()

    // Blank title with a date still skips pending saves.
    useFreshCache(makeEvent({ title: '   ', location: null, meetingUrl: null }))
    const blank = renderSidebar()
    await flush()
    expect(screen.getByRole('button', { name: 'Save event' })).toBeDisabled()
    blank.unmount()
    expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()
  })

  it('handles local pending-delete, local-only, cache, freshness, remote, and failure loads', async () => {
    // Pending delete clears the row immediately.
    mocks.getLocalEvent.mockResolvedValueOnce(makeEvent({ pendingDelete: true }))
    const pendingDelete = renderSidebar()
    await flush()
    expect(screen.getByText('This event could not be found.')).toBeInTheDocument()
    pendingDelete.unmount()

    // Local-only row stops before remote/cache updates.
    const localOnly = makeEvent({ title: 'Local Only', localOnly: true, pendingAction: 'create' })
    mocks.getLocalEvent.mockResolvedValueOnce(localOnly)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const localView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Local Only')).toBeInTheDocument()
    expect(mocks.getEvent).not.toHaveBeenCalled()
    localView.unmount()

    // getLocalEvent rejects and readCacheEntry rejects, then remote applies.
    const remote = makeEvent({ title: 'Remote Event' })
    mocks.getLocalEvent.mockRejectedValueOnce(new Error('local fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache fail'))
    mocks.getEvent.mockResolvedValueOnce(remote)
    const remoteView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Remote Event')).toBeInTheDocument()
    remoteView.unmount()

    // Cache-only fresh row skips remote.
    useFreshCache(makeEvent({ title: 'Cached Fresh' }))
    mocks.getEvent.mockClear()
    const cached = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Cached Fresh')).toBeInTheDocument()
    expect(mocks.getEvent).not.toHaveBeenCalled()
    cached.unmount()

    // Falsy savedAt means stale and fetches remote.
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'events',
      items: [makeEvent({ title: 'Cached Stale' })],
      savedAt: '',
    })
    mocks.getEvent.mockResolvedValueOnce(makeEvent({ title: 'Remote Wins' }))
    const falsyStamp = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Remote Wins')).toBeInTheDocument()
    falsyStamp.unmount()

    // Invalid savedAt means stale; getEvent rejection is swallowed and leaves cached row.
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'events',
      items: [makeEvent({ title: 'Cached Invalid' })],
      savedAt: 'not-a-date',
    })
    mocks.getEvent.mockRejectedValueOnce(new Error('network down'))
    const invalidStamp = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Cached Invalid')).toBeInTheDocument()
    invalidStamp.unmount()

    // Old savedAt is stale; a synchronous getEvent throw is caught.
    const old = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'events',
      items: [makeEvent({ title: 'Cached Old' })],
      savedAt: old,
    })
    mocks.getEvent.mockImplementationOnce(() => {
      throw new Error('sync boom')
    })
    const oldView = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Cached Old')).toBeInTheDocument()
    oldView.unmount()

    // Cache present but no local still applies fresh cache (cached || local branch).
    useFreshCache(makeEvent({ title: 'Fresh Cache Only' }))
    mocks.getLocalEvent.mockResolvedValueOnce(null)
    const freshCache = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Fresh Cache Only')).toBeInTheDocument()
    freshCache.unmount()

    // Fresh cache entry without matching row has no cached/local, so remote runs.
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'events',
      items: [],
      savedAt: new Date().toISOString(),
    })
    mocks.getEvent.mockResolvedValueOnce(makeEvent({ title: 'Fresh Remote' }))
    const freshNoRow = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Fresh Remote')).toBeInTheDocument()
    freshNoRow.unmount()

    // Dirty local edits block a late remote response.
    const remoteDeferred = deferred<EventView | null>()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce({
      name: 'events',
      items: [makeEvent({ title: 'Cached Before Remote' })],
      savedAt: '2000-01-01T00:00:00.000Z',
    })
    mocks.getEvent.mockReturnValueOnce(remoteDeferred.promise)
    const dirtyView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Local Edit' },
    })
    await flush()
    await act(async () => {
      remoteDeferred.resolve(makeEvent({ title: 'Late Remote' }))
    })
    await flush()
    expect(screen.getByDisplayValue('Local Edit')).toBeInTheDocument()
    dirtyView.unmount()
  })

  it('cancels in-flight loads after unmount at each async checkpoint', async () => {
    const local = deferred<EventView | null>()
    mocks.getLocalEvent.mockReturnValueOnce(local.promise)
    const first = renderSidebar()
    first.unmount()
    await act(async () => {
      local.resolve(null)
    })
    await flush()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()

    const cache = deferred<unknown>()
    mocks.getLocalEvent.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockReturnValueOnce(cache.promise)
    const second = renderSidebar()
    await flush()
    second.unmount()
    await act(async () => {
      cache.resolve(null)
    })
    await flush()
    expect(mocks.getEvent).not.toHaveBeenCalled()

    const remote = deferred<EventView | null>()
    mocks.getLocalEvent.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getEvent.mockReturnValueOnce(remote.promise)
    const third = renderSidebar()
    await flush()
    third.unmount()
    await act(async () => {
      remote.resolve(makeEvent({ title: 'Too Late' }))
    })
    await flush()
    expect(mocks.getEvent).toHaveBeenCalled()
  })

  it('applies live row updates for null current, stale, clean newer, and dirty branches', async () => {
    // Live row with no current event populates the sidebar.
    mocks.liveEvent = makeEvent({ title: 'Live First' })
    const first = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Live First')).toBeInTheDocument()
    first.unmount()

    // Older/equal live rows do not overwrite the current row.
    useFreshCache(makeEvent({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }))
    mocks.liveEvent = makeEvent({ title: 'Older Live', updatedAt: '2026-01-01T00:00:00.000Z' })
    const stale = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Current')).toBeInTheDocument()
    stale.unmount()

    // Newer clean live row replaces all fields.
    useFreshCache(makeEvent({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }))
    mocks.liveEvent = makeEvent({
      title: 'Fresh Live',
      description: 'Live description',
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const fresh = renderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Fresh Live')).toBeInTheDocument()
    expect(screen.getByLabelText('Event Description')).toHaveValue('Live description')
    fresh.unmount()

    // Dirty rows update the event object without clobbering local drafts.
    useFreshCache(makeEvent({ updatedAt: '2026-02-01T00:00:00.000Z' }))
    mocks.liveEvent = null
    const dirty = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Draft Title' },
    })
    mocks.liveEvent = makeEvent({
      title: 'Live During Draft',
      updatedAt: '2026-04-01T00:00:00.000Z',
    })
    dirty.rerenderSidebar()
    await flush()
    expect(screen.getByDisplayValue('Draft Title')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Live During Draft' })).toBeInTheDocument()
    dirty.unmount()
    await flush()
  })

  it('applies datetime and location picker messages and resets saved state', async () => {
    useFreshCache(makeEvent({ location: '', meetingUrl: '' }))
    const { unmount } = renderSidebar()
    await flush()
    expect(screen.getByText('Add a place or meeting link')).toBeInTheDocument()

    // Save once so the picker message visibly clears the saved indicator.
    fireEvent.click(screen.getByRole('button', { name: 'Save event' }))
    await flush()
    expect(screen.getByText('Saved')).toBeInTheDocument()

    const nextStart = '2026-01-03T09:30:00.000Z'
    const nextEnd = '2026-01-03T10:30:00.000Z'
    sendPickerMessage({ type: 'datetime-picked', start: nextStart, end: nextEnd })
    await flush()
    expect(screen.getByText(formatSidebarDay(nextStart))).toBeInTheDocument()
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    // Only end changes; start is left untouched.
    sendPickerMessage({ type: 'datetime-picked', start: null, end: '2026-01-03T12:00:00.000Z' })
    await flush()
    expect(
      screen.getByText(`${formatSidebarClock(nextStart)} - ${formatSidebarClock('2026-01-03T12:00:00.000Z')}`),
    ).toBeInTheDocument()

    // Only start changes.
    sendPickerMessage({ type: 'datetime-picked', start: '2026-01-04T08:00:00.000Z', end: null })
    await flush()
    expect(screen.getByText(formatSidebarDay('2026-01-04T08:00:00.000Z'))).toBeInTheDocument()

    // Neither changes.
    sendPickerMessage({ type: 'datetime-picked', start: null, end: null })
    await flush()
    expect(screen.getByText(formatSidebarDay('2026-01-04T08:00:00.000Z'))).toBeInTheDocument()

    sendPickerMessage({
      type: 'location-picked',
      location: 'New Place',
      meetingUrl: 'https://call.example/new',
    })
    await flush()
    expect(screen.getByText('New Place')).toBeInTheDocument()
    expect(screen.getByText('https://call.example/new')).toBeInTheDocument()
    unmount()
  })

  it('keeps pending edits across debounce, in-flight dirty guards, unmount, and save', async () => {
    useFreshCache(makeEvent())
    mocks.saveLocalEvent.mockImplementationOnce(async () => undefined)
    const { unmount } = renderSidebar()
    await flush()

    // Debounce fires and saves with typing flag.
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Debounced Title' },
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230))
    })
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Original Event' }),
      expect.objectContaining({ title: 'Debounced Title' }),
      false,
    )
    expect(mocks.saveLocalEvent).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith(
      'event',
      'event-1',
      'upsert',
      { typing: true },
    )
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })
    expect(screen.getByText('Saved')).toBeInTheDocument()

    // In-flight save keeps dirty state when another edit arrives, then the
    // second timer finishes cleanly.
    const pendingSave = deferred<void>()
    mocks.saveLocalEvent.mockReturnValueOnce(pendingSave.promise)
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'In Flight One' },
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230))
    })
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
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
    expect(mocks.saveLocalEvent).toHaveBeenCalled()

    // Editing then unmounting persists the pending patch through the unmount effect.
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Unmounted Title' },
    })
    unmount()
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'In Flight Two' }),
      expect.objectContaining({ title: 'Unmounted Title' }),
      false,
    )
  })

  it('saves through the button, clears debounce timers, and reports busy state', async () => {
    useFreshCache(makeEvent({ shareChanged: true, location: '  Room A  ', meetingUrl: '  ' }))
    const pendingSave = deferred<void>()
    mocks.saveLocalEvent.mockReturnValueOnce(pendingSave.promise)
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Saved Directly' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save event' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(mocks.overflowProps?.disabled).toBe(true)
    await act(async () => {
      pendingSave.resolve(undefined)
    })
    await flush()
    expect(screen.getByRole('button', { name: 'Save event' })).toBeEnabled()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Original Event' }),
      expect.objectContaining({
        title: 'Saved Directly',
        location: 'Room A',
        meetingUrl: null,
        endTime: END_TIME,
      }),
      true,
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'event-1', 'upsert', {})
    expect(screen.getByText('Saved')).toBeInTheDocument()

    // Saving with empty location/meeting values stores nulls; empty endTime uses start time.
    sendPickerMessage({ type: 'location-picked', location: '   ', meetingUrl: '   ' })
    fireEvent.click(screen.getByRole('button', { name: 'Save event' }))
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ location: null, meetingUrl: null }),
      true,
    )
    unmount()

    // Saving without a pending debounce timer, with a non-empty meeting URL and no end time.
    useFreshCache(
      makeEvent({
        endTime: '',
        meetingUrl: 'https://save.example/room',
      }),
    )
    const direct = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Save event' }))
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        endTime: BASE_TIME,
        meetingUrl: 'https://save.example/room',
      }),
      false,
    )
    direct.unmount()
  })

  it('covers each changed-field comparison and equality branches', async () => {
    const expectNoPatch = async (event: EventView) => {
      mocks.buildPendingEventUpdate.mockClear()
      mocks.saveLocalEvent.mockClear()
      mocks.readCacheSync.mockReturnValue(null)
      mocks.readCacheEntry.mockResolvedValue(freshEntry(event))
      mocks.getLocalEvent.mockResolvedValue(null)
      const view = render(
        <EventDetailSidebar api={makeApi()} id="event-1" />,
      )
      await flush()
      expect(screen.getByDisplayValue(event.title)).toBeInTheDocument()
      view.unmount()
      await flush()
      expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()
    }
    await expectNoPatch(makeEvent())
    await expectNoPatch(makeEvent({ location: null, meetingUrl: null }))
    await expectNoPatch(makeEvent({ endTime: '' }))

    const scenarios: Array<{
      label: string
      event?: EventView
      mutate: () => void
      expected: Record<string, unknown>
    }> = [
      {
        label: 'title',
        mutate: () =>
          fireEvent.change(screen.getByPlaceholderText('Event title'), {
            target: { value: 'Changed Title' },
          }),
        expected: { title: 'Changed Title' },
      },
      {
        label: 'description',
        mutate: () =>
          fireEvent.change(screen.getByLabelText('Event Description'), {
            target: { value: 'Changed description' },
          }),
        expected: { description: 'Changed description' },
      },
      {
        label: 'start',
        mutate: () =>
          sendPickerMessage({
            type: 'datetime-picked',
            start: '2026-02-01T10:00:00.000Z',
            end: null,
          }),
        expected: { startTime: '2026-02-01T10:00:00.000Z' },
      },
      {
        label: 'end',
        mutate: () =>
          sendPickerMessage({
            type: 'datetime-picked',
            start: null,
            end: '2026-02-01T12:00:00.000Z',
          }),
        expected: { endTime: '2026-02-01T12:00:00.000Z' },
      },
      {
        label: 'location',
        mutate: () =>
          sendPickerMessage({
            type: 'location-picked',
            location: 'Changed Place',
            meetingUrl: 'https://meet.example/abc',
          }),
        expected: { location: 'Changed Place' },
      },
      {
        label: 'meeting',
        mutate: () =>
          sendPickerMessage({
            type: 'location-picked',
            location: 'Room A',
            meetingUrl: 'https://call.example/other',
          }),
        expected: { meetingUrl: 'https://call.example/other' },
      },
      {
        label: 'all day',
        mutate: () => fireEvent.click(screen.getByRole('button', { name: 'No' })),
        expected: { isAllDay: true },
      },
    ]

    for (const scenario of scenarios) {
      mocks.buildPendingEventUpdate.mockClear()
      mocks.readCacheSync.mockReturnValue(null)
      mocks.readCacheEntry.mockResolvedValue(freshEntry(scenario.event ?? makeEvent()))
      mocks.getLocalEvent.mockResolvedValue(null)
      const view = render(<EventDetailSidebar api={makeApi()} id="event-1" />)
      await flush()
      scenario.mutate()
      await flush()
      view.unmount()
      await flush()
      expect(mocks.buildPendingEventUpdate).toHaveBeenCalled()
      expect(mocks.buildPendingEventUpdate.mock.calls.at(-1)?.[1]).toMatchObject(scenario.expected)
    }

    // Both event end and start times absent: the changed comparison normalizes to null.
    mocks.buildPendingEventUpdate.mockClear()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(
      freshEntry(makeEvent({ title: 'No Times', startTime: '', endTime: '' })),
    )
    mocks.getLocalEvent.mockResolvedValue(null)
    const noTimesView = render(<EventDetailSidebar api={makeApi()} id="event-1" />)
    await flush()
    sendPickerMessage({ type: 'datetime-picked', start: BASE_TIME, end: null })
    await flush()
    noTimesView.unmount()
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalled()

    // Reminder comparison is reached when a live update changes the event's
    // reminder setting while a local title draft keeps the row dirty.
    mocks.buildPendingEventUpdate.mockClear()
    useFreshCache(makeEvent())
    mocks.liveEvent = null
    const reminderView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Edited' },
    })
    mocks.liveEvent = makeEvent({
      title: 'Edited',
      reminderEnabled: false,
      updatedAt: '2026-05-01T00:00:00.000Z',
    })
    reminderView.rerenderSidebar()
    await flush()
    reminderView.unmount()
    await flush()
    expect(mocks.buildPendingEventUpdate.mock.calls.at(-1)?.[1]).toMatchObject({
      reminderEnabled: true,
    })
  })

  it('toggles reminders, opens the share panel with public and private callbacks', async () => {
    useFreshCache(makeEvent())
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Turn off reminder'))
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      expect.anything(),
      { reminderEnabled: false },
      false,
    )
    expect(screen.getByTitle('Remind me before it starts')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Remind me before it starts'))
    await flush()
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      { reminderEnabled: true },
      false,
    )
    expect(screen.getByTitle('Turn off reminder')).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Share publicly'))
    const share = mocks.openShare.mock.calls[0][0]
    expect(share).toMatchObject({
      resourceType: 'event',
      resourceId: 'event-1',
      title: 'Original Event',
      isPublic: false,
      accentColor: '#22C55E',
    })
    await expect(share.getShareUrl()).resolves.toBe(
      `${window.location.origin}/events/event-1`,
    )
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      { isPublic: true },
      true,
    )
    await expect(share.enableShare()).resolves.toBe(`${window.location.origin}/events/event-1`)
    await expect(share.disableShare()).resolves.toBeUndefined()
    unmount()

    // Public event with empty title uses Manage sharing/Untitled and skips patching share URL.
    mocks.openShare.mockClear()
    mocks.buildPendingEventUpdate.mockClear()
    useFreshCache(makeEvent({ title: '', isPublic: true }))
    const publicView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Manage sharing'))
    const publicShare = mocks.openShare.mock.calls[0][0]
    expect(publicShare.title).toBe('Untitled')
    expect(publicShare.isPublic).toBe(true)
    await expect(publicShare.getShareUrl()).resolves.toBe(
      `${window.location.origin}/events/event-1`,
    )
    expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()
    publicView.unmount()
  })

  it('removes local-only creates and regular events, clearing timers and closing', async () => {
    const local = makeEvent({ localOnly: true, pendingAction: 'create' })
    mocks.getLocalEvent.mockResolvedValueOnce(local)
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.deleteLocalEvent.mockRejectedValueOnce(new Error('delete fail'))
    const { api, unmount } = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalEvent).toHaveBeenCalledWith('event-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('event', 'event-1')
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()
    expect(api.close).toHaveBeenCalled()
    unmount()

    const { api: regularApi, unmount: unmountRegular } = renderSidebar()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(freshEntry(makeEvent()))
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Delete Me' },
    })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.saveLocalEvent).toHaveBeenCalledWith(
      expect.objectContaining({ pendingDelete: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'event-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(regularApi.close).toHaveBeenCalled()
    unmountRegular()
  })

  it('skips pending-save work when a pending delete clears the event before unmount', async () => {
    useFreshCache(makeEvent())
    const local = deferred<EventView | null>()
    mocks.getLocalEvent.mockReturnValue(local.promise)
    const { unmount } = renderSidebar()
    fireEvent.change(screen.getByPlaceholderText('Event title'), {
      target: { value: 'Edit Before Delete' },
    })
    await act(async () => {
      local.resolve(makeEvent({ pendingDelete: true }))
    })
    await flush()
    unmount()
    await flush()
    expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()
  })

  it('skips dirty-work persistence when there is no pending patch on unmount', async () => {
    mocks.getEvent.mockResolvedValueOnce(null)
    const { unmount } = renderSidebar()
    await flush()
    unmount()
    await flush()
    expect(mocks.buildPendingEventUpdate).not.toHaveBeenCalled()
  })
})
