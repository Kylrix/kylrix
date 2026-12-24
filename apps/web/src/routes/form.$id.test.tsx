// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {},
  getCurrentSession: vi.fn(),
  getPublicForm: vi.fn(),
  submitFormResponse: vi.fn(),
  listObjectComments: vi.fn(),
  pageHead: vi.fn((args: Record<string, unknown>) => ({ kind: 'head', ...args })),
  plainExcerpt: vi.fn((value: string | null | undefined, fallback: string, max: number) =>
    value ? String(value).slice(0, max) : fallback,
  ),
  ogImageUrl: vi.fn((args: { kind: string; id: string }) => `og:${args.kind}:${args.id}`),
  workspaceBar: vi.fn(),
  unavailable: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
  }),
}))

vi.mock('../lib/site-meta', () => ({
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
  ogImageUrl: mocks.ogImageUrl,
}))

vi.mock('../components/comments/ObjectComments', () => ({
  ObjectComments: (props: Record<string, unknown>) => (
    <div data-testid="object-comments" data-props={JSON.stringify(props)} />
  ),
}))

vi.mock('../components/share/SharedPageShell', () => ({
  SharedPageShell: ({ signedIn, children }: { signedIn: boolean; children: ReactNode }) => (
    <div data-testid="shared-shell" data-signed-in={String(signedIn)}>
      {children}
    </div>
  ),
  SharedUnavailable: ({
    title,
    description,
    icon,
  }: {
    title: string
    description: string
    icon: ReactNode
  }) => (
    <div data-testid="shared-unavailable">
      {icon}
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}))

vi.mock('../components/share/SharedWorkspaceBar', () => ({
  SharedWorkspaceBar: (props: Record<string, unknown>) => {
    mocks.workspaceBar(props)
    return <div data-testid="workspace-bar" />
  },
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => (
    <div data-testid="markdown">{content}</div>
  ),
}))

vi.mock('../server/forms', () => ({
  getPublicForm: mocks.getPublicForm,
  submitFormResponse: mocks.submitFormResponse,
}))

vi.mock('../server/comments', () => ({
  listObjectComments: mocks.listObjectComments,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './form.$id'

const field = (overrides: Record<string, unknown> = {}) => ({
  id: 'f1',
  label: 'Question',
  type: 'text',
  required: false,
  options: [] as string[],
  ...overrides,
})

const form = (overrides: Record<string, unknown> = {}) => ({
  id: 'form1',
  title: 'Survey',
  description: 'Tell us what you think',
  isClosed: false,
  fields: [],
  ...overrides,
})

const fieldInput = () =>
  screen.getByPlaceholderText('Type your answer…') as HTMLInputElement | HTMLTextAreaElement

const wait = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.loaderData = {
    signedIn: true,
    form: form({ fields: [field()] }),
    comments: [{ id: 'c1' }],
  }
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.getPublicForm.mockResolvedValue(form())
  mocks.submitFormResponse.mockResolvedValue(undefined)
  mocks.listObjectComments.mockResolvedValue([])
  if (!HTMLFormElement.prototype.requestSubmit) {
    HTMLFormElement.prototype.requestSubmit = function requestSubmit() {
      this.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    }
  }
})

afterEach(() => {
  vi.useRealTimers()
})

describe('public form loader and head', () => {
  it('loads session, form, and comments with fallback handling', async () => {
    mocks.getPublicForm.mockResolvedValueOnce(form({ id: 'form9' }))
    mocks.listObjectComments.mockResolvedValueOnce([{ id: 'c1' }])
    await expect((Route as any).loader({ params: { id: 'form9' } })).resolves.toEqual({
      signedIn: true,
      form: form({ id: 'form9' }),
      comments: [{ id: 'c1' }],
    })
    expect(mocks.listObjectComments).toHaveBeenCalledWith({
      data: { targetType: 'form', targetId: 'form9' },
    })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('session'))
    mocks.getPublicForm.mockResolvedValueOnce(form({ id: 'form8' }))
    mocks.listObjectComments.mockRejectedValueOnce(new Error('comments'))
    await expect((Route as any).loader({ params: { id: 'form8' } })).resolves.toEqual({
      signedIn: false,
      form: form({ id: 'form8' }),
      comments: [],
    })

    mocks.getPublicForm.mockRejectedValueOnce(new Error('closed'))
    mocks.listObjectComments.mockReset()
    await expect((Route as any).loader({ params: { id: 'bad' } })).resolves.toEqual({
      signedIn: true,
      form: null,
      comments: [],
    })
    expect(mocks.listObjectComments).not.toHaveBeenCalled()
  })

  it('builds head metadata with form and fallback values', () => {
    (Route as any).head({
      loaderData: { form: form({ title: 'Feedback', description: 'Share thoughts' }) },
      params: { id: 'form1' },
    })
    expect(mocks.pageHead).toHaveBeenLastCalledWith({
      title: 'Feedback · Kylrix',
      description: 'Share thoughts',
      path: '/form/form1',
      image: 'og:form:form1',
      imageAlt: 'Feedback',
      type: 'article',
    })

    ;(Route as any).head({
      loaderData: { form: form({ title: '', description: '' }) },
      params: { id: 'form2' },
    })
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Form · Kylrix',
        description: 'A public form on Kylrix.',
        imageAlt: 'Form',
      }),
    )

    ;(Route as any).head({ loaderData: null, params: { id: 'x' } })
    expect(mocks.pageHead).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Form · Kylrix',
        description: 'A public form on Kylrix.',
        image: 'og:form:x',
      }),
    )
  })
})

