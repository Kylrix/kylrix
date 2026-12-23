// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  renderMarkdownHtml: vi.fn(),
}))

vi.mock('../../lib/markdown', () => ({
  renderMarkdownHtml: mocks.renderMarkdownHtml,
}))

import { MarkdownContent } from './MarkdownContent'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('MarkdownContent', () => {
  it('renders nothing when markdown produces no html', () => {
    mocks.renderMarkdownHtml.mockReturnValue('')
    const { container } = render(<MarkdownContent content={null} />)
    expect(container.firstChild).toBeNull()
    expect(mocks.renderMarkdownHtml).toHaveBeenCalledWith(null)
  })

  it('renders html with default and custom class names', () => {
    mocks.renderMarkdownHtml.mockReturnValue('<p>Hello</p>')
    const { container, rerender } = render(<MarkdownContent content="Hello" />)
    const first = container.firstElementChild as HTMLElement
    expect(first.className).toBe('kylrix-markdown')
    expect(first.innerHTML).toBe('<p>Hello</p>')

    rerender(<MarkdownContent content="Hello" className="custom" />)
    expect((container.firstElementChild as HTMLElement).className).toBe('kylrix-markdown custom')
  })
})
