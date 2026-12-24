// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  onClose: vi.fn(),
  onLocalSaved: vi.fn(),
  close: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  push: vi.fn(),
  panelOpen: false,
  panelOptions: null as null | {
    key: string
    width?: number
    presentation?: string
    mobileHeight?: number
    onClose?: () => void
    render: (api: { key: string; close: () => void }) => React.ReactNode
  },
  sidebar: {
    push: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    layers: [],
    subscribe: vi.fn(),
  },
  buildLocalEvent: vi.fn(),
  saveLocalEvent: vi.fn(),
  deleteLocalEvent: vi.fn(),
  readCacheSync: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => mocks.sidebar,
  useSidebarPanel: (
    open: boolean,
    options: {
      key: string
      width?: number
      presentation?: string
      mobileHeight?: number
      onClose?: () => void
      render: (api: { key: string; close: () => void }) => React.ReactNode
    },
  ) => {
    mocks.panelOpen = open
    mocks.panelOptions = options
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
      aria-label="About editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../sidebar/SidebarPickers', () => ({
  DateTimePickerLayer: (props: {
    api: { key: string }
    parentKey: string
    start: string
    end: string
    title?: string
    accent?: string
  }) => (
    <div data-testid="datetime-layer">
      {JSON.stringify({
        parentKey: props.parentKey,
        start: props.start,
        end: props.end,
        title: props.title,
        accent: props.accent,
        apiKey: props.api.key,
      })}
    </div>
  ),
  LocationPickerLayer: (props: {
    api: { key: string }
    parentKey: string
    location: string
    meetingUrl: string
    accent?: string
  }) => (
    <div data-testid="location-layer">
      {JSON.stringify({
        parentKey: props.parentKey,
        location: props.location,
        meetingUrl: props.meetingUrl,
        accent: props.accent,
        apiKey: props.api.key,
      })}
    </div>
  ),
}))

