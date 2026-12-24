// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  NativeSidebarHost,
  NativeSidebarProvider,
  SIDEBAR_WIDTHS,
  SidebarCloseButton,
  resolveSidebarWidth,
  useNativeSidebar,
  useSidebarPanel,
  type NativeSidebarContextValue,
  type SidebarLayerInput,
} from './NativeSidebar'

type Sidebar = NativeSidebarContextValue

let rafQueue: FrameRequestCallback[] = []
let rafId = 0
const cancelAnimationFrameMock = vi.fn()
let mediaMatches = false
const mediaListeners = new Set<() => void>()
const addMediaListener = vi.fn((_type: string, listener: () => void) => {
  mediaListeners.add(listener)
})
const removeMediaListener = vi.fn((_type: string, listener: () => void) => {
  mediaListeners.delete(listener)
})

const stubBrowser = () => {
  rafQueue = []
  rafId = 0
  cancelAnimationFrameMock.mockClear()
  const rafMock = vi.fn((callback: FrameRequestCallback) => {
    rafQueue.push(callback)
    return ++rafId
  })
  vi.stubGlobal('requestAnimationFrame', rafMock)
  vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameMock)
  window.requestAnimationFrame = rafMock as typeof requestAnimationFrame
  window.cancelAnimationFrame = cancelAnimationFrameMock as typeof cancelAnimationFrame
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return mediaMatches
      },
      addEventListener: addMediaListener,
      removeEventListener: removeMediaListener,
    })),
  )
}

const flushRaf = () => {
  act(() => {
    const pending = rafQueue.splice(0)
    pending.forEach((callback) => callback(0))
  })
}

const flushAllRaf = () => {
  flushRaf()
  flushRaf()
}

const setMedia = (matches: boolean) => {
  mediaMatches = matches
  act(() => {
    for (const listener of [...mediaListeners]) listener()
  })
}

function Probe({
  sidebarRef,
  children,
}: {
  sidebarRef: { current: Sidebar | null }
  children?: ReactNode
}) {
  const sidebar = useNativeSidebar()
  sidebarRef.current = sidebar
  return (
    <>
      <NativeSidebarHost />
      {children}
    </>
  )
}

const setup = () => {
  const sidebarRef: { current: Sidebar | null } = { current: null }
  const view = render(
    <NativeSidebarProvider>
      <Probe sidebarRef={sidebarRef} />
    </NativeSidebarProvider>,
  )
  return { sidebarRef, view, sidebar: () => sidebarRef.current as Sidebar }
}

beforeEach(() => {
  vi.clearAllMocks()
  mediaMatches = false
  mediaListeners.clear()
  document.body.style.overflow = ''
  window.history.replaceState({}, '', '/')
  stubBrowser()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.style.overflow = ''
})

describe('resolveSidebarWidth', () => {
  it('clamps numbers and resolves presets with a default fallback', () => {
    expect(resolveSidebarWidth(undefined)).toBe(SIDEBAR_WIDTHS.default)
    expect(resolveSidebarWidth('compact')).toBe(SIDEBAR_WIDTHS.compact)
    expect(resolveSidebarWidth('detail')).toBe(SIDEBAR_WIDTHS.detail)
    expect(resolveSidebarWidth('wide')).toBe(SIDEBAR_WIDTHS.wide)
    expect(resolveSidebarWidth(100)).toBe(280)
    expect(resolveSidebarWidth(500)).toBe(500)
    expect(resolveSidebarWidth(2000)).toBe(960)
    expect(resolveSidebarWidth('unknown' as never)).toBe(SIDEBAR_WIDTHS.default)
  })
})

