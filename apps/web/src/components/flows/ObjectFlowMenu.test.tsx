// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getObjectFlows: vi.fn(),
  setObjectFlowEnabled: vi.fn(),
}))

vi.mock('../../server/flows', () => ({
  getObjectFlows: mocks.getObjectFlows,
  setObjectFlowEnabled: mocks.setObjectFlowEnabled,
}))

import { ObjectFlowMenu } from './ObjectFlowMenu'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ObjectFlowMenu', () => {
  it('renders nothing while loading or when there are no flows', async () => {
    mocks.getObjectFlows.mockResolvedValueOnce([])
    const { container } = render(<ObjectFlowMenu kind="idea" id="i1" />)
    expect(container.firstChild).toBeNull()
    expect(mocks.getObjectFlows).toHaveBeenCalledWith({
      data: { kind: 'idea', id: 'i1', workspaceId: null },
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(container.firstChild).toBeNull()
  })

  it('handles rejected flow fetches and unmounted responses', async () => {
    let reject!: (error: Error) => void
    mocks.getObjectFlows.mockReturnValueOnce(
      new Promise((_, rejectFn) => {
        reject = rejectFn
      }),
    )
    const first = render(<ObjectFlowMenu kind="idea" id="i2" workspaceId="ws-1" />)
    await act(async () => {
      reject(new Error('offline'))
      await Promise.resolve()
    })
    expect(first.container.firstChild).toBeNull()
    first.unmount()

    let resolve!: (value: never[]) => void
    mocks.getObjectFlows.mockReturnValueOnce(
      new Promise((resolveFn) => {
        resolve = resolveFn
      }),
    )
    const second = render(<ObjectFlowMenu kind="idea" id="i3" />)
    second.unmount()
    await act(async () => {
      resolve([])
      await Promise.resolve()
    })

    mocks.getObjectFlows.mockReturnValueOnce(
      new Promise((_, rejectFn) => {
        reject = rejectFn
      }),
    )
    const third = render(<ObjectFlowMenu kind="idea" id="i4" />)
    third.unmount()
    await act(async () => {
      reject(new Error('offline'))
      await Promise.resolve()
    })
  })

  it('opens the menu, toggles flows optimistically, and handles failures', async () => {
    mocks.getObjectFlows.mockResolvedValue([
      { id: 'f1', name: 'Auto tag', kind: 'idea', enabled: true },
      { id: 'f2', name: 'Summarize', kind: 'idea', enabled: false },
    ])
    mocks.setObjectFlowEnabled.mockResolvedValue(undefined)
    render(<ObjectFlowMenu kind="idea" id="i1" workspaceId="ws-1" className="flow-menu" />)
    const trigger = await screen.findByRole('button', { name: /Flows/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger.textContent).toContain('1')
    expect(trigger.closest('.flow-menu')).toBeTruthy()

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const flowButtons = screen.getAllByRole('button', { name: /Auto tag|Summarize/ })
    expect(flowButtons).toHaveLength(2)
    expect(flowButtons[0]).toHaveAttribute('aria-pressed', 'true')
    expect(flowButtons[1]).toHaveAttribute('aria-pressed', 'false')

    // Clicking inside keeps the menu open; outside pointer closes it.
    fireEvent.mouseDown(screen.getByText('Flows on this item', { selector: 'div' }))
    expect(screen.getByText('Summarize')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByText('Summarize')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(screen.getByText('Summarize')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('Summarize')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    let resolveToggle!: () => void
    mocks.setObjectFlowEnabled.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveToggle = resolve
      }),
    )
    fireEvent.click(screen.getByText('Summarize'))
    expect(mocks.setObjectFlowEnabled).toHaveBeenCalledWith({
      data: { kind: 'idea', id: 'i1', flowId: 'f2', enabled: true, workspaceId: 'ws-1' },
    })
    expect(screen.getByText('Summarize').closest('button')).toBeDisabled()
    expect(screen.getByText('Summarize').closest('button')).toHaveAttribute('aria-pressed', 'true')
    await act(async () => {
      resolveToggle()
      await Promise.resolve()
    })
    expect(screen.getByText('Summarize').closest('button')).not.toBeDisabled()

    // Failure reverts the optimistic state.
    mocks.setObjectFlowEnabled.mockRejectedValueOnce(new Error('nope'))
    await act(async () => {
      fireEvent.click(screen.getByText('Auto tag'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Auto tag').closest('button')).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(mocks.setObjectFlowEnabled).toHaveBeenCalledTimes(2))
  })
})
