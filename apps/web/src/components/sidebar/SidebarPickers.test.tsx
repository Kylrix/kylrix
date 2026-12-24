// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SidebarLayerApi } from './NativeSidebar'

const mocks = vi.hoisted(() => ({
  listTags: vi.fn(),
}))

vi.mock('../../server/tags', () => ({
  listTags: mocks.listTags,
}))

import {
  ChoicePickerLayer,
  DatePickerLayer,
  DateTimePickerLayer,
  LocationPickerLayer,
  TagPickerLayer,
} from './SidebarPickers'

const makeApi = (): SidebarLayerApi => ({
  key: 'picker',
  close: vi.fn(),
  back: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(() => () => {}),
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listTags.mockResolvedValue([])
})

describe('ChoicePickerLayer', () => {
  it('renders options, filters, shows search for long lists, and closes with a selection', () => {
    const api = makeApi()
    const { rerender } = render(
      <ChoicePickerLayer
        api={api}
        title="Pick one"
        subtitle="Sub"
        options={[
          { value: 'one', label: 'One', description: 'First', meta: 'A', icon: <span>i</span> },
          { value: '', label: 'Empty', description: undefined, meta: undefined },
        ]}
        value="one"
      />,
    )
    expect(screen.getByText('Pick one')).toBeInTheDocument()
    expect(screen.getByText('Sub')).toBeInTheDocument()
    expect(screen.getByText('First')).toBeInTheDocument()
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Search options')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /One/ }))
    expect(api.close).toHaveBeenLastCalledWith('one')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenLastCalledWith()

    const longOptions = Array.from({ length: 9 }, (_, index) => ({
      value: `opt-${index}`,
      label: `Option ${index}`,
    }))
    rerender(
      <ChoicePickerLayer
        api={api}
        title="Long"
        options={longOptions}
        value="opt-2"
        searchable={false}
        accent="#A855F7"
      />,
    )
    const input = screen.getByPlaceholderText('Search options')
    fireEvent.change(input, { target: { value: 'option 7' } })
    expect(screen.getByRole('button', { name: /Option 7/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Option 1/ })).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'missing' } })
    expect(screen.getByText('No matching options.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: /Option 0/ })).toBeInTheDocument()

    rerender(
      <ChoicePickerLayer
        api={api}
        title="Searchable"
        options={[{ value: '', label: 'Empty' }]}
        value="missing"
        searchable
        searchPlaceholder="Find option"
      />,
    )
    expect(screen.getByPlaceholderText('Find option')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Empty' }))
    expect(api.close).toHaveBeenLastCalledWith('')
  })
})

