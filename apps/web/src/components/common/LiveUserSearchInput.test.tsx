// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  hook: vi.fn(),
  args: [] as unknown[],
}))

vi.mock('../../lib/local-first/user-search', () => ({
  useLiveUserSearch: (...args: unknown[]) => {
    mocks.args = args
    return mocks.hook(args[0])
  },
}))

vi.mock('./IdentityAvatar', () => ({
  IdentityAvatar: ({ src, userId }: { src?: string | null; userId?: string }) => (
    <span data-testid="avatar" data-src={src ?? ''} data-user={userId} />
  ),
}))

import { LiveUserSearchInput } from './LiveUserSearchInput'

const user = (overrides: Record<string, unknown> = {}) => ({
  id: 'u1',
  name: 'Ada Lovelace',
  username: 'ada',
  image: 'https://img/ada.png',
  updatedAt: '2024-01-01',
  isSelf: false,
  ...overrides,
})

const defaultHook = (overrides: Record<string, unknown> = {}) => ({
  results: [],
  loading: false,
  error: null,
  query: 'al',
  minLength: 2,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.args = []
  mocks.hook.mockReturnValue(defaultHook())
})

function Harness({
  initial = '',
  onSelect = vi.fn(),
  ...props
}: {
  initial?: string
  onSelect?: (value: unknown) => void
  disabled?: boolean
  maxResults?: number
  className?: string
}) {
  const [value, setValue] = useState(initial)
  return (
    <LiveUserSearchInput
      id="search"
      value={value}
      onChange={setValue}
      onSelect={onSelect}
      {...props}
    />
  )
}

