// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminStats } from '../../server/admin'

const mocks = vi.hoisted(() => ({
  getAdminStats: vi.fn(),
  generateAdminDocument: vi.fn(),
  generateAdminExport: vi.fn(),
  signOutAndReset: vi.fn(),
  downloadTextFile: vi.fn(),
  assign: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: React.ReactNode; to: string; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}))

vi.mock('../../server/admin', () => ({
  getAdminStats: mocks.getAdminStats,
  generateAdminDocument: mocks.generateAdminDocument,
  generateAdminExport: mocks.generateAdminExport,
}))

vi.mock('../../lib/multi-account', () => ({
  signOutAndReset: mocks.signOutAndReset,
}))

vi.mock('./AdminUi', async () => {
  const actual = await vi.importActual<typeof import('./AdminUi')>('./AdminUi')
  return { ...actual, downloadTextFile: mocks.downloadTextFile }
})

vi.mock('./AdminBillingPanels', () => ({
  AdminAiPanel: () => <div data-testid="panel-ai">AI analyst panel</div>,
  AdminBillingPanel: () => <div data-testid="panel-billing">Billing panel</div>,
  AdminCompliancePanel: () => <div data-testid="panel-compliance">Compliance panel</div>,
  AdminExportsPanel: () => <div data-testid="panel-exports">Exports panel</div>,
  AdminUsersPanel: () => <div data-testid="panel-users">Users panel</div>,
}))

vi.mock('./AdminOperationsPanels', () => ({
  AdminCouponsPanel: () => <div data-testid="panel-coupons">Coupons panel</div>,
  AdminEmailPanel: () => <div data-testid="panel-email">Email panel</div>,
  AdminSealPanel: () => <div data-testid="panel-seal">Seal panel</div>,
}))

vi.mock('../settings/AuditLogPanel', () => ({
  AuditLogPanel: ({ mode }: { mode: string }) => (
    <div data-testid="panel-audit">Audit panel {mode}</div>
  ),
}))

import {
  ADMIN_SECTIONS,
  AdminConsole,
  isAdminSection
  
} from './AdminConsole'
import type {AdminSection} from './AdminConsole';

const admin = { id: 'admin-1', name: 'Ada Admin', email: 'ada@example.com' }

const makeStats = (overrides: Partial<AdminStats> = {}): AdminStats => ({
  totalUsers: 1200,
  newUsers7d: 12,
  newUsers30d: 44,
  activeSessions: 7,
  workspaces: 9,
  workspaceObjects: 30,
  workspaceMembers: 11,
  notes: 1,
  ideas: 22,
  goals: 33,
  events: 44,
  forms: 55,
  vaultItems: 66,
  totpSecrets: 12,
  workflows: 77,
  threads: 88,
  threadMessages: 99,
  comments: 101,
  tags: 102,
  apiRequestsToday: 5150,
  apiKeysActive: 4,
  auditEvents24h: 17,
  securityEvents24h: 3,
  tokenSecurityEvents24h: 2,
  lockedAccounts: 1,
  proUsers: 21,
  teamsUsers: 4,
  paidUsers: 25,
  contributorUsers: 2,
  transactionsTotal: 20,
  transactionsCompleted: 15,
  transactionsPending: 2,
  transactionsFailed: 2,
  transactionsRefunded: 1,
  cardTransactions: 10,
  cryptoTransactions: 8,
  otherProviderTransactions: 2,
  revenueUsd: 1234.5,
  revenue7dUsd: 300,
  revenue30dUsd: 900,
  activeSubscriptions: 18,
  webhooksTotal: 500,
  webhooks24h: 25,
  webhookFailures24h: 1,
  webhookFailures7d: 4,
  lastWebhookAt: '2026-02-03T04:05:06.000Z',
  couponsActive: 2,
  couponsRedeemed: 5,
  sponsorshipsTotal: 8,
  sponsorshipsUsd: 240,
  publicVaultReports: 1,
  recentUsers: [],
  recentTransactions: [],
  analytics: [
    { date: '2026-02-01', name: 'Sun', users: 0, transactions: 1, revenueUsd: 0 },
    { date: '2026-02-02', name: 'Mon', users: 4, transactions: 2, revenueUsd: 120 },
  ],
  generatedAt: '2026-02-03T04:05:06.000Z',
  ...overrides,
})

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

let originalLocation: PropertyDescriptor | undefined

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAdminStats.mockReset()
  mocks.getAdminStats.mockResolvedValue(makeStats())
  mocks.generateAdminDocument.mockReset()
  mocks.generateAdminDocument.mockResolvedValue({
    filename: 'report.md',
    content: '# report',
    mimeType: 'text/markdown',
  })
  mocks.generateAdminExport.mockReset()
  mocks.generateAdminExport.mockResolvedValue({
    filename: 'export.json',
    content: '{}',
    mimeType: 'application/json',
  })
  mocks.signOutAndReset.mockReset()
  mocks.signOutAndReset.mockResolvedValue(undefined)
  originalLocation = Object.getOwnPropertyDescriptor(window, 'location')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      assign: mocks.assign,
      reload: vi.fn(),
      origin: 'http://localhost',
      href: 'http://localhost/',
    },
  })
})

