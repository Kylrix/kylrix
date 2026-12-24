// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  pathname: '/ideas',
  navigate: vi.fn(),
  openSearch: vi.fn(),
  customItem: vi.fn(),
  mediaMatches: false,
  mediaListeners: [] as Array<() => void>,
  sidebar: {
    layers: [] as Array<{ key: string; width: number; title?: string; sticky: boolean }>,
    push: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: mocks.navigate }),
  useRouterState: (options?: { select?: (state: { location: { pathname: string } }) => unknown }) => {
    const state = { location: { pathname: mocks.pathname } }
    return options?.select ? options.select(state) : state
  },
}))

vi.mock('../../lib/search/open-search', () => ({
  openSearch: mocks.openSearch,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => mocks.sidebar,
}))

vi.mock('./ContextMenuPanel', () => ({
  ContextMenuPanel: ({
    title,
    items,
    onCloseAction,
  }: {
    title?: string
    items: Array<{ label: string; onClick?: () => void }>
    onCloseAction: () => void
  }) => (
    <div
      data-testid="menu-panel"
      data-kylrix-context-menu="true"
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span data-testid="menu-title">{title ?? ''}</span>
      <button type="button" onClick={onCloseAction}>
        __close
      </button>
      {items.map((item, index) => (
        <button
          key={`${item.label}-${index}`}
          type="button"
          onClick={() => {
            item.onClick?.()
          }}
        >
          {`__item:${item.label}`}
        </button>
      ))}
    </div>
  ),
}))

import {
  ContextMenuProvider,
  useContextMenu,
} from './ContextMenuProvider'

function Harness() {
  const menu = useContextMenu()
  return (
    <div>
      <span data-testid="is-open">{String(menu.isOpen)}</span>
      <span data-testid="state-title">{menu.state?.title ?? 'none'}</span>
      <button
        type="button"
        onClick={() =>
          menu.openMenu({
            title: 'Custom Title',
            items: [{ label: 'Custom Item', onClick: mocks.customItem }],
          })
        }
      >
        open-custom
      </button>
      <button
        type="button"
        onClick={() => menu.openMenu({ items: [{ label: 'Default Title Item' }] })}
      >
        open-default-title
      </button>
      <button type="button" onClick={menu.closeMenu}>
        close-menu
      </button>
      <div id="ctx-root" />
    </div>
  )
}

function OutsideConsumer() {
  useContextMenu()
  return <span />
}

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let i = 0; i < ticks; i += 1) await Promise.resolve()
  })
}

const waitTick = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const renderProvider = (children: ReactNode = <Harness />) =>
  render(<ContextMenuProvider>{children}</ContextMenuProvider>)

const getRoot = (view: ReturnType<typeof renderProvider>) =>
  view.container.querySelector('#ctx-root') as HTMLElement

const appendElement = <T extends HTMLElement>(
  root: HTMLElement,
  element: T,
): T => {
  root.appendChild(element)
  return element
}

const setSelection = (value: string | null) => {
  const selection = value === null ? null : { toString: () => value }
  vi.spyOn(window, 'getSelection').mockReturnValue(selection as unknown as Selection)
}

let writeText = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  mocks.pathname = '/ideas'
  mocks.mediaMatches = false
  mocks.mediaListeners = []
  mocks.sidebar.layers = []
  mocks.sidebar.push.mockImplementation((input: { key: string }) => {
    mocks.sidebar.layers.push({ key: input.key, width: 1, sticky: false })
    return input.key
  })
  mocks.sidebar.update.mockImplementation((key: string, patch: Record<string, unknown>) => {
    const layer = mocks.sidebar.layers.find((item) => item.key === key)
    if (layer) Object.assign(layer, patch)
  })
  mocks.sidebar.remove.mockImplementation((key: string) => {
    const index = mocks.sidebar.layers.findIndex((item) => item.key === key)
    if (index >= 0) mocks.sidebar.layers.splice(index, 1)
  })
  window.matchMedia = vi.fn((query: string) => ({
    matches: mocks.mediaMatches,
    media: query,
    onchange: null,
    addEventListener: (_event: string, listener: () => void) => {
      mocks.mediaListeners.push(listener)
    },
    removeEventListener: (_event: string, listener: () => void) => {
      const index = mocks.mediaListeners.indexOf(listener)
      if (index >= 0) mocks.mediaListeners.splice(index, 1)
    },
    removeListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  })
  document.execCommand = vi.fn(() => true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

const triggerContextMenu = (target: EventTarget) => {
  fireEvent.contextMenu(target)
}

const clickMenuItem = (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: `__item:${label}` }))
}

