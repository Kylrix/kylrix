import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter, useRouterState } from '@tanstack/react-router'
import {
  Bot,
  CalendarDays,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Tag,
  Target,
  Workflow,
} from 'lucide-react'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { ContextMenuPanel } from './ContextMenuPanel'

export type ContextMenuItem = {
  label: string
  icon?: ReactNode
  onClick?: (event?: unknown) => void | Promise<void>
  submenu?: ContextMenuItem[]
  variant?: 'default' | 'destructive'
  keepOpen?: boolean
}

export type OpenContextMenuInput = {
  title?: string
  items: ContextMenuItem[]
}

type MenuState = {
  id: number
  title: string
  items: ContextMenuItem[]
}

type ContextMenuContextValue = {
  openMenu: (input: OpenContextMenuInput) => void
  closeMenu: () => void
  isOpen: boolean
  state: MenuState | null
}

const ContextMenuContext = createContext<ContextMenuContextValue | null>(null)
const MENU_KEY = 'object-context-actions'
const DESKTOP_QUERY = '(min-width: 768px)'

function getRegionText(target: HTMLElement): string {
  const editable = target.closest<HTMLElement>('input, textarea, [contenteditable="true"]')

  if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
    const start = editable.selectionStart ?? 0
    const end = editable.selectionEnd ?? 0
    const selected = start !== end ? editable.value.slice(start, end) : ''
    return (selected || editable.value).trim()
  }

  if (editable) {
    const selection = window.getSelection()?.toString().trim()
    return (selection || editable.innerText || editable.textContent || '').trim()
  }

  const explicitRegion = target.closest('[data-copy-text], [data-context-copy]')
  if (explicitRegion instanceof HTMLElement) {
    const value = explicitRegion.dataset.copyText
    return (value || explicitRegion.innerText || explicitRegion.textContent || '').trim()
  }

  const preciseRegion = target.closest(
    'h1, h2, h3, h4, h5, h6, p, li, td, th, label, code, pre, blockquote, button, a',
  )
  if (preciseRegion instanceof HTMLElement) {
    const tag = preciseRegion.tagName.toLowerCase()
    const raw = preciseRegion.innerText || preciseRegion.textContent || ''
    return (tag === 'pre' || tag === 'code' ? raw : raw.replace(/\s+/g, ' ')).trim()
  }

  const broadRegion = target.closest('article, [role="row"], [role="listitem"], [data-testid]')
  if (broadRegion instanceof HTMLElement) {
    return (broadRegion.innerText || broadRegion.textContent || '').replace(/\s+/g, ' ').trim()
  }

  const raw = target.innerText || target.textContent || ''
  return raw.replace(/\s+/g, ' ').trim()
}