describe('DatePickerLayer', () => {
  it('applies dates, clears, handles quick options, and omits send without a parent', () => {
    const api = makeApi()
    const onPick = vi.fn()
    render(
      <DatePickerLayer
        api={api}
        parentKey="parent"
        value="2026-03-04"
        onPick={onPick}
      />,
    )
    const input = document.querySelector('input[type="date"]') as HTMLInputElement
    expect(input.value).toBe('2026-03-04')
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(input.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(screen.getByRole('button', { name: 'Today' }).className).toContain(
      'border-[var(--ob-border-strong)]',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Set date' }))
    expect(onPick).toHaveBeenLastCalledWith(input.value)
    expect(api.send).toHaveBeenLastCalledWith('parent', {
      type: 'date-picked',
      value: input.value,
    })
    expect(api.close).toHaveBeenLastCalledWith()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(input.value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Set date' }))
    expect(onPick).toHaveBeenLastCalledWith(null)
    expect(api.send).toHaveBeenLastCalledWith('parent', {
      type: 'date-picked',
      value: null,
    })

    fireEvent.change(input, { target: { value: '2026-04-05' } })
    expect(input.value).toBe('2026-04-05')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.close).toHaveBeenCalledTimes(3)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalledTimes(4)
  })

  it('initializes from ISO, invalid, and missing values and applies without a parent callback', () => {
    const api = makeApi()
    const first = render(<DatePickerLayer api={api} value={null} />)
    expect((document.querySelector('input[type="date"]') as HTMLInputElement).value).toBe('')
    first.unmount()
    const second = render(
      <DatePickerLayer api={api} value="2025-06-14T12:34:00.000Z" onPick={undefined} />,
    )
    expect((document.querySelector('input[type="date"]') as HTMLInputElement).value).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    fireEvent.click(screen.getByRole('button', { name: 'In 30 days' }))
    fireEvent.click(screen.getByRole('button', { name: 'Set date' }))
    expect(api.send).not.toHaveBeenCalled()
    expect(api.close).toHaveBeenCalled()
    second.unmount()
    render(<DatePickerLayer api={api} value="not-a-date" />)
    expect((document.querySelector('input[type="date"]') as HTMLInputElement).value).toBe('')
  })
})

describe('DateTimePickerLayer', () => {
  it('derives an end time, applies, and closes', () => {
    const api = makeApi()
    const { rerender } = render(
      <DateTimePickerLayer api={api} parentKey="event" start={null} end={null} />,
    )
    const inputs = () => Array.from(document.querySelectorAll('input[type="datetime-local"]')) as HTMLInputElement[]
    expect(inputs()[0].value).toBe('')
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()

    fireEvent.change(inputs()[0], { target: { value: '2026-05-06T10:30' } })
    expect(inputs()[0].value).toBe('2026-05-06T10:30')
    expect(inputs()[1].value).toBe('2026-05-06T11:30')
    fireEvent.change(inputs()[1], { target: { value: '2026-05-06T12:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(api.send).toHaveBeenLastCalledWith('event', {
      type: 'datetime-picked',
      start: expect.stringMatching(/Z$/),
      end: expect.stringMatching(/Z$/),
    })
    expect(api.close).toHaveBeenCalled()

    fireEvent.change(inputs()[1], { target: { value: '' } })
    expect(inputs()[1].value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    rerender(
      <DateTimePickerLayer
        api={api}
        parentKey="event"
        start={null}
        end={null}
        title="Custom"
        accent="#EC4899"
      />,
    )
    expect(screen.getByText('Custom')).toBeInTheDocument()
  })

  it('initializes from existing ISO values and invalid values', () => {
    const api = makeApi()
    const first = render(
      <DateTimePickerLayer
        api={api}
        parentKey="event"
        start="2025-06-14T12:34:00.000Z"
        end="2025-06-14T13:34:00.000Z"
      />,
    )
    let inputs = Array.from(document.querySelectorAll('input[type="datetime-local"]')) as HTMLInputElement[]
    expect(inputs[0].value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(inputs[1].value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    first.unmount()

    render(
      <DateTimePickerLayer
        api={api}
        parentKey="event"
        start="not-a-date"
        end="also-bad"
      />,
    )
    inputs = Array.from(document.querySelectorAll('input[type="datetime-local"]')) as HTMLInputElement[]
    expect(inputs[0].value).toBe('')
    expect(inputs[1].value).toBe('')
  })
})

describe('LocationPickerLayer', () => {
  it('edits and trims place and meeting URL then applies or closes', () => {
    const api = makeApi()
    render(
      <LocationPickerLayer
        api={api}
        parentKey="event"
        location="Room 1"
        meetingUrl="https://old.example"
      />,
    )
    const place = screen.getByPlaceholderText('Online event or address')
    const link = screen.getByPlaceholderText('https://meet.example.com/room')
    expect(place).toHaveValue('Room 1')
    expect(link).toHaveValue('https://old.example')
    fireEvent.change(place, { target: { value: '  Hall 9  ' } })
    fireEvent.change(link, { target: { value: '  https://meet.example.com/room  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(api.send).toHaveBeenLastCalledWith('event', {
      type: 'location-picked',
      location: 'Hall 9',
      meetingUrl: 'https://meet.example.com/room',
    })
    expect(api.close).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalledTimes(3)
  })
})

describe('TagPickerLayer', () => {
  it('loads suggestions, toggles tags, adds drafts, and applies', async () => {
    const api = makeApi()
    mocks.listTags.mockResolvedValue([
      { tag: 'alpha' },
      { tag: 'beta' },
    ])
    render(
      <TagPickerLayer api={api} parentKey="idea" value={['Alpha']} accent="#10B981" />,
    )
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'beta' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Alpha ×/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Alpha ×/ }))
    expect(screen.getByText('0 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'alpha' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(screen.getByText('Selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /beta/ }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    expect(screen.getAllByText('Selected')).toHaveLength(2)
    fireEvent.click(screen.getAllByText('Selected')[1].closest('button')!)
    expect(screen.getByText('1 selected')).toBeInTheDocument()

    const draft = screen.getByPlaceholderText('Create a tag')
    fireEvent.keyDown(draft, { key: 'a' })
    fireEvent.change(draft, { target: { value: '   ' } })
    fireEvent.keyDown(draft, { key: 'Enter' })
    expect(screen.getByText('1 selected')).toBeInTheDocument()

    fireEvent.change(draft, { target: { value: '  gamma  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    expect(draft).toHaveValue('')
    fireEvent.change(draft, { target: { value: 'GAMMA' } })
    fireEvent.keyDown(draft, { key: 'Enter' })
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    expect(draft).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(api.send).toHaveBeenLastCalledWith('idea', {
      type: 'tags-picked',
      tags: ['alpha', 'gamma'],
    })
    expect(api.close).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api.close).toHaveBeenCalledTimes(3)
  })

  it('handles rejected suggestions and cancelled unmounts', async () => {
    mocks.listTags.mockRejectedValueOnce(new Error('offline'))
    const first = render(
      <TagPickerLayer api={makeApi()} parentKey="idea" value={[]} />,
    )
    expect(await screen.findByText(/No saved tags yet/)).toBeInTheDocument()
    first.unmount()

    const pendingResolve = deferred<Array<{ tag: string }>>()
    mocks.listTags.mockReturnValueOnce(pendingResolve.promise)
    const second = render(
      <TagPickerLayer api={makeApi()} parentKey="idea" value={[]} />,
    )
    second.unmount()
    await act(async () => pendingResolve.resolve([{ tag: 'late' }]))

    const pendingReject = deferred<Array<{ tag: string }>>()
    mocks.listTags.mockReturnValueOnce(pendingReject.promise)
    const third = render(
      <TagPickerLayer api={makeApi()} parentKey="idea" value={[]} />,
    )
    third.unmount()
    await act(async () => pendingReject.reject(new Error('late')))
    await waitFor(() => expect(mocks.listTags).toHaveBeenCalledTimes(3))
  })
})
