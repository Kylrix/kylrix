// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkflowExplorer } from './WorkflowExplorer'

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

describe('WorkflowExplorer', () => {
  it('switches personas and deployment modes, edits proxy domain, and copies commands', async () => {
    render(<WorkflowExplorer mcpUri="https://kylrix.tech/mcp" />)

    expect(screen.getByText('For Solo Builders')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'For Engineering Teams' }))
    expect(
      screen.getByText(
        'Share persistent agent memory and rotated secrets without slack-pasting credentials.',
      ),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'For Security & Infra' }))
    expect(screen.getByText('36 API Scopes')).toBeInTheDocument()

    const copy = screen.getByRole('button', { name: 'Copy Endpoint' })
    await act(async () => {
      fireEvent.click(copy)
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenLastCalledWith('https://kylrix.tech/mcp')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1800)
    })
    expect(screen.getByRole('button', { name: 'Copy Endpoint' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'CLI (Optional)' }))
    expect(screen.getByText('Copy Command')).toBeInTheDocument()
    expect(screen.getByText(/kylrix setup --agent/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Docker (SQLite)' }))
    expect(screen.getByText(/docker run -d --name kylrix/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'One-Command Self-Host' }))
    expect(screen.getByText('./selfhost.sh')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'HTTPS + Caddy' }))
    const domain = screen.getByLabelText('Target Domain for Automatic Caddy TLS')
    expect(screen.getByText('./selfhost.sh --proxy --domain vault.acme.dev')).toBeInTheDocument()
    fireEvent.change(domain, { target: { value: 'secrets.example.com' } })
    expect(
      screen.getByText('./selfhost.sh --proxy --domain secrets.example.com'),
    ).toBeInTheDocument()
    fireEvent.change(domain, { target: { value: '' } })
    expect(screen.getByText('./selfhost.sh --proxy --domain vault.acme.dev')).toBeInTheDocument()

    writeText.mockRejectedValueOnce(new Error('blocked'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Command' }))
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenLastCalledWith('./selfhost.sh --proxy --domain vault.acme.dev')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })
})