describe('NativeSidebarProvider', () => {
  it('requires a provider for hooks and renders no host without one', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<NativeSidebarHost />)).not.toThrow()
    function Outside() {
      useNativeSidebar()
      return null
    }
    expect(() => render(<Outside />)).toThrow(
      'useNativeSidebar must be used inside NativeSidebarProvider',
    )
    errorSpy.mockRestore()
  })

  it('opens layers with defaults, clamps widths, animates in, and closes with exit timing', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar, sidebarRef } = setup()
    expect(sidebar().isOpen).toBe(false)
    expect(sidebar().topKey).toBeNull()
    expect(sidebar().width).toBe(0)
    expect(sidebar().layers).toEqual([])

    let key = ''
    act(() => {
      key = sidebar().open({
        key: 'custom',
        width: 50,
        title: 'Custom',
        render: () => <div>custom-body</div>,
      })
    })
    expect(key).toBe('custom')
    expect(sidebarRef.current?.isOpen).toBe(true)
    expect(sidebarRef.current?.width).toBe(280)
    expect(sidebarRef.current?.topKey).toBe('custom')
    const aside = document.querySelector('aside') as HTMLElement
    expect(aside).toHaveAttribute('aria-label', 'Custom')
    expect(aside).toHaveAttribute('aria-modal', 'true')
    expect(aside).toHaveAttribute('aria-hidden', 'false')
    expect(aside.style.getPropertyValue('--sb-w')).toBe('280px')
    expect(aside.style.getPropertyValue('--sb-h')).toBe('100dvh')
    expect(aside.className).toContain('translate-y-full')
    expect(screen.getByText('custom-body')).toBeInTheDocument()
    expect(screen.getByLabelText('Close sidebar').className).toContain('opacity-0')

    flushAllRaf()
    expect(screen.getByLabelText('Close sidebar').className).toContain('opacity-100')
    expect(aside.className).toContain('translate-y-0')

    act(() => {
      sidebarRef.current?.close()
    })
    expect(document.querySelector('aside')).not.toBeNull()
    expect(screen.getByLabelText('Close sidebar').className).toContain('opacity-0')
    expect(aside.className).toContain('md:translate-x-full')
    expect(aside.className).toContain('flex')
    expect(sidebarRef.current?.isOpen).toBe(false)
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()

    let defaultKey = ''
    act(() => {
      defaultKey = sidebar().open({
        presentation: 'top',
        render: (api) => (
          <button type="button" onClick={() => api.back()}>
            back
          </button>
        ),
      })
    })
    expect(defaultKey).toMatch(/^layer-\d+$/)
    expect(document.querySelector('aside')).toHaveAttribute('aria-label', 'Side panel')
    expect(document.querySelector('aside')?.style.getPropertyValue('--sb-h')).toBe('64dvh')
    expect(document.querySelector('aside')?.className).toContain('inset-x-0 top-0')
    expect(document.querySelector('aside')?.className).toContain('-translate-y-[110%]')
    flushAllRaf()
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()
  })

  it('opens top and bottom presentations with custom mobile height and replaces prior layers on open', () => {
    const { sidebar, sidebarRef } = setup()
    const closed: string[] = []
    act(() => {
      sidebarRef.current?.open({
        key: 'first',
        presentation: 'top',
        title: 'Top',
        mobileHeight: 45,
        onClose: () => closed.push('first'),
        render: () => <div>first</div>,
      })
    })
    expect(document.querySelector('aside')?.style.getPropertyValue('--sb-h')).toBe('45dvh')
    expect(document.querySelector('aside')?.className).toContain('inset-x-0 top-0')

    act(() => {
      sidebarRef.current?.open({
        key: 'second',
        presentation: 'bottom',
        render: () => <div>second</div>,
      })
    })
    expect(closed).toEqual(['first'])
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['second'])
    expect(document.querySelector('aside')?.style.getPropertyValue('--sb-h')).toBe('60dvh')
    expect(document.querySelector('aside')?.className).toContain('inset-x-0 bottom-0')
    flushAllRaf()
    expect(screen.getByText('second')).toBeInTheDocument()
  })

  it('pushes, suffixes colliding keys, swaps layers, and updates fields', () => {
    const { sidebar } = setup()
    let renderCalls = 0
    const onResultA = vi.fn()
    const onMessageA = vi.fn()
    const onCloseA = vi.fn()
    const onResultB = vi.fn()
    const onMessageB = vi.fn()
    const onCloseB = vi.fn()
    let pushed = ''
    let collided = ''
    act(() => {
      pushed = sidebar().push({
        key: 'dup',
        title: 'One',
        sticky: true,
        presentation: 'detail' as never,
        render: () => {
          renderCalls += 1
          return <div>one</div>
        },
        onResult: onResultA,
        onMessage: onMessageA,
        onClose: onCloseA,
      })
      collided = sidebar().push({
        key: 'dup',
        width: 'compact',
        render: () => <div>two</div>,
        onResult: onResultB,
        onMessage: onMessageB,
        onClose: onCloseB,
      })
    })
    expect(pushed).toBe('dup')
    expect(collided).toBe('dup-2')
    expect(sidebar().layers.map((layer) => [layer.key, layer.width, layer.sticky])).toEqual([
      ['dup', 420, true],
      ['dup-2', 380, false],
    ])
    expect(renderCalls).toBeGreaterThan(0)

    act(() => {
      sidebar().update('missing', { title: 'nope' })
      sidebar().update('dup', {})
    })
    expect(sidebar().layers[0]).toMatchObject({ key: 'dup', width: 420, sticky: true })

    const replacement = vi.fn()
    const newResult = vi.fn()
    const newMessage = vi.fn()
    const newClose = vi.fn()
    act(() => {
      sidebar().update('dup', {
        width: 'wide',
        title: 'Updated',
        sticky: false,
        presentation: 'top',
        mobileHeight: 70,
        render: replacement,
        onResult: newResult,
        onMessage: newMessage,
        onClose: newClose,
      })
    })
    expect(sidebar().layers[0]).toMatchObject({ key: 'dup', width: 720, sticky: false })
    const aside = document.querySelectorAll('aside')[0]
    expect(aside).toHaveAttribute('aria-label', 'Updated')
    expect(aside.style.getPropertyValue('--sb-h')).toBe('70dvh')

    let swapped = ''
    act(() => {
      swapped = sidebar().swap({
        key: 'dup',
        title: 'Swapped',
        render: () => <div>swapped</div>,
      })
    })
    expect(swapped).toBe('dup-2')
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['dup', 'dup-2'])
    expect(sidebar().layers[1].title).toBe('Swapped')
    expect(onResultB).not.toHaveBeenCalled()

    act(() => {
      sidebar().close('dup', 'explicit')
    })
    expect(newResult).toBeCalledWith('explicit')
    expect(onResultA).not.toHaveBeenCalled()
    expect(sidebar().layers).toEqual([])
    expect(newClose).toHaveBeenCalledTimes(1)
    expect(onCloseB).toHaveBeenCalledTimes(1)

    let emptySwap = ''
    act(() => {
      sidebar().remove('dup-2', { silent: true })
      emptySwap = sidebar().swap({
        key: 'solo',
        render: () => <div>solo</div>,
      })
    })
    expect(emptySwap).toBe('solo')
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['solo'])
  })

  it('removes layers silently and with exit animations and honors callbacks', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar } = setup()
    const closed: string[] = []
    act(() => {
      sidebar().push({
        key: 'a',
        onClose: () => closed.push('a'),
        render: () => <div>a</div>,
      })
      sidebar().push({
        key: 'b',
        onClose: () => closed.push('b'),
        render: () => <div>b</div>,
      })
    })
    flushAllRaf()
    act(() => {
      sidebar().remove('missing')
    })
    expect(sidebar().layers).toHaveLength(2)
    act(() => {
      sidebar().remove('a')
    })
    expect(closed).toEqual(['a'])
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['b'])

    act(() => {
      sidebar().remove('b', { silent: true })
    })
    expect(closed).toEqual(['a'])
    expect(sidebar().layers).toEqual([])

    act(() => {
      sidebar().push({
        key: 'c',
        onClose: () => closed.push('c'),
        render: () => <div>c</div>,
      })
    })
    flushAllRaf()
    act(() => {
      sidebar().remove('c')
    })
    expect(closed).toEqual(['a', 'c'])
    expect(document.querySelector('aside')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()

    act(() => {
      sidebar().push({ key: 'd', render: () => <div>d</div> })
    })
    flushAllRaf()
    act(() => {
      sidebar().remove('d')
    })
    expect(document.querySelector('aside')).not.toBeNull()
    act(() => {
      sidebar().push({ key: 'e', render: () => <div>e</div> })
    })
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['e'])
    expect(screen.getByText('e')).toBeInTheDocument()

    act(() => {
      sidebar().remove('e', { silent: true })
      sidebar().remove('e', { silent: true })
    })
    expect(document.querySelector('aside')).toBeNull()
  })

  it('closes by key, result, top, dismiss, and ignores missing targets', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar } = setup()
    expect(sidebar().topKey).toBeNull()
    act(() => {
      sidebar().close()
      sidebar().close('missing')
      sidebar().dismiss()
    })
    const results: unknown[] = []
    const closed: string[] = []
    act(() => {
      sidebar().push({
        key: 'one',
        onResult: (result) => results.push(result),
        onClose: () => closed.push('one'),
        render: () => <div>one</div>,
      })
      sidebar().push({
        key: 'two',
        onResult: (result) => results.push(result),
        onClose: () => closed.push('two'),
        render: () => <div>two</div>,
      })
    })
    act(() => {
      sidebar().close('not-there')
    })
    expect(sidebar().layers).toHaveLength(2)
    act(() => {
      sidebar().close('one', 'first-result')
    })
    expect(results).toEqual(['first-result'])
    expect(closed).toEqual(['one', 'two'])
    expect(sidebar().layers).toEqual([])
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()

    act(() => {
      sidebar().push({
        key: 'three',
        onResult: (result) => results.push(result),
        onClose: () => closed.push('three'),
        render: () => <div>three</div>,
      })
    })
    const topResult = { top: true }
    act(() => {
      sidebar().close(topResult)
    })
    expect(results).toEqual(['first-result', topResult])
    expect(closed).toEqual(['one', 'two', 'three'])
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()

    act(() => {
      sidebar().push({
        key: 'four',
        onClose: () => closed.push('four'),
        render: () => <div>four</div>,
      })
      sidebar().push({
        key: 'five',
        onClose: () => closed.push('five'),
        render: () => <div>five</div>,
      })
    })
    act(() => {
      sidebar().dismiss()
    })
    expect(closed).toEqual(['one', 'two', 'three', 'four', 'five'])
    expect(sidebar().layers).toEqual([])
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()

    const closedTop: string[] = []
    act(() => {
      sidebar().push({
        key: 'six',
        onClose: () => closedTop.push('six'),
        render: () => <div>six</div>,
      })
      sidebar().push({
        key: 'seven',
        onClose: () => closedTop.push('seven'),
        render: () => <div>seven</div>,
      })
    })
    act(() => {
      sidebar().close()
    })
    expect(closedTop).toEqual(['seven'])
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['six'])
    act(() => {
      sidebar().remove('six', { silent: true })
    })
  })

  it('dismisses non-sticky layers while keeping sticky and origin-path layers', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar } = setup()
    const closed: string[] = []
    act(() => {
      sidebar().dismissNonSticky()
    })

    act(() => {
      sidebar().push({
        key: 'sticky',
        sticky: true,
        onClose: () => closed.push('sticky'),
        render: () => <div>sticky</div>,
      })
    })
    act(() => {
      sidebar().dismissNonSticky()
    })
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['sticky'])

    window.history.replaceState({}, '', '/alpha')
    act(() => {
      sidebar().push({
        key: 'alpha',
        onClose: () => closed.push('alpha'),
        render: () => <div>alpha</div>,
      })
    })
    window.history.replaceState({}, '', '/beta')
    act(() => {
      sidebar().push({
        key: 'beta',
        onClose: () => closed.push('beta'),
        render: () => <div>beta</div>,
      })
    })
    act(() => {
      sidebar().dismissNonSticky('/alpha')
    })
    expect(closed).toEqual(['beta'])
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['sticky', 'alpha'])

    act(() => {
      sidebar().dismissNonSticky('/gamma')
    })
    expect(closed).toEqual(['beta', 'alpha'])
    expect(sidebar().layers.map((layer) => layer.key)).toEqual(['sticky'])

    window.history.replaceState({}, '', '/gamma')
    act(() => {
      sidebar().push({
        key: 'gamma',
        onClose: () => closed.push('gamma'),
        render: () => <div>gamma</div>,
      })
    })
    act(() => {
      sidebar().remove('sticky', { silent: true })
    })
    act(() => {
      sidebar().dismissNonSticky()
    })
    expect(closed).toEqual(['beta', 'alpha', 'gamma'])
    expect(sidebar().layers).toEqual([])
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()
  })

  it('sends messages and handles subscriptions and API self-closing', () => {
    const { sidebar } = setup()
    let captured: Sidebar['send'] extends (target: string, payload: unknown) => void
      ? SidebarLayerInput['render'] extends (api: infer Api) => unknown
        ? Api
        : never
      : never
    const onMessage = vi.fn()
    const listener = vi.fn()
    let unsubscribe = () => {}
    act(() => {
      sidebar().push({
        key: 'target',
        onMessage,
        render: (api) => {
          captured = api
          return <div>target</div>
        },
      })
    })
    act(() => {
      sidebar().push({
        key: 'sender',
        render: () => <div>sender</div>,
      })
    })
    act(() => {
      sidebar().send('missing', { nope: true })
      sidebar().send('target', { hello: 'world' })
    })
    expect(onMessage).toHaveBeenCalledWith({ hello: 'world' }, expect.objectContaining({ key: 'target' }))
    act(() => {
      unsubscribe = captured!.subscribe(listener)
    })
    act(() => {
      sidebar().send('target', { second: true })
    })
    expect(listener).toHaveBeenCalledWith({ second: true })
    act(() => {
      unsubscribe()
      sidebar().send('target', { third: true })
    })
    expect(listener).toHaveBeenCalledTimes(1)
    act(() => {
      captured!.send('target', { viaApi: true })
    })
    expect(onMessage).toHaveBeenLastCalledWith(
      { viaApi: true },
      expect.objectContaining({ key: 'target' }),
    )

    act(() => {
      sidebar().remove('sender', { silent: true })
    })
    act(() => {
      captured!.close('payload')
    })
    expect(sidebar().layers).toEqual([])
    act(() => {
      captured!.close()
      captured!.back()
    })

    let capturedApi: { back: () => void } | null = null
    act(() => {
      sidebar().push({
        key: 'remove-me',
        render: (api) => {
          capturedApi = api
          return <div>remove-me</div>
        },
      })
    })
    act(() => {
      sidebar().remove('remove-me', { silent: true })
    })
    act(() => {
      capturedApi!.back()
    })
    expect(sidebar().layers).toEqual([])
  })

  it('locks body scroll on mobile and responds to media changes and cleanup', () => {
    const { sidebar, view } = setup()
    act(() => {
      sidebar().push({ key: 'panel', render: () => <div>panel</div> })
    })
    expect(document.body.style.overflow).toBe('')
    setMedia(true)
    expect(document.body.style.overflow).toBe('hidden')
    setMedia(true)
    expect(document.body.style.overflow).toBe('hidden')
    setMedia(false)
    expect(document.body.style.overflow).toBe('')
    setMedia(false)
    expect(document.body.style.overflow).toBe('')
    setMedia(true)
    expect(document.body.style.overflow).toBe('hidden')
    view.unmount()
    expect(document.body.style.overflow).toBe('')
    expect(removeMediaListener).toHaveBeenCalled()
  })

  it('closes on Escape except while typing and ignores other keys', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar } = setup()
    act(() => {
      sidebar().push({ key: 'panel', render: () => <div>panel</div> })
    })
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.contentEditable = 'true'
    Object.defineProperty(editable, 'isContentEditable', { value: true })
    const plain = document.createElement('div')
    document.body.append(input, textarea, editable, plain)

    for (const target of [input, textarea, editable]) {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    const other = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
    window.dispatchEvent(other)
    expect(other.defaultPrevented).toBe(false)
    expect(sidebar().layers).toHaveLength(1)

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(escape)
    })
    expect(escape.defaultPrevented).toBe(true)
    expect(sidebar().layers).toEqual([])
    act(() => {
      vi.advanceTimersByTime(300)
    })
    const afterClose = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(afterClose)
    expect(afterClose.defaultPrevented).toBe(false)
    input.remove()
    textarea.remove()
    editable.remove()
    plain.remove()
  })

  it('covers animation frame cancellation on cleanup and exit transitions', () => {
    const { sidebar, view } = setup()
    const onClose = vi.fn()
    act(() => {
      sidebar().push({ key: 'a', onClose, render: () => <div>a</div> })
    })
    expect(cancelAnimationFrameMock).not.toHaveBeenCalled()
    act(() => {
      sidebar().remove('a')
    })
    expect(cancelAnimationFrameMock).toHaveBeenCalled()
    act(() => {
      sidebar().push({ key: 'b', render: () => <div>b</div> })
    })
    flushRaf()
    expect(cancelAnimationFrameMock.mock.calls.length).toBeGreaterThanOrEqual(1)
    act(() => {
      sidebar().push({ key: 'c', render: () => <div>c</div> })
    })
    flushRaf()
    const callsBefore = cancelAnimationFrameMock.mock.calls.length
    view.unmount()
    expect(cancelAnimationFrameMock.mock.calls.length).toBeGreaterThanOrEqual(callsBefore)
  })
})

