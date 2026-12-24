// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AdminAiResult,
  AdminBillingOverview,
  AdminBillingTransaction,
  AdminDocumentResult,
  AdminExportResult,
  AdminUserRow,
  AdminWebhookRow,
} from '../../server/admin'

const mocks = vi.hoisted(() => ({
  listAdminUsers: vi.fn(),
  getAdminBillingOverview: vi.fn(),
  generateAdminExport: vi.fn(),
  generateAdminDocument: vi.fn(),
  runAdminAiAnalysis: vi.fn(),
  downloadTextFile: vi.fn(),
}))

vi.mock('../../server/admin', () => ({
  listAdminUsers: mocks.listAdminUsers,
  getAdminBillingOverview: mocks.getAdminBillingOverview,
  generateAdminExport: mocks.generateAdminExport,
  generateAdminDocument: mocks.generateAdminDocument,
  runAdminAiAnalysis: mocks.runAdminAiAnalysis,
}))

vi.mock('./AdminUi', async () => {
  const actual = await vi.importActual<typeof import('./AdminUi')>('./AdminUi')
  return { ...actual, downloadTextFile: mocks.downloadTextFile }
})

import {
  AdminAiPanel,
  AdminBillingPanel,
  AdminCompliancePanel,
  AdminExportsPanel,
  AdminUsersPanel,
} from './AdminBillingPanels'

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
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

const userRow = (overrides: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: 'user-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  username: 'ada',
  status: 'active',
  role: 'admin',
  joinDate: 'Jan 2, 2026',
  emailVerification: true,
  labels: [],
  ...overrides,
})

const transaction = (overrides: Partial<AdminBillingTransaction> = {}): AdminBillingTransaction => ({
  id: 'tx-1',
  paymentId: 'pay_123',
  userId: 'user-1',
  userName: 'Ada Lovelace',
  userEmail: 'ada@example.com',
  plan: 'Pro Monthly',
  amountUsd: 12,
  currency: 'USD',
  status: 'completed',
  provider: 'bachs',
  couponId: null,
  subscriptionId: 'sub_1234567890',
  metadata: {},
  createdAt: '2026-01-02T03:04:05.000Z',
  updatedAt: null,
  ...overrides,
})

const webhook = (overrides: Partial<AdminWebhookRow> = {}): AdminWebhookRow => ({
  id: 'hook-1',
  paymentId: 'pay_123',
  provider: 'bachs',
  status: 'success',
  errorMessage: null,
  metadata: {},
  payloadPreview: '{"ok":true}',
  createdAt: '2026-01-02T03:04:05.000Z',
  ...overrides,
})

const overview = (overrides: Partial<AdminBillingOverview> = {}): AdminBillingOverview => ({
  summary: {
    totalTransactions: 10,
    completedTransactions: 6,
    pendingTransactions: 2,
    failedTransactions: 1,
    refundedTransactions: 1,
    revenueUsd: 1234.5,
    revenue7dUsd: 300,
    revenue30dUsd: 900,
    cardTransactions: 4,
    cryptoTransactions: 3,
    activeSubscriptions: 5,
    webhooksTotal: 50,
    webhooks24h: 4,
    webhookFailures24h: 1,
    webhookFailures7d: 2,
  },
  transactions: [transaction()],
  webhooks: [webhook()],
  filteredTotal: 1,
  hasMore: false,
  generatedAt: '2026-01-02T03:04:05.000Z',
  ...overrides,
})

const exportResult = (overrides: Partial<AdminExportResult> = {}): AdminExportResult => ({
  ok: true,
  kind: 'platform',
  format: 'json',
  filename: 'export-platform.json',
  mimeType: 'application/json',
  content: '{}',
  recordCount: 1,
  generatedAt: '2026-01-02T03:04:05.000Z',
  ...overrides,
})

const documentResult = (overrides: Partial<AdminDocumentResult> = {}): AdminDocumentResult => ({
  ok: true,
  kind: 'transaction',
  filename: 'dossier.html',
  mimeType: 'text/html',
  content: '<html></html>',
  generatedAt: '2026-01-02T03:04:05.000Z',
  ...overrides,
})