describe('ContextMenuProvider core', () => {
  it('throws outside provider and exposes open/close context inside', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<OutsideConsumer />)).toThrow(
      'useContextMenu must be used inside ContextMenuProvider',
    )
    consoleError.mockRestore()

    const view = renderProvider()
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')
    expect(screen.getByTestId('state-title')).toHaveTextContent('Custom Title')
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Custom Title')
    fireEvent.click(screen.getByRole('button', { name: '__item:Custom Item' }))
    expect(mocks.customItem).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'open-default-title' }))
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Quick Actions')
    fireEvent.click(screen.getByRole('button', { name: 'close-menu' }))
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    view.unmount()
  })

  it('renders mobile portal, closes via backdrop, escape, path change, and guards panel events', async () => {
    const view = renderProvider()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    expect(screen.getByTestId('menu-panel')).toBeInTheDocument()

    const backdrop = document.body.querySelector('[class*="backdrop-blur"]') as HTMLElement
    expect(backdrop).toBeTruthy()
    fireEvent.click(backdrop)
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')

    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    const backdropContext = document.body.querySelector('[class*="backdrop-blur"]') as HTMLElement
    let ctxPrevented = false
    act(() => {
      const ctxEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      backdropContext.dispatchEvent(ctxEvent)
      ctxPrevented = ctxEvent.defaultPrevented
    })
    expect(ctxPrevented).toBe(true)
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')

    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    const panel = screen.getByTestId('menu-panel')
    fireEvent.click(panel)
    fireEvent.click(panel.parentElement as HTMLElement)
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')
    let panelPrevented = false
    act(() => {
      const panelCtx = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      panel.dispatchEvent(panelCtx)
      panelPrevented = panelCtx.defaultPrevented
    })
    expect(panelPrevented).toBe(true)
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')

    fireEvent.keyDown(window, { key: 'a' })
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    expect(mocks.sidebar.remove).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    mocks.pathname = '/goals'
    view.rerender(
      <ContextMenuProvider>
        <Harness />
      </ContextMenuProvider>,
    )
    await flush()
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')

    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    fireEvent.click(screen.getByRole('button', { name: '__close' }))
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    view.unmount()
  })

  it('pushes, updates, and removes desktop sidebar layers', async () => {
    mocks.mediaMatches = true
    const first = renderProvider()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    expect(mocks.sidebar.push).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'object-context-actions',
        width: 'compact',
        title: 'Actions',
        render: expect.any(Function),
      }),
    )
    expect(screen.queryByTestId('menu-panel')).not.toBeInTheDocument()
    const pushed = mocks.sidebar.push.mock.calls[0]![0] as {
      render: (api: { close: () => void }) => ReactNode
    }
    const api = { close: vi.fn() }
    const layerView = render(<>{pushed.render(api)}</>)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Custom Title')
    fireEvent.click(screen.getByRole('button', { name: '__close' }))
    expect(api.close).toHaveBeenCalledTimes(1)
    expect(mocks.sidebar.remove).toHaveBeenCalledWith('object-context-actions')
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    layerView.unmount()
    first.unmount()

    mocks.sidebar.layers = []
    mocks.sidebar.push.mockClear()
    mocks.sidebar.update.mockClear()
    const second = renderProvider()
    await flush()
    mocks.sidebar.layers = [{ key: 'object-context-actions', width: 1, sticky: false }]
    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    expect(mocks.sidebar.push).not.toHaveBeenCalled()
    expect(mocks.sidebar.update).toHaveBeenCalledWith(
      'object-context-actions',
      expect.objectContaining({ render: expect.any(Function) }),
    )
    const updatePatch = mocks.sidebar.update.mock.calls[0]![1] as {
      render: (api: { close: () => void }) => ReactNode
    }
    const updateView = render(<>{updatePatch.render({ close: vi.fn() })}</>)
    updateView.unmount()
    second.unmount()

    mocks.sidebar.layers = []
    mocks.sidebar.push.mockImplementationOnce(() => 'object-context-actions')
    const third = renderProvider()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    await flush()
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    third.unmount()
  })

  it('tracks desktop media query changes and closes an open menu', async () => {
    const view = renderProvider()
    await flush()
    expect(mocks.mediaListeners.length).toBe(1)
    const firstListener = mocks.mediaListeners[0]!
    mocks.mediaMatches = true
    act(() => {
      firstListener()
    })
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')

    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    await flush()
    expect(mocks.sidebar.push).toHaveBeenCalled()
    const activeListener = mocks.mediaListeners[mocks.mediaListeners.length - 1]!
    mocks.mediaMatches = false
    act(() => {
      activeListener()
    })
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    view.unmount()
    expect(mocks.mediaListeners.length).toBe(0)
  })
})