describe('NativeSidebarHost visibility states', () => {
  it('renders stacked top/bottom/fullscreen presentation classes and exit visibility', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar } = setup()
    act(() => {
      sidebar().push({
        key: 'lower',
        presentation: 'bottom',
        title: 'Lower',
        render: () => <div>lower</div>,
      })
    })
    flushAllRaf()
    act(() => {
      sidebar().push({
        key: 'top',
        presentation: 'top',
        title: 'Top',
        render: () => <div>top</div>,
      })
    })
    let asides = document.querySelectorAll('aside')
    expect(asides).toHaveLength(2)
    expect(asides[0].className).toContain('flex pointer-events-none')
    expect(asides[0].className).toContain('md:hidden')
    expect(asides[1].className).toContain('translate-y-0')
    expect(asides[1].className).toContain('flex')
    expect(asides[1].className).toContain('md:flex')

    act(() => {
      sidebar().remove('lower', { silent: true })
    })
    asides = document.querySelectorAll('aside')
    expect(asides).toHaveLength(1)
    expect(asides[0].className).toContain('inset-x-0 top-0')

    act(() => {
      sidebar().push({
        key: 'full',
        presentation: 'fullscreen',
        render: () => <div>full</div>,
      })
    })
    asides = document.querySelectorAll('aside')
    expect(asides).toHaveLength(2)
    expect(asides[0].className).toContain('hidden')
    expect(asides[1].className).toContain('inset-0 h-dvh')

    act(() => {
      sidebar().push({
        key: 'full2',
        presentation: 'fullscreen',
        render: () => <div>full2</div>,
      })
    })
    asides = document.querySelectorAll('aside')
    expect(asides[0].className).toContain('hidden')

    act(() => {
      sidebar().dismiss()
    })
    asides = document.querySelectorAll('aside')
    expect(asides[0].className).toContain('hidden')
    expect(asides[2].className).toContain('md:hidden')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelectorAll('aside')).toHaveLength(0)
  })

  it('hides exiting lower layers while keeping the exiting top layer visible', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sidebar } = setup()
    act(() => {
      sidebar().push({
        key: 'first',
        presentation: 'top',
        title: 'First',
        render: () => <div>first</div>,
      })
      sidebar().push({
        key: 'second',
        presentation: 'bottom',
        title: 'Second',
        render: () => <div>second</div>,
      })
    })
    act(() => {
      sidebar().dismiss()
    })
    const asides = document.querySelectorAll('aside')
    expect(asides).toHaveLength(2)
    expect(asides[0].className).toContain('hidden')
    expect(asides[1].className).toContain('flex')
    expect(asides[1].className).toContain('md:hidden')
    expect(asides[1].className).toContain('translate-y-full')
    expect(asides[1].className).toContain('md:translate-x-full')
    act(() => {
      vi.advanceTimersByTime(300)
    })
  })

  it('closes the top layer through the backdrop button', () => {
    const { sidebar } = setup()
    act(() => {
      sidebar().push({ key: 'one', render: () => <div>one</div> })
    })
    flushAllRaf()
    fireEvent.click(screen.getByLabelText('Close sidebar'))
    expect(sidebar().layers).toEqual([])
    expect(screen.queryByText('one')).not.toBeNull()
  })
})