vi.mock('../../lib/offline/event-store', () => ({
  buildLocalEvent: mocks.buildLocalEvent,
  saveLocalEvent: mocks.saveLocalEvent,
  deleteLocalEvent: mocks.deleteLocalEvent,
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

import { EventComposer } from './EventComposer'

const flush = async (ticks = 12) => {
  await act(async () => {
    for (let i = 0; i < ticks; i += 1) await Promise.resolve()
  })
}

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
  await flush()
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderComposer = (overrides?: {
  open?: boolean
  workspaceId?: string | null
  onLocalSaved?: ((event: unknown) => void) | undefined
}) => {
  const open = overrides?.open ?? true
  const workspaceId =
    overrides && 'workspaceId' in overrides ? overrides.workspaceId! : 'ws-1'
  const onLocalSaved =
    overrides && 'onLocalSaved' in overrides ? overrides.onLocalSaved : mocks.onLocalSaved
  const top = render(
    <EventComposer
      open={open}
      onClose={mocks.onClose}
      workspaceId={workspaceId}
      onLocalSaved={onLocalSaved}
    />,
  )
  if (!open) {
    return { top, content: null, options: mocks.panelOptions, api: null }
  }
  const options = mocks.panelOptions!
  const api = { key: 'event-composer', close: mocks.close, subscribe: mocks.subscribe }
  const content = render(<>{options.render(api)}</>)
  return { top, content, options, api }
}

const formOf = (content: ReturnType<typeof renderComposer>['content']) =>
  content!.container.querySelector('form') as HTMLFormElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-15T10:30:00.000Z'))
  vi.resetAllMocks()
  mocks.panelOpen = false
  mocks.panelOptions = null
  mocks.sidebar.layers = []
  mocks.sidebar.push.mockReturnValue('datetime-picker')
  mocks.subscribe.mockReturnValue(mocks.unsubscribe)
  mocks.saveLocalEvent.mockResolvedValue(undefined)
  mocks.deleteLocalEvent.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.readCacheSync.mockReturnValue(undefined)
  mocks.buildLocalEvent.mockImplementation((input: Record<string, unknown>) => ({
    id: 'local-1',
    title: input.title,
    description: input.description ?? '',
    location: input.location ?? null,
    meetingUrl: input.meetingUrl ?? null,
    startTime: input.startTime,
    endTime: input.endTime,
    isPublic: input.isPublic ?? false,
    workspaceId: input.workspaceId ?? null,
    isAllDay: false,
    status: null,
    reminderEnabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    localOnly: true,
    pendingAction: 'create',
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('EventComposer shell and subscriptions', () => {
  it('registers the sidebar panel, renders frame, closes, and cleans up blank state', async () => {
    expect(mocks.panelOpen).toBe(false)
    const { top, content, options, api } = renderComposer()
    expect(mocks.panelOpen).toBe(true)
    expect(options).toMatchObject({
      key: 'event-composer',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 92,
    })
    expect(screen.getByText('New Event')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Give your event a name...')).not.toBeInTheDocument()
    expect(mocks.subscribe).toHaveBeenCalledWith(expect.any(Function))

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api!.close).toHaveBeenCalledTimes(1)

    content!.unmount()
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1)
    await flush()
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()
    expect(mocks.buildLocalEvent).not.toHaveBeenCalled()
    top.unmount()

    const closed = renderComposer({ open: false })
    expect(closed.content).toBeNull()
    expect(mocks.panelOpen).toBe(false)
    closed.top.unmount()
  })

  it('handles picker messages, auto title, picker layers, and clear resets fields', async () => {
    const { content } = renderComposer()
    const listener = mocks.subscribe.mock.calls[0]![0] as (payload: unknown) => void

    act(() => {
      listener(null)
      listener('nope')
      listener({ type: 'other' })
      listener({ type: 'datetime-picked' })
      listener({
        type: 'datetime-picked',
        start: '2026-02-01T09:00:00.000Z',
        end: '2026-02-01T10:00:00.000Z',
      })
    })

    const editor = screen.getByPlaceholderText('Write your event...')
    fireEvent.change(editor, { target: { value: 'Team planning' } })
    const titleInput = screen.getByPlaceholderText('Give your event a name...')
    expect(titleInput).toHaveValue('Team planning')
    fireEvent.change(titleInput, { target: { value: 'Manual title' } })
    expect(titleInput).toHaveValue('Manual title')

    const dateButton = content!.container.querySelector('button.group') as HTMLButtonElement
    fireEvent.click(dateButton)
    expect(mocks.sidebar.push).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'datetime-picker',
        width: 460,
        presentation: 'bottom',
        mobileHeight: 82,
        render: expect.any(Function),
      }),
    )
    const dateLayer = mocks.sidebar.push.mock.calls[0]![0] as {
      render: (api: { key: string; close: () => void }) => React.ReactNode
    }
    const dateView = render(<>{dateLayer.render({ key: 'datetime-picker', close: vi.fn() })}</>)
    expect(screen.getByTestId('datetime-layer')).toHaveTextContent('2026-02-01T09:00:00.000Z')
    expect(screen.getByTestId('datetime-layer')).toHaveTextContent('2026-02-01T10:00:00.000Z')
    expect(screen.getByTestId('datetime-layer')).toHaveTextContent('Event schedule')
    dateView.unmount()

    act(() => {
      listener({
        type: 'location-picked',
        location: 'Room A',
        meetingUrl: 'https://meet.example/room',
      })
    })
    const locationInput = screen.getByPlaceholderText('Add a place (optional)')
    expect(locationInput).toHaveValue('Room A')
    expect(screen.getByText('https://meet.example/room')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Call/i }))
    expect(mocks.sidebar.push).toHaveBeenLastCalledWith(
      expect.objectContaining({
        key: 'location-picker',
        width: 460,
        presentation: 'bottom',
        mobileHeight: 78,
        render: expect.any(Function),
      }),
    )
    const locationLayer = mocks.sidebar.push.mock.calls.at(-1)![0] as {
      render: (api: { key: string; close: () => void }) => React.ReactNode
    }
    const locationView = render(
      <>{locationLayer.render({ key: 'location-picker', close: vi.fn() })}</>,
    )
    expect(screen.getByTestId('location-layer')).toHaveTextContent('Room A')
    expect(screen.getByTestId('location-layer')).toHaveTextContent('https://meet.example/room')
    locationView.unmount()

    act(() => {
      listener({ type: 'location-picked' })
    })
    expect(locationInput).toHaveValue('')
    expect(screen.queryByText('https://meet.example/room')).not.toBeInTheDocument()

    fireEvent.change(editor, { target: { value: 'Again' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByPlaceholderText('Give your event a name...')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Write your event...')).toHaveValue('')
    expect(mocks.deleteLocalEvent).not.toHaveBeenCalled()
    content!.unmount()
  })
})

describe('EventComposer draft persistence', () => {
  it('debounces saves, reuses existing drafts, trims fields, and cancels when empty', async () => {
    const { content } = renderComposer()
    const editor = screen.getByPlaceholderText('Write your event...')
    fireEvent.change(editor, { target: { value: 'Planning' } })
    fireEvent.change(editor, { target: { value: 'Planning session' } })

    await advance(180)
    expect(mocks.buildLocalEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Planning session',
        description: 'Planning session',
        workspaceId: 'ws-1',
      }),
    )
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)
    const firstDraft = mocks.saveLocalEvent.mock.calls[0]![0] as Record<string, unknown>
    expect(firstDraft).toMatchObject({
      id: 'local-1',
      title: 'Planning session',
      description: 'Planning session',
      location: null,
      meetingUrl: null,
      isPublic: false,
      workspaceId: 'ws-1',
      localOnly: true,
      pendingAction: 'create',
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'local-1', 'upsert', {
      typing: true,
    })
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })

    fireEvent.change(screen.getByPlaceholderText('Add a place (optional)'), {
      target: { value: '  Room 1  ' },
    })
    await advance(180)
    expect(mocks.buildLocalEvent).toHaveBeenCalledTimes(1)
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(2)
    const secondDraft = mocks.saveLocalEvent.mock.calls[1]![0] as Record<string, unknown>
    expect(secondDraft).toMatchObject({
      id: 'local-1',
      location: 'Room 1',
      meetingUrl: null,
    })

    const listener = mocks.subscribe.mock.calls[0]![0] as (payload: unknown) => void
    act(() => {
      listener({ type: 'location-picked', location: 'Room 1', meetingUrl: '  https://meet  ' })
    })
    await advance(180)
    const thirdDraft = mocks.saveLocalEvent.mock.calls.at(-1)![0] as Record<string, unknown>
    expect(thirdDraft).toMatchObject({
      location: 'Room 1',
      meetingUrl: 'https://meet',
      title: 'Planning session',
    })

    fireEvent.change(editor, { target: { value: '   ' } })
    act(() => {
      listener({ type: 'location-picked', location: '   ', meetingUrl: '***' })
    })
    await advance(180)
    const fourthDraft = mocks.saveLocalEvent.mock.calls.at(-1)![0] as Record<string, unknown>
    expect(fourthDraft).toMatchObject({
      location: null,
      meetingUrl: '***',
      title: '',
    })
    expect(mocks.cancelPending).toHaveBeenCalledWith('event', 'local-1')

    act(() => {
      listener({ type: 'location-picked' })
    })
    await advance(180)
    expect(mocks.saveLocalEvent.mock.calls.at(-1)![0]).toMatchObject({
      title: '',
      location: null,
      meetingUrl: null,
    })
    content!.unmount()
  })

  it('discards pending and synced drafts with delete queueing', async () => {
    const { content } = renderComposer()
    const editor = screen.getByPlaceholderText('Write your event...')

    fireEvent.change(editor, { target: { value: 'Pending' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await advance(180)
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()

    mocks.readCacheSync.mockReturnValue({ items: [{ id: 'local-1' }] })
    mocks.deleteLocalEvent.mockRejectedValue(new Error('idb gone'))
    fireEvent.change(editor, { target: { value: 'Synced draft' } })
    await advance(180)
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)
    fireEvent.change(editor, { target: { value: 'Synced draft changed' } })
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()
    mocks.cancelPending.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalEvent).toHaveBeenCalledWith('local-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('event', 'local-1')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'local-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(1)

    mocks.readCacheSync.mockReturnValue(undefined)
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()
    mocks.saveLocalEvent.mockClear()
    fireEvent.change(editor, { target: { value: 'Unsynced draft' } })
    await advance(180)
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)
    const syncCallsAfterPersist = mocks.nudgeSync.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.enqueuePending).not.toHaveBeenCalledWith('event', 'local-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(syncCallsAfterPersist)
    content!.unmount()
  })

  it('persists pending content on unmount and handles invalid dates', async () => {
    const { content } = renderComposer()
    const listener = mocks.subscribe.mock.calls[0]![0] as (payload: unknown) => void
    act(() => {
      listener({ type: 'datetime-picked', start: 'not-a-date', end: 'also-bad' })
    })
    fireEvent.change(screen.getByPlaceholderText('Write your event...'), {
      target: { value: 'Unmount save' },
    })
    content!.unmount()
    await flush()
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)
    const draft = mocks.saveLocalEvent.mock.calls[0]![0] as Record<string, unknown>
    expect(draft.startTime).toBe('2026-01-15T10:30:00.000Z')
    expect(draft.endTime).toBe('2026-01-15T10:30:00.000Z')
  })
})

