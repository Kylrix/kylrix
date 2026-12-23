// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HeroSection } from './HeroSection'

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

describe('HeroSection', () => {
  it('starts onboarding and copies MCP and CLI snippets', async () => {
    const onGetStarted = vi.fn()
    render(<HeroSection onGetStarted={onGetStarted} mcpUri="https://kylrix.tech/mcp" />)

    fireEvent.click(screen.getByRole('button', { name: /Start Free Workspace/ }))
    expect(onGetStarted).toHaveBeenCalledTimes(1)

    const mcpButton = screen.getByRole('button', { name: 'Copy instant MCP URI' })
    await act(async () => {
      fireEvent.click(mcpButton)
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenLastCalledWith('https://kylrix.tech/mcp')
    expect(mcpButton).toHaveTextContent('Copied')

    const cliButton = screen.getByRole('button', { name: 'Copy CLI setup commands' })
    await act(async () => {
      fireEvent.click(cliButton)
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenLastCalledWith(
      'npm install -g @kylrix/cli\nkylrix setup --agent',
    )
    expect(cliButton).toHaveTextContent('Copied')

    act(() => {
      vi.advanceTimersByTime(1800)
    })
    expect(mcpButton).toHaveTextContent('Copy')
    expect(cliButton).toHaveTextContent('Copy')
  })

  it('keeps the latest copy state when timers overlap and tolerates clipboard failures', async () => {
    render(<HeroSection onGetStarted={vi.fn()} mcpUri="https://kylrix.tech/mcp" />)
    const mcpButton = screen.getByRole('button', { name: 'Copy instant MCP URI' })
    const cliButton = screen.getByRole('button', { name: 'Copy CLI setup commands' })

    await act(async () => {
      fireEvent.click(mcpButton)
      await Promise.resolve()
    })
    writeText.mockRejectedValueOnce(new Error('blocked'))
    await act(async () => {
      fireEvent.click(cliButton)
      await Promise.resolve()
    })
    expect(cliButton).toHaveTextContent('Copied')

    act(() => {
      vi.advanceTimersByTime(1800)
    })
    expect(cliButton).toHaveTextContent('Copy')
  })
})
