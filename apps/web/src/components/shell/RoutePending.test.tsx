// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RoutePending } from './RoutePending'

describe('RoutePending', () => {
  it('renders a busy placeholder grid', () => {
    const { container } = render(<RoutePending />)
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true')
    expect(container.firstElementChild).toHaveAttribute('aria-live', 'polite')
    expect(container.querySelectorAll('.h-36')).toHaveLength(6)
  })
})
