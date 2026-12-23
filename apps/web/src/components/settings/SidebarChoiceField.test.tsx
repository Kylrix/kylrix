// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  pickerProps: null as null | Record<string, unknown>,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ push: mocks.push }),
}))

vi.mock('../sidebar/SidebarPickers', () => ({
  ChoicePickerLayer: (props: Record<string, unknown>) => {
    mocks.pickerProps = props
    return <div data-testid="picker">{String(props.title)}</div>
  },
}))

import { SettingsSwitch, SidebarChoiceButton, useSidebarChoice } from './SidebarChoiceField'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pickerProps = null
})

describe('useSidebarChoice', () => {
  it('pushes a picker and selects string results', () => {
    const onSelect = vi.fn()
    let open: ReturnType<ReturnType<typeof useSidebarChoice>> | null = null
    function Host() {
      const choose = useSidebarChoice()
      open = () =>
        choose({
          title: 'Pick  A Thing ',
          subtitle: 'sub',
          options: [{ value: 'a', label: 'A' }],
          value: 'a',
          searchable: true,
          searchPlaceholder: 'Search',
          onSelect,
        })
      return null
    }
    render(<Host />)
    act(() => open!())
    const config = mocks.push.mock.calls[0][0]
    expect(config).toMatchObject({
      key: 'choice-picker-pick-a-thing',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 62,
      title: 'Pick  A Thing ',
    })
    const api = { close: vi.fn() }
    render(config.render(api))
    expect(mocks.pickerProps).toMatchObject({
      api,
      title: 'Pick  A Thing ',
      subtitle: 'sub',
      options: [{ value: 'a', label: 'A' }],
      value: 'a',
      accent: '#6366F1',
      searchable: true,
      searchPlaceholder: 'Search',
    })

    config.onResult('b')
    expect(onSelect).toHaveBeenCalledWith('b')
    config.onResult({ value: 'x' })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('uses default options when optional config is omitted', () => {
    let open: ReturnType<ReturnType<typeof useSidebarChoice>> | null = null
    function Host() {
      const choose = useSidebarChoice()
      open = () => choose({ title: 'X', options: [], value: '', onSelect: vi.fn() })
      return null
    }
    render(<Host />)
    act(() => open!())
    const config = mocks.push.mock.calls[0][0]
    render(config.render({ close: vi.fn() }))
    expect(mocks.pickerProps).toMatchObject({ accent: '#6366F1' })
    expect(mocks.pickerProps?.subtitle).toBeUndefined()
  })
})

describe('SettingsSwitch', () => {
  it('toggles and reflects checked, surface, and disabled states', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <SettingsSwitch checked={true} onChange={onChange} label="Enable" surface="surface" />,
    )
    const toggle = screen.getByRole('switch', { name: 'Enable' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(toggle.className).toContain('bg-[var(--ob-primary)]')
    expect(toggle.firstElementChild?.className).toContain('translate-x-[22px]')
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(false)

    rerender(
      <SettingsSwitch checked={false} onChange={onChange} disabled={true} surface="canvas" />,
    )
    const off = screen.getByRole('switch')
    expect(off).toHaveAttribute('aria-checked', 'false')
    expect(off).toBeDisabled()
    expect(off.className).toContain('bg-[var(--ob-canvas)]')
    expect(off.firstElementChild?.className).toContain('translate-x-[3px]')

    rerender(<SettingsSwitch checked={false} onChange={onChange} surface="surface" />)
    expect(screen.getByRole('switch').className).toContain('bg-[var(--ob-surface)]')
    fireEvent.click(screen.getByRole('switch'))
    expect(onChange).toHaveBeenLastCalledWith(true)
  })
})

describe('SidebarChoiceButton', () => {
  it('renders values, placeholders, icons, and clicks', () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <SidebarChoiceButton
        value="Selected"
        onClick={onClick}
        icon={<span data-testid="icon">I</span>}
        surface="canvas"
        className="extra"
      />,
    )
    const button = screen.getByRole('button', { name: /Selected/ })
    expect(button.className).toContain('bg-[var(--ob-canvas)]')
    expect(button.className).toContain('extra')
    expect(screen.getByTestId('icon')).toBeInTheDocument()
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <SidebarChoiceButton
        value=""
        placeholder="Choose wisely"
        onClick={onClick}
        disabled={true}
      />,
    )
    const empty = screen.getByRole('button', { name: /Choose wisely/ })
    expect(empty).toBeDisabled()
    expect(empty.className).toContain('bg-[var(--ob-surface)]')
    expect(screen.queryByTestId('icon')).not.toBeInTheDocument()
  })
})
