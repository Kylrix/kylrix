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
  buildLocalIdea: vi.fn(),
  saveLocalIdea: vi.fn(),
  deleteLocalIdea: vi.fn(),
  readCacheSync: vi.fn(),
  enqueuePending: vi.fn(),
  cancelPending: vi.fn(),
  nudgeSync: vi.fn(),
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
      aria-label="Content editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../sidebar/SidebarPickers', () => ({
  TagPickerLayer: (props: Record<string, unknown>) => {
    mocks.tagPickerProps = props
    return <div data-testid="tag-picker-layer" />
  },
}))

vi.mock('../../lib/offline/idea-store', () => ({
  buildLocalIdea: mocks.buildLocalIdea,
  deleteLocalIdea: mocks.deleteLocalIdea,
  saveLocalIdea: mocks.saveLocalIdea,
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

import { IdeaComposer } from './IdeaComposer'

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const makeApi = () => ({
  key: 'idea-composer',
  close: vi.fn(),
  subscribe: vi.fn(),
  back: vi.fn(),
  send: vi.fn(),
})

const renderComposer = (props: {
  workspaceId?: string | null
  onLocalSaved?: (idea: unknown) => void
  onClose?: () => void
} = {}) => {
  const onClose = props.onClose ?? vi.fn()
  const api = makeApi()
  mocks.api = api
  const outer = render(
    <IdeaComposer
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

const baseIdea = (overrides: Record<string, unknown> = {}) => ({
  id: 'idea-1',
  title: '',
  content: '',
  tags: [],
  isPublic: false,
  workspaceId: 'ws-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  localOnly: true,
  pendingAction: 'create',
  ...overrides,
})

const editor = () => screen.getByLabelText('Content editor')
const titleField = () => screen.getByPlaceholderText('Give it a short, clear title...')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.resetAllMocks()
  mocks.panelConfig = null
  mocks.tagPickerProps = null
  window.localStorage.clear()
  mocks.buildLocalIdea.mockImplementation((input: Record<string, unknown>) =>
    baseIdea({
      id: 'idea-1',
      title: input.title,
      content: input.content,
      workspaceId: input.workspaceId,
    }),
  )
  mocks.saveLocalIdea.mockResolvedValue(undefined)
  mocks.deleteLocalIdea.mockResolvedValue(undefined)
  mocks.readCacheSync.mockReturnValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.nudgeSync.mockReturnValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('IdeaComposer', () => {
  it('configures the panel, consumes prefill, tracks tags and visibility, and validates empty submissions', async () => {
    window.localStorage.setItem('kylrix:draft:prefill', 'Prefilled idea body')
    const view = renderComposer({ workspaceId: null })
    expect(view.panel).toMatchObject({
      key: 'idea-composer',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 92,
    })
    expect(editor()).toHaveValue('Prefilled idea body')
    expect(window.localStorage.getItem('kylrix:draft:prefill')).toBeNull()
    expect(titleField()).toHaveValue('Prefilled idea body')
    expect(screen.getByText('No tags selected. Tap to add tags...')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save idea' })).toBeEnabled()

    fireEvent.change(titleField(), { target: { value: '' } })
    fireEvent.change(editor(), { target: { value: '' } })
    expect(titleField()).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Save idea' })).toBeDisabled()
    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalIdea).not.toHaveBeenCalled()

    fireEvent.change(editor(), { target: { value: 'Body only' } })
    expect(titleField()).toHaveValue('')
    expect(screen.getByText('Edited')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save idea' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: /private/ }))
    expect(screen.getByRole('button', { name: /public/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /public/ }))

    fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const layer = mocks.push.mock.calls[0]![0]
    expect(layer).toMatchObject({
      key: 'tag-picker',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    const pickerApi = { key: 'tag-picker' }
    const pickerView = render(layer.render(pickerApi))
    expect(mocks.tagPickerProps).toMatchObject({
      api: pickerApi,
      parentKey: 'idea-composer',
      value: [],
      accent: '#EC4899',
    })
    pickerView.unmount()

    const subscriber = view.api.subscribe.mock.calls[0]![0] as (payload: unknown) => void
    subscriber(null)
    subscriber('bad')
    subscriber({ type: 'other', tags: ['x'] })
    subscriber({ type: 'tags-picked', tags: 'not-array' })
    subscriber({ type: 'tags-picked', tags: ['alpha', 'beta'] })
    await flush()
    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()
    expect(screen.queryByText('No tags selected. Tap to add tags...')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /alpha/ }))
    expect(screen.queryByText('alpha')).not.toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(view.api.close).toHaveBeenCalledTimes(2)
  })

  it('handles unavailable draft prefill storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
      throw new Error('denied')
    })
    renderComposer()
    expect(editor()).toHaveValue('')
  })

  it('debounces saves, preserves existing drafts, defaults blank titles, and cancels empty drafts', async () => {
    mocks.buildLocalIdea.mockReturnValueOnce(baseIdea({ id: 'draft-1' }))
    renderComposer()
    fireEvent.change(editor(), { target: { value: 'First draft' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    expect(mocks.buildLocalIdea).toHaveBeenCalledWith({
      title: 'First draft',
      content: 'First draft',
      workspaceId: 'ws-1',
    })
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)
    const first = mocks.saveLocalIdea.mock.calls[0]![0]
    expect(first).toMatchObject({
      id: 'draft-1',
      title: 'First draft',
      content: 'First draft',
      tags: [],
      isPublic: false,
      workspaceId: 'ws-1',
      localOnly: true,
      pendingAction: 'create',
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'draft-1', 'upsert', {
      typing: true,
    })
    expect(mocks.nudgeSync).toHaveBeenCalledWith({ typing: true })

    fireEvent.click(screen.getByRole('button', { name: /public/ }))
    const subscriber = mocks.api!.subscribe.mock.calls[0]![0] as (payload: unknown) => void
    subscriber({ type: 'tags-picked', tags: ['work'] })
    fireEvent.change(titleField(), { target: { value: '' } })
    fireEvent.change(editor(), { target: { value: 'Updated body' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    const second = mocks.saveLocalIdea.mock.calls[1]![0]
    expect(second.id).toBe('draft-1')
    expect(second.title).toBe('Untitled')
    expect(second.content).toBe('Updated body')
    expect(second.tags).toEqual(['work'])
    expect(second.isPublic).toBe(true)

    fireEvent.change(titleField(), { target: { value: '' } })
    fireEvent.change(editor(), { target: { value: '' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(3)
    expect(mocks.cancelPending).toHaveBeenCalledWith('idea', 'draft-1')
    expect(second.updatedAt).toBeDefined()
  })

  it('discards synced and unsynced drafts on clear and survives delete errors', async () => {
    mocks.buildLocalIdea.mockReturnValueOnce(baseIdea({ id: 'draft-1' }))
    mocks.readCacheSync.mockReturnValue({ items: [{ id: 'draft-1' }] })
    renderComposer()
    fireEvent.change(editor(), { target: { value: 'Draft' } })
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.readCacheSync.mockClear()
    mocks.enqueuePending.mockClear()
    mocks.nudgeSync.mockClear()

    fireEvent.change(editor(), { target: { value: 'Draft pending' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.readCacheSync).toHaveBeenCalledWith('ideas')
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('draft-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('idea', 'draft-1')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'draft-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(editor()).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalIdea).toHaveBeenCalledTimes(1)

    mocks.deleteLocalIdea.mockRejectedValueOnce(new Error('gone'))
    mocks.readCacheSync.mockReturnValue(undefined)
    fireEvent.change(editor(), { target: { value: 'Second draft' } })
    mocks.buildLocalIdea.mockReturnValueOnce(baseIdea({ id: 'draft-2' }))
    await act(async () => {
      vi.advanceTimersByTime(180)
    })
    await flush()
    mocks.enqueuePending.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await flush()
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('draft-2')
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
  })

  it('submits once, supports missing onLocalSaved, and ignores reentrant submits', async () => {
    let resolveSave!: () => void
    mocks.saveLocalIdea.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveSave = resolve
      }),
    )
    const view = renderComposer()
    fireEvent.change(editor(), { target: { value: 'Idea body' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save idea' }))
    expect(screen.getByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    fireEvent.submit(document.querySelector('form')!)
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)

    await act(async () => resolveSave())
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'idea-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(view.api.close).toHaveBeenCalledTimes(1)
    expect(editor()).toHaveValue('')

    view.unmount()
    await flush()
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)
  })

  it('passes saved ideas and handles error instances and unknown failures', async () => {
    const onLocalSaved = vi.fn()
    mocks.saveLocalIdea.mockRejectedValueOnce(new Error('Storage full'))
    const view = renderComposer({ onLocalSaved })
    fireEvent.change(editor(), { target: { value: 'Body' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save idea' }))
    await flush()
    expect(screen.getByText('Storage full')).toBeInTheDocument()

    mocks.saveLocalIdea.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Save idea' }))
    await flush()
    expect(screen.getByText('Could not save the idea')).toBeInTheDocument()

    mocks.saveLocalIdea.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Save idea' }))
    await flush()
    expect(onLocalSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'idea-1' }))
    view.unmount()
  })

  it('persists pending content on unmount and skips empty unmounts', async () => {
    const first = renderComposer()
    fireEvent.change(editor(), { target: { value: 'Pending' } })
    first.unmount()
    await flush()
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)

    const second = renderComposer()
    fireEvent.change(editor(), { target: { value: 'Temporary' } })
    fireEvent.change(editor(), { target: { value: '' } })
    second.unmount()
    await flush()
    expect(mocks.saveLocalIdea).toHaveBeenCalledTimes(1)
  })
})
