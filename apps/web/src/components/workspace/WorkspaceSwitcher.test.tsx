// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  useWorkspace: vi.fn(),
}))

vi.mock('./WorkspaceProvider', () => ({
  useWorkspace: mocks.useWorkspace,
}))

import { WorkspaceSwitcher } from './WorkspaceSwitcher'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useWorkspace.mockReturnValue({
    active: null,
    defaultWorkspaceName: 'Personal',
  })
})

describe('WorkspaceSwitcher', () => {
  it('renders the personal fallback and responds to clicks', () => {
    const onOpen = vi.fn()
    render(<WorkspaceSwitcher collapsed={false} open={true} onOpen={onOpen} />)
    const button = screen.getByRole('button', {
      name: 'Workspace: Personal. Open workspace switcher.',
    })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Personal workspace')).toBeInTheDocument()
    expect(button.className).toContain('border-white/[0.2]')
    fireEvent.click(button)
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('renders a collapsed agentic workspace', () => {
    mocks.useWorkspace.mockReturnValue({
      active: { name: 'Agents Hub', isAgentic: true, isPersonal: false, role: 'owner' },
      defaultWorkspaceName: 'Fallback',
    })
    render(<WorkspaceSwitcher collapsed={true} onOpen={() => undefined} />)
    const button = screen.getByRole('button', {
      name: 'Workspace: Agents Hub. Open workspace switcher.',
    })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button.className).toContain('justify-center p-1')
    expect(screen.queryByText('Agent workspace')).not.toBeInTheDocument()
  })

  it('labels personal workspaces by ownership and generic workspaces', () => {
    mocks.useWorkspace.mockReturnValue({
      active: { name: 'Mine', isAgentic: false, isPersonal: true, role: 'owner' },
      defaultWorkspaceName: 'Fallback',
    })
    const { rerender } = render(<WorkspaceSwitcher collapsed={false} onOpen={() => undefined} />)
    expect(screen.getByText('Personal workspace')).toBeInTheDocument()
    expect(screen.getByText('Mine')).toBeInTheDocument()

    mocks.useWorkspace.mockReturnValue({
      active: { name: 'Shared', isAgentic: false, isPersonal: true, role: 'member' },
      defaultWorkspaceName: 'Fallback',
    })
    rerender(<WorkspaceSwitcher collapsed={false} open={true} onOpen={() => undefined} />)
    expect(screen.getByText('Shared personal workspace')).toBeInTheDocument()

    mocks.useWorkspace.mockReturnValue({
      active: { name: 'Team', isAgentic: false, isPersonal: false, role: 'member' },
      defaultWorkspaceName: 'Fallback',
    })
    rerender(<WorkspaceSwitcher collapsed={false} onOpen={() => undefined} />)
    expect(screen.getByText('Workspace')).toBeInTheDocument()

    mocks.useWorkspace.mockReturnValue({
      active: { name: '', isAgentic: false, isPersonal: false, role: 'member' },
      defaultWorkspaceName: '',
    })
    rerender(<WorkspaceSwitcher collapsed={false} onOpen={() => undefined} />)
    expect(screen.getByText('W')).toBeInTheDocument()
  })
})