describe('public form page states', () => {
  it('renders unavailable, closed, and empty form states', () => {
    mocks.loaderData = { signedIn: false, form: null, comments: [] }
    const unavailable = render(<RouteComponent />)
    expect(screen.getByText('This form is not open')).toBeInTheDocument()
    expect(
      screen.getByText('It may be a draft, closed, or the link is wrong.'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('shared-shell')).toHaveAttribute('data-signed-in', 'false')
    unavailable.unmount()

    mocks.loaderData = {
      signedIn: true,
      form: form({ isClosed: true }),
      comments: [],
    }
    const closed = render(<RouteComponent />)
    expect(screen.getByText('This form is closed')).toBeInTheDocument()
    expect(screen.getByText('The owner is no longer accepting responses.')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-bar')).toBeInTheDocument()
    closed.unmount()

    mocks.loaderData = {
      signedIn: true,
      form: form({ title: 'Empty Form', description: 'Details' }),
      comments: [],
    }
    const empty = render(<RouteComponent />)
    expect(screen.getByRole('heading', { name: 'Empty Form' })).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('Details')
    expect(screen.getByText('This form has no questions yet.')).toBeInTheDocument()
    expect(screen.getByTestId('object-comments')).toBeInTheDocument()
    empty.unmount()

    mocks.loaderData = {
      signedIn: true,
      form: form({ title: 'Empty Form', description: '' }),
      comments: [],
    }
    render(<RouteComponent />)
    expect(screen.queryByTestId('markdown')).not.toBeInTheDocument()
    expect(mocks.workspaceBar).toHaveBeenLastCalledWith(
      expect.objectContaining({
        objectType: 'form',
        itemData: expect.objectContaining({ status: 'Open', fields: [] }),
      }),
    )
  })

  it('validates required questions, clears errors, and switches questions', () => {
    mocks.loaderData = {
      signedIn: true,
      form: form({
        fields: [
          field({ id: 'name', label: 'Name', required: true }),
          field({ id: 'note', label: 'Note', type: 'long_text' }),
        ],
      }),
      comments: [],
    }
    render(<RouteComponent />)
    expect(screen.getByText('Required question')).toBeInTheDocument()
    fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form')!)
    expect(screen.getByText('Please answer “Name”')).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()

    fireEvent.change(fieldInput(), { target: { value: '  Ada  ' } })
    expect(screen.queryByText('Please answer “Name”')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Optional question')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Survey' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(fieldInput()).toHaveValue('  Ada  ')
  })

  it('auto-advances choice fields, clears stale timers, and submits the last choice', async () => {
    vi.useFakeTimers()
    mocks.loaderData = {
      signedIn: true,
      form: form({
        fields: [
          field({ id: 'pick', label: 'Pick', type: 'radio', required: true, options: ['A', 'B'] }),
          field({ id: 'choose', label: 'Choose', type: 'select', options: ['X', 'Y'] }),
        ],
      }),
      comments: [],
    }
    render(<RouteComponent />)
    fireEvent.click(screen.getByRole('button', { name: 'B' }))
    fireEvent.click(screen.getByRole('button', { name: 'A' }))
    await act(async () => {
      vi.advanceTimersByTime(320)
    })
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'X' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Y' }))
    await act(async () => {
      vi.advanceTimersByTime(320)
      await wait()
    })
    expect(mocks.submitFormResponse).toHaveBeenCalledWith({
      data: {
        formId: 'form1',
        answers: { pick: 'A', choose: 'Y' },
      },
    })
    expect(screen.getByText("Thanks — you're all set")).toBeInTheDocument()
    expect(screen.queryByTestId('object-comments')).not.toBeInTheDocument()
  })

  it('cancels queued choice advances on back and clears errors on back', async () => {
    vi.useFakeTimers()
    mocks.loaderData = {
      signedIn: true,
      form: form({
        fields: [
          field({ id: 'first', label: 'First' }),
          field({ id: 'pick', label: 'Pick', type: 'radio', required: true, options: ['A'] }),
        ],
      }),
      comments: [],
    }
    render(<RouteComponent />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    fireEvent.submit(screen.getByRole('button', { name: 'Submit' }).closest('form')!)
    expect(screen.getByText('Please answer “Pick”')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.queryByText('Please answer “Pick”')).not.toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'A' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await act(async () => {
      vi.advanceTimersByTime(320)
      await wait()
    })
    expect(mocks.submitFormResponse).not.toHaveBeenCalled()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
  })

  it('toggles multi-select checkbox fields', () => {
    mocks.loaderData = {
      signedIn: true,
      form: form({
        fields: [
          field({
            id: 'colors',
            label: 'Colors',
            type: 'checkbox',
            options: ['', 'Red', 'Blue'],
          }),
        ],
      }),
      comments: [],
    }
    render(<RouteComponent />)
    fireEvent.click(screen.getByRole('button', { name: '' }))
    fireEvent.click(screen.getByRole('button', { name: 'Red' }))
    fireEvent.click(screen.getByRole('button', { name: 'Blue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Red' }))
    expect(screen.getByRole('button', { name: 'Blue' })).toHaveClass('border-[#6366F1]')
    expect(screen.getByRole('button', { name: 'Red' })).not.toHaveClass('border-[#6366F1]')
  })

  it('renders field control variants and keyboard submit behavior', async () => {
    const variants: Array<Record<string, unknown>> = [
      { type: 'email', label: 'Email', description: '' },
      { type: 'number', label: 'Number' },
      { type: 'date', label: 'Date' },
      { type: 'url', label: 'URL' },
      { type: 'text', label: 'Text' },
      { type: 'select', label: 'Empty Select', options: [] },
      { type: 'checkbox', label: 'Empty Check', options: [] },
    ]
    for (const variant of variants) {
      mocks.loaderData = {
        signedIn: true,
        form: form({
          description: variant.description === '' ? '' : 'Tell us what you think',
          fields: [field({ ...variant, description: undefined })],
        }),
        comments: [],
      }
      mocks.submitFormResponse.mockClear()
      const view = render(<RouteComponent />)
      const input = fieldInput()
      expect(input.tagName).toBe('INPUT')
      expect((input as HTMLInputElement).type).toBe(
        variant.type === 'email' ||
          variant.type === 'number' ||
          variant.type === 'date' ||
          variant.type === 'url'
          ? String(variant.type)
          : 'text',
      )
      input.focus()
      fireEvent.keyDown(input, { key: 'a' })
      expect(mocks.submitFormResponse).not.toHaveBeenCalled()
      fireEvent.keyDown(input, { key: 'Enter' })
      await wait()
      view.unmount()
    }
  })

  it('handles textarea and long text keyboard shortcuts and plain keys', async () => {
    mocks.loaderData = {
      signedIn: true,
      form: form({
        fields: [
          field({ id: 'area', label: 'Area', type: 'textarea' }),
          field({ id: 'long', label: 'Long', type: 'long_text' }),
        ],
      }),
      comments: [],
    }
    render(<RouteComponent />)
    const first = fieldInput()
    expect(first.tagName).toBe('TEXTAREA')
    fireEvent.change(first, { target: { value: 'Some notes' } })
    expect(first).toHaveValue('Some notes')
    fireEvent.keyDown(first, { key: 'a', metaKey: true })
    fireEvent.keyDown(first, { key: 'Enter' })
    expect(mocks.submitFormResponse).not.toHaveBeenCalled()
    fireEvent.keyDown(first, { key: 'Enter', metaKey: true })
    await wait()
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Long')).toBeInTheDocument()
    const second = fieldInput() as HTMLTextAreaElement
    expect(second.tagName).toBe('TEXTAREA')
    fireEvent.keyDown(second, { key: 'Enter', ctrlKey: true })
    await wait()
    expect(mocks.submitFormResponse).toHaveBeenCalledTimes(1)
  })

  it('shows submit errors, supports busy guard, and resets for another response', async () => {
    mocks.loaderData = {
      signedIn: true,
      form: form({ fields: [field({ id: 'answer', label: 'Answer' })] }),
      comments: [{ id: 'c1' }],
    }
    mocks.submitFormResponse.mockRejectedValueOnce(new Error('Form is closed'))
    render(<RouteComponent />)
    fireEvent.change(fieldInput(), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    await wait()
    expect(screen.getByText('Form is closed')).toBeInTheDocument()

    mocks.submitFormResponse.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    await wait()
    expect(screen.getByText('Could not submit the form')).toBeInTheDocument()

    let resolveSubmit!: () => void
    mocks.submitFormResponse.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveSubmit = resolve
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled()
    // Enter while busy must not submit a second time.
    fireEvent.keyDown(fieldInput(), { key: 'Enter' })
    await wait()
    expect(mocks.submitFormResponse).toHaveBeenCalledTimes(3)

    await act(async () => {
      resolveSubmit()
      await wait()
    })
    expect(screen.getByText("Thanks — you're all set")).toBeInTheDocument()
    expect(screen.getByText('Your response to Survey was saved.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Submit another response' }))
    expect(screen.getByText('1 of 1')).toBeInTheDocument()
    expect(fieldInput()).toHaveValue('')
    expect(screen.getByTestId('object-comments')).toBeInTheDocument()
  })
})