const aiResult = (overrides: Partial<AdminAiResult> = {}): AdminAiResult => ({
  ok: true,
  provider: 'rules',
  configured: false,
  analysis: 'All systems nominal.',
  generatedAt: '2026-01-02T03:04:05.000Z',
  note: 'Computed locally.',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listAdminUsers.mockReset().mockResolvedValue({
    users: [],
    total: 0,
    rawTotal: 0,
    hasMore: false,
  })
  mocks.getAdminBillingOverview.mockReset().mockResolvedValue(overview())
  mocks.generateAdminExport.mockReset().mockResolvedValue(exportResult())
  mocks.generateAdminDocument.mockReset().mockResolvedValue(documentResult())
  mocks.runAdminAiAnalysis.mockReset().mockResolvedValue(aiResult())
  mocks.downloadTextFile.mockReset()
})

describe('AdminUsersPanel', () => {
  it('loads users, filters, selects rows, and reports errors', async () => {
    const initial = deferred<{
      users: AdminUserRow[]
      total: number
      rawTotal: number
      hasMore: boolean
    }>()
    mocks.listAdminUsers.mockReturnValueOnce(initial.promise)
    render(<AdminUsersPanel />)
    expect(screen.getByText('Loading users…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled()
    expect(mocks.listAdminUsers).toHaveBeenCalledWith({
      data: { search: '', verifiedOnly: false, limit: 100 },
    })

    await act(async () => {
      initial.resolve({
        users: [
          userRow(),
          userRow({
            id: 'user-2',
            name: 'Grace Hopper',
            email: 'grace@example.com',
            username: null,
            role: 'user',
            emailVerification: false,
          }),
        ],
        total: 2,
        rawTotal: 5,
        hasMore: true,
      })
      await Promise.resolve()
    })
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('@ada')).toBeInTheDocument()
    expect(screen.queryByText('@null')).not.toBeInTheDocument()
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()
    expect(screen.getByText('admin')).toBeInTheDocument()
    expect(screen.getByText('user')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
    expect(screen.getAllByText('Jan 2, 2026')).toHaveLength(2)
    expect(
      screen.getByText('Showing 2 of 5 users (refine search to narrow)'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled()

    const selectAda = screen.getByRole('switch', { name: 'Select ada@example.com' })
    fireEvent.click(selectAda)
    expect(screen.getByText(/Showing 2 of 5 users.*· 1 selected/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy selected IDs' })).toBeInTheDocument()
    fireEvent.click(selectAda)
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('Name, email, username, or ID')
    fireEvent.change(searchInput, { target: { value: 'ada' } })
    fireEvent.keyDown(searchInput, { key: 'Escape' })
    expect(mocks.listAdminUsers).toHaveBeenCalledTimes(1)

    mocks.listAdminUsers.mockResolvedValueOnce({
      users: [],
      total: 0,
      rawTotal: 0,
      hasMore: false,
    })
    fireEvent.keyDown(searchInput, { key: 'Enter' })
    await flush()
    expect(mocks.listAdminUsers).toHaveBeenLastCalledWith({
      data: { search: 'ada', verifiedOnly: false, limit: 100 },
    })
    expect(screen.getByText('No users found.')).toBeInTheDocument()
    expect(screen.getByText('Showing 0 of 0 users')).toBeInTheDocument()

    mocks.listAdminUsers.mockResolvedValueOnce({
      users: [userRow({ id: 'user-9', email: 'nine@example.com' })],
      total: 1,
      rawTotal: 1,
      hasMore: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    await flush()
    expect(mocks.listAdminUsers).toHaveBeenLastCalledWith({
      data: { search: 'ada', verifiedOnly: false, limit: 100 },
    })
    expect(screen.getByText('Showing 1 of 1 users')).toBeInTheDocument()

    mocks.listAdminUsers.mockRejectedValueOnce(new Error('user listing failed'))
    fireEvent.click(screen.getByRole('switch', { name: 'Verified only' }))
    await flush()
    expect(mocks.listAdminUsers).toHaveBeenLastCalledWith({
      data: { search: 'ada', verifiedOnly: true, limit: 100 },
    })
    expect(screen.getByText('user listing failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled()
  })

  it('exports users and handles export failures', async () => {
    render(<AdminUsersPanel />)
    await flush()

    const pendingExport = deferred<AdminExportResult>()
    mocks.generateAdminExport.mockReturnValueOnce(pendingExport.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(screen.getByRole('button', { name: 'Exporting…' })).toBeDisabled()
    expect(mocks.generateAdminExport).toHaveBeenCalledWith({
      data: { kind: 'users', format: 'csv' },
    })
    const result = exportResult({
      kind: 'users',
      format: 'csv',
      filename: 'users.csv',
      mimeType: 'text/csv',
      content: 'id\n1',
    })
    await act(async () => {
      pendingExport.resolve(result)
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      result.filename,
      result.content,
      result.mimeType,
    )
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled()

    mocks.generateAdminExport.mockRejectedValueOnce(new Error('export failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    await flush()
    expect(screen.getByText('export failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled()
  })
})

describe('AdminBillingPanel', () => {
  it('renders billing overview, filters, dossier downloads, and empty states', async () => {
    const initial = deferred<AdminBillingOverview>()
    mocks.getAdminBillingOverview.mockReturnValueOnce(initial.promise)
    render(<AdminBillingPanel />)
    expect(screen.getByText('Loading payment ledger…')).toBeInTheDocument()
    expect(screen.getByText('Loading webhook logs…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /Dossier/ }),
    ).toBeDisabled()
    expect(mocks.getAdminBillingOverview).toHaveBeenCalledWith({
      data: { search: '', provider: 'all', status: 'all', limit: 100 },
    })

    const multi = overview({
          transactions: [
            transaction(),
            transaction({
              id: 'tx_999',
              paymentId: '',
              userId: 'user-2',
              userName: null,
              userEmail: null,
              plan: '',
              provider: '',
              status: 'failed',
              subscriptionId: null,
              amountUsd: 5,
            }),
            transaction({ id: 'tx-3', paymentId: 'pay_pending', status: 'pending' }),
            transaction({ id: 'tx-4', paymentId: 'pay_other', status: 'mystery' }),
          ],
          filteredTotal: 4,
          hasMore: true,
          webhooks: [
            webhook(),
            webhook({
              id: 'hook-2',
              paymentId: null,
              provider: 'blockbee',
              status: 'signature_failed',
              errorMessage: 'bad signature',
              payloadPreview: '',
            }),
            webhook({
              id: 'hook-3',
              paymentId: 'pay_3',
              provider: 'manual',
              status: 'pending',
              errorMessage: '',
              payloadPreview: '{}',
            }),
          ],
    })
    mocks.getAdminBillingOverview.mockResolvedValue(multi)
    await act(async () => {
      initial.resolve(multi)
      await Promise.resolve()
    })

    expect(screen.getByText('Revenue recognized')).toBeInTheDocument()
    expect(screen.getByText('$1,234.50')).toBeInTheDocument()
    expect(screen.getByText('$900.00 in 30d · $300.00 in 7d')).toBeInTheDocument()
    expect(screen.getByText('Transactions')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText('6 completed · 2 pending · 1 failed')).toBeInTheDocument()
    expect(screen.getByText('Payment mix')).toBeInTheDocument()
    expect(screen.getByText('4 card')).toBeInTheDocument()
    expect(screen.getByText('3 crypto · 5 active subscriptions')).toBeInTheDocument()
    expect(screen.getByText('Webhook health')).toBeInTheDocument()
    expect(screen.getByText('1 failing')).toBeInTheDocument()
    expect(screen.getByText('4 in 24h · 2 in 7d · 50 total')).toBeInTheDocument()

    expect(screen.getAllByText('pay_123').length).toBeGreaterThan(0)
    expect(screen.getAllByText('sub sub_123456…').length).toBeGreaterThan(0)
    expect(screen.getByText('tx_999')).toBeInTheDocument()
    expect(screen.getAllByText('user-2').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Pro Monthly').length).toBeGreaterThan(0)
    expect(screen.getAllByText('$12.00').length).toBeGreaterThan(0)
    expect(screen.getByText('$5.00')).toBeInTheDocument()
    expect(screen.getAllByText('bachs').length).toBeGreaterThan(0)
    expect(screen.getByText('completed')).toBeInTheDocument()
    expect(screen.getByText('failed')).toBeInTheDocument()
    expect(screen.getAllByText('pending').length).toBeGreaterThan(0)
    expect(screen.getByText('mystery')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
    expect(screen.getByText('bad signature')).toBeInTheDocument()
    expect(
      screen.getByText(/Showing 4 of 4 matching transactions · refine filters to see older rows/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Loaded /)).toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText('Payment ID, user email, plan, transaction ID')
    fireEvent.change(searchInput, { target: { value: 'ada' } })
    fireEvent.keyDown(searchInput, { key: 'x' })
    expect(mocks.getAdminBillingOverview).toHaveBeenCalledTimes(1)

    const nextLoad = deferred<AdminBillingOverview>()
    mocks.getAdminBillingOverview.mockReturnValueOnce(nextLoad.promise)
    fireEvent.keyDown(searchInput, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()
    await act(async () => {
      nextLoad.resolve(
        overview({
          transactions: [transaction()],
          webhooks: [],
          filteredTotal: 1,
          hasMore: false,
        }),
      )
      await Promise.resolve()
    })
    expect(mocks.getAdminBillingOverview).toHaveBeenLastCalledWith({
      data: { search: 'ada', provider: 'all', status: 'all', limit: 100 },
    })
    expect(screen.getByText(/Showing 1 of 1 matching transaction$/)).toBeInTheDocument()
    expect(screen.getByText('No webhook events recorded yet.')).toBeInTheDocument()

    mocks.getAdminBillingOverview.mockResolvedValueOnce(
      overview({ transactions: [], filteredTotal: 0, webhooks: [] }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(screen.getByText('No transactions match these filters.')).toBeInTheDocument()
    expect(screen.getByText('Showing 0 of 0 matching transactions')).toBeInTheDocument()

    const [providerSelect, statusSelect] = screen.getAllByRole('combobox')
    fireEvent.change(providerSelect, { target: { value: 'bachs' } })
    await flush()
    expect(mocks.getAdminBillingOverview).toHaveBeenLastCalledWith({
      data: { search: 'ada', provider: 'bachs', status: 'all', limit: 100 },
    })
    fireEvent.change(statusSelect, { target: { value: 'pending' } })
    await flush()
    expect(mocks.getAdminBillingOverview).toHaveBeenLastCalledWith({
      data: { search: 'ada', provider: 'bachs', status: 'pending', limit: 100 },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await flush()
    expect(mocks.getAdminBillingOverview).toHaveBeenLastCalledWith({
      data: { search: 'ada', provider: 'bachs', status: 'pending', limit: 100 },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(mocks.getAdminBillingOverview).toHaveBeenCalledTimes(7)

    const exportPending = deferred<AdminExportResult>()
    mocks.generateAdminExport.mockReturnValueOnce(exportPending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }))
    expect(mocks.generateAdminExport).toHaveBeenLastCalledWith({
      data: { kind: 'transactions', format: 'csv' },
    })
    expect(screen.getByRole('button', { name: 'CSV' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'JSON' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Export webhooks CSV' })).toBeDisabled()
    const rowButtonsBusy = screen.getAllByRole('button', { name: 'Dossier' })
    expect(rowButtonsBusy.at(-1)).toBeDisabled()
    await act(async () => {
      exportPending.resolve(exportResult({ kind: 'transactions', format: 'csv' }))
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledTimes(1)

    mocks.generateAdminExport.mockRejectedValueOnce(new Error('export down'))
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }))
    await flush()
    expect(mocks.generateAdminExport).toHaveBeenLastCalledWith({
      data: { kind: 'transactions', format: 'json' },
    })
    expect(screen.getByText('export down')).toBeInTheDocument()

    mocks.generateAdminExport.mockResolvedValueOnce(
      exportResult({ kind: 'webhooks', format: 'csv', filename: 'webhooks.csv' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Export webhooks CSV' }))
    await flush()
    expect(mocks.generateAdminExport).toHaveBeenLastCalledWith({
      data: { kind: 'webhooks', format: 'csv' },
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledTimes(2)

    const dossierInput = screen.getByPlaceholderText('tx_… or pay_…')
    const dossierButtons = screen.getAllByRole('button', { name: 'Dossier' })
    expect(dossierButtons[0]).toBeDisabled()
    fireEvent.keyDown(dossierInput, { key: 'Enter' })
    expect(mocks.generateAdminDocument).not.toHaveBeenCalled()
    fireEvent.change(dossierInput, { target: { value: '  pay_123  ' } })
    fireEvent.keyDown(dossierInput, { key: 'a' })
    expect(mocks.generateAdminDocument).not.toHaveBeenCalled()

    const dossierPending = deferred<AdminDocumentResult>()
    mocks.generateAdminDocument.mockReturnValueOnce(dossierPending.promise)
    fireEvent.keyDown(dossierInput, { key: 'Enter' })
    expect(mocks.generateAdminDocument).toHaveBeenCalledWith({
      data: { kind: 'transaction', transactionId: 'pay_123' },
    })
    const dossierButtonsWhileBusy = screen.getAllByRole('button', { name: 'Dossier' })
    expect(dossierButtonsWhileBusy[0]).toBeDisabled()
    expect(dossierButtonsWhileBusy[1].querySelector('svg')).toHaveClass('animate-spin')
    expect(dossierButtonsWhileBusy[2].querySelector('svg')).not.toHaveClass('animate-spin')
    await act(async () => {
      dossierPending.resolve(documentResult())
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledTimes(3)

    mocks.generateAdminDocument.mockResolvedValueOnce(documentResult())
    fireEvent.click(screen.getAllByRole('button', { name: 'Dossier' })[1])
    await flush()
    expect(mocks.generateAdminDocument).toHaveBeenLastCalledWith({
      data: { kind: 'transaction', transactionId: 'pay_123' },
    })
    mocks.generateAdminDocument.mockResolvedValueOnce(documentResult())
    fireEvent.click(screen.getAllByRole('button', { name: 'Dossier' })[2])
    await flush()
    expect(mocks.generateAdminDocument).toHaveBeenLastCalledWith({
      data: { kind: 'transaction', transactionId: 'tx_999' },
    })

    mocks.generateAdminDocument.mockRejectedValueOnce(new Error('doc failed'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Dossier' })[0])
    await flush()
    expect(screen.getByText('doc failed')).toBeInTheDocument()
  })

  it('handles billing load errors and empty state', async () => {
    mocks.getAdminBillingOverview.mockRejectedValueOnce(new Error('billing down'))
    render(<AdminBillingPanel />)
    await flush()
    expect(screen.getByText('billing down')).toBeInTheDocument()
    expect(screen.getByText('No billing data loaded.')).toBeInTheDocument()
    expect(screen.getByText('No webhook events recorded yet.')).toBeInTheDocument()
    expect(screen.getByText('Showing 0 of 0 matching transactions')).toBeInTheDocument()
    expect(screen.queryByText('Revenue recognized')).not.toBeInTheDocument()
  })
})

describe('AdminCompliancePanel', () => {
  it('generates dossiers and readiness reports with loading and error states', async () => {
    render(<AdminCompliancePanel />)
    const input = screen.getByPlaceholderText('Transaction ID, payment ID, or order ID')
    const dossierButton = screen.getByRole('button', { name: 'Generate dossier' })
    expect(dossierButton).toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mocks.generateAdminDocument).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '  tx_123  ' } })
    fireEvent.keyDown(input, { key: 'a' })
    expect(mocks.generateAdminDocument).not.toHaveBeenCalled()

    const pendingDossier = deferred<AdminDocumentResult>()
    mocks.generateAdminDocument.mockReturnValueOnce(pendingDossier.promise)
    fireEvent.click(dossierButton)
    expect(dossierButton).toBeDisabled()
    expect(mocks.generateAdminDocument).toHaveBeenCalledWith({
      data: { kind: 'transaction', transactionId: 'tx_123' },
    })
    const reportButton = screen.getByRole('button', { name: 'Generate readiness report' })
    expect(reportButton).toBeDisabled()
    await act(async () => {
      pendingDossier.resolve(documentResult())
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'dossier.html',
      '<html></html>',
      'text/html',
    )
    expect(dossierButton).toBeEnabled()

    const pendingReport = deferred<AdminDocumentResult>()
    mocks.generateAdminDocument.mockReturnValueOnce(pendingReport.promise)
    fireEvent.click(reportButton)
    expect(reportButton).toBeDisabled()
    expect(mocks.generateAdminDocument).toHaveBeenLastCalledWith({
      data: { kind: 'platform' },
    })
    await act(async () => {
      pendingReport.resolve(documentResult({ kind: 'platform', filename: 'readiness.html' }))
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledTimes(2)

    mocks.generateAdminDocument.mockResolvedValueOnce(documentResult())
    fireEvent.change(input, { target: { value: 'tx_456' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush()
    expect(mocks.generateAdminDocument).toHaveBeenLastCalledWith({
      data: { kind: 'transaction', transactionId: 'tx_456' },
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledTimes(3)

    mocks.generateAdminDocument.mockRejectedValueOnce(new Error('document failed'))
    fireEvent.click(reportButton)
    await flush()
    expect(screen.getByText('document failed')).toBeInTheDocument()
    expect(reportButton).toBeEnabled()

    expect(screen.getByText('Compliance controls in place')).toBeInTheDocument()
    expect(screen.getByText('Proof-of-fulfillment chain')).toBeInTheDocument()
    const pricingLink = screen.getByText('Pricing').closest('a')!
    expect(pricingLink).toHaveAttribute(
      'href',
      `${window.location.origin}/pricing`,
    )
    expect(pricingLink).toHaveAttribute('target', '_blank')
    expect(pricingLink).toHaveAttribute('rel', 'noreferrer')
  })

  it('falls back to the canonical origin during server rendering', () => {
    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      const html = renderToStaticMarkup(<AdminCompliancePanel />)
      expect(html).toContain('https://kylrix.tech/pricing')
    } finally {
      if (originalWindow === undefined) delete (globalThis as any).window
      else vi.stubGlobal('window', originalWindow)
      vi.unstubAllGlobals()
    }
  })

  it('omits target and rel for non-http origins', () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'local-origin' },
    })
    try {
      render(<AdminCompliancePanel />)
      const pricingLink = screen.getByText('Pricing').closest('a')!
      expect(pricingLink).toHaveAttribute('href', 'local-origin/pricing')
      expect(pricingLink).not.toHaveAttribute('target')
      expect(pricingLink).not.toHaveAttribute('rel')
    } finally {
      if (originalLocation) Object.defineProperty(window, 'location', originalLocation)
    }
  })
})

describe('AdminExportsPanel', () => {
  const cardFor = (label: string) =>
    screen.getByText(label).closest('.rounded-xl') as HTMLElement

  it('runs CSV and JSON exports, tracks busy states, and reports results', async () => {
    render(<AdminExportsPanel />)
    expect(screen.getAllByRole('button', { name: 'CSV' })).toHaveLength(7)
    expect(screen.getAllByRole('button', { name: 'JSON' })).toHaveLength(8)
    expect(within(cardFor('Platform snapshot')).queryByRole('button', { name: 'CSV' })).toBeNull()

    const platformJson = within(cardFor('Platform snapshot')).getByRole('button', { name: 'JSON' })
    const pendingPlatform = deferred<AdminExportResult>()
    mocks.generateAdminExport.mockReturnValueOnce(pendingPlatform.promise)
    fireEvent.click(platformJson)
    expect(platformJson).toBeDisabled()
    expect(platformJson.querySelector('svg')).toHaveClass('animate-spin')
    expect(
      within(cardFor('User directory')).getByRole('button', { name: 'JSON' }).querySelector('svg'),
    ).not.toHaveClass('animate-spin')
    expect(
      within(cardFor('User directory')).getByRole('button', { name: 'CSV' }).querySelector('svg'),
    ).not.toHaveClass('animate-spin')
    expect(mocks.generateAdminExport).toHaveBeenCalledWith({
      data: { kind: 'platform', format: 'json' },
    })
    await act(async () => {
      pendingPlatform.resolve(exportResult({ recordCount: 1 }))
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'export-platform.json',
      '{}',
      'application/json',
    )
    expect(screen.getByText(/Last export: export-platform.json · 1 record \(JSON\)/)).toBeInTheDocument()

    const userCsv = within(cardFor('User directory')).getByRole('button', { name: 'CSV' })
    const pendingUsers = deferred<AdminExportResult>()
    mocks.generateAdminExport.mockReturnValueOnce(pendingUsers.promise)
    fireEvent.click(userCsv)
    expect(userCsv).toBeDisabled()
    expect(userCsv.querySelector('svg')).toHaveClass('animate-spin')
    await act(async () => {
      pendingUsers.resolve(
        exportResult({
          kind: 'users',
          format: 'csv',
          filename: 'users.csv',
          mimeType: 'text/csv',
          content: 'id\n1\n2',
          recordCount: 2,
        }),
      )
      await Promise.resolve()
    })
    expect(mocks.generateAdminExport).toHaveBeenLastCalledWith({
      data: { kind: 'users', format: 'csv' },
    })
    expect(screen.getByText(/Last export: users.csv · 2 records \(CSV\)/)).toBeInTheDocument()
    expect(userCsv).toBeEnabled()

    mocks.generateAdminExport.mockRejectedValueOnce(new Error('export denied'))
    fireEvent.click(userCsv)
    await flush()
    expect(screen.getByText('export denied')).toBeInTheDocument()
    expect(userCsv).toBeEnabled()
  })
})

describe('AdminAiPanel', () => {
  it('runs suggested and custom analyses and renders result variants', async () => {
    render(<AdminAiPanel />)
    const textarea = screen.getByPlaceholderText(
      'Ask about growth, revenue, fulfillment health, or compliance readiness…',
    )
    const prompt =
      'Summarize platform health and highlight anything that needs attention.'
    fireEvent.click(screen.getByRole('button', { name: prompt }))
    expect(textarea).toHaveValue(prompt)

    const pending = deferred<AdminAiResult>()
    mocks.runAdminAiAnalysis.mockReturnValueOnce(pending.promise)
    const runButton = screen.getByRole('button', { name: 'Run analysis' })
    fireEvent.click(runButton)
    expect(runButton).toBeDisabled()
    expect(screen.getByRole('button', { name: prompt })).toBeDisabled()
    expect(mocks.runAdminAiAnalysis).toHaveBeenCalledWith({
      data: { question: prompt },
    })
    await act(async () => {
      pending.resolve(aiResult())
      await Promise.resolve()
    })
    expect(screen.getByText('rules')).toBeInTheDocument()
    expect(screen.getByText('All systems nominal.')).toBeInTheDocument()
    expect(screen.getByText('Computed locally.')).toBeInTheDocument()
    expect(screen.getByText(/provider rules/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy briefing' })).toBeInTheDocument()
    expect(runButton).toBeEnabled()

    fireEvent.change(textarea, { target: { value: 'Custom question' } })
    mocks.runAdminAiAnalysis.mockResolvedValueOnce(
      aiResult({
        provider: 'openai',
        configured: true,
        analysis: 'Improved briefing.',
        note: 'Generated by model.',
      }),
    )
    fireEvent.click(runButton)
    await flush()
    expect(mocks.runAdminAiAnalysis).toHaveBeenLastCalledWith({
      data: { question: 'Custom question' },
    })
    expect(screen.getByText('openai')).toBeInTheDocument()
    expect(screen.getByText('Improved briefing.')).toBeInTheDocument()

    mocks.runAdminAiAnalysis.mockRejectedValueOnce(new Error('ai unavailable'))
    fireEvent.click(runButton)
    await flush()
    expect(screen.getByText('ai unavailable')).toBeInTheDocument()
    expect(runButton).toBeEnabled()
  })
})
