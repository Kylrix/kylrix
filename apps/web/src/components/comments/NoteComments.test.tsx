// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn(),
  addNoteComment: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
  Link: ({ to, params, children }: { to: string; params?: { username?: string }; children: ReactNode }) => (
    <a href={`${to}/${params?.username ?? ''}`}>{children}</a>
  ),
}))

vi.mock('../../server/comments', () => ({
  addNoteComment: mocks.addNoteComment,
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
      aria-label="comment editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

import { NoteComments } from './NoteComments'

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
  mocks.addNoteComment.mockResolvedValue(undefined)
})

describe('NoteComments', () => {
  it('renders empty, signed-out, and comment list states', () => {
    const { rerender } = render(
      <NoteComments noteId="n1" signedIn={false} comments={[]} />,
    )
    expect(screen.getByText('No comments yet. Start the conversation.')).toBeInTheDocument()
    expect(screen.getByText('Sign in to join the discussion.')).toBeInTheDocument()
    expect(screen.queryByLabelText('comment editor')).not.toBeInTheDocument()

    rerender(
      <NoteComments
        noteId="n1"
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
    expect(screen.getByLabelText('comment editor')).toBeInTheDocument()
  })

  it('submits comments, handles busy, and clears the draft', async () => {
    let resolveComment!: () => void
    mocks.addNoteComment.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveComment = resolve
      }),
    )
    const { container } = render(
      <NoteComments noteId="n1" signedIn={true} comments={[]} />,
    )
    const editor = screen.getByLabelText('comment editor')
    const form = container.querySelector('form') as HTMLFormElement

    // Empty submit is ignored.
    fireEvent.submit(form)
    expect(mocks.addNoteComment).not.toHaveBeenCalled()

    fireEvent.change(editor, { target: { value: '  Nice post  ' } })
    const submit = screen.getByRole('button', { name: /Post/ })
    expect(submit).not.toBeDisabled()
    fireEvent.submit(form)
    expect(mocks.addNoteComment).toHaveBeenCalledWith({
      data: { noteId: 'n1', content: 'Nice post' },
    })
    expect(submit).toBeDisabled()

    // Submitting while busy is ignored.
    fireEvent.submit(form)
    expect(mocks.addNoteComment).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveComment()
      await Promise.resolve()
    })
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledTimes(1))
    expect(editor).toHaveValue('')
    expect(submit).toBeDisabled()
  })

  it('shows Error messages and generic failures', async () => {
    mocks.addNoteComment.mockRejectedValueOnce(new Error('Network down'))
    render(<NoteComments noteId="n1" signedIn={true} comments={[]} />)
    const editor = screen.getByLabelText('comment editor')
    fireEvent.change(editor, { target: { value: 'First' } })
    await act(async () => {
      fireEvent.submit(editor.closest('form')!)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Network down')).toBeInTheDocument()

    mocks.addNoteComment.mockRejectedValueOnce('bad')
    fireEvent.change(editor, { target: { value: 'Second' } })
    await act(async () => {
      fireEvent.submit(editor.closest('form')!)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not post the comment')).toBeInTheDocument()
  })
})
