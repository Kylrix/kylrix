// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormDetail, FormResponse } from '../../server/forms'
import type { LocalForm } from '../../lib/offline/form-store'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

type FormView = FormDetail & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
}

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(),
  openShare: vi.fn(),
  getLocalForm: vi.fn(),
  readCacheSync: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  getFormDetail: vi.fn(),
  listFormResponses: vi.fn(),
  saveLocalForm: vi.fn(),
  deleteLocalForm: vi.fn(),
  buildPendingFormUpdate: vi.fn(),
  buildPendingFormDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  liveForm: null as (FormDetail & Partial<LocalForm>) | null,
  overflowProps: null as null | Record<string, unknown>,
  metadataProps: null as null | Record<string, unknown>,
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

vi.mock('../share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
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
      aria-label="Form Description"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content, className }: { content: string; className?: string }) => (
    <div data-testid="markdown-content" className={className}>
      {content}
    </div>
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
  useLiveObjectRow: () => mocks.liveForm,
}))

vi.mock('../../server/forms', () => ({
  getFormDetail: mocks.getFormDetail,
  listFormResponses: mocks.listFormResponses,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  readCacheEntry: mocks.readCacheEntry,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/offline/form-store', () => ({
  buildPendingFormUpdate: mocks.buildPendingFormUpdate,
  buildPendingFormDelete: mocks.buildPendingFormDelete,
  deleteLocalForm: mocks.deleteLocalForm,
  getLocalForm: mocks.getLocalForm,
  saveLocalForm: mocks.saveLocalForm,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { FormDetailSidebar } from './FormDetailSidebar'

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

async function flush(times = 12) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

const DUE_DEFAULT = new Date().toISOString()

function makeForm(overrides: Partial<FormView> = {}): FormView {
  return {
    id: 'form-1',
    title: 'Original Form',
    description: 'Original description',
    isPublished: false,
    isClosed: false,
    status: 'draft',
    workspaceId: 'workspace-1',
    fieldCount: 7,
    responseCount: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    fields: [
      { id: 'f-1', label: 'Name', type: 'text', required: true, options: [] },
      { id: 'f-2', label: 'Bio', type: 'textarea', required: false, options: [] },
      { id: '', label: 'Email', type: 'email', required: true, options: [] },
      { id: 'f-4', label: 'Age', type: 'number', required: false, options: [] },
      { id: 'f-5', label: 'Choice', type: 'select', required: false, options: ['One', 'Two'] },
      { id: 'f-6', label: 'Radio', type: 'radio', required: false, options: [] },
      { id: 'f-7', label: 'Checks', type: 'checkbox', required: false, options: ['C1'] },
    ],
    ...overrides,
  }
}

function makeLocal(overrides: Partial<LocalForm> = {}): LocalForm {
  return {
    id: 'form-1',
    title: 'Local Form',
    description: 'Local description',
    isPublished: false,
    isClosed: false,
    status: 'draft',
    workspaceId: 'workspace-1',
    fieldCount: 1,
    responseCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    localOnly: true,
    fields: ['Local Question'],
    pendingAction: 'create',
    ...overrides,
  }
}

function makeResponses(): FormResponse[] {
  return [
    {
      id: 'r1',
      createdAt: '2026-01-03T00:00:00.000Z',
      answers: { 'f-1': 'Ada', 'f-2': '', unknown: 'Value' },
    },
    {
      id: 'r2',
      createdAt: '2026-01-04T00:00:00.000Z',
      answers: { 'f-1': 'Grace' },
    },
  ]
}

function entry(name: string, items: unknown[], savedAt?: string) {
  return { name, items, savedAt }
}

function cacheConfig(options: {
  detail?: FormView | null
  list?: FormView | null
  responses?: FormResponse[] | null
  detailSavedAt?: string
  listSavedAt?: string
  responsesSavedAt?: string
}) {
  const map: Record<string, ReturnType<typeof entry>> = {}
  if (options.detail) {
    map['form:form-1'] = entry('form:form-1', [options.detail], options.detailSavedAt ?? DUE_DEFAULT)
  }
  if (options.list) {
    map.forms = entry('forms', [options.list], options.listSavedAt ?? DUE_DEFAULT)
  }
  if (options.responses) {
    map['form-responses:form-1'] = entry(
      'form-responses:form-1',
      options.responses,
      options.responsesSavedAt ?? DUE_DEFAULT,
    )
  }
  return map
}

function useCache(options: Parameters<typeof cacheConfig>[0]) {
  const map = cacheConfig(options)
  mocks.readCacheSync.mockImplementation((name: string) => map[name] ?? null)
  mocks.readCacheEntry.mockImplementation(async (name: string) => map[name] ?? null)
  return map
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'form-detail',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn(),
  }
}

function renderSidebar(id = 'form-1', api = makeApi()) {
  const view = render(<FormDetailSidebar api={api} id={id} />)
  return {
    api,
    ...view,
    rerenderSidebar: (nextId = id) => view.rerender(<FormDetailSidebar api={api} id={nextId} />),
  }
}

function removeButtons() {
  return screen
    .getAllByRole('button')
    .filter(
      (button) =>
        !button.getAttribute('aria-label') &&
        !button.getAttribute('title') &&
        button.querySelector('svg.lucide-x'),
    )
}

beforeEach(() => {
  vi.resetAllMocks()
  let seq = 0
  mocks.ulid.mockImplementation(() => `generated-${++seq}`)
  mocks.liveForm = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.readCacheSync.mockReturnValue(null)
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.getLocalForm.mockResolvedValue(null)
  mocks.getFormDetail.mockResolvedValue(null)
  mocks.listFormResponses.mockResolvedValue(null)
  mocks.saveLocalForm.mockResolvedValue(undefined)
  mocks.deleteLocalForm.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.buildPendingFormUpdate.mockImplementation(
    (base: FormView, patch: Partial<FormDetail>) => ({
      ...base,
      ...patch,
      localOnly: true,
      pendingAction: base.localOnly && base.pendingAction === 'create' ? 'create' : 'update',
      fields: base.fields.map((field) => field.label),
    }),
  )
  mocks.buildPendingFormDelete.mockImplementation((form: FormView) => ({
    ...form,
    pendingDelete: true,
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('FormDetailSidebar', () => {
  it('renders cached details, all tabs, responses, metadata, and footer states', async () => {
    const form = makeForm()
    useCache({ detail: form, responses: makeResponses() })
    const { api, unmount } = renderSidebar()
    await flush()

    expect(screen.getByRole('heading', { name: 'Original Form' })).toBeInTheDocument()
    expect(screen.getByText('Draft · 2 responses')).toBeInTheDocument()
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('form:form-1')
    expect(screen.getByText('7 questions')).toBeInTheDocument()
    expect(mocks.metadataProps).toMatchObject({
      id: 'form-1',
      workspaceId: 'workspace-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })

    // Responses tab, including known/fallback field labels and empty answers.
    expect(screen.getByText('Response 2')).toBeInTheDocument()
    expect(screen.getByText('Response 1')).toBeInTheDocument()
    expect(screen.getAllByText('Name').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Bio')).toBeInTheDocument()
    expect(screen.getByText('unknown')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('Grace')).toBeInTheDocument()
    expect(screen.getByText('Value')).toBeInTheDocument()
    expect(screen.getByText('-')).toBeInTheDocument()

    // Overview tab (draft state, description, counts, no public banner).
    fireEvent.click(screen.getByRole('button', { name: /Overview/ }))
    expect(screen.queryByText('No description yet.')).not.toBeInTheDocument()
    expect(screen.getByTestId('markdown-content')).toHaveTextContent('Original description')
    expect(screen.getAllByText('Fields').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getAllByText('Responses').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('Anyone with the public link can fill out this form.')).not.toBeInTheDocument()

    // Fields tab: required markers, options, and empty-id key fallback.
    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('Name')).toBeInTheDocument()
    expect(screen.getByText('Email')).toBeInTheDocument()
    expect(screen.getByText('One · Two')).toBeInTheDocument()
    expect(screen.getByText('C1')).toBeInTheDocument()
    expect(screen.getAllByText('*')).toHaveLength(2)
    expect(screen.getAllByText('select').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('email').length).toBeGreaterThanOrEqual(1)

    // Preview tab: all field input variants.
    fireEvent.click(screen.getByRole('button', { name: /Preview/ }))
    expect(screen.getByRole('heading', { name: 'Original Form', level: 3 })).toBeInTheDocument()
    expect(screen.getByTestId('markdown-content')).toHaveTextContent('Original description')
    expect(screen.getByRole('option', { name: 'One' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Two' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Choose an option' })).toBeInTheDocument()
    const inputs = document.querySelectorAll('input')
    const types = Array.from(inputs).map((input) => input.getAttribute('type'))
    expect(types).toContain('email')
    expect(types).toContain('number')
    expect(types).toContain('text')
    expect(document.querySelector('textarea[placeholder="Your answer"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()

    // Back to responses tab.
    fireEvent.click(screen.getByRole('button', { name: /Responses/ }))
    expect(screen.getByText('Response 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalled()
    unmount()
  })

  it('renders loading, not-found, list-cache fallback, empty states, and status labels', async () => {
    const local = deferred<LocalForm | null>()
    mocks.getLocalForm.mockReturnValueOnce(local.promise)
    const loading = renderSidebar()
    expect(screen.getByText('Loading form...')).toBeInTheDocument()
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    await act(async () => {
      local.resolve(null)
    })
    await flush()
    expect(screen.getByText('This form could not be found.')).toBeInTheDocument()
    loading.unmount()

    // List cache fallback with blank title, zero fields/responses, empty description.
    const blank = makeForm({
      title: '',
      description: '',
      workspaceId: null,
      fieldCount: 0,
      responseCount: 0,
      fields: [],
    })
    useCache({ list: blank, responses: [] })
    const blankView = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Form' })).toBeInTheDocument()
    expect(screen.getByText('Draft · 0 responses')).toBeInTheDocument()
    expect(screen.getByText('0 questions')).toBeInTheDocument()
    expect(mocks.overflowProps).toMatchObject({ title: 'Untitled', workspaceId: null })
    expect(screen.getByText('No responses yet')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Overview/ }))
    expect(screen.getByText('No description yet.')).toBeInTheDocument()
    expect(screen.queryByText('Anyone with the public link can fill out this form.')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('No questions yet.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Preview/ }))
    expect(screen.getByRole('heading', { name: 'Untitled form', level: 3 })).toBeInTheDocument()
    expect(screen.queryByTestId('markdown-content')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument()
    blankView.unmount()

    // Published/live state and public banner.
    const live = makeForm({ isPublished: true, title: 'Live Form', fieldCount: 1 })
    useCache({ detail: live, responses: [] })
    const liveView = renderSidebar()
    await flush()
    expect(screen.getByText('Live · 2 responses')).toBeInTheDocument()
    expect(screen.getByText('1 question')).toBeInTheDocument()
    expect(screen.getByTitle('Manage sharing')).toBeInTheDocument()
    expect(screen.getByTitle('Close form')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Overview/ }))
    expect(screen.getByText('Anyone with the public link can fill out this form.')).toBeInTheDocument()
    liveView.unmount()

    // Closed state with published true.
    const closed = makeForm({ isPublished: true, isClosed: true, title: 'Closed Form' })
    useCache({ detail: closed, responses: [] })
    const closedView = renderSidebar()
    await flush()
    expect(screen.getByText('Closed · 2 responses')).toBeInTheDocument()
    expect(screen.getByTitle('Reopen form')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Overview/ }))
    expect(screen.getByText('Closed')).toBeInTheDocument()
    closedView.unmount()
  })

  it('handles local pending-delete, local details/fields, and cache/remote load variants', async () => {
    mocks.getLocalForm.mockResolvedValueOnce({ ...makeLocal(), pendingDelete: true })
    const pendingDelete = renderSidebar()
    await flush()
    expect(screen.getByText('This form could not be found.')).toBeInTheDocument()
    pendingDelete.unmount()

    // Local row with detailFields returns them directly.
    const localDetail = makeLocal({
      title: 'Local Detail',
      detailFields: [
        { id: 'lf-1', label: 'Local Question', type: 'email', required: true, options: [] },
      ],
    })
    mocks.getLocalForm.mockResolvedValueOnce(localDetail)
    const localDetailView = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Local Detail' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('Local Question')).toBeInTheDocument()
    localDetailView.unmount()

    // Local row without detailFields falls back to string labels.
    mocks.getLocalForm.mockResolvedValueOnce(makeLocal({ fields: ['First', 'Second'] }))
    const localFallback = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('First')).toBeInTheDocument()
    expect(screen.getByText('Second')).toBeInTheDocument()
    localFallback.unmount()

    // Empty detailFields array also falls back to string labels.
    mocks.getLocalForm.mockResolvedValueOnce(
      makeLocal({ title: 'Empty Details', fields: ['Only'], detailFields: [] }),
    )
    const emptyDetails = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('Only')).toBeInTheDocument()
    emptyDetails.unmount()

    // Async detail cache applies and populates responses when none were cached synchronously.
    mocks.readCacheSync.mockReturnValue(null)
    const asyncDetail = makeForm({ title: 'Async Detail' })
    const responses = makeResponses()
    const recent = new Date().toISOString()
    mocks.readCacheEntry.mockImplementation(async (name: string) => {
      if (name === 'form:form-1') return entry(name, [asyncDetail], recent)
      if (name === 'form-responses:form-1') return entry(name, responses, recent)
      return null
    })
    mocks.getFormDetail.mockClear()
    const asyncView = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Async Detail' })).toBeInTheDocument()
    expect(screen.getByText('Response 2')).toBeInTheDocument()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()
    asyncView.unmount()

    // Async list fallback when detail cache is absent.
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockImplementation(async (name: string) => {
      if (name === 'forms') return entry(name, [makeForm({ title: 'Async List', fields: [] })])
      return null
    })
    mocks.getFormDetail.mockResolvedValueOnce(null)
    const asyncListView = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Async List' })).toBeInTheDocument()
    expect(screen.getByText('Draft · 2 responses')).toBeInTheDocument()
    asyncListView.unmount()

    // Local and cache failures fall back to remote detail + responses and write caches.
    mocks.getLocalForm.mockRejectedValueOnce(new Error('local fail'))
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('detail cache fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('list cache fail'))
    mocks.readCacheEntry.mockRejectedValueOnce(new Error('responses cache fail'))
    const remote = makeForm({ title: 'Remote Form' })
    mocks.getFormDetail.mockResolvedValueOnce(remote)
    mocks.listFormResponses.mockResolvedValueOnce(responses)
    mocks.writeCache.mockRejectedValue(new Error('write fail'))
    const remoteView = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Remote Form' })).toBeInTheDocument()
    expect(screen.getByText('Response 2')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('form-responses:form-1', responses)
    expect(mocks.writeCache).toHaveBeenCalledWith('form:form-1', [remote])
    remoteView.unmount()

    // Remote detail with response-list rejection still writes the form.
    mocks.writeCache.mockReset()
    mocks.writeCache.mockResolvedValue(undefined)
    mocks.getFormDetail.mockResolvedValueOnce(makeForm({ title: 'No Responses Remote' }))
    mocks.listFormResponses.mockRejectedValueOnce(new Error('responses fail'))
    mocks.getLocalForm.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const noRespView = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'No Responses Remote' })).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).toHaveBeenCalledWith('form:form-1', [expect.objectContaining({ title: 'No Responses Remote' })])
    noRespView.unmount()

    // Remote failures with no cached row clear the form and responses.
    mocks.getFormDetail.mockRejectedValueOnce(new Error('remote fail'))
    mocks.getLocalForm.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const failed = renderSidebar()
    await flush()
    expect(screen.getByText('This form could not be found.')).toBeInTheDocument()
    failed.unmount()

    // Synchronous getFormDetail throw is swallowed.
    mocks.getFormDetail.mockImplementationOnce(() => {
      throw new Error('sync throw')
    })
    mocks.getLocalForm.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const syncThrow = renderSidebar()
    await flush()
    expect(screen.getByText('This form could not be found.')).toBeInTheDocument()
    syncThrow.unmount()

    // Remote failure keeps an existing cached detail row.
    useCache({ detail: makeForm({ title: 'Cached Kept' }), responses: [] })
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockImplementation(async (name: string) => {
      if (name === 'form:form-1') {
        return entry(name, [makeForm({ title: 'Cached Kept' })], '2000-01-01T00:00:00.000Z')
      }
      if (name === 'form-responses:form-1') {
        return entry(name, [], undefined)
      }
      return null
    })
    mocks.getFormDetail.mockRejectedValueOnce(new Error('remote kept fail'))
    const kept = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Cached Kept' })).toBeInTheDocument()
    kept.unmount()
  })

  it('covers every freshness condition before choosing cache or remote', async () => {
    const recent = new Date().toISOString()
    const old = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

    const runCase = async (options: {
      detailEntry: ReturnType<typeof entry> | null
      responsesEntry: ReturnType<typeof entry> | null
      expectRemote: boolean
    }) => {
      mocks.getLocalForm.mockResolvedValueOnce(null)
      mocks.readCacheSync.mockReturnValue(null)
      mocks.readCacheEntry.mockImplementation(async (name: string) => {
        if (name === 'form:form-1') return options.detailEntry
        if (name === 'form-responses:form-1') return options.responsesEntry
        return null
      })
      mocks.getFormDetail.mockClear()
      mocks.getFormDetail.mockResolvedValueOnce(makeForm({ title: 'Remote After Freshness' }))
      mocks.listFormResponses.mockResolvedValueOnce([])
      const view = renderSidebar()
      await flush()
      if (options.expectRemote) {
        expect(mocks.getFormDetail).toHaveBeenCalled()
        expect(screen.getByRole('heading', { name: 'Remote After Freshness' })).toBeInTheDocument()
      } else {
        expect(mocks.getFormDetail).not.toHaveBeenCalled()
        expect(screen.getByRole('heading', { name: 'Fresh Cached' })).toBeInTheDocument()
      }
      view.unmount()
    }

    const cachedRow = makeForm({ title: 'Fresh Cached' })
    const responses = makeResponses()

    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], recent),
      responsesEntry: entry('form-responses:form-1', responses, recent),
      expectRemote: false,
    })
    await runCase({
      detailEntry: entry('form:form-1', [], recent),
      responsesEntry: entry('form-responses:form-1', responses, recent),
      expectRemote: true,
    })
    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], ''),
      responsesEntry: entry('form-responses:form-1', responses, recent),
      expectRemote: true,
    })
    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], 'not-a-date'),
      responsesEntry: entry('form-responses:form-1', responses, recent),
      expectRemote: true,
    })
    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], old),
      responsesEntry: entry('form-responses:form-1', responses, recent),
      expectRemote: true,
    })
    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], recent),
      responsesEntry: entry('form-responses:form-1', responses, ''),
      expectRemote: true,
    })
    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], recent),
      responsesEntry: entry('form-responses:form-1', responses, 'not-a-date'),
      expectRemote: true,
    })
    await runCase({
      detailEntry: entry('form:form-1', [cachedRow], recent),
      responsesEntry: entry('form-responses:form-1', responses, old),
      expectRemote: true,
    })
  })

  it('cancels in-flight loads after local, cache, and remote awaits', async () => {
    const localPending = deferred<LocalForm | null>()
    mocks.getLocalForm.mockReturnValueOnce(localPending.promise)
    const localView = renderSidebar()
    await flush(2)
    localView.unmount()
    await act(async () => {
      localPending.resolve(null)
    })
    await flush()

    const cachePending = deferred<ReturnType<typeof entry> | null>()
    mocks.getLocalForm.mockResolvedValueOnce(null)
    mocks.readCacheEntry
      .mockImplementationOnce(() => cachePending.promise)
      .mockImplementationOnce(() => cachePending.promise)
      .mockImplementationOnce(() => cachePending.promise)
    const cacheView = renderSidebar()
    await flush()
    cacheView.unmount()
    await act(async () => {
      cachePending.resolve(null)
    })
    await flush()

    const remotePending = deferred<FormView | null>()
    mocks.getLocalForm.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValue(null)
    mocks.getFormDetail.mockReturnValueOnce(remotePending.promise)
    const remoteView = renderSidebar()
    await flush()
    remoteView.unmount()
    await act(async () => {
      remotePending.resolve(makeForm({ title: 'Late Remote' }))
    })
    await flush()
  })

  it('refreshes on matching remote events and skips unrelated events', async () => {
    useCache({ detail: makeForm(), responses: makeResponses() })
    mocks.getFormDetail.mockResolvedValueOnce(makeForm({ title: 'Refreshed Form' }))
    mocks.listFormResponses.mockResolvedValueOnce(makeResponses())
    const { unmount } = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Original Form' })).toBeInTheDocument()

    const dispatch = (detail: unknown) => {
      act(() => {
        window.dispatchEvent(new CustomEvent('kylrix-remote-change', { detail }))
      })
    }
    dispatch(null)
    dispatch({ kind: 'goal', id: 'form-1' })
    dispatch({ kind: 'form', id: 'other' })
    await flush()
    expect(mocks.getFormDetail).not.toHaveBeenCalled()

    dispatch({ kind: 'form', id: 'form-1' })
    await flush()
    expect(mocks.getFormDetail).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Refreshed Form' })).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalled()
    unmount()
  })

  it('applies live local and remote form updates while skipping stale or empty rows', async () => {
    // Null current form: live row appears after load completes.
    mocks.getLocalForm.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    mocks.getFormDetail.mockResolvedValueOnce(null)
    const empty = renderSidebar()
    await flush()
    expect(screen.getByText('This form could not be found.')).toBeInTheDocument()
    mocks.liveForm = {
      ...makeLocal({ title: 'Live From Null', updatedAt: '2026-03-01T00:00:00.000Z' }),
      fields: ['Live Question'],
    } as unknown as FormDetail & Partial<LocalForm>
    empty.rerenderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Live From Null' })).toBeInTheDocument()
    empty.unmount()

    // Stale live row is ignored.
    useCache({ detail: makeForm({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }), responses: [] })
    mocks.liveForm = {
      ...makeLocal({ title: 'Older Live', updatedAt: '2026-01-01T00:00:00.000Z' }),
    } as unknown as FormDetail & Partial<LocalForm>
    const stale = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Current' })).toBeInTheDocument()
    stale.unmount()

    // Local live row with detailFields present.
    useCache({ detail: makeForm({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }), responses: [] })
    mocks.liveForm = {
      ...makeLocal({
        title: 'Live Detail',
        updatedAt: '2026-03-01T00:00:00.000Z',
        detailFields: [
          { id: 'lf-1', label: 'Live Detail Question', type: 'text', required: false, options: [] },
        ],
      }),
    } as unknown as FormDetail & Partial<LocalForm>
    const liveDetail = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Live Detail' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('Live Detail Question')).toBeInTheDocument()
    liveDetail.unmount()

    // Local live row with string fields only (no detailFields property).
    useCache({ detail: makeForm({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }), responses: [] })
    const stringLocal = makeLocal({
      title: 'Live Strings',
      updatedAt: '2026-03-01T00:00:00.000Z',
      fields: ['String Question'],
    })
    const { detailFields: _unused, ...withoutDetail } = stringLocal
    mocks.liveForm = withoutDetail as unknown as FormDetail & Partial<LocalForm>
    const liveStrings = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Live Strings' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Fields/ }))
    expect(screen.getByText('String Question')).toBeInTheDocument()
    liveStrings.unmount()

    // Remote live row with object fields updates the form.
    useCache({ detail: makeForm({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }), responses: [] })
    mocks.liveForm = makeForm({
      title: 'Live Remote',
      updatedAt: '2026-03-01T00:00:00.000Z',
      fields: [{ id: 'r1', label: 'Remote Question', type: 'text', required: false, options: [] }],
    }) as any
    const liveRemote = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Live Remote' })).toBeInTheDocument()
    liveRemote.unmount()

    // Non-array fields remote row does not update.
    useCache({ detail: makeForm({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }), responses: [] })
    const noFields = makeForm({ title: 'Ignored', updatedAt: '2026-03-01T00:00:00.000Z' })
    delete (noFields as unknown as { fields?: unknown }).fields
    mocks.liveForm = noFields as unknown as FormDetail & Partial<LocalForm>
    const ignored = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Current' })).toBeInTheDocument()
    ignored.unmount()

    // Empty object field array does not update.
    useCache({ detail: makeForm({ title: 'Current', updatedAt: '2026-02-01T00:00:00.000Z' }), responses: [] })
    mocks.liveForm = makeForm({
      title: 'Ignored Empty',
      updatedAt: '2026-03-01T00:00:00.000Z',
      fields: [],
    }) as any
    const ignoredEmpty = renderSidebar()
    await flush()
    expect(screen.getByRole('heading', { name: 'Current' })).toBeInTheDocument()
    ignoredEmpty.unmount()
  })

  it('edits fields, validates blanks, adds/removes questions, and saves edits', async () => {
    const editForm = makeForm({
      title: 'Editable Form',
      description: 'Editable description',
      fieldCount: 2,
      fields: [
        { id: '', label: 'Initial', type: '', required: false, options: [] },
        { id: 'f2', label: 'Pick', type: 'select', required: true, options: ['A', 'B'] },
      ],
    })
    useCache({ detail: editForm, responses: [] })
    const pendingSave = deferred<void>()
    mocks.saveLocalForm.mockReturnValueOnce(pendingSave.promise)
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Edit form'))
    expect(screen.getByDisplayValue('Editable Form')).toBeInTheDocument()
    expect(screen.getByLabelText('Form Description')).toHaveValue('Editable description')
    expect(screen.getByDisplayValue('Initial')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Pick')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/First option/)).toHaveValue('A\nB')

    // Blank title disables saving.
    fireEvent.change(screen.getByPlaceholderText('Form title'), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Save form' })).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('Form title'), { target: { value: ' Updated Form ' } })
    expect(screen.getByRole('button', { name: 'Save form' })).toBeEnabled()

    // Toggle the second field to exercise multi-row draft updates.
    fireEvent.click(screen.getAllByRole('checkbox')[1])

    // Remove the first question; two remove buttons were rendered.
    const firstRowRemove = removeButtons()[0]
    fireEvent.click(firstRowRemove)
    expect(screen.queryByDisplayValue('Initial')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Pick')).toBeInTheDocument()

    // Remove the remaining question and verify the empty save state disables saving.
    fireEvent.click(removeButtons()[0])
    expect(screen.getByRole('button', { name: 'Save form' })).toBeDisabled()

    // Add a blank question; label blank means save validation returns early.
    fireEvent.click(screen.getByRole('button', { name: /Add question/ }))
    expect(screen.getByPlaceholderText('Question')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Save form' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Save form' }))
    await flush()
    expect(mocks.buildPendingFormUpdate).not.toHaveBeenCalled()

    // Fill the new question, change type/options/required, title/description, then save.
    fireEvent.change(screen.getByPlaceholderText('Question'), { target: { value: ' Added ' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'select' } })
    fireEvent.change(screen.getByPlaceholderText(/First option/), {
      target: { value: 'One\n\n Two \n' },
    })
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.change(screen.getByLabelText('Form Description'), {
      target: { value: 'Updated description' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save form' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await act(async () => {
      pendingSave.resolve(undefined)
    })
    await flush()

    expect(mocks.buildPendingFormUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'form-1', title: 'Editable Form' }),
      {
        title: 'Updated Form',
        description: 'Updated description',
        detailFields: [
          {
            id: expect.any(String),
            label: 'Added',
            type: 'select',
            required: true,
            options: ['One', 'Two'],
          },
        ],
      },
    )
    expect(mocks.saveLocalForm).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'draft',
        localOnly: true,
      }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'form-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Updated Form' })).toBeInTheDocument()
    expect(screen.getByText('Saved')).toBeInTheDocument()
    unmount()

    // Cancel exits editing without saving.
    useCache({ detail: editForm, responses: [] })
    mocks.buildPendingFormUpdate.mockClear()
    const cancelView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Edit form'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByPlaceholderText('Form title')).not.toBeInTheDocument()
    expect(screen.getByText('No responses yet')).toBeInTheDocument()
    expect(mocks.buildPendingFormUpdate).not.toHaveBeenCalled()
    cancelView.unmount()
  })

  it('updates share/publish and closed state with all callbacks', async () => {
    useCache({ detail: makeForm(), responses: [] })
    const { unmount } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByTitle('Share form'))
    const privateShare = mocks.openShare.mock.calls[0][0]
    expect(privateShare).toMatchObject({
      resourceType: 'form',
      resourceId: 'form-1',
      title: 'Original Form',
      isPublic: false,
      accentColor: '#6366F1',
      description: 'Publish this form at a public link. Unpublish anytime from this panel.',
    })
    expect(await privateShare.getShareUrl()).toBe(`${window.location.origin}/form/form-1`)
    expect(mocks.buildPendingFormUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'form-1' }),
      { isPublished: true },
    )
    expect(await privateShare.disableShare()).toBeUndefined()
    expect(await privateShare.enableShare()).toBe(`${window.location.origin}/form/form-1`)

    // Close/reopen toggles update status and busy state.
    const pendingClose = deferred<void>()
    mocks.saveLocalForm.mockReturnValueOnce(pendingClose.promise)
    fireEvent.click(screen.getByTitle('Close form'))
    expect(mocks.overflowProps?.disabled).toBe(true)
    await act(async () => {
      pendingClose.resolve(undefined)
    })
    await flush()
    expect(mocks.buildPendingFormUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      { isClosed: true },
    )
    expect(screen.getByTitle('Reopen form')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Reopen form'))
    await flush()
    expect(mocks.buildPendingFormUpdate).toHaveBeenLastCalledWith(
      expect.anything(),
      { isClosed: false },
    )
    expect(screen.getByTitle('Close form')).toBeInTheDocument()
    unmount()

    // Public form callbacks use direct share URL.
    useCache({ detail: makeForm({ isPublished: true, title: 'Public Form' }), responses: [] })
    const publicView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Manage sharing'))
    const publicShare = mocks.openShare.mock.calls[1][0]
    expect(await publicShare.getShareUrl()).toBe(`${window.location.origin}/form/form-1`)
    expect(await publicShare.disableShare()).toBeUndefined()
    expect(await publicShare.enableShare()).toBe(`${window.location.origin}/form/form-1`)
    publicView.unmount()

    // Blank title share panel uses Untitled fallback.
    useCache({ detail: makeForm({ title: '', fields: [] }), responses: [] })
    const blankView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTitle('Share form'))
    expect(mocks.openShare.mock.calls[2][0]).toMatchObject({ title: 'Untitled' })
    blankView.unmount()
  })

  it('deletes local-only creates, local updates, and regular forms', async () => {
    // Local-only create: deleteLocalForm is called and failures are swallowed.
    useCache({ detail: makeForm({ localOnly: true, pendingAction: 'create' }), responses: [] })
    const pendingDelete = deferred<void>()
    mocks.deleteLocalForm.mockReturnValueOnce(pendingDelete.promise)
    const localCreate = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    expect(mocks.overflowProps?.disabled).toBe(true)
    await act(async () => {
      pendingDelete.reject(new Error('delete fail'))
    })
    await flush()
    expect(mocks.deleteLocalForm).toHaveBeenCalledWith('form-1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('form', 'form-1')
    expect(localCreate.api.close).toHaveBeenCalled()
    localCreate.unmount()

    // Local-only update follows the regular delete path.
    useCache({ detail: makeForm({ localOnly: true, pendingAction: 'update' }), responses: [] })
    const localUpdate = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.saveLocalForm).toHaveBeenCalledWith(
      expect.objectContaining({ pendingDelete: true }),
    )
    localUpdate.unmount()

    // Regular form delete.
    useCache({ detail: makeForm(), responses: [] })
    const pendingRegular = deferred<void>()
    mocks.saveLocalForm.mockReturnValueOnce(pendingRegular.promise)
    const regular = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('overflow-button'))
    expect(mocks.overflowProps?.disabled).toBe(true)
    await act(async () => {
      pendingRegular.resolve(undefined)
    })
    await flush()
    expect(mocks.buildPendingFormDelete).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'form-1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(regular.api.close).toHaveBeenCalled()
    regular.unmount()
  })
})
