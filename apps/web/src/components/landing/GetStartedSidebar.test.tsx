// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GetStartedSidebar } from './GetStartedSidebar'

const writeText = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  writeText.mockReset()
  writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('GetStartedSidebar', () => {
  it('selects cloud plans, copies snippets, and closes', async () => {
    const onClose = vi.fn()
    const onContinue = vi.fn()
    render(
      <GetStartedSidebar
        initialPlan="pro"
        mcpUri="https://kylrix.tech/mcp"
        onClose={onClose}
        onContinue={onContinue}
      />,
    )

    expect(screen.getByRole('button', { name: 'Continue with Pro Workspace' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('Free').closest('button')!)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Free Workspace' }))
    fireEvent.click(screen.getByText('Teams').closest('button')!)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Teams Workspace' }))
    expect(onContinue.mock.calls.map((call) => call[0])).toEqual(['free', 'teams'])

    const copyButtons = screen.getAllByRole('button', { name: 'Copy' })
    await act(async () => {
      fireEvent.click(copyButtons[0])
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenLastCalledWith('https://kylrix.tech/mcp')
    await act(async () => {
      fireEvent.click(copyButtons[1])
      await Promise.resolve()
    })
    expect(writeText.mock.calls.at(-1)![0]).toContain('kylrix setup --agent')
    expect(screen.getAllByText('Copied').length).toBe(1)
    act(() => {
      vi.advanceTimersByTime(1800)
    })
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('renders self-host mode, copies docker command, and toggles back to cloud', async () => {
    const onContinue = vi.fn()
    render(
      <GetStartedSidebar
        initialPlan="selfhost"
        mcpUri="https://kylrix.tech/mcp"
        onClose={vi.fn()}
        onContinue={onContinue}
      />,
    )

    expect(screen.queryByRole('button', { name: /Continue with/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Single-Container Docker Boot/)).toBeInTheDocument()
    const dockerCopy = screen.getByRole('button', { name: 'Copy' })
    writeText.mockRejectedValueOnce(new Error('blocked'))
    await act(async () => {
      fireEvent.click(dockerCopy)
      await Promise.resolve()
    })
    expect(writeText.mock.calls.at(-1)![0]).toContain('docker run')
    expect(screen.getByText('Copied')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cloud + MCP Quickstart' }))
    expect(screen.getByRole('button', { name: 'Continue with Free Workspace' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Self-Host on Docker' }))
    expect(screen.getByText('Single-Container Docker Boot')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })
})
