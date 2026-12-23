// @vitest-environment jsdom
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PROFILE_BANNER } from '../../lib/profile-banner'
import type { ProfileBannerStyle } from '../../lib/profile-banner'
import { ProfileBannerEditor } from './ProfileBannerEditor'

function Harness({ initial = DEFAULT_PROFILE_BANNER }: { initial?: ProfileBannerStyle }) {
  const [value, setValue] = useState(initial)
  return (
    <div>
      <output data-testid="value">{JSON.stringify(value)}</output>
      <ProfileBannerEditor value={value} onChange={setValue} />
    </div>
  )
}

const fieldTextInput = (label: string) =>
  screen
    .getByText(label)
    .closest('label')!
    .querySelector('input:not([type="color"])') as HTMLInputElement

describe('ProfileBannerEditor', () => {
  it('switches modes, selects presets, and edits split controls', () => {
    render(<Harness />)
    expect(screen.getByDisplayValue('split(135deg, #6366F1, #4F46E5)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sunset banner' }))
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toMatchObject({
      mode: 'split',
      from: '#F97316',
      to: '#EC4899',
    })

    const fromInput = fieldTextInput('From')
    const toInput = fieldTextInput('To')
    fireEvent.change(fromInput, { target: { value: '#abc' } })
    fireEvent.blur(fromInput)
    expect(JSON.parse(screen.getByTestId('value').textContent!).from).toBe('#AABBCC')

    fireEvent.change(toInput, { target: { value: 'not-a-color' } })
    fireEvent.blur(toInput)
    expect(toInput.value).toBe('#EC4899')

    fireEvent.change(toInput, { target: { value: '#123456' } })
    fireEvent.keyDown(toInput, { key: 'a' })
    fireEvent.keyDown(toInput, { key: 'Enter' })
    expect(JSON.parse(screen.getByTestId('value').textContent!).to).toBe('#123456')

    const picker = screen.getByLabelText('From color picker') as HTMLInputElement
    fireEvent.change(picker, { target: { value: '#ff00ff' } })
    expect(JSON.parse(screen.getByTestId('value').textContent!).from).toBe('#FF00FF')
    Object.defineProperty(picker, 'value', { configurable: true, writable: true, value: 'invalid' })
    fireEvent.change(picker)
    expect(JSON.parse(screen.getByTestId('value').textContent!).from).toBe('#FF00FF')

    fireEvent.change(screen.getByRole('slider'), { target: { value: '90' } })
    expect(JSON.parse(screen.getByTestId('value').textContent!).angle).toBe(90)
    expect(screen.getByText('90°')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'solid' }))
    expect(screen.getByText('Color')).toBeInTheDocument()
    const colorInput = fieldTextInput('Color')
    fireEvent.change(colorInput, { target: { value: '#00ff00' } })
    fireEvent.keyDown(colorInput, { key: 'Enter' })
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toMatchObject({
      mode: 'solid',
      from: '#00FF00',
      to: '#00FF00',
    })
    fireEvent.click(screen.getByRole('button', { name: 'split' }))
    expect(screen.getByText('Direction')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Reset/ }))
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual(DEFAULT_PROFILE_BANNER)
  })

  it('validates and applies banner code input and keyboard submission', () => {
    render(<Harness />)
    const codeInput = screen.getByPlaceholderText('split(135deg, #6366F1, #4F46E5)')
    fireEvent.change(codeInput, { target: { value: 'bad-code' } })
    fireEvent.keyDown(codeInput, { key: 'a' })
    fireEvent.keyDown(codeInput, { key: 'Enter' })
    expect(
      screen.getByText('Use #RRGGBB or split(135deg, #6366F1, #4F46E5)'),
    ).toBeInTheDocument()
    expect(screen.getByText('Check format')).toBeInTheDocument()

    fireEvent.change(codeInput, { target: { value: 'split(45deg, #ff0000, #00ff00)' } })
    expect(screen.queryByText('Check format')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({
      mode: 'split',
      from: '#FF0000',
      to: '#00FF00',
      angle: 45,
    })
    expect(codeInput).toHaveValue('split(45deg, #FF0000, #00FF00)')

    fireEvent.change(codeInput, { target: { value: '#abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toMatchObject({
      mode: 'solid',
      from: '#AABBCC',
      to: '#AABBCC',
    })
    expect(codeInput).toHaveValue('#AABBCC')
  })

  it('keeps uncommitted text overridden by external value updates', () => {
    render(<Harness />)
    const fromInput = fieldTextInput('From')
    fireEvent.change(fromInput, { target: { value: 'temporary' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ocean banner' }))
    expect(fieldTextInput('From').value).toBe('#06B6D4')
  })
})
