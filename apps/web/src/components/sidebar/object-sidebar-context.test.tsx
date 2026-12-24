// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ObjectSidebarContext, useObjectSidebar } from './object-sidebar-context'

function Consumer() {
  const value = useObjectSidebar()
  return <div>{typeof value.openDetail === 'function' ? 'available' : 'missing'}</div>
}

describe('useObjectSidebar', () => {
  it('returns the provided context value', () => {
    const value = {
      openDetail: vi.fn(),
      openCollaboratorKeys: vi.fn(),
      openEnvPrune: vi.fn(),
      confirmDelete: vi.fn(),
    }
    render(
      <ObjectSidebarContext.Provider value={value}>
        <Consumer />
      </ObjectSidebarContext.Provider>,
    )
    expect(screen.getByText('available')).toBeInTheDocument()
  })

  it('throws outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Consumer />)).toThrow(
      'useObjectSidebar must be used inside ObjectSidebarProvider',
    )
    spy.mockRestore()
  })
})