describe('ContextMenuProvider global context menu', () => {
  it('suppresses native menu, ignores menu targets, non-elements, and current-tick opens', async () => {
    const view = renderProvider()
    await flush()
    const root = getRoot(view)

    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    triggerContextMenu(root)
    expect(screen.getByTestId('state-title')).toHaveTextContent('Custom Title')
    await waitTick()
    triggerContextMenu(root)
    expect(screen.getByTestId('state-title')).toHaveTextContent('Ideas')
    await waitTick()

    fireEvent.click(screen.getByRole('button', { name: 'close-menu' }))
    const menuTarget = appendElement(root, document.createElement('div'))
    menuTarget.setAttribute('data-kylrix-context-menu', 'true')
    triggerContextMenu(menuTarget)
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')

    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    window.dispatchEvent(event)
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    expect(event.defaultPrevented).toBe(true)

    const plain = appendElement(root, document.createElement('div'))
    plain.textContent = 'Some text'
    let plainPrevented = false
    act(() => {
      const plainEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      plain.dispatchEvent(plainEvent)
      plainPrevented = plainEvent.defaultPrevented
    })
    expect(plainPrevented).toBe(true)
    expect(screen.getByTestId('state-title')).toHaveTextContent('Ideas')
    view.unmount()
  })

  it('handles text selection actions, storage failure, long snippets, and search', async () => {
    const view = renderProvider()
    await flush()
    const root = getRoot(view)
    const longText = 'abcdefghijklmnopqrstuvwxyz0123456789'
    setSelection(longText)
    triggerContextMenu(root)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Selection: "abcdefghijklmnopqrstuvwxy..."')
    clickMenuItem('Copy Selected Text')
    await flush()
    expect(writeText).toHaveBeenCalledWith(longText)
    clickMenuItem('Create Idea with Selection')
    expect(window.localStorage.getItem('kylrix:draft:prefill')).toBe(longText)
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas', search: { new: true } })
    clickMenuItem('Search Selection')
    expect(mocks.openSearch).toHaveBeenCalledWith(longText.slice(0, 80))

    await waitTick()
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementationOnce(() => {
        throw new Error('storage blocked')
      })
    triggerContextMenu(root)
    clickMenuItem('Create Idea with Selection')
    expect(setItemSpy).toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledTimes(2)
    setItemSpy.mockRestore()

    await waitTick()
    setSelection('short')
    triggerContextMenu(root)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Selection: "short"')
    view.unmount()
  })

  it('handles image actions and falls through for empty images', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    setSelection(null)
    const view = renderProvider()
    await flush()
    const root = getRoot(view)
    const image = appendElement(root, document.createElement('img'))
    image.src = 'https://img.example/pic.png'
    triggerContextMenu(image)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Media Actions')
    clickMenuItem('Open Image Full View')
    expect(openSpy).toHaveBeenCalledWith('https://img.example/pic.png', '_blank', 'noopener,noreferrer')
    clickMenuItem('Copy Image URL')
    await flush()
    expect(writeText).toHaveBeenCalledWith('https://img.example/pic.png')

    await waitTick()
    const emptyImage = appendElement(root, document.createElement('img'))
    triggerContextMenu(emptyImage)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Ideas')
    view.unmount()
  })

  it('provides sidebar and topbar navigation menus with all actions', async () => {
    const view = renderProvider()
    await flush()
    const root = getRoot(view)

    const sidebar = appendElement(root, document.createElement('div'))
    sidebar.setAttribute('data-testid', 'sidebar')
    const sidebarChild = document.createElement('span')
    sidebar.appendChild(sidebarChild)
    triggerContextMenu(sidebarChild)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Navigation Hub')
    const navItems: Array<[string, string]> = [
      ['Ideas', '/ideas'],
      ['Goals', '/goals'],
      ['Events', '/events'],
      ['Forms', '/forms'],
      ['Flows', '/flows'],
      ['Vault', '/vault'],
      ['Auth codes', '/codes'],
      ['Tags', '/tags'],
      ['Settings', '/settings'],
    ]
    for (const [label, to] of navItems) {
      mocks.navigate.mockClear()
      clickMenuItem(label)
      expect(mocks.navigate).toHaveBeenCalledWith({ to })
    }

    await waitTick()
    const header = appendElement(root, document.createElement('header'))
    const headerChild = document.createElement('span')
    header.appendChild(headerChild)
    triggerContextMenu(headerChild)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Topbar Actions')
    mocks.navigate.mockClear()
    mocks.openSearch.mockClear()
    clickMenuItem('Universal Search')
    expect(mocks.openSearch).toHaveBeenCalledWith('')
    clickMenuItem('Quick Capture Idea')
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas', search: { new: true } })
    mocks.navigate.mockClear()
    clickMenuItem('Home')
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/app' })
    view.unmount()
  })

  it('opens pathname-specific menus for every route group and runs their items', async () => {
    const cases: Array<[string, string, Array<[string, string?]>]> = [
      ['/ideas', 'Ideas', [
        ['New Scratch Idea', '/ideas'],
        ['Search Ideas'],
        ['Home', '/app'],
        ['Settings', '/settings'],
      ]],
      ['/tags', 'Ideas', [['New Scratch Idea', '/ideas'], ['Search Ideas'], ['Home', '/app'], ['Settings', '/settings']]],
      ['/app', 'Ideas', [['New Scratch Idea', '/ideas'], ['Search Ideas'], ['Home', '/app'], ['Settings', '/settings']]],
      ['/vault', 'Security Vault', [
        ['Add Password / Secret', '/vault'],
        ['Add Auth Code', '/codes'],
        ['Settings', '/settings'],
      ]],
      ['/totp', 'Security Vault', [['Add Password / Secret', '/vault'], ['Add Auth Code', '/codes'], ['Settings', '/settings']]],
      ['/codes', 'Security Vault', [['Add Password / Secret', '/vault'], ['Add Auth Code', '/codes'], ['Settings', '/settings']]],
      ['/goals', 'Goals & Workflows', [
        ['New Goal', '/goals'],
        ['New Event', '/events'],
        ['Create Flow', '/flows'],
        ['Ideas', '/ideas'],
      ]],
      ['/events', 'Goals & Workflows', [['New Goal', '/goals'], ['New Event', '/events'], ['Create Flow', '/flows'], ['Ideas', '/ideas']]],
      ['/flows', 'Goals & Workflows', [['New Goal', '/goals'], ['New Event', '/events'], ['Create Flow', '/flows'], ['Ideas', '/ideas']]],
      ['/forms', 'Forms', [
        ['New Form', '/forms'],
        ['Search Forms'],
        ['Ideas', '/ideas'],
      ]],
      ['/agents', 'Connect', [
        ['Agents', '/agents'],
        ['Ideas', '/ideas'],
        ['Search'],
        ['Home', '/app'],
      ]],
      ['/connect', 'Connect', [['Agents', '/agents'], ['Ideas', '/ideas'], ['Search'], ['Home', '/app']]],
      ['/settings', 'Settings & Identity', [
        ['Account & Profile', '/settings'],
        ['Workspaces', '/workspaces'],
        ['Agents', '/settings/agents'],
      ]],
      ['/workspaces', 'Settings & Identity', [['Account & Profile', '/settings'], ['Workspaces', '/workspaces'], ['Agents', '/settings/agents']]],
      ['/other', 'Quick Actions', [
        ['Quick Capture Idea', '/ideas'],
        ['Universal Search'],
        ['Ideas', '/ideas'],
        ['Settings', '/settings'],
      ]],
    ]

    for (const [pathname, title, items] of cases) {
      mocks.pathname = pathname
      mocks.navigate.mockClear()
      mocks.openSearch.mockClear()
      const view = renderProvider()
      await flush()
      await waitTick()
      const root = getRoot(view)
      triggerContextMenu(root)
      expect(screen.getByTestId('menu-title')).toHaveTextContent(title)
      for (const [label, expectedRoute] of items) {
        mocks.navigate.mockClear()
        mocks.openSearch.mockClear()
        clickMenuItem(label)
        if (expectedRoute) {
          if (label === 'New Scratch Idea' || label === 'Quick Capture Idea' || label === 'New Goal' || label === 'New Event' || label === 'Create Flow' || label === 'New Form') {
            expect(mocks.navigate).toHaveBeenCalledWith({ to: expectedRoute, search: { new: true } })
          } else {
            expect(mocks.navigate).toHaveBeenCalledWith({ to: expectedRoute })
          }
        } else {
          expect(mocks.openSearch).toHaveBeenCalled()
        }
      }
      view.unmount()
    }
  })

  it('handles desktop pointerdown outside, menu, sidebar, and non-element targets', async () => {
    mocks.mediaMatches = true
    const view = renderProvider()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'open-custom' }))
    await flush()
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')

    act(() => {
      window.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')

    const menu = document.createElement('div')
    menu.setAttribute('data-kylrix-context-menu', 'true')
    document.body.appendChild(menu)
    act(() => {
      menu.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')
    menu.remove()

    const aside = document.createElement('aside')
    aside.setAttribute('aria-label', 'Side panel')
    const asideChild = document.createElement('span')
    aside.appendChild(asideChild)
    document.body.appendChild(aside)
    act(() => {
      asideChild.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(screen.getByTestId('is-open')).toHaveTextContent('true')
    aside.remove()

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    act(() => {
      outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(screen.getByTestId('is-open')).toHaveTextContent('false')
    outside.remove()
    view.unmount()
  })
})

describe('ContextMenuProvider region text', () => {
  const openAndCopy = async (
    view: ReturnType<typeof renderProvider>,
    element: HTMLElement,
    expected: string | null,
  ) => {
    writeText.mockClear()
    await waitTick()
    triggerContextMenu(element)
    if (expected === null) {
      expect(screen.queryByRole('button', { name: '__item:Copy Text' })).not.toBeInTheDocument()
      return
    }
    clickMenuItem('Copy Text')
    await flush()
    expect(writeText).toHaveBeenCalledWith(expected)
  }

  it('extracts text from inputs, textareas, contenteditable, and explicit regions', async () => {
    const view = renderProvider()
    await flush()
    const root = getRoot(view)
    setSelection('')

    const input = appendElement(root, document.createElement('input'))
    input.value = 'hello world'
    input.setSelectionRange(0, 0)
    await openAndCopy(view, input, 'hello world')

    input.setSelectionRange(0, 5)
    await openAndCopy(view, input, 'hello')

    const numberInput = appendElement(root, document.createElement('input'))
    numberInput.type = 'number'
    numberInput.value = '42'
    Object.defineProperty(numberInput, 'selectionStart', { value: null, configurable: true })
    Object.defineProperty(numberInput, 'selectionEnd', { value: null, configurable: true })
    await openAndCopy(view, numberInput, '42')

    const textarea = appendElement(root, document.createElement('textarea'))
    textarea.value = 'area value'
    textarea.setSelectionRange(0, 4)
    await openAndCopy(view, textarea, 'area')

    const editable = appendElement(root, document.createElement('div'))
    editable.setAttribute('contenteditable', 'true')
    editable.textContent = 'editable content'
    setSelection('chosen selection')
    await waitTick()
    triggerContextMenu(editable)
    expect(screen.getByTestId('menu-title')).toHaveTextContent('Selection: "chosen selection"')

    setSelection('')
    Object.defineProperty(editable, 'innerText', { value: '  inner editable  ', configurable: true })
    await openAndCopy(view, editable, 'inner editable')

    setSelection(null)
    Object.defineProperty(editable, 'innerText', { value: '', configurable: true })
    editable.textContent = '  text editable  '
    await openAndCopy(view, editable, 'text editable')

    Object.defineProperty(editable, 'innerText', { value: '', configurable: true })
    editable.textContent = ''
    await openAndCopy(view, editable, null)

    setSelection('')
    const explicit = appendElement(root, document.createElement('div'))
    explicit.dataset.copyText = 'explicit copy'
    explicit.textContent = 'ignored'
    await openAndCopy(view, explicit, 'explicit copy')

    const explicitInner = appendElement(root, document.createElement('div'))
    explicitInner.setAttribute('data-context-copy', 'true')
    Object.defineProperty(explicitInner, 'innerText', { value: 'inner explicit', configurable: true })
    explicitInner.textContent = 'text explicit'
    await openAndCopy(view, explicitInner, 'inner explicit')

    const explicitText = appendElement(root, document.createElement('div'))
    explicitText.setAttribute('data-context-copy', 'true')
    explicitText.textContent = '  text explicit  '
    await openAndCopy(view, explicitText, 'text explicit')

    const explicitEmpty = appendElement(root, document.createElement('div'))
    explicitEmpty.setAttribute('data-context-copy', 'true')
    await openAndCopy(view, explicitEmpty, null)
    view.unmount()
  })

  it('extracts precise, broad, and fallback region text', async () => {
    const view = renderProvider()
    await flush()
    const root = getRoot(view)
    setSelection('')

    const pre = appendElement(root, document.createElement('pre'))
    pre.textContent = '  keep   spaces  '
    await openAndCopy(view, pre, 'keep   spaces')

    const code = appendElement(root, document.createElement('code'))
    code.textContent = '  code   spaces  '
    await openAndCopy(view, code, 'code   spaces')

    const heading = appendElement(root, document.createElement('h1'))
    heading.textContent = '  hello   world \n'
    await openAndCopy(view, heading, 'hello world')

    const preciseInner = appendElement(root, document.createElement('p'))
    Object.defineProperty(preciseInner, 'innerText', { value: 'inner   precise', configurable: true })
    preciseInner.textContent = 'fallback precise'
    await openAndCopy(view, preciseInner, 'inner precise')

    const preciseEmpty = appendElement(root, document.createElement('p'))
    await openAndCopy(view, preciseEmpty, null)

    const article = appendElement(root, document.createElement('article'))
    Object.defineProperty(article, 'innerText', { value: ' broad  inner ', configurable: true })
    article.textContent = 'broad text'
    await openAndCopy(view, article, 'broad inner')

    const row = appendElement(root, document.createElement('div'))
    row.setAttribute('role', 'row')
    row.textContent = 'row   text'
    await openAndCopy(view, row, 'row text')

    const emptyArticle = appendElement(root, document.createElement('article'))
    await openAndCopy(view, emptyArticle, null)

    const fallbackInner = appendElement(root, document.createElement('div'))
    Object.defineProperty(fallbackInner, 'innerText', { value: ' final  inner ', configurable: true })
    fallbackInner.textContent = 'final text'
    await openAndCopy(view, fallbackInner, 'final inner')

    const fallbackText = appendElement(root, document.createElement('div'))
    fallbackText.textContent = '  final   text  '
    await openAndCopy(view, fallbackText, 'final text')

    const fallbackEmpty = appendElement(root, document.createElement('div'))
    await openAndCopy(view, fallbackEmpty, null)
    view.unmount()
  })

  it('falls back to execCommand when clipboard API is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const execCommand = vi.fn(() => true)
    document.execCommand = execCommand
    const view = renderProvider()
    await flush()
    const root = getRoot(view)
    setSelection('')
    const element = appendElement(root, document.createElement('div'))
    element.textContent = 'fallback'
    triggerContextMenu(element)
    clickMenuItem('Copy Text')
    await flush()
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(document.querySelectorAll('textarea').length).toBe(0)
    view.unmount()

    Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true })
    execCommand.mockClear()
    const second = renderProvider()
    await flush()
    const secondElement = appendElement(getRoot(second), document.createElement('div'))
    secondElement.textContent = 'fallback two'
    triggerContextMenu(secondElement)
    clickMenuItem('Copy Text')
    await flush()
    expect(execCommand).toHaveBeenCalledWith('copy')
    second.unmount()
  })
})
