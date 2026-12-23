// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ObjectSidebarContext, useObjectSidebar } from './object-sidebar-context'

function Consumer() {
  const value = useObjectSidebar()
  return <span data-testid="kind">{value.openDetail ? 'ready' : 'missing'}</span>
}

describe('object sidebar context', () => {
  it('provides the context value to consumers', () => {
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
    expect(screen.getByTestId('kind')).toHaveTextContent('ready')
  })

  it('throws when used outside a provider', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect(() => render(<Consumer />)).toThrow(
        'useObjectSidebar must be used inside ObjectSidebarProvider',
      )
    } finally {
      error.mockRestore()
    }
  })
})
