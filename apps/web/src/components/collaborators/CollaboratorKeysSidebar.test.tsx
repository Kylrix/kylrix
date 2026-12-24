// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TokenView } from '../../server/pats'
import type { CollaboratorObjectOption } from '../../server/access'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

const mocks = vi.hoisted(() => ({
  listCollaboratorTokensForObject: vi.fn(),
  listCollaboratorObjects: vi.fn(),
  createCollaboratorToken: vi.fn(),
  updateCollaboratorToken: vi.fn(),
  revokeCollaboratorToken: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('../../server/access', () => ({
  listCollaboratorTokensForObject: mocks.listCollaboratorTokensForObject,
  listCollaboratorObjects: mocks.listCollaboratorObjects,
  createCollaboratorToken: mocks.createCollaboratorToken,
  updateCollaboratorToken: mocks.updateCollaboratorToken,
  revokeCollaboratorToken: mocks.revokeCollaboratorToken,
}))

import { CollaboratorKeysSidebar } from './CollaboratorKeysSidebar'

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

function makeToken(overrides: Partial<TokenView> = {}): TokenView {
  return {
    id: 'token-1',
    name: 'Token One',
    prefix: 'kyl_test',
    category: 'user_pat',
    agentId: null,
    workspaceId: null,
    scopes: [],
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    firstPartyClient: null,
    grant: {
      id: 'grant-1',
      tokenId: 'token-1',
      resourceType: 'idea',
      resourceId: 'idea-1',
      resources: [{ resourceType: 'idea', resourceId: 'idea-1' }],
      permission: 'viewer',
      createdAt: '2026-01-01T00:00:00.000Z',
      expiresAt: null,
      revokedAt: null,
    },
    ...overrides,
  }
}

function makeGrant(overrides: Partial<NonNullable<TokenView['grant']>> = {}) {
  return {
    id: 'grant-1',
    tokenId: 'token-1',
    resourceType: 'idea',
    resourceId: 'idea-1',
    resources: [{ resourceType: 'idea', resourceId: 'idea-1' }],
    permission: 'viewer' as const,
    createdAt: '2026-01-01T00:00:00.000Z',
    expiresAt: null,
    revokedAt: null,
    ...overrides,
  }
}

function makeOption(overrides: Partial<CollaboratorObjectOption> = {}): CollaboratorObjectOption {
  return {
    resourceType: 'goal',
    resourceId: 'goal-1',
    title: 'Goal Alpha',
    subtitle: 'Deploy pipeline',
    ...overrides,
  }
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'scoped-keys',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn(() => vi.fn()),
  }
}

function renderSidebar(
  props: Partial<{
    resourceType: string
    resourceId: string
    title?: string
    api: SidebarLayerApi
  }> = {},
) {
  const api = props.api ?? makeApi()
  const view = render(
    <CollaboratorKeysSidebar
      api={api}
      resourceType={props.resourceType ?? 'idea'}
      resourceId={props.resourceId ?? 'idea-1'}
      title={props.title}
    />,
  )
  return { api, ...view }
}

function cardOf(text: string) {
  const node = screen.getByText(text).closest('div.rounded-2xl')
  if (!node) throw new Error(`No card for ${text}`)
  return node as HTMLElement
}

function createCard() {
  return cardOf('Create a scoped key')
}

const OBJECT_OPTIONS: CollaboratorObjectOption[] = [
  makeOption({ resourceType: 'idea', resourceId: 'idea-1', title: 'Idea One', subtitle: 'Workspace' }),
  makeOption({ resourceType: 'goal', resourceId: 'goal-1', title: 'Goal Alpha', subtitle: 'Deploy pipeline' }),
  makeOption({ resourceType: 'event', resourceId: 'event-1', title: 'Event Beta', subtitle: '' }),
  makeOption({ resourceType: 'vault_item', resourceId: 'vault-1', title: 'Vault Item', subtitle: 'Secrets' }),
  makeOption({ resourceType: 'note', resourceId: 'note-1', title: 'Other Note', subtitle: 'Extra' }),
]

beforeEach(() => {
  vi.resetAllMocks()
  mocks.listCollaboratorTokensForObject.mockResolvedValue([])
  mocks.listCollaboratorObjects.mockResolvedValue(OBJECT_OPTIONS)
  mocks.createCollaboratorToken.mockResolvedValue({
    token: 'kyl_new_secret',
    view: makeToken({ id: 'new-token', name: 'New key' }),
  })
  mocks.updateCollaboratorToken.mockResolvedValue(makeToken())
  mocks.revokeCollaboratorToken.mockResolvedValue(undefined)
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('CollaboratorKeysSidebar', () => {
  it('shows loading and empty states, refreshes, reports load errors, and closes', async () => {
    const initial = deferred<TokenView[]>()
    const objects = deferred<CollaboratorObjectOption[]>()
    mocks.listCollaboratorTokensForObject.mockReturnValueOnce(initial.promise)
    mocks.listCollaboratorObjects.mockReturnValueOnce(objects.promise)
    const { api } = renderSidebar({ title: 'My Idea' })

    expect(screen.getByText('Loading keys…')).toBeInTheDocument()
    expect(screen.getByText('0 keys for this item')).toBeInTheDocument()
    expect(screen.getByLabelText('Refresh keys')).toBeDisabled()

    await act(async () => {
      initial.resolve([])
    })
    await flush()
    expect(screen.getByText(/No scoped keys for this item yet/)).toBeInTheDocument()
    expect(screen.getByLabelText('Refresh keys')).not.toBeDisabled()
    expect(screen.getByText('My Idea')).toBeInTheDocument()

    // Refresh success shows singular count and enter working state.
    const refresh = deferred<TokenView[]>()
    mocks.listCollaboratorTokensForObject.mockReturnValueOnce(refresh.promise)
    fireEvent.click(screen.getByLabelText('Refresh keys'))
    expect(screen.getByLabelText('Refresh keys')).toBeDisabled()
    await act(async () => {
      refresh.resolve([makeToken({ id: 'one', name: 'One' })])
    })
    await flush()
    expect(screen.getByText('1 key for this item')).toBeInTheDocument()
    expect(screen.getByText('One')).toBeInTheDocument()

    // Load errors with message and fallback.
    mocks.listCollaboratorTokensForObject.mockRejectedValueOnce(new Error('Load exploded'))
    fireEvent.click(screen.getByLabelText('Refresh keys'))
    await flush()
    expect(screen.getByText('Load exploded')).toBeInTheDocument()

    mocks.listCollaboratorTokensForObject.mockRejectedValueOnce(null)
    fireEvent.click(screen.getByLabelText('Refresh keys'))
    await flush()
    expect(screen.getByText('Failed to load scoped keys')).toBeInTheDocument()

    await act(async () => {
      objects.resolve([])
    })
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalled()
  })

  it('handles catalog failures and unmounts before the catalog resolves', async () => {
    mocks.listCollaboratorObjects.mockRejectedValueOnce(new Error('catalog down'))
    const failed = renderSidebar()
    await flush()
    expect(screen.getByText(/No scoped keys for this item yet/)).toBeInTheDocument()
    failed.unmount()

    const pending = deferred<CollaboratorObjectOption[]>()
    mocks.listCollaboratorObjects.mockReturnValueOnce(pending.promise)
    const unmounted = renderSidebar()
    unmounted.unmount()
    await act(async () => {
      pending.resolve(OBJECT_OPTIONS)
    })
    await flush()
    expect(mocks.listCollaboratorObjects).toHaveBeenCalledTimes(2)
  })

  it('renders token statuses, permissions, prefixes, dates, and scoped target summaries', async () => {
    const past = '2020-01-01T00:00:00.000Z'
    const future = '2099-01-01T00:00:00.000Z'
    const tokens: TokenView[] = [
      makeToken({
        id: 't-empty',
        name: '',
        prefix: '',
        lastUsedAt: null,
        expiresAt: null,
        grant: makeGrant({ permission: 'viewer' }),
      }),
      makeToken({
        id: 't-grant-revoked',
        name: 'Grant Revoked',
        prefix: 'kyl_rev',
        lastUsedAt: 'not-a-date',
        grant: makeGrant({
          resources: [],
          resourceType: 'goal',
          resourceId: 'goal-1',
          permission: 'write' as any,
          revokedAt: '2026-01-01T00:00:00.000Z',
        }),
      }),
      makeToken({
        id: 't-status-revoked',
        name: 'Status Revoked',
        status: 'revoked',
        lastUsedAt: '2026-01-02T03:04:05.000Z',
        expiresAt: future,
        grant: null,
      }),
      makeToken({
        id: 't-token-expired',
        name: 'Token Expired',
        expiresAt: past,
        lastUsedAt: past,
        grant: makeGrant({
          resources: [
            { resourceType: 'idea', resourceId: 'idea-1' },
            { resourceType: 'goal', resourceId: 'goal-1' },
          ],
          permission: 'admin',
        }),
      }),
      makeToken({
        id: 't-grant-expired',
        name: 'Grant Expired',
        expiresAt: null,
        lastUsedAt: 'bad',
        grant: makeGrant({
          resources: [
            { resourceType: 'event', resourceId: 'event-1' },
            { resourceType: 'goal', resourceId: 'goal-1' },
          ],
          permission: 'manage' as any,
          expiresAt: past,
        }),
      }),
      makeToken({
        id: 't-active-owner',
        name: 'Active Owner',
        expiresAt: future,
        lastUsedAt: future,
        grant: makeGrant({
          permission: 'owner' as any,
          expiresAt: future,
        }),
      }),
      makeToken({
        id: 't-editor',
        name: 'Editor Grant',
        grant: makeGrant({
          resources: [{ resourceType: 'goal', resourceId: 'goal-1' }],
          resourceType: 'goal',
          resourceId: 'goal-1',
          permission: 'editor',
        }),
      }),
      makeToken({
        id: 't-null-grant',
        name: 'Null Grant',
        grant: null,
      }),
    ]
    mocks.listCollaboratorTokensForObject.mockResolvedValue(tokens)
    const { unmount } = renderSidebar()
    await flush()

    expect(screen.getByText('8 keys for this item')).toBeInTheDocument()
    expect(screen.getByText('Untitled key')).toBeInTheDocument()
    expect(screen.getByText('t-empty')).toBeInTheDocument()
    expect(screen.getByText('kyl_rev…')).toBeInTheDocument()
    expect(screen.getByText('Grant Revoked')).toBeInTheDocument()
    expect(screen.getByText('Status Revoked')).toBeInTheDocument()
    expect(screen.getByText('Token Expired')).toBeInTheDocument()
    expect(screen.getByText('Grant Expired')).toBeInTheDocument()
    expect(screen.getByText('Active Owner')).toBeInTheDocument()
    expect(screen.getByText('Editor Grant')).toBeInTheDocument()
    expect(screen.getByText('Null Grant')).toBeInTheDocument()

    expect(screen.getAllByText('Revoked')).toHaveLength(2)
    expect(screen.getAllByText('Expired')).toHaveLength(2)
    expect(screen.getAllByText('Active').length).toBeGreaterThanOrEqual(4)
    expect(screen.getAllByText('Scoped to this object').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Scoped to 1 object').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Scoped to 2 objects').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Scoped to 0 objects').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Never used').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Never').length).toBeGreaterThanOrEqual(2)

    const revokedCard = cardOf('Status Revoked')
    expect(within(revokedCard).getByRole('button', { name: 'Revoke key' })).toBeDisabled()
    const activeCard = cardOf('Active Owner')
    expect(within(activeCard).getByRole('button', { name: 'Revoke key' })).not.toBeDisabled()
    unmount()
  })

  it('filters and adds/removes object targets, then mints keys with reset state and copy controls', async () => {
    const tokens: TokenView[] = []
    mocks.listCollaboratorTokensForObject.mockResolvedValue(tokens)
    const { unmount } = renderSidebar({ title: 'My Idea' })
    await flush()

    const form = createCard()
    const query = within(form).getByPlaceholderText('Search notes, goals, events, vault items…')
    expect(within(form).getByText('Idea One')).toBeInTheDocument()
    expect(within(form).getByText('idea · idea-1')).toBeInTheDocument()
    expect(within(form).getByLabelText('Remove object from this key')).toBeDisabled()

    // Query branches: empty, title, subtitle, type, and no matches.
    expect(within(form).getByText('Goal Alpha')).toBeInTheDocument()
    expect(within(form).getByText(/Deploy pipeline/)).toBeInTheDocument()
    expect(within(form).getByText(/^vault item · Secrets/)).toBeInTheDocument()

    fireEvent.change(query, { target: { value: 'deploy' } })
    expect(within(form).getByText('Goal Alpha')).toBeInTheDocument()
    expect(within(form).queryByText('Event Beta')).not.toBeInTheDocument()

    fireEvent.change(query, { target: { value: 'event beta' } })
    expect(within(form).getByText('Event Beta')).toBeInTheDocument()

    fireEvent.change(query, { target: { value: 'vault_item' } })
    expect(within(form).getByText('Vault Item')).toBeInTheDocument()

    fireEvent.change(query, { target: { value: 'zzzz' } })
    expect(within(form).queryByText('Event Beta')).not.toBeInTheDocument()

    // Add a target from filtered options, then remove it.
    fireEvent.change(query, { target: { value: 'vault' } })
    fireEvent.click(within(form).getByRole('button', { name: /Vault Item/ }))
    expect(within(form).getByText('Vault Item')).toBeInTheDocument()
    expect(within(form).getByText(/vault item.*vault-1/)).toBeInTheDocument()
    expect(query).toHaveValue('')
    fireEvent.click(within(form).getAllByLabelText('Remove object from this key')[1])
    expect(within(form).queryByText(/vault item.*vault-1/)).not.toBeInTheDocument()

    // Fill the form, use non-default permission/expiry, and wait while minting.
    fireEvent.change(within(form).getByPlaceholderText('e.g. Deploy pipeline'), {
      target: { value: '  Pipeline key  ' },
    })
    fireEvent.click(within(form).getByRole('button', { name: /Admin/ }))
    fireEvent.click(within(form).getByRole('button', { name: '30 days' }))

    const created = deferred<{ token: string; view: TokenView }>()
    mocks.createCollaboratorToken.mockReturnValueOnce(created.promise)
    fireEvent.click(within(form).getByRole('button', { name: 'Create scoped key' }))
    expect(within(form).getByText('Creating…')).toBeInTheDocument()
    await act(async () => {
      created.resolve({ token: 'kyl_secret_one', view: makeToken({ id: 'created-1' }) })
    })
    await flush()
    expect(mocks.createCollaboratorToken).toHaveBeenCalledWith({
      data: {
        name: 'Pipeline key',
        resourceType: 'idea',
        resourceId: 'idea-1',
        resources: [{ resourceType: 'idea', resourceId: 'idea-1' }],
        permission: 'admin',
        expiresInDays: 30,
      },
    })
    expect(screen.getByText('New scoped key created')).toBeInTheDocument()
    expect(screen.getByText('kyl_secret_one')).toBeInTheDocument()
    expect(screen.getByText(/selected object and can be used/)).toBeInTheDocument()
    expect(within(form).getByPlaceholderText('e.g. Deploy pipeline')).toHaveValue('')

    // Copy success sets copied, then resets after timeout.
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('kyl_secret_one')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()

    // Copy failure shows an error.
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await flush()
    expect(screen.getByText('Could not copy automatically. Select and copy the key manually.')).toBeInTheDocument()
    vi.useRealTimers()

    // Dismissing the minted card hides it.
    fireEvent.click(screen.getByRole('button', { name: 'I saved it' }))
    expect(screen.queryByText('New scoped key created')).not.toBeInTheDocument()

    // Mint with multiple targets shows plural wording and create error paths.
    fireEvent.change(query, { target: { value: 'goal' } })
    fireEvent.click(within(form).getByRole('button', { name: /Goal Alpha/ }))
    const secondCreated = deferred<{ token: string; view: TokenView }>()
    mocks.createCollaboratorToken.mockReturnValueOnce(secondCreated.promise)
    fireEvent.click(within(form).getByRole('button', { name: 'Create scoped key' }))
    await act(async () => {
      secondCreated.resolve({ token: 'kyl_secret_two', view: makeToken({ id: 'created-2' }) })
    })
    await flush()
    expect(mocks.createCollaboratorToken).toHaveBeenLastCalledWith({
      data: {
        name: '',
        resourceType: 'idea',
        resourceId: 'idea-1',
        resources: [
          { resourceType: 'idea', resourceId: 'idea-1' },
          { resourceType: 'goal', resourceId: 'goal-1' },
        ],
        permission: 'viewer',
        expiresInDays: 0,
      },
    })
    expect(screen.getByText(/selected objects and can be used/)).toBeInTheDocument()

    mocks.createCollaboratorToken.mockRejectedValueOnce(new Error('Mint failed'))
    fireEvent.click(within(form).getByRole('button', { name: 'Create scoped key' }))
    await flush()
    expect(screen.getByText('Mint failed')).toBeInTheDocument()
    mocks.createCollaboratorToken.mockRejectedValueOnce(undefined)
    fireEvent.click(within(form).getByRole('button', { name: 'Create scoped key' }))
    await flush()
    expect(screen.getByText('Failed to create scoped key')).toBeInTheDocument()
    unmount()
  })

  it('changes permissions and confirms, cancels, and revokes tokens with error paths', async () => {
    const tokens = [
      makeToken({ id: 't-a', name: 'Token A', grant: makeGrant({ permission: 'viewer' }) }),
      makeToken({
        id: 't-b',
        name: 'Token B',
        grant: makeGrant({
          resources: [{ resourceType: 'idea', resourceId: 'idea-1' }],
          permission: 'admin',
        }),
      }),
    ]
    mocks.listCollaboratorTokensForObject.mockResolvedValueOnce(tokens)
    const { unmount } = renderSidebar()
    await flush()

    const cardA = cardOf('Token A')
    const updated = makeToken({
      id: 't-a',
      name: 'Token A',
      grant: makeGrant({ permission: 'editor' }),
    })
    mocks.updateCollaboratorToken.mockResolvedValueOnce(updated)
    fireEvent.click(within(cardA).getByRole('button', { name: /Write/ }))
    await flush()
    expect(mocks.updateCollaboratorToken).toHaveBeenCalledWith({
      data: { id: 't-a', permission: 'editor' },
    })

    mocks.updateCollaboratorToken.mockRejectedValueOnce(new Error('Update failed'))
    fireEvent.click(within(cardA).getByRole('button', { name: /Admin/ }))
    await flush()
    expect(screen.getByText('Update failed')).toBeInTheDocument()
    mocks.updateCollaboratorToken.mockRejectedValueOnce({})
    fireEvent.click(within(cardA).getByRole('button', { name: /Admin/ }))
    await flush()
    expect(screen.getByText('Failed to update key permissions')).toBeInTheDocument()

    // Cancel confirmation, then confirm revocation with pending label and refresh.
    fireEvent.click(within(cardA).getByRole('button', { name: 'Revoke key' }))
    expect(within(cardA).getByText('Revoke this key?')).toBeInTheDocument()
    fireEvent.click(within(cardA).getByRole('button', { name: 'Cancel' }))
    expect(within(cardA).queryByText('Revoke this key?')).not.toBeInTheDocument()

    const revokePending = deferred<void>()
    mocks.revokeCollaboratorToken.mockReturnValueOnce(revokePending.promise)
    mocks.listCollaboratorTokensForObject.mockResolvedValueOnce([tokens[1]])
    fireEvent.click(within(cardA).getByRole('button', { name: 'Revoke key' }))
    fireEvent.click(within(cardA).getByRole('button', { name: 'Revoke' }))
    expect(within(cardA).getByRole('button', { name: 'Revoking…' })).toBeInTheDocument()
    await act(async () => {
      revokePending.resolve(undefined)
    })
    await flush()
    expect(mocks.revokeCollaboratorToken).toHaveBeenCalledWith({ data: { id: 't-a' } })
    expect(screen.queryByText('Token A')).not.toBeInTheDocument()
    expect(screen.getByText('Token B')).toBeInTheDocument()

    // Revoke errors with message and fallback.
    const cardB = cardOf('Token B')
    fireEvent.click(within(cardB).getByRole('button', { name: 'Revoke key' }))
    mocks.revokeCollaboratorToken.mockRejectedValueOnce(new Error('Revoke failed'))
    fireEvent.click(within(cardB).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Revoke failed')).toBeInTheDocument()
    mocks.revokeCollaboratorToken.mockRejectedValueOnce(null)
    fireEvent.click(within(cardB).getByRole('button', { name: 'Revoke' }))
    await flush()
    expect(screen.getByText('Failed to revoke scoped key')).toBeInTheDocument()
    unmount()
  })

  it('uses option titles and falls back to the title prop or resource id for target labels', async () => {
    mocks.listCollaboratorObjects.mockResolvedValue([
      makeOption({ resourceType: 'idea', resourceId: 'idea-1', title: 'Catalog Idea', subtitle: '' }),
    ])
    const withTitle = renderSidebar({ title: 'Title Prop' })
    await flush()
    expect(screen.getByText('Catalog Idea')).toBeInTheDocument()
    withTitle.unmount()

    mocks.listCollaboratorObjects.mockResolvedValue([])
    const withFallbackTitle = renderSidebar({ title: 'Title Prop' })
    await flush()
    expect(within(createCard()).getByText('Title Prop')).toBeInTheDocument()
    withFallbackTitle.unmount()

    const withoutTitle = renderSidebar()
    await flush()
    expect(within(createCard()).getByText('idea-1')).toBeInTheDocument()
    withoutTitle.unmount()
  })
})