async function copyText(text: string): Promise<void> {
  if (!text) return
  const clipboard = navigator.clipboard as Clipboard | undefined
  if (clipboard?.writeText) {
    await clipboard.writeText(text)
    return
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}

export function useContextMenu(): ContextMenuContextValue {
  const context = useContext(ContextMenuContext)
  if (!context) {
    throw new Error('useContextMenu must be used inside ContextMenuProvider')
  }
  return context
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MenuState | null>(null)
  const [isDesktop, setIsDesktop] = useState(false)
  const menuSequence = useRef(0)
  const menuOpenedInCurrentTick = useRef(false)
  const sidebar = useNativeSidebar()
  const sidebarRef = useRef(sidebar)
  sidebarRef.current = sidebar
  const router = useRouter()
  const pathname = useRouterState({ select: (location) => location.location.pathname })

  const closeMenu = useCallback(() => {
    setState(null)
    const current = sidebarRef.current
    if (current.layers.some((layer) => layer.key === MENU_KEY)) {
      current.close(MENU_KEY)
    }
  }, [])

  const closeMenuRef = useRef(closeMenu)
  closeMenuRef.current = closeMenu

  const openMenu = useCallback((input: OpenContextMenuInput) => {
    const menu: MenuState = {
      id: ++menuSequence.current,
      title: input.title ?? 'Quick Actions',
      items: input.items,
    }
    menuOpenedInCurrentTick.current = true
    window.setTimeout(() => {
      menuOpenedInCurrentTick.current = false
    }, 0)
    setState(menu)

    const desktop = window.matchMedia(DESKTOP_QUERY).matches
    if (!desktop) return
    const current = sidebarRef.current
    const render = (api: SidebarLayerApi) => (
      <div className="flex h-full min-h-0 w-full flex-col bg-[#161412] text-white">
        <ContextMenuPanel
          key={menu.id}
          onCloseAction={() => {
            closeMenuRef.current()
            api.close()
          }}
          items={menu.items}
          title={menu.title}
        />
      </div>
    )
    if (current.layers.some((layer) => layer.key === MENU_KEY)) {
      current.update(MENU_KEY, { render })
    } else {
      current.push({
        key: MENU_KEY,
        width: 'compact',
        title: 'Actions',
        render,
      })
    }
  }, [])

  useEffect(() => {
    setIsDesktop(window.matchMedia(DESKTOP_QUERY).matches)
    const media = window.matchMedia(DESKTOP_QUERY)
    const onChange = () => {
      setIsDesktop(media.matches)
      if (state) closeMenuRef.current()
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [state])

  useEffect(() => {
    if (!state || !isDesktop) return
    if (!sidebar.layers.some((layer) => layer.key === MENU_KEY)) {
      setState(null)
    }
  }, [state, isDesktop, sidebar.layers])

  useEffect(() => {
    if (!state) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenuRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [state])

  useEffect(() => {
    if (!state || !isDesktop) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-kylrix-context-menu="true"]')) return
      if (target.closest('aside[aria-label="Side panel"]')) return
      closeMenuRef.current()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [state, isDesktop])

  useEffect(() => {
    closeMenuRef.current()
  }, [pathname])

  useEffect(() => {
    const suppressNativeMenu = (event: MouseEvent) => {
      event.preventDefault()
    }
    document.addEventListener('contextmenu', suppressNativeMenu, true)
    return () => document.removeEventListener('contextmenu', suppressNativeMenu, true)
  }, [])

  useEffect(() => {
    const handleGlobalContextMenu = (event: MouseEvent) => {
      event.preventDefault()
      const target = event.target
      if (target instanceof Element && target.closest('[data-kylrix-context-menu="true"]')) {
        return
      }
      if (menuOpenedInCurrentTick.current) {
        menuOpenedInCurrentTick.current = false
        return
      }
      if (!(target instanceof HTMLElement)) return

      const regionText = getRegionText(target)
      const selectionText = window.getSelection()?.toString().trim() ?? ''

      if (selectionText.length > 0) {
        const snippet =
          selectionText.length > 28
            ? `"${selectionText.slice(0, 25)}..."`
            : `"${selectionText}"`
        openMenu({
          title: `Selection: ${snippet}`,
          items: [
            {
              label: 'Copy Selected Text',
              icon: <Copy size={16} />,
              onClick: () => copyText(selectionText),
            },
            {
              label: 'Create Idea with Selection',
              icon: <FileText size={16} />,
              onClick: () => {
                try {
                  window.localStorage.setItem('kylrix:draft:prefill', selectionText)
                } catch {
                  /* storage unavailable */
                }
                void router.navigate({ to: '/ideas', search: { new: true } })
              },
            },
            {
              label: 'Search Selection',
              icon: <Search size={16} />,
              onClick: () => {
                void router.navigate({ to: '/search', search: { q: selectionText.slice(0, 80) } })
              },
            },
          ],
        })
        return
      }

      const image = target.closest('img')
      if (image instanceof HTMLImageElement && image.src) {
        const src = image.src
        openMenu({
          title: 'Media Actions',
          items: [
            {
              label: 'Open Image Full View',
              icon: <ExternalLink size={16} />,
              onClick: () => window.open(src, '_blank', 'noopener,noreferrer'),
            },
            {
              label: 'Copy Image URL',
              icon: <Share2 size={16} />,
              onClick: () => copyText(src),
            },
          ],
        })
        return
      }

      const isSidebar = Boolean(target.closest('[data-testid="sidebar"]'))
      const isTopbar = Boolean(target.closest('header'))

      if (isSidebar) {
        openMenu({
          title: 'Navigation Hub',
          items: [
            { label: 'Ideas', icon: <FileText size={16} />, onClick: () => void router.navigate({ to: '/ideas' }) },
            { label: 'Goals', icon: <Target size={16} />, onClick: () => void router.navigate({ to: '/goals' }) },
            { label: 'Events', icon: <CalendarDays size={16} />, onClick: () => void router.navigate({ to: '/events' }) },
            { label: 'Forms', icon: <FileSpreadsheet size={16} />, onClick: () => void router.navigate({ to: '/forms' }) },
            { label: 'Flows', icon: <Workflow size={16} />, onClick: () => void router.navigate({ to: '/flows' }) },
            { label: 'Vault', icon: <Lock size={16} />, onClick: () => void router.navigate({ to: '/vault' }) },
            { label: 'Auth codes', icon: <ShieldCheck size={16} />, onClick: () => void router.navigate({ to: '/codes' }) },
            { label: 'Tags', icon: <Tag size={16} />, onClick: () => void router.navigate({ to: '/tags' }) },
            { label: 'Settings', icon: <Settings size={16} />, onClick: () => void router.navigate({ to: '/settings' }) },
          ],
        })
        return
      }

      if (isTopbar) {
        openMenu({
          title: 'Topbar Actions',
          items: [
            { label: 'Universal Search', icon: <Search size={16} />, onClick: () => void router.navigate({ to: '/search', search: { q: '' } }) },
            { label: 'Quick Capture Idea', icon: <Plus size={16} />, onClick: () => void router.navigate({ to: '/ideas', search: { new: true } }) },
            { label: 'Home', icon: <Layers size={16} />, onClick: () => void router.navigate({ to: '/app' }) },
          ],
        })
        return
      }

      let title = 'Quick Actions'
      const items: ContextMenuItem[] = []

      if (pathname.startsWith('/ideas') || pathname.startsWith('/tags') || pathname === '/app') {
        title = 'Ideas'
        items.push(
          { label: 'New Scratch Idea', icon: <Plus size={16} />, onClick: () => void router.navigate({ to: '/ideas', search: { new: true } }) },
          { label: 'Search Ideas', icon: <Search size={16} />, onClick: () => void router.navigate({ to: '/search', search: { q: '' } }) },
          { label: 'Home', icon: <Layers size={16} />, onClick: () => void router.navigate({ to: '/app' }) },
          { label: 'Settings', icon: <Settings size={16} />, onClick: () => void router.navigate({ to: '/settings' }) },
        )
      } else if (pathname.startsWith('/vault') || pathname.startsWith('/totp') || pathname.startsWith('/codes')) {
        title = 'Security Vault'
        items.push(
          { label: 'Add Password / Secret', icon: <Plus size={16} />, onClick: () => void router.navigate({ to: '/vault' }) },
          { label: 'Add Auth Code', icon: <ShieldCheck size={16} />, onClick: () => void router.navigate({ to: '/codes' }) },
          { label: 'Settings', icon: <Settings size={16} />, onClick: () => void router.navigate({ to: '/settings' }) },
        )
      } else if (pathname.startsWith('/goals') || pathname.startsWith('/events') || pathname.startsWith('/flows')) {
        title = 'Goals & Workflows'
        items.push(
          { label: 'New Goal', icon: <Plus size={16} />, onClick: () => void router.navigate({ to: '/goals', search: { new: true } }) },
          { label: 'New Event', icon: <CalendarDays size={16} />, onClick: () => void router.navigate({ to: '/events', search: { new: true } }) },
          { label: 'Create Flow', icon: <Workflow size={16} />, onClick: () => void router.navigate({ to: '/flows', search: { new: true } }) },
          { label: 'Ideas', icon: <FileText size={16} />, onClick: () => void router.navigate({ to: '/ideas' }) },
        )
      } else if (pathname.startsWith('/forms')) {
        title = 'Forms'
        items.push(
          { label: 'New Form', icon: <Plus size={16} />, onClick: () => void router.navigate({ to: '/forms', search: { new: true } }) },
          { label: 'Search Forms', icon: <Search size={16} />, onClick: () => void router.navigate({ to: '/search', search: { q: '' } }) },
          { label: 'Ideas', icon: <FileText size={16} />, onClick: () => void router.navigate({ to: '/ideas' }) },
        )
      } else if (pathname.startsWith('/agents') || pathname.startsWith('/connect')) {
        title = 'Connect'
        items.push(
          { label: 'Agents', icon: <Bot size={16} />, onClick: () => void router.navigate({ to: '/agents' }) },
          { label: 'Ideas', icon: <FileText size={16} />, onClick: () => void router.navigate({ to: '/ideas' }) },
          { label: 'Search', icon: <Search size={16} />, onClick: () => void router.navigate({ to: '/search', search: { q: '' } }) },
          { label: 'Home', icon: <Layers size={16} />, onClick: () => void router.navigate({ to: '/app' }) },
        )
      } else if (pathname.startsWith('/settings') || pathname.startsWith('/workspaces')) {
        title = 'Settings & Identity'
        items.push(
          { label: 'Account & Profile', icon: <Settings size={16} />, onClick: () => void router.navigate({ to: '/settings' }) },
          { label: 'Workspaces', icon: <Layers size={16} />, onClick: () => void router.navigate({ to: '/workspaces' }) },
          { label: 'Agents', icon: <Bot size={16} />, onClick: () => void router.navigate({ to: '/settings/agents' }) },
        )
      } else {
        items.push(
          { label: 'Quick Capture Idea', icon: <Plus size={16} />, onClick: () => void router.navigate({ to: '/ideas', search: { new: true } }) },
          { label: 'Universal Search', icon: <Search size={16} />, onClick: () => void router.navigate({ to: '/search', search: { q: '' } }) },
          { label: 'Ideas', icon: <FileText size={16} />, onClick: () => void router.navigate({ to: '/ideas' }) },
          { label: 'Settings', icon: <Settings size={16} />, onClick: () => void router.navigate({ to: '/settings' }) },
        )
      }

      if (regionText) {
        items.unshift({
          label: 'Copy Text',
          icon: <Copy size={16} />,
          onClick: () => copyText(regionText),
        })
      }

      openMenu({ title, items })
    }

    window.addEventListener('contextmenu', handleGlobalContextMenu)
    return () => window.removeEventListener('contextmenu', handleGlobalContextMenu)
  }, [openMenu, pathname, router])

  const value = useMemo<ContextMenuContextValue>(
    () => ({ openMenu, closeMenu, isOpen: state !== null, state }),
    [openMenu, closeMenu, state],
  )

  return (
    <ContextMenuContext.Provider value={value}>
      {children}
      {state && !isDesktop && typeof document !== 'undefined'
        ? createPortal(
            <>
              <div
                className="fixed inset-0 z-[10090] cursor-default bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ease-in-out"
                onClick={closeMenu}
                onContextMenu={(event) => {
                  event.preventDefault()
                  closeMenu()
                }}
              />
              <div
                data-kylrix-context-menu="true"
                className="animate-slide-up fixed inset-x-0 bottom-0 z-[10100] flex max-h-[60dvh] w-full max-w-none flex-col overflow-hidden rounded-t-[28px] border-t border-white/[0.08] bg-[#161412] pb-[env(safe-area-inset-bottom)] text-white shadow-[0_-24px_60px_rgba(0,0,0,0.85)]"
                onClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.preventDefault()}
              >
                <div className="flex shrink-0 justify-center px-4 pb-0.5 pt-3">
                  <div className="h-1 w-10 rounded-full bg-white/20" />
                </div>
                <ContextMenuPanel
                  key={state.id}
                  onCloseAction={closeMenu}
                  items={state.items}
                  title={state.title}
                />
              </div>
            </>,
            document.body,
          )
        : null}
    </ContextMenuContext.Provider>
  )
}
