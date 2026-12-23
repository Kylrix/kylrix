// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  SidebarCard,
  SidebarCharCount,
  SidebarClearButton,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarIconAction,
  SidebarLabel,
  SidebarPrimaryButton,
  SidebarStackHeader,
  SidebarTitleField,
  formatSidebarClock,
  formatSidebarDay,
  fromLocalInputValue,
  resolveAccent,
  sidebarAccentStyle,
  toDateInputValue,
  toLocalInputValue,
} from './SidebarChrome'

describe('SidebarChrome', () => {
  it('renders frame variants and interactions', () => {
    const onBack = vi.fn()
    const onClose = vi.fn()
    render(
      <SidebarFrame
        icon={<span>icon</span>}
        accent="#4f46e5"
        title="Title"
        titleAccessory={<span>accessory</span>}
        subtitle="Subtitle"
        onBack={onBack}
        onClose={onClose}
        headerActions={<button type="button">action</button>}
        footer={<div>footer</div>}
        dataSearchHit="hit"
      >
        body
      </SidebarFrame>,
    )
    expect(screen.getByText('Title')).toBeInTheDocument()
    expect(screen.getByText('accessory')).toBeInTheDocument()
    expect(screen.getByText('Subtitle')).toBeInTheDocument()
    expect(document.querySelector('[data-search-hit="hit"]')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)

    const minimal = render(
      <SidebarFrame title="Minimal">
        content
      </SidebarFrame>,
    )
    expect(screen.getAllByText('Minimal').length).toBe(1)
    minimal.unmount()
  })

  it('renders sidebar controls with their variants', () => {
    const onChange = vi.fn()
    const onClick = vi.fn()
    const api = { close: vi.fn() }
    render(
      <div>
        <SidebarLabel>Label</SidebarLabel>
        <SidebarTitleField
          value="My title"
          onChange={onChange}
          maxLength={20}
          auto
        />
        <SidebarTitleField
          value=""
          onChange={onChange}
          maxLength={10}
          placeholder="Placeholder"
          label="Custom"
        />
        <SidebarCard>Default card</SidebarCard>
        <SidebarCard className="extra">Custom card</SidebarCard>
        <SidebarClearButton onClick={onClick} label="Reset" />
        <SidebarClearButton onClick={onClick} disabled />
        <SidebarDoneButton onClick={onClick} />
        <SidebarDoneButton onClick={onClick} busy label="Save" accent="#10B981" />
        <SidebarDoneButton onClick={onClick} icon={false} type="submit" label="Submit" />
        <SidebarPrimaryButton onClick={onClick}>Primary</SidebarPrimaryButton>
        <SidebarPrimaryButton onClick={onClick} disabled type="submit" accent="#f59e0b" className="wide">
          Disabled
        </SidebarPrimaryButton>
        <SidebarGhostButton onClick={onClick}>Ghost</SidebarGhostButton>
        <SidebarGhostButton onClick={onClick} disabled>Ghost disabled</SidebarGhostButton>
        <SidebarIconAction onClick={onClick} label="Normal">N</SidebarIconAction>
        <SidebarIconAction onClick={onClick} label="Active" active>A</SidebarIconAction>
        <SidebarIconAction onClick={onClick} label="Danger" danger>D</SidebarIconAction>
        <SidebarCharCount value={3} max={10} />
        <SidebarStackHeader api={api as never} title="Stack" />
      </div>,
    )

    fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'New' } })
    fireEvent.change(screen.getByPlaceholderText('Placeholder'), { target: { value: 'X' } })
    expect(onChange.mock.calls.map((call) => call[0])).toEqual(['New', 'X'])
    expect(screen.getByText('Auto')).toBeInTheDocument()
    expect(screen.getByText('Edited')).toBeInTheDocument()
    expect(screen.getByText('Custom')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Reset/ }))
    fireEvent.click(screen.getByRole('button', { name: /Clear/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('button', { name: /Saving/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Primary' }))
    fireEvent.click(screen.getByRole('button', { name: 'Disabled' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ghost' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ghost disabled' }))
    fireEvent.click(screen.getByRole('button', { name: 'Normal' }))
    fireEvent.click(screen.getByRole('button', { name: 'Active' }))
    fireEvent.click(screen.getByRole('button', { name: 'Danger' }))
    expect(onClick).toHaveBeenCalled()
    expect(screen.getByText('3/10')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalledTimes(1)
  })

  it('resolves accents and formats date helpers', () => {
    expect(resolveAccent('#6366f1')).toBe('var(--ob-tone-indigo)')
    expect(resolveAccent('#abc123')).toBe('#abc123')
    expect(sidebarAccentStyle('#10b981')).toEqual({
      backgroundColor: 'color-mix(in srgb, var(--ob-tone-emerald) 12%, transparent)',
      borderColor: 'color-mix(in srgb, var(--ob-tone-emerald) 22%, transparent)',
      color: 'var(--ob-tone-emerald)',
    })

    expect(toLocalInputValue(null)).toBe('')
    expect(toLocalInputValue('not-a-date')).toBe('')
    expect(toLocalInputValue('2025-06-14T12:34:00.000Z')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(fromLocalInputValue('')).toBeNull()
    expect(fromLocalInputValue('invalid')).toBeNull()
    expect(fromLocalInputValue('2025-06-14T12:34')).toMatch(/Z$/)
    expect(toDateInputValue(null)).toBe('')
    expect(toDateInputValue('2025-06-14')).toBe('2025-06-14')
    expect(toDateInputValue('invalid')).toBe('')
    expect(toDateInputValue('2025-06-14T12:34:00.000Z')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(formatSidebarDay(null)).toBe('No date set')
    expect(formatSidebarDay('invalid')).toBe('No date set')
    expect(formatSidebarDay('2025-06-14T12:34:00.000Z')).toContain('2025')
    expect(formatSidebarClock(null)).toBe('')
    expect(formatSidebarClock('invalid')).toBe('')
    expect(formatSidebarClock('2025-06-14T12:34:00.000Z')).not.toBe('')
  })
})
