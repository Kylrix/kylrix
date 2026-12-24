// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn(),
  addObjectComment: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
  Link: ({ to, params, children }: { to: string; params?: { username?: string }; children: ReactNode }) => (
    <a href={`${to}/${params?.username ?? ''}`}>{children}</a>
  ),
}))

vi.mock('../../server/comments', () => ({
  addObjectComment: mocks.addObjectComment,
}))

vi.mock('../../lib/format', () => ({
  formatRelativeTime: (value: string) => `time:${value}`,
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
      aria-label="object comment editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

import { ObjectComments } from './ObjectComments'

const comment = (overrides: Record<string, unknown> = {}) => ({
  id: 'c1',
  author: 'Ada',
  authorUsername: 'ada',
  content: 'Hello',
  createdAt: '2024-01-01',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.addObjectComment.mockResolvedValue(undefined)
})

describe('ObjectComments', () => {
  it('renders empty, signed-out, and comment list states', () => {
    const { rerender } = render(
      <ObjectComments targetType="goal" targetId="g1" signedIn={false} comments={[]} />,
    )
    expect(screen.getByText('No comments yet. Start the conversation.')).toBeInTheDocument()
    expect(screen.getByText('Sign in to join the discussion.')).toBeInTheDocument()

    rerender(
      <ObjectComments
        targetType="goal"
        targetId="g1"
        signedIn={true}
        comments={[
          comment(),
          comment({ id: 'c2', author: 'Lin', authorUsername: null, content: 'Second' }),
        ]}
      />,
    )
    expect(screen.getByText('(2)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ada' })).toHaveAttribute('href', '/u/$username/ada')
    expect(screen.getByText('Lin')).toBeInTheDocument()
    expect(screen.getAllByText('time:2024-01-01')).toHaveLength(2)
    expect(screen.getByLabelText('Post comment')).toBeInTheDocument()
  })

  it('submits comments, guards empty/busy submits, and clears draft', async () => {
    let resolveComment!: () => void
    mocks.addObjectComment.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveComment = resolve
      }),
    )
    const { container } = render(
      <ObjectComments targetType={"idea" as any} targetId="i1" signedIn={true} comments={[]} />,
    )
    const editor = screen.getByLabelText('object comment editor')
    const form = container.querySelector('form') as HTMLFormElement
    fireEvent.submit(form)
    expect(mocks.addObjectComment).not.toHaveBeenCalled()

    fireEvent.change(editor, { target: { value: '  Object note  ' } })
    fireEvent.submit(form)
    expect(mocks.addObjectComment).toHaveBeenCalledWith({
      data: { targetType: 'idea', targetId: 'i1', content: 'Object note' },
    })
    fireEvent.submit(form)
    expect(mocks.addObjectComment).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveComment()
      await Promise.resolve()
    })
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledTimes(1))
    expect(editor).toHaveValue('')
  })

  it('shows Error messages and generic failures', async () => {
    mocks.addObjectComment.mockRejectedValueOnce(new Error('Server error'))
    render(<ObjectComments targetType="event" targetId="e1" signedIn={true} comments={[]} />)
    const editor = screen.getByLabelText('object comment editor')
    fireEvent.change(editor, { target: { value: 'First' } })
    await act(async () => {
      fireEvent.submit(editor.closest('form')!)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Server error')).toBeInTheDocument()

    mocks.addObjectComment.mockRejectedValueOnce('bad')
    fireEvent.change(editor, { target: { value: 'Second' } })
    await act(async () => {
      fireEvent.submit(editor.closest('form')!)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not post the comment')).toBeInTheDocument()
  })
})
