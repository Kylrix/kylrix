// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Flow, FlowDetail } from '../../server/flows'
import type { LocalFlow } from '../../lib/offline/flow-store'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

type FlowView = FlowDetail & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

const mocks = vi.hoisted(() => ({
  openShare: vi.fn(),
  getLocalFlow: vi.fn(),
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  getFlow: vi.fn(),
  runFlowNow: vi.fn(),
  saveLocalFlow: vi.fn(),
  deleteLocalFlow: vi.fn(),
  buildPendingFlowUpdate: vi.fn(),
  buildPendingFlowDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  validateFlowDraft: vi.fn(),
  liveFlow: null as (LocalFlow & FlowView) | null,
  overflowProps: null as null | Record<string, unknown>,
  metadataProps: null as null | Record<string, unknown>,
  builderProps: null as null | Record<string, unknown>,
  recipeProps: null as null | Record<string, unknown>,
  nextDraft: null as null | {
    steps: Array<Record<string, unknown>>
    triggers: Array<Record<string, unknown>>
  },
}))

vi.mock('../share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: {
    onDelete: () => void | Promise<void>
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

vi.mock('../markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => (
    <div data-testid="markdown-content">{content}</div>
  ),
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
      aria-label="Flow description"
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

vi.mock('./FlowBuilder', () => ({
  FlowBuilder: (props: Record<string, unknown>) => {
    mocks.builderProps = props
    return (
      <button
        type="button"
        data-testid="builder-change"
        onClick={() => {
          const draft = mocks.nextDraft ?? {
            steps: (props.value as { steps: Array<Record<string, unknown>> }).steps,
            triggers: (props.value as { triggers: Array<Record<string, unknown>> }).triggers,
          }
          ;(props.onChange as (next: typeof draft) => void)(draft)
        }}
      >
        builder
      </button>
    )
  },
  FlowRecipeSummary: (props: Record<string, unknown>) => {
    mocks.recipeProps = props
    return (
      <div data-testid="recipe-summary">
        {String((props.steps as unknown[]).length)}/
        {String((props.triggers as unknown[]).length)}
      </div>
    )
  },
}))

vi.mock('../../lib/flows/flow-catalog', () => ({
  validateFlowDraft: mocks.validateFlowDraft,
}))

vi.mock('../../lib/local-first/hooks', () => ({
  useLiveObjectRow: () => mocks.liveFlow,
}))

vi.mock('../../server/flows', () => ({
  getFlow: mocks.getFlow,
  runFlowNow: mocks.runFlowNow,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  readCacheEntry: mocks.readCacheEntry,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/offline/flow-store', () => ({
  buildPendingFlowUpdate: mocks.buildPendingFlowUpdate,
  buildPendingFlowDelete: mocks.buildPendingFlowDelete,
  deleteLocalFlow: mocks.deleteLocalFlow,
  getLocalFlow: mocks.getLocalFlow,
  saveLocalFlow: mocks.saveLocalFlow,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { FlowDetailSidebar } from './FlowDetailSidebar'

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

function makeFlow(overrides: Partial<FlowView> = {}): FlowView {
  return {
    id: 'flow-1',
    workflowId: 'wf-1',
    name: 'Original Flow',
    description: 'Original description',
    kind: 'automation',
    isPublic: false,
    workspaceId: 'workspace-1',
    reviewStatus: 'approved',
    stepCount: 2,
    triggerCount: 1,
    installCount: 3,
    version: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    steps: [
      { title: 'Step 1', detail: 'First', params: { key: 'value' } },
      { title: 'Step 2', detail: 'Second' },
    ],
    triggers: [{ title: 'Trigger', type: 'idea_created' }],
    isOwner: true,
    ...overrides,
  }
}

function makeLocalFlow(overrides: Partial<LocalFlow> = {}): LocalFlow {
  return {
    id: 'flow-1',
    workflowId: 'wf-1',
    name: 'Local Flow',
    description: 'Local description',
    kind: 'automation',
    isPublic: false,
    workspaceId: null,
    reviewStatus: null,
    stepCount: 0,
    triggerCount: 0,
    installCount: 0,
    version: 1,
    createdAt: null,
    updatedAt: '2026-01-03T00:00:00.000Z',
    ...overrides,
  }
}

function makeCacheEntry<T>(items: T[], savedAt = new Date().toISOString()) {
  return { name: 'cache', items, savedAt }
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'flow-detail',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn(() => vi.fn()),
  }
}

function renderSidebar(id = 'flow-1', api = makeApi()) {
  const view = render(<FlowDetailSidebar api={api} id={id} />)
  return {
    api,
    ...view,
    rerenderSidebar: () => view.rerender(<FlowDetailSidebar api={api} id={id} />),
  }
}

function useFreshDetail(flow: FlowView, list: Flow[] = [flow]) {
  const detailEntry = makeCacheEntry([flow])
  const listEntry = makeCacheEntry(list)
  mocks.readCacheSync.mockImplementation((key: string) =>
    key === `flow:${flow.id}` ? detailEntry : listEntry,
  )
  mocks.readCacheEntry.mockImplementation(async (key: string) =>
    key === `flow:${flow.id}` ? detailEntry : listEntry,
  )
  return { detailEntry, listEntry }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.liveFlow = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.builderProps = null
  mocks.recipeProps = null
  mocks.nextDraft = null
  mocks.readCacheSync.mockReturnValue(null)
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.getLocalFlow.mockResolvedValue(null)
  mocks.getFlow.mockResolvedValue(null)
  mocks.runFlowNow.mockResolvedValue({ ran: true })
  mocks.saveLocalFlow.mockResolvedValue(undefined)
  mocks.deleteLocalFlow.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.validateFlowDraft.mockReturnValue([])
  mocks.buildPendingFlowUpdate.mockImplementation((flow: FlowView, patch: Partial<Flow>) => ({
    ...flow,
    ...patch,
    localOnly: true,
    pendingAction: flow.localOnly && flow.pendingAction === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingFlowDelete.mockImplementation((flow: FlowView) => ({
    ...flow,
    pendingDelete: true,
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('FlowDetailSidebar', () => {
  it('renders fresh cached details, metadata, sharing status, and closes', async () => {
    const flow = makeFlow()
    useFreshDetail(flow)
    const { api } = renderSidebar()
    await flush()

    expect(screen.getByText('Original Flow')).toBeInTheDocument()
    expect(screen.getByText('automation · 2 steps · v2')).toBeInTheDocument()
    expect(screen.getByText(/Updated/)).toBeInTheDocument()
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('flow:flow-1')
    expect(screen.getByText('Private')).toBeInTheDocument()
    expect(screen.getByTestId('markdown-content')).toHaveTextContent('Original description')
    expect(screen.getByTestId('recipe-summary')).toHaveTextContent('2/1')
    expect(screen.getByText('v2')).toBeInTheDocument()
    expect(screen.getByText('3 installs')).toBeInTheDocument()
    expect(screen.getByText('2 steps')).toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({
      id: 'flow-1',
      workspaceId: 'workspace-1',
      createdAt: flow.createdAt,
      updatedAt: flow.updatedAt,
    })
    expect(mocks.overflowProps).toMatchObject({
      kind: 'flow',
      id: 'flow-1',
      title: 'Original Flow',
      workspaceId: 'workspace-1',
      row: flow,
      disabled: false,
    })
    expect(mocks.getFlow).not.toHaveBeenCalled()
    expect(mocks.recipeProps).toEqual({ triggers: flow.triggers, steps: flow.steps })

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalled()
  })

  it('renders list-only cache rows, singular step labels, empty descriptions, and public status', async () => {
    const listFlow: Flow = {
      id: 'flow-1',
      workflowId: 'wf-1',
      name: '',
      description: '',
      kind: 'agent',
      isPublic: true,
      workspaceId: null,
      reviewStatus: null,
      stepCount: 1,
      triggerCount: 0,
      installCount: 0,
      version: 1,
      createdAt: null,
      updatedAt: '2026-01-04T00:00:00.000Z',
    }
    const listEntry = makeCacheEntry([listFlow])
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'flows' ? listEntry : null,
    )
    mocks.readCacheEntry.mockImplementation(async (key: string) =>
      key === 'flows' ? listEntry : null,
    )
    mocks.getFlow.mockResolvedValue({ ...listFlow, steps: [], triggers: [], isOwner: false })
    const { unmount } = renderSidebar()
    await flush()

    expect(screen.getByRole('heading', { name: 'Flow' })).toBeInTheDocument()
    expect(screen.getByText('Published')).toBeInTheDocument()
    expect(screen.getByText('1 step')).toBeInTheDocument()
    expect(screen.getByText('Manage sharing')).toBeInTheDocument()
    expect(screen.getByText('agent · 1 steps · v1')).toBeInTheDocument()
    expect(screen.queryByTestId('markdown-content')).not.toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({ createdAt: null, workspaceId: null })
    expect(mocks.overflowProps).toMatchObject({ title: 'Untitled' })
    unmount()
  })

  it('handles pending deletes, local flows with full and minimal details, and rejects during load', async () => {
    // Pending delete.
    mocks.getLocalFlow.mockResolvedValueOnce(makeLocalFlow({ pendingDelete: true }))
    const deleted = renderSidebar()
    await flush()
    expect(screen.getByText('Not found')).toBeInTheDocument()
    expect(screen.getByText('This flow could not be found.')).toBeInTheDocument()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()
    deleted.unmount()

    // Local flow with detail arrays and metadata.
    mocks.getLocalFlow.mockResolvedValueOnce(
      makeLocalFlow({
        detailSteps: [{ title: 'Local step', params: { a: 1 } }],
        detailTriggers: [{ title: 'Local trigger' }],
        workspaceId: 'local-ws',
        createdAt: '2026-01-01T00:00:00.000Z',
        stepCount: 1,
        triggerCount: 1,
      }),
    )
    const detailed = renderSidebar()
    await flush()
    expect(screen.getByText('Local Flow')).toBeInTheDocument()
    expect(screen.getByText('automation · 1 steps · v1')).toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({
      workspaceId: 'local-ws',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(mocks.recipeProps).toMatchObject({
      steps: [{ title: 'Local step', params: { a: 1 } }],
      triggers: [{ title: 'Local trigger' }],
    })
    expect(mocks.getFlow).not.toHaveBeenCalled()
    detailed.unmount()

    // Minimal local flow falls back to empty detail arrays and null metadata.
    mocks.getLocalFlow.mockResolvedValueOnce(makeLocalFlow({ id: 'flow-1' }))
    const minimal = renderSidebar()
    await flush()
    expect(mocks.metadataProps).toMatchObject({ workspaceId: null, createdAt: null })
    expect(mocks.recipeProps).toMatchObject({ steps: [], triggers: [] })
    minimal.unmount()

    // Rejections from local store, cache reads, and remote fetch fall back to not found.
    mocks.getLocalFlow.mockRejectedValueOnce(new Error('local fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('detail cache fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('list cache fail'))
    mocks.getFlow.mockRejectedValueOnce(new Error('remote fail'))
    const failed = renderSidebar()
    await flush()
    expect(screen.getByText('This flow could not be found.')).toBeInTheDocument()
    failed.unmount()

    // Synchronous getFlow throw is caught by the outer try/catch.
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getFlow.mockImplementationOnce(() => {
      throw new Error('sync throw')
    })
    const thrown = renderSidebar()
    await flush()
    expect(screen.getByText('This flow could not be found.')).toBeInTheDocument()
    thrown.unmount()
  })

  it('evaluates cache freshness boundaries and remote cache updates', async () => {
    // Fresh detail cache short circuits remote fetch.
    const freshFlow = makeFlow({ name: 'Fresh Detail' })
    const freshEntry = useFreshDetail(freshFlow)
    const first = renderSidebar()
    await flush()
    expect(screen.getByText('Fresh Detail')).toBeInTheDocument()
    expect(mocks.getFlow).not.toHaveBeenCalled()
    first.unmount()

    // Invalid savedAt forces remote fetch and prepends when list lacks the row.
    const listRow = { ...makeFlow({ id: 'flow-other', name: 'Other' }) }
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockImplementation(async (key: string) => {
      if (key === 'flow:flow-1') return makeCacheEntry([freshFlow], 'not-a-date')
      return makeCacheEntry([listRow])
    })
    const remoteNew = makeFlow({ name: 'Remote New', updatedAt: '2026-01-09T00:00:00.000Z' })
    mocks.getFlow.mockResolvedValueOnce(remoteNew)
    const second = renderSidebar()
    await flush()
    expect(screen.getByText('Remote New')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('flow:flow-1', [remoteNew])
    expect(mocks.writeCache).toHaveBeenCalledWith('flows', [remoteNew, listRow])
    second.unmount()

    // Stale detail cache updates existing list row and writes both caches.
    mocks.writeCache.mockClear()
    mocks.writeCache.mockRejectedValue(new Error('disk full'))
    mocks.readCacheEntry.mockImplementation(async (key: string) => {
      if (key === 'flow:flow-1') return makeCacheEntry([freshFlow], '2020-01-01T00:00:00.000Z')
      return makeCacheEntry([listRow, makeFlow({ id: 'flow-1', name: 'Old' })])
    })
    const remoteExisting = makeFlow({ name: 'Remote Existing' })
    mocks.getFlow.mockResolvedValueOnce(remoteExisting)
    const third = renderSidebar()
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('flows', [
      listRow,
      expect.objectContaining({ id: 'flow-1', name: 'Remote Existing' }),
    ])
    expect(screen.getByText('Remote Existing')).toBeInTheDocument()
    third.unmount()

    // Fresh detail timestamp without a cached detail row still fetches remote.
    mocks.readCacheEntry.mockImplementation(async (key: string) => {
      if (key === 'flow:flow-1') return makeCacheEntry([], new Date().toISOString())
      return makeCacheEntry([listRow])
    })
    mocks.getFlow.mockResolvedValueOnce(makeFlow({ name: 'Remote After List Only' }))
    const fourth = renderSidebar()
    await flush()
    expect(screen.getByText('Remote After List Only')).toBeInTheDocument()
    fourth.unmount()

    // Cached row kept when remote returns null.
    mocks.readCacheEntry.mockImplementation(async (key: string) => {
      if (key === 'flow:flow-1') return makeCacheEntry([freshFlow], 'invalid')
      return null
    })
    mocks.getFlow.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(null)
    const fifth = renderSidebar()
    await flush()
    expect(screen.getByText('Fresh Detail')).toBeInTheDocument()
    fifth.unmount()

    // Remote update with no list cache prepends to an empty list.
    mocks.writeCache.mockClear()
    mocks.writeCache.mockResolvedValue(undefined)
    mocks.readCacheEntry.mockImplementation(async (key: string) => {
      if (key === 'flow:flow-1') return makeCacheEntry([freshFlow], 'invalid')
      return null
    })
    mocks.getFlow.mockResolvedValueOnce(makeFlow({ name: 'Remote No List' }))
    const noList = renderSidebar()
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('flows', [
      expect.objectContaining({ id: 'flow-1', name: 'Remote No List' }),
    ])
    noList.unmount()

    // Detail entry present with missing savedAt and list row fallback.
    mocks.readCacheEntry.mockImplementation(async (key: string) => {
      if (key === 'flow:flow-1') return { name: 'flow:flow-1', items: [] }
      return makeCacheEntry([makeFlow({ id: 'flow-1', name: 'List Fallback' })])
    })
    mocks.getFlow.mockResolvedValueOnce(null)
    const sixth = renderSidebar()
    await flush()
    expect(screen.getByText('List Fallback')).toBeInTheDocument()
    sixth.unmount()
    expect(freshEntry.detailEntry.savedAt).toBeTruthy()
  })

  it('cancels in-flight loads on unmount at each await checkpoint', async () => {
    // Cancel after local read.
    const local = deferred<LocalFlow | null>()
    mocks.getLocalFlow.mockReturnValueOnce(local.promise)
    const first = renderSidebar()
    first.unmount()
    await act(async () => {
      local.resolve(null)
    })
    await flush()
    expect(mocks.readCacheEntry).not.toHaveBeenCalled()

    // Cancel after cache reads.
    const detail = deferred<unknown>()
    const list = deferred<unknown>()
    mocks.getLocalFlow.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockReturnValueOnce(detail.promise)
    mocks.readCacheEntry.mockReturnValueOnce(list.promise)
    const second = renderSidebar()
    await flush()
    expect(mocks.readCacheEntry).toHaveBeenCalledTimes(2)
    second.unmount()
    await act(async () => {
      detail.resolve(null)
      list.resolve(null)
    })
    await flush()
    expect(mocks.getFlow).not.toHaveBeenCalled()

    // Cancel after remote fetch.
    const remote = deferred<FlowDetail | null>()
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getFlow.mockReturnValueOnce(remote.promise)
    const third = renderSidebar()
    await flush()
    expect(mocks.getFlow).toHaveBeenCalled()
    third.unmount()
    await act(async () => {
      remote.resolve(makeFlow())
    })
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('applies live updates for stale, local, and remote variants', async () => {
    const flow = makeFlow()
    useFreshDetail(flow)
    const { rerenderSidebar, unmount } = renderSidebar()
    await flush()

    // Stale or equal live row is ignored.
    mocks.liveFlow = makeLocalFlow({ updatedAt: '2026-01-01T00:00:00.000Z' }) as any
    rerenderSidebar()
    await flush()
    expect(screen.getByText('Original Flow')).toBeInTheDocument()

    // Newer local row with detail arrays and metadata.
    mocks.liveFlow = makeLocalFlow({
      name: 'Live Local Detail',
      detailSteps: [{ title: 'Live step' }],
      detailTriggers: [{ title: 'Live trigger' }],
      workspaceId: 'live-ws',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }) as any
    rerenderSidebar()
    await flush()
    expect(screen.getByText('Live Local Detail')).toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({ workspaceId: 'live-ws' })

    // Local row recognized by pendingAction without detailSteps.
    const pendingOnly = makeLocalFlow({
      name: 'Pending Action Flow',
      pendingAction: 'update',
      updatedAt: '2026-02-02T00:00:00.000Z',
    })
    mocks.liveFlow = pendingOnly as any
    rerenderSidebar()
    await flush()
    expect(screen.getByText('Pending Action Flow')).toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({ workspaceId: null, createdAt: null })

    // Local row recognized by localOnly flag without detailSteps or pendingAction.
    const localOnly = makeLocalFlow({
      name: 'Local Only Flow',
      localOnly: true,
      updatedAt: '2026-02-03T00:00:00.000Z',
    })
    mocks.liveFlow = localOnly as any
    rerenderSidebar()
    await flush()
    expect(screen.getByText('Local Only Flow')).toBeInTheDocument()

    // Remote live row replaces the flow directly.
    mocks.liveFlow = makeFlow({
      name: 'Remote Live Flow',
      updatedAt: '2026-02-04T00:00:00.000Z',
    })
    rerenderSidebar()
    await flush()
    expect(screen.getByText('Remote Live Flow')).toBeInTheDocument()
    unmount()

    // Live row arrives while flow is still null from loading.
    const pendingLocal = deferred<LocalFlow | null>()
    mocks.getLocalFlow.mockReturnValueOnce(pendingLocal.promise)
    mocks.liveFlow = null
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    const loading = renderSidebar()
    expect(screen.getByText('Loading flow...')).toBeInTheDocument()
    mocks.liveFlow = makeFlow({ name: 'Live From Null', updatedAt: '2026-02-05T00:00:00.000Z' })
    loading.rerenderSidebar()
    await flush()
    expect(screen.getByText('Live From Null')).toBeInTheDocument()
    await act(async () => {
      pendingLocal.resolve(null)
    })
    await flush()
    loading.unmount()
  })

  it('edits flows, validates builder issues, and persists local updates', async () => {
    const flow = makeFlow()
    useFreshDetail(flow)
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Edit flow'))
    const nameInput = screen.getByPlaceholderText('Flow name')
    expect(nameInput).toHaveValue('Original Flow')
    expect(screen.getByLabelText('Flow description')).toHaveValue('Original description')
    expect(mocks.builderProps).toMatchObject({
      value: {
        steps: [{ title: 'Step 1', detail: 'First', params: { key: 'value' } }, { title: 'Step 2', detail: 'Second' }],
        triggers: [{ title: 'Trigger', type: 'idea_created' }],
      },
      flowOptions: [{ id: 'flow-1', name: 'Original Flow' }],
      currentFlowId: 'flow-1',
      compact: true,
    })

    // Cancel exits edit mode.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Original description')).toBeInTheDocument()

    // Save with validation issues shows the first issue.
    fireEvent.click(screen.getByTitle('Edit flow'))
    fireEvent.change(screen.getByPlaceholderText('Flow name'), { target: { value: '  Updated Flow  ' } })
    fireEvent.change(screen.getByLabelText('Flow description'), {
      target: { value: 'Updated description' },
    })
    mocks.nextDraft = {
      steps: [{ title: 'New step', actionId: 'idea.create' }],
      triggers: [{ title: 'New trigger', type: 'idea_created' }],
    }
    fireEvent.click(screen.getByTestId('builder-change'))
    expect(mocks.builderProps).toMatchObject({
      value: {
        steps: [{ title: 'New step', actionId: 'idea.create' }],
        triggers: [{ title: 'New trigger', type: 'idea_created' }],
      },
    })
    mocks.validateFlowDraft.mockReturnValueOnce(['Add at least one trigger.'])
    fireEvent.click(screen.getByRole('button', { name: 'Save flow' }))
    await flush()
    expect(screen.getByText('Add at least one trigger.')).toBeInTheDocument()
    expect(mocks.saveLocalFlow).not.toHaveBeenCalled()

    // Another builder change clears the issues, then save persists and exits editing.
    mocks.nextDraft = {
      steps: [{ title: 'Final step', actionId: 'idea.create' }],
      triggers: [{ title: 'Final trigger', type: 'idea_created' }],
    }
    fireEvent.click(screen.getByTestId('builder-change'))
    expect(screen.queryByText('Add at least one trigger.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save flow' }))
    await flush()
    expect(mocks.validateFlowDraft).toHaveBeenLastCalledWith({
      steps: [{ title: 'Final step', actionId: 'idea.create' }],
      triggers: [{ title: 'Final trigger', type: 'idea_created' }],
    })
    expect(mocks.buildPendingFlowUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'flow-1' }),
      {
        name: 'Updated Flow',
        description: 'Updated description',
        steps: [{ title: 'Final step', actionId: 'idea.create' }],
        triggers: [{ title: 'Final trigger', type: 'idea_created' }],
      },
    )
    expect(mocks.saveLocalFlow).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'flow-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByText('Updated Flow')).toBeInTheDocument()
    expect(screen.getByText('Updated description')).toBeInTheDocument()
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.getByText('1 step')).toBeInTheDocument()
    unmount()
  })

  it('opens sharing and toggles public state through panel callbacks', async () => {
    const privateFlow = makeFlow()
    useFreshDetail(privateFlow)
    const first = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Share flow'))
    expect(mocks.openShare).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    expect(mocks.openShare).toHaveBeenCalledTimes(2)
    const options = mocks.openShare.mock.calls[0][0]
    expect(options).toMatchObject({
      resourceType: 'flow',
      resourceId: 'flow-1',
      title: 'Original Flow',
      isPublic: false,
      accentColor: '#A855F7',
      description: 'Share this flow with a public link. Stop sharing anytime from this panel.',
    })
    await expect(options.getShareUrl()).resolves.toContain('/flow/flow-1')
    expect(mocks.buildPendingFlowUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'flow-1' }),
      { isPublic: true },
    )
    await expect(options.enableShare()).resolves.toContain('/flow/flow-1')
    await expect(options.disableShare()).resolves.toBeUndefined()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'flow-1', 'upsert')
    first.unmount()

    // Public flow getShareUrl returns without toggling.
    mocks.openShare.mockClear()
    mocks.buildPendingFlowUpdate.mockClear()
    const publicFlow = makeFlow({ isPublic: true, name: '' })
    useFreshDetail(publicFlow)
    const second = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Manage sharing'))
    const publicOptions = mocks.openShare.mock.calls[0][0]
    expect(publicOptions).toMatchObject({ title: 'Untitled', isPublic: true })
    await expect(publicOptions.getShareUrl()).resolves.toContain('/flow/flow-1')
    expect(mocks.buildPendingFlowUpdate).not.toHaveBeenCalled()
    second.unmount()
  })

  it('runs flows and reports success, reasons, fallback reason, and errors', async () => {
    const flow = makeFlow()
    useFreshDetail(flow)
    const { unmount } = renderSidebar()
    await flush()

    const run = () => fireEvent.click(screen.getByTitle('Run now'))

    mocks.runFlowNow.mockResolvedValueOnce({ ran: true })
    run()
    await flush()
    expect(screen.getByText('Flow ran successfully.')).toBeInTheDocument()

    mocks.runFlowNow.mockResolvedValueOnce({ ran: false, reason: 'Missing credentials' })
    run()
    await flush()
    expect(screen.getByText('Missing credentials')).toBeInTheDocument()

    mocks.runFlowNow.mockResolvedValueOnce({ ran: false, reason: '' })
    run()
    await flush()
    expect(screen.getByText('Flow did not run.')).toBeInTheDocument()

    mocks.runFlowNow.mockRejectedValueOnce(new Error('Boom'))
    run()
    await flush()
    expect(screen.getByText('Boom')).toBeInTheDocument()

    mocks.runFlowNow.mockRejectedValueOnce('nope')
    run()
    await flush()
    expect(screen.getByText('Could not run this flow.')).toBeInTheDocument()
    expect(mocks.runFlowNow).toHaveBeenCalledWith({ data: { id: 'flow-1' } })
    unmount()
  })

  it('deletes local-only creates with rejection handling and regular flows', async () => {
    const localCreate = makeLocalFlow({ pendingAction: 'create', localOnly: true })
    mocks.getLocalFlow.mockResolvedValueOnce(localCreate)
    mocks.deleteLocalFlow.mockRejectedValueOnce(new Error('delete failed'))
    const first = renderSidebar()
    first.api = makeApi()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalFlow).toHaveBeenCalledWith('flow-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('flow', 'flow-1')
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    first.unmount()

    // Regular flow deletes through pending queue.
    mocks.getLocalFlow.mockResolvedValueOnce(makeLocalFlow())
    const second = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingFlowDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'flow-1' }),
    )
    expect(mocks.saveLocalFlow).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'flow-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(second.api.close).toHaveBeenCalled()
    second.unmount()
  })
})