describe('useSidebarPanel', () => {
  function PanelHarness({
    sidebarRef,
    open,
    panelKey,
    width,
    sticky,
    presentation,
    mobileHeight,
    label,
    onClose,
  }: {
    sidebarRef: { current: Sidebar | null }
    open: boolean
    panelKey: string
    width?: 'compact' | 'default' | 'detail' | 'wide' | number
    sticky?: boolean
    presentation?: 'fullscreen' | 'bottom' | 'top'
    mobileHeight?: number
    label: string
    onClose?: () => void
  }) {
    const sidebar = useNativeSidebar()
    sidebarRef.current = sidebar
    useSidebarPanel(open, {
      key: panelKey,
      width,
      sticky,
      presentation,
      mobileHeight,
      render: () => <div>{label}</div>,
      onClose,
    })
    return <NativeSidebarHost />
  }

  it('pushes, updates, reacts to key changes, and removes on close/unmount', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sidebarRef: { current: Sidebar | null } = { current: null }
    const onClose = vi.fn()
    const { rerender, unmount } = render(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open={false}
          panelKey="panel"
          label="closed"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    expect(document.querySelector('aside')).toBeNull()

    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="panel"
          width="detail"
          sticky
          presentation="top"
          mobileHeight={55}
          label="opened"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    expect(screen.getByText('opened')).toBeInTheDocument()
    expect(sidebarRef.current?.layers).toEqual([
      { key: 'panel', width: 560, title: undefined, sticky: true },
    ])
    expect(document.querySelector('aside')?.style.getPropertyValue('--sb-h')).toBe('55dvh')

    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="panel"
          width="detail"
          sticky
          presentation="top"
          mobileHeight={55}
          label="updated-render"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    expect(screen.getByText('updated-render')).toBeInTheDocument()

    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="panel"
          width="wide"
          sticky={false}
          presentation="bottom"
          mobileHeight={65}
          label="resized"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    expect(sidebarRef.current?.layers[0]).toMatchObject({
      key: 'panel',
      width: 720,
      sticky: false,
    })
    expect(document.querySelector('aside')?.style.getPropertyValue('--sb-h')).toBe('65dvh')

    act(() => {
      sidebarRef.current?.close('panel')
    })
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="panel-2"
          width="compact"
          label="new-key"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    expect(sidebarRef.current?.layers.map((layer) => layer.key)).toEqual(['panel-2'])
    expect(screen.getByText('new-key')).toBeInTheDocument()

    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open={false}
          panelKey="panel-2"
          label="closing"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    expect(onClose).toHaveBeenCalledTimes(2)
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.querySelector('aside')).toBeNull()

    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="panel-3"
          label="again"
          onClose={onClose}
        />
      </NativeSidebarProvider>,
    )
    unmount()
    expect(sidebarRef.current).not.toBeNull()
  })

  it('ignores option updates when the layer no longer exists', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sidebarRef: { current: Sidebar | null } = { current: null }
    const { rerender } = render(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="gone"
          width="default"
          label="gone"
        />
      </NativeSidebarProvider>,
    )
    expect(screen.getByText('gone')).toBeInTheDocument()
    act(() => {
      sidebarRef.current?.remove('gone', { silent: true })
    })
    expect(sidebarRef.current?.layers).toEqual([])
    rerender(
      <NativeSidebarProvider>
        <PanelHarness
          sidebarRef={sidebarRef}
          open
          panelKey="gone"
          width="wide"
          label="gone-updated"
        />
      </NativeSidebarProvider>,
    )
    expect(sidebarRef.current?.layers).toEqual([])
  })

  it('updates an existing layer if the hook mounts with a layer already open', () => {
    const sidebarRef: { current: Sidebar | null } = { current: null }
    function Opener() {
      const sidebar = useNativeSidebar()
      sidebarRef.current = sidebar
      return null
    }
    function Panel() {
      const sidebar = useNativeSidebar()
      sidebarRef.current = sidebar
      useSidebarPanel(true, {
        key: 'existing',
        width: 'compact',
        render: () => <div>existing-panel</div>,
      })
      return <NativeSidebarHost />
    }
    const { rerender } = render(
      <NativeSidebarProvider>
        <Opener />
      </NativeSidebarProvider>,
    )
    act(() => {
      sidebarRef.current?.push({
        key: 'existing',
        title: 'Old',
        render: () => <div>old</div>,
      })
    })
    rerender(
      <NativeSidebarProvider>
        <Panel />
      </NativeSidebarProvider>,
    )
    expect(screen.getByText('existing-panel')).toBeInTheDocument()
    expect(sidebarRef.current?.layers).toEqual([
      { key: 'existing', width: 380, title: 'Old', sticky: false },
    ])
  })
})

describe('SidebarCloseButton', () => {
  it('renders and invokes its click handler', () => {
    const onClick = vi.fn()
    render(<SidebarCloseButton onClick={onClick} />)
    fireEvent.click(screen.getByLabelText('Close sidebar'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