describe('EventComposer submit', () => {
  it('ignores empty titles and exposes busy state while saving', async () => {
    const { content, api } = renderComposer()
    fireEvent.submit(formOf(content))
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()

    const pending = deferred<void>()
    mocks.saveLocalEvent.mockReturnValueOnce(pending.promise)
    fireEvent.change(screen.getByPlaceholderText('Write your event...'), {
      target: { value: 'Launch event' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'public' }))
    fireEvent.submit(formOf(content))
    await flush(2)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    fireEvent.submit(formOf(content))
    expect(mocks.saveLocalEvent).toHaveBeenCalledTimes(1)

    pending.resolve()
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'local-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.onLocalSaved).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'local-1', title: 'Launch event', isPublic: true }),
    )
    expect(api!.close).toHaveBeenCalledTimes(1)
    expect(screen.getByPlaceholderText('Write your event...')).toHaveValue('')
    expect(screen.queryByPlaceholderText('Give your event a name...')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create event' })).toBeDisabled()

    mocks.saveLocalEvent.mockClear()
    content!.unmount()
    await flush()
    expect(mocks.saveLocalEvent).not.toHaveBeenCalled()
  })

  it('submits without optional callback or pending timer and toggles visibility', async () => {
    const { content, api } = renderComposer({ onLocalSaved: undefined })
    const editor = screen.getByPlaceholderText('Write your event...')
    fireEvent.change(editor, { target: { value: 'No callback' } })
    await advance(180)
    fireEvent.click(screen.getByRole('button', { name: 'public' }))
    fireEvent.click(screen.getByRole('button', { name: 'private' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }))
    await flush()
    expect(mocks.onLocalSaved).not.toHaveBeenCalled()
    expect(api!.close).toHaveBeenCalledTimes(1)
    const submitted = mocks.saveLocalEvent.mock.calls.at(-1)![0] as Record<string, unknown>
    expect(submitted.isPublic).toBe(false)
    content!.unmount()
  })

  it('shows Error and fallback messages when saving fails', async () => {
    const { content, api } = renderComposer()
    const editor = screen.getByPlaceholderText('Write your event...')
    fireEvent.change(editor, { target: { value: 'Broken' } })
    mocks.saveLocalEvent.mockRejectedValueOnce(new Error('disk full'))
    fireEvent.submit(formOf(content))
    await flush()
    expect(screen.getByText('disk full')).toBeInTheDocument()
    expect(api!.close).not.toHaveBeenCalled()

    mocks.saveLocalEvent.mockRejectedValueOnce('string failure')
    fireEvent.submit(formOf(content))
    await flush()
    expect(screen.getByText('Could not save the event')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create event' })).not.toBeDisabled()
    content!.unmount()
  })
})
