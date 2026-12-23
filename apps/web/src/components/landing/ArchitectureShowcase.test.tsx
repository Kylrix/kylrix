// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ArchitectureShowcase } from './ArchitectureShowcase'

describe('ArchitectureShowcase', () => {
  it('renders the architecture, vault, sync layers, and deployment modes', () => {
    render(<ArchitectureShowcase />)
    expect(
      screen.getByRole('heading', { name: /Built like an engineering instrument/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('01. Client-Encrypted Vault')).toBeInTheDocument()
    expect(screen.getByText('01. Clients')).toBeInTheDocument()
    expect(screen.getByText('02. Local Engine')).toBeInTheDocument()
    expect(screen.getByText('03. Durable Sync')).toBeInTheDocument()
    expect(screen.getByText('Cloud Edge')).toBeInTheDocument()
    expect(screen.getByText('Self-Host Container')).toBeInTheDocument()
    expect(screen.getAllByText('Reconciled').length).toBeGreaterThan(0)
  })
})