afterEach(() => {
  if (originalLocation) Object.defineProperty(window, 'location', originalLocation)
})

describe('isAdminSection', () => {
  it('recognizes known sections only', () => {
    expect(isAdminSection('coupons')).toBe(true)
    expect(isAdminSection('dashboard')).toBe(true)
    expect(isAdminSection('unknown')).toBe(false)
    expect(isAdminSection(null)).toBe(false)
    expect(isAdminSection(42)).toBe(false)
  })
})

describe('AdminConsole', () => {
  it('renders navigation, active states, and signs out', async () => {
    const onSectionChange = vi.fn()
    render(
      <AdminConsole
        admin={admin}
        section="dashboard"
        onSectionChange={onSectionChange}
      />,
    )
    await flush()

    expect(screen.getByText('Kylrix Admin')).toBeInTheDocument()
    expect(screen.getAllByText('Ada Admin').length).toBeGreaterThan(0)
    expect(screen.getAllByText('ada@example.com').length).toBeGreaterThan(0)
    const overviewButtons = screen.getAllByRole('button', { name: /Overview/ })
    expect(overviewButtons.some((button) => button.getAttribute('aria-current') === 'page')).toBe(
      true,
    )

    fireEvent.click(screen.getAllByRole('button', { name: /Billing & Payments/ })[0])
    expect(onSectionChange).toHaveBeenCalledWith('billing')
    fireEvent.click(screen.getAllByRole('button', { name: /Coupons/ })[1])
    expect(onSectionChange).toHaveBeenCalledWith('coupons')

    fireEvent.click(screen.getAllByRole('button', { name: /Sign out/ })[0])
    await flush()
    expect(mocks.signOutAndReset).toHaveBeenCalledTimes(1)
    expect(mocks.assign).toHaveBeenCalledWith('/login')

    mocks.signOutAndReset.mockClear()
    mocks.assign.mockClear()
    fireEvent.click(screen.getAllByRole('button', { name: /Sign out/ })[1])
    await flush()
    expect(mocks.signOutAndReset).toHaveBeenCalledTimes(1)
    expect(mocks.assign).toHaveBeenCalledWith('/login')
  })

  it('falls back to overview for an invalid section', async () => {
    const onSectionChange = vi.fn()
    render(
      <AdminConsole
        admin={admin}
        section={'not-a-section' as AdminSection}
        onSectionChange={onSectionChange}
      />,
    )
    await flush()
    expect(screen.getAllByRole('heading', { name: 'Overview' }).length).toBeGreaterThan(0)
    expect(screen.getByText('Platform command center')).toBeInTheDocument()
  })

  it('renders every admin section panel', async () => {
    const expectations: Array<[Exclude<AdminSection, 'dashboard'>, string]> = [
      ['billing', 'Billing panel'],
      ['compliance', 'Compliance panel'],
      ['exports', 'Exports panel'],
      ['users', 'Users panel'],
      ['email', 'Email panel'],
      ['coupons', 'Coupons panel'],
      ['audit', 'Audit panel admin'],
      ['seal', 'Seal panel'],
      ['ai', 'AI analyst panel'],
    ]
    for (const [section, text] of expectations) {
      const view = render(
        <AdminConsole admin={admin} section={section} onSectionChange={vi.fn()} />,
      )
      await flush()
      expect(screen.getByText(text)).toBeInTheDocument()
      const active = ADMIN_SECTIONS.find((entry) => entry.key === section)!
      expect(screen.getAllByRole('heading', { name: active.label }).length).toBeGreaterThan(0)
      view.unmount()
    }
  })

  it('shows loading and empty dashboard states, then exports and reports', async () => {
    const pendingStats = createDeferred<AdminStats>()
    mocks.getAdminStats.mockReturnValueOnce(pendingStats.promise)
    render(<AdminConsole admin={admin} section="dashboard" onSectionChange={vi.fn()} />)

    expect(screen.getByText('Loading platform overview…')).toBeInTheDocument()

    await act(async () => {
      pendingStats.resolve(
        makeStats({
          analytics: [
            { date: '2026-02-01', name: 'Sun', users: 0, transactions: 1, revenueUsd: 0 },
          ],
          transactionsPending: 0,
          webhookFailures24h: 0,
          lastWebhookAt: null,
          recentTransactions: [],
          recentUsers: [],
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByText('All systems reconciled')).toBeInTheDocument()
    expect(screen.getByText(/across 1 completed transaction\./)).toBeInTheDocument()
    expect(screen.getByText('No transactions recorded yet.')).toBeInTheDocument()
    expect(screen.getByText('No recent users.')).toBeInTheDocument()
    expect(screen.getByText('None yet')).toBeInTheDocument()

    const pendingExport = createDeferred<{ filename: string; content: string; mimeType: string }>()
    mocks.generateAdminExport.mockReturnValueOnce(pendingExport.promise)
    fireEvent.click(screen.getByRole('button', { name: /Export snapshot/ }))
    expect(screen.getByRole('button', { name: /Exporting…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Generate report/ })).toBeDisabled()
    expect(mocks.generateAdminExport).toHaveBeenCalledWith({
      data: { kind: 'platform', format: 'json' },
    })
    await act(async () => {
      pendingExport.resolve({
        filename: 'platform.json',
        content: '{"ok":true}',
        mimeType: 'application/json',
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'platform.json',
      '{"ok":true}',
      'application/json',
    )

    const pendingReport = createDeferred<{ filename: string; content: string; mimeType: string }>()
    mocks.generateAdminDocument.mockReturnValueOnce(pendingReport.promise)
    fireEvent.click(screen.getByRole('button', { name: /Generate report/ }))
    expect(screen.getByRole('button', { name: /Generating…/ })).toBeDisabled()
    expect(mocks.generateAdminDocument).toHaveBeenCalledWith({
      data: { kind: 'platform' },
    })
    await act(async () => {
      pendingReport.resolve({
        filename: 'report.md',
        content: '# report',
        mimeType: 'text/markdown',
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.downloadTextFile).toHaveBeenCalledWith(
      'report.md',
      '# report',
      'text/markdown',
    )

    const pendingRefresh = createDeferred<AdminStats>()
    mocks.getAdminStats.mockReturnValueOnce(pendingRefresh.promise)
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }))
    expect(screen.getByRole('button', { name: /Refresh/ })).toBeDisabled()
    await act(async () => {
      pendingRefresh.resolve(
        makeStats({
          transactionsPending: 2,
          webhookFailures24h: 1,
          recentTransactions: [
            {
              id: 'tx-1',
              paymentId: 'pay-1',
              userEmail: '',
              plan: '',
              amountUsd: 20,
              status: 'completed',
              provider: '',
              date: '2026-02-03T04:05:06.000Z',
            },
            {
              id: 'tx-2',
              paymentId: 'pay-2',
              userEmail: 'failed@example.com',
              plan: 'PRO_MONTH',
              amountUsd: 12,
              status: 'refunded',
              provider: 'stripe',
              date: '2026-02-04T04:05:06.000Z',
            },
            {
              id: 'tx-3',
              paymentId: 'pay-3',
              userEmail: 'pending@example.com',
              plan: 'PRO_MONTH',
              amountUsd: 12,
              status: 'processing',
              provider: 'stripe',
              date: '2026-02-05T04:05:06.000Z',
            },
          ],
          recentUsers: [
            {
              id: 'u-1',
              name: 'New User',
              email: 'new@example.com',
              date: '2026-02-05T04:05:06.000Z',
            },
          ],
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByText('3 item(s) need attention')).toBeInTheDocument()
    expect(screen.getByText(/across 3 completed transactions\./)).toBeInTheDocument()
    expect(screen.getByText('New User')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('completed')).toBeInTheDocument()
    expect(screen.getByText('refunded')).toBeInTheDocument()
    expect(screen.getByText('processing')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Refresh/ })).toBeEnabled()
  })

  it('surfaces dashboard load and action errors', async () => {
    mocks.getAdminStats.mockRejectedValueOnce('offline')
    const first = render(
      <AdminConsole admin={admin} section="dashboard" onSectionChange={vi.fn()} />,
    )
    await flush()
    expect(screen.getByText('No metrics available.')).toBeInTheDocument()
    expect(screen.getByText('Could not load platform metrics.')).toBeInTheDocument()
    first.unmount()

    mocks.getAdminStats.mockResolvedValueOnce(makeStats())
    const second = render(
      <AdminConsole admin={admin} section="dashboard" onSectionChange={vi.fn()} />,
    )
    await flush()
    expect(screen.getByText('Platform command center')).toBeInTheDocument()

    mocks.getAdminStats.mockRejectedValueOnce(new Error('metrics down'))
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }))
    await flush()
    expect(screen.getByText('metrics down')).toBeInTheDocument()

    mocks.generateAdminExport.mockRejectedValueOnce('network')
    fireEvent.click(screen.getByRole('button', { name: /Export snapshot/ }))
    await flush()
    expect(screen.getByText('Could not generate platform export.')).toBeInTheDocument()

    mocks.generateAdminDocument.mockRejectedValueOnce(new Error('report failed'))
    fireEvent.click(screen.getByRole('button', { name: /Generate report/ }))
    await flush()
    expect(screen.getByText('report failed')).toBeInTheDocument()
    second.unmount()
  })
})