describe('LiveUserSearchInput', () => {
  it('is hidden for empty or whitespace values and forwards hook options', () => {
    mocks.hook.mockReturnValue(defaultHook({ loading: true }))
    const { container } = render(<Harness initial="   " disabled maxResults={3} className="extra" />)
    expect(mocks.args).toEqual(['   ', { limit: 3, enabled: false }])
    expect(screen.queryByText('Searching live accounts…')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Clear search')).not.toBeInTheDocument()
    expect(container.firstChild).toHaveClass('extra')
  })

  it('shows loading state while searching and clear button once idle', () => {
    mocks.hook.mockReturnValue(defaultHook({ loading: true }))
    const { rerender } = render(
      <LiveUserSearchInput id="search" value="al" onChange={vi.fn()} onSelect={vi.fn()} />,
    )
    expect(screen.getByText('Searching live accounts…')).toBeInTheDocument()
    expect(screen.queryByLabelText('Clear search')).not.toBeInTheDocument()

    mocks.hook.mockReturnValue(defaultHook({ loading: false }))
    const onChange = vi.fn()
    rerender(
      <LiveUserSearchInput id="search" value="al" onChange={onChange} onSelect={vi.fn()} />,
    )
    fireEvent.click(screen.getByLabelText('Clear search'))
    expect(onChange).toHaveBeenCalledWith('')
  })

  it('supports query length hints, empty results, and error messages', () => {
    mocks.hook.mockReturnValue(defaultHook({ query: 'a', minLength: 2 }))
    const { rerender } = render(
      <LiveUserSearchInput value="a" onChange={vi.fn()} onSelect={vi.fn()} />,
    )
    expect(screen.getByText('Keep typing to search accounts.')).toBeInTheDocument()

    mocks.hook.mockReturnValue(defaultHook({ query: 'al', minLength: 2 }))
    rerender(<LiveUserSearchInput value="  al  " onChange={vi.fn()} onSelect={vi.fn()} />)
    expect(
      screen.getByText('No accounts match “al”. You can still use an exact username or ID.'),
    ).toBeInTheDocument()

    mocks.hook.mockReturnValue(defaultHook({ error: 'Search failed' }))
    rerender(<LiveUserSearchInput value="al" onChange={vi.fn()} onSelect={vi.fn()} />)
    expect(screen.getByText('Search failed')).toBeInTheDocument()
  })

  it('renders results with badges, selection, hover, and error footer', () => {
    mocks.hook.mockReturnValue(
      defaultHook({
        results: [
          user({ id: 'u1', name: 'Ada', username: 'ada', isSelf: true }),
          user({ id: 'u2', name: 'Grace', username: null, image: null }),
        ],
        error: 'Partial failure',
      }),
    )
    const onSelect = vi.fn()
    const { rerender } = render(
      <LiveUserSearchInput value="al" onChange={vi.fn()} onSelect={onSelect} />,
    )
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getByText('@ada')).toBeInTheDocument()
    expect(screen.getByText('No username')).toBeInTheDocument()
    expect(screen.getByText('Partial failure')).toBeInTheDocument()
    const avatars = screen.getAllByTestId('avatar')
    expect(avatars[0]).toHaveAttribute('data-src', 'https://img/ada.png')
    expect(avatars[1]).toHaveAttribute('data-src', '')

    const buttons = screen.getAllByRole('button', { name: /Select/ })
    fireEvent.mouseEnter(buttons[1])
    expect(buttons[1].className).toContain('bg-[#6366F1]/[0.16]')
    fireEvent.click(buttons[1])
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'u2' }))
    expect(screen.queryByText('@ada')).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'al2' } })
    expect(screen.getByText('@ada')).toBeInTheDocument()
  })

  it('handles keyboard navigation, escape, and enter selection', () => {
    mocks.hook.mockReturnValue(
      defaultHook({
        results: [
          user({ id: 'u1', name: 'Ada' }),
          user({ id: 'u2', name: 'Grace', username: 'grace' }),
        ],
      }),
    )
    const onSelect = vi.fn()
    const onChange = vi.fn()
    render(<LiveUserSearchInput value="al" onChange={onChange} onSelect={onSelect} />)
    const input = screen.getByRole('textbox') as HTMLInputElement

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const buttons = () => screen.getAllByRole('button', { name: /Select/ })
    expect(buttons()[0].className).toContain('bg-[#6366F1]/[0.16]')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(buttons()[1].className).toContain('bg-[#6366F1]/[0.16]')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(buttons()[0].className).toContain('bg-[#6366F1]/[0.16]')

    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(buttons()[1].className).toContain('bg-[#6366F1]/[0.16]')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(buttons()[0].className).toContain('bg-[#6366F1]/[0.16]')

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }))
    expect(screen.queryByText('@ada')).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'new' } })
    expect(onChange).toHaveBeenCalledWith('new')
    expect(screen.getByText('@ada')).toBeInTheDocument()
    input.focus()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByText('@ada')).not.toBeInTheDocument()
    // Escape and arrows while hidden are no-ops until typing resumes.
    fireEvent.keyDown(input, { key: 'Escape' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.queryByRole('button', { name: /Select/ })).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'al2' } })

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(buttons()[0].className).toContain('bg-[#6366F1]/[0.16]')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(buttons()[1].className).toContain('bg-[#6366F1]/[0.16]')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(buttons()[1].className).toContain('bg-[#6366F1]/[0.16]')

    vi.mocked(mocks.hook).mockReturnValue(defaultHook({ results: [user()] }))
    fireEvent.keyDown(input, { key: 'Escape' })
    fireEvent.change(input, { target: { value: 'al' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('ignores arrows with no results and clamps active index when results shrink', () => {
    mocks.hook.mockReturnValue(defaultHook({ results: [] }))
    const { rerender } = render(
      <LiveUserSearchInput value="al" onChange={vi.fn()} onSelect={vi.fn()} />,
    )
    const input = screen.getByRole('textbox')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(screen.queryByRole('button', { name: /Select/ })).not.toBeInTheDocument()

    mocks.hook.mockReturnValue(
      defaultHook({ results: [user({ id: 'u1' }), user({ id: 'u2', name: 'Grace' })] }),
    )
    rerender(<LiveUserSearchInput value="al" onChange={vi.fn()} onSelect={vi.fn()} />)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('button', { name: /Select/ })[0].className).toContain(
      'bg-[#6366F1]/[0.16]',
    )
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('button', { name: /Select/ })[1].className).toContain(
      'bg-[#6366F1]/[0.16]',
    )

    mocks.hook.mockReturnValue(defaultHook({ results: [user({ id: 'u1' })] }))
    rerender(<LiveUserSearchInput value="al" onChange={vi.fn()} onSelect={vi.fn()} />)
    expect(screen.getAllByRole('button', { name: /Select/ })[0].className).toContain(
      'bg-[#6366F1]/[0.16]',
    )

    mocks.hook.mockReturnValue(defaultHook({ results: [] }))
    rerender(<LiveUserSearchInput value="al" onChange={vi.fn()} onSelect={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Select/ })).not.toBeInTheDocument()
  })

  it('uses controlled typing and supports selecting from the list', async () => {
    mocks.hook.mockReturnValue(defaultHook({ results: [user()] }))
    const onSelect = vi.fn()
    render(<Harness onSelect={onSelect} />)
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'al' } })
    await waitFor(() => expect(screen.getByText('@ada')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Select/ }))
    expect(onSelect).toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Clear search'))
    expect(input).toHaveValue('')
  })
})
