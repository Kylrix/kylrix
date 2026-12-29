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
import { X } from 'lucide-react'

export type SidebarWidth = 'compact' | 'default' | 'detail' | 'wide' | number

export const SIDEBAR_WIDTHS: Record<Exclude<SidebarWidth, number>, number> = {
  compact: 380,
  default: 420,
  detail: 560,
  wide: 720,
}

export function resolveSidebarWidth(width: SidebarWidth | undefined): number {
  if (typeof width === 'number') return Math.max(280, Math.min(960, width))
  if (width && width in SIDEBAR_WIDTHS) return SIDEBAR_WIDTHS[width]
  return SIDEBAR_WIDTHS.default
}

export type SidebarLayerApi = {
  key: string
  close: (result?: unknown) => void
  back: () => void
  send: (targetKey: string, payload: unknown) => void
  subscribe: (listener: (payload: unknown) => void) => () => void
}

export type SidebarPresentation = 'fullscreen' | 'bottom' | 'top'

const MOBILE_BOTTOM_HEIGHT = 60

function resolveMobileHeight(
  presentation: SidebarPresentation,
  mobileHeight: number | undefined,
): number {
  if (presentation === 'fullscreen') return 100
  if (presentation === 'top') return mobileHeight ?? 64
  return mobileHeight === 100 ? 100 : MOBILE_BOTTOM_HEIGHT
}

export type SidebarLayerInput = {
  key?: string
  width?: SidebarWidth
  title?: string
  sticky?: boolean
  presentation?: SidebarPresentation
  mobileHeight?: number
  render: (api: SidebarLayerApi) => ReactNode
  onResult?: (result: unknown) => void
  onMessage?: (payload: unknown, api: SidebarLayerApi) => void
  onClose?: () => void
}

type SidebarLayerRecord = {
  key: string
  width: number
  title?: string
  sticky: boolean
  presentation: SidebarPresentation
  mobileHeight: number
  originPath: string
  render: (api: SidebarLayerApi) => ReactNode
  api: SidebarLayerApi
  onResult?: (result: unknown) => void
  onMessage?: (payload: unknown, api: SidebarLayerApi) => void
  onClose?: () => void
  listeners: Set<(payload: unknown) => void>
}

type NativeSidebarHostValue = {
  displayLayers: SidebarLayerRecord[]
  slideIn: boolean
  hasOpenLayers: boolean
  back: () => void
}

export type NativeSidebarContextValue = {
  open: (input: SidebarLayerInput) => string
  push: (input: SidebarLayerInput) => string
  swap: (input: SidebarLayerInput) => string
  update: (key: string, patch: Partial<SidebarLayerInput>) => void
  remove: (key: string, options?: { silent?: boolean }) => void
  back: () => void
  close: (keyOrResult?: string | unknown, result?: unknown) => void
  dismiss: () => void
  dismissNonSticky: (keepPath?: string) => void
  send: (targetKey: string, payload: unknown) => void
  layers: Array<{ key: string; width: number; title?: string; sticky: boolean }>
  topKey: string | null
  width: number
  isOpen: boolean
}

const NativeSidebarContext = createContext<NativeSidebarContextValue | null>(null)
const NativeSidebarHostContext = createContext<NativeSidebarHostValue | null>(null)

let layerSequence = 0

export function NativeSidebarProvider({ children }: { children: ReactNode }) {
  const [layers, setLayers] = useState<SidebarLayerRecord[]>([])
  const [exitingLayers, setExitingLayers] = useState<SidebarLayerRecord[]>([])
  const [slideIn, setSlideIn] = useState(false)
  const layersRef = useRef<SidebarLayerRecord[]>([])
  const slideInRef = useRef(false)
  const exitTimer = useRef<number | null>(null)
  const rafA = useRef<number | null>(null)
  const rafB = useRef<number | null>(null)

  const clearAnimationFrames = useCallback(() => {
    if (rafA.current !== null) cancelAnimationFrame(rafA.current)
    if (rafB.current !== null) cancelAnimationFrame(rafB.current)
    rafA.current = null
    rafB.current = null
  }, [])

  const clearExitTimer = useCallback(() => {
    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current)
    exitTimer.current = null
  }, [])

  const commitLayers = useCallback((next: SidebarLayerRecord[]) => {
    layersRef.current = next
    setLayers(next)
  }, [])

  const cancelExit = useCallback(() => {
    clearExitTimer()
    setExitingLayers([])
  }, [clearExitTimer])

  const playExit = useCallback(
    (exiting: SidebarLayerRecord[]) => {
      cancelExit()
      clearAnimationFrames()
      layersRef.current = []
      setLayers([])
      setExitingLayers(exiting)
      setSlideIn(false)
      slideInRef.current = false
      exitTimer.current = window.setTimeout(() => {
        setExitingLayers([])
        slideInRef.current = false
        setSlideIn(false)
      }, 300)
    },
    [cancelExit, clearAnimationFrames],
  )

  useEffect(() => {
    return () => {
      clearAnimationFrames()
      clearExitTimer()
    }
  }, [clearAnimationFrames, clearExitTimer])

  const sendToLayer = useCallback((targetKey: string, payload: unknown) => {
    const target = layersRef.current.find((layer) => layer.key === targetKey)
    if (!target) return
    target.onMessage?.(payload, target.api)
    for (const listener of target.listeners) listener(payload)
  }, [])

  const notifyClosed = useCallback((closed: SidebarLayerRecord[]) => {
    for (const layer of closed) layer.onClose?.()
  }, [])

  const closeAt = useCallback(
    (index: number, result?: unknown) => {
      const current = layersRef.current
      const target = current.at(index)!
      if (result !== undefined) target.onResult?.(result)
      const next = current.slice(0, index)
      const removed = current.slice(index)
      if (next.length === 0) {
        playExit([target])
      } else {
        commitLayers(next)
      }
      notifyClosed(removed)
    },
    [commitLayers, notifyClosed, playExit],
  )

  const makeLayer = useCallback(
    (input: SidebarLayerInput, reservedKeys: string[]): SidebarLayerRecord => {
      const baseKey = input.key || `layer-${++layerSequence}`
      let key = baseKey
      let suffix = 2
      while (reservedKeys.includes(key)) {
        key = `${baseKey}-${suffix++}`
      }
      const listeners = new Set<(payload: unknown) => void>()
      const record = {} as SidebarLayerRecord
      const closeSelf = (result?: unknown) => {
        const index = layersRef.current.findIndex((layer) => layer.key === key)
        if (index < 0) return
        closeAt(index, result)
      }
      const api: SidebarLayerApi = {
        key,
        close: closeSelf,
        back: () => closeSelf(),
        send: (targetKey: string, payload: unknown) => sendToLayer(targetKey, payload),
        subscribe: (listener: (payload: unknown) => void) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      }
      record.key = key
      record.width = resolveSidebarWidth(input.width)
      record.title = input.title
      record.sticky = Boolean(input.sticky)
      record.presentation = input.presentation ?? 'fullscreen'
      record.mobileHeight = resolveMobileHeight(record.presentation, input.mobileHeight)
      record.originPath = window.location.pathname
      record.render = input.render
      record.api = api
      record.onResult = input.onResult
      record.onMessage = input.onMessage
      record.onClose = input.onClose
      record.listeners = listeners
      return record
    },
    [closeAt, sendToLayer],
  )

  const processNext = useCallback(
    (next: SidebarLayerRecord[], previous: SidebarLayerRecord[]) => {
      clearExitTimer()
      setExitingLayers([])
      const wasEmpty = previous.length === 0
      layersRef.current = next
      setLayers(next)
      if (wasEmpty) {
        setSlideIn(false)
        clearAnimationFrames()
        rafA.current = requestAnimationFrame(() => {
          rafB.current = requestAnimationFrame(() => {
            slideInRef.current = true
            setSlideIn(true)
          })
        })
      } else {
        slideInRef.current = true
        setSlideIn(true)
      }
    },
    [clearAnimationFrames, clearExitTimer],
  )

  const open = useCallback(
    (input: SidebarLayerInput) => {
      const previous = layersRef.current
      const layer = makeLayer(input, [])
      if (previous.length > 0) notifyClosed(previous)
      processNext([layer], previous)
      return layer.key
    },
    [makeLayer, notifyClosed, processNext],
  )

  const push = useCallback(
    (input: SidebarLayerInput) => {
      const previous = layersRef.current
      const layer = makeLayer(
        input,
        previous.map((entry) => entry.key),
      )
      processNext([...previous, layer], previous)
      return layer.key
    },
    [makeLayer, processNext],
  )

  const swap = useCallback(
    (input: SidebarLayerInput) => {
      const previous = layersRef.current
      if (previous.length === 0) {
        const layer = makeLayer(input, [])
        processNext([layer], previous)
        return layer.key
      }
      const lower = previous.slice(0, -1)
      const replaced = previous[previous.length - 1]
      const layer = makeLayer(
        input,
        lower.map((entry) => entry.key),
      )
      processNext([...lower, layer], previous)
      notifyClosed([replaced])
      return layer.key
    },
    [makeLayer, notifyClosed, processNext],
  )

  const update = useCallback(
    (key: string, patch: Partial<SidebarLayerInput>) => {
      const current = layersRef.current
      if (!current.some((layer) => layer.key === key)) return
      const next = current.map((layer) => {
        if (layer.key !== key) return layer
        const presentation =
          patch.presentation !== undefined ? patch.presentation : layer.presentation
        const requestedHeight =
          patch.mobileHeight !== undefined
            ? patch.mobileHeight
            : patch.presentation !== undefined
              ? undefined
              : layer.mobileHeight
        return {
          ...layer,
          width: patch.width !== undefined ? resolveSidebarWidth(patch.width) : layer.width,
          title: patch.title !== undefined ? patch.title : layer.title,
          sticky: patch.sticky !== undefined ? patch.sticky : layer.sticky,
          presentation,
          mobileHeight: resolveMobileHeight(presentation, requestedHeight),
          render: patch.render ? patch.render : layer.render,
          onResult: patch.onResult !== undefined ? patch.onResult : layer.onResult,
          onMessage: patch.onMessage !== undefined ? patch.onMessage : layer.onMessage,
          onClose: patch.onClose !== undefined ? patch.onClose : layer.onClose,
        }
      })
      commitLayers(next)
    },
    [commitLayers],
  )

  const remove = useCallback(
    (key: string, options?: { silent?: boolean }) => {
      const current = layersRef.current
      const target = current.find((layer) => layer.key === key)
      if (!target) return
      const next = current.filter((layer) => layer.key !== key)
      if (next.length === 0) {
        if (options?.silent) {
          cancelExit()
          commitLayers([])
        } else {
          playExit([target])
        }
      } else {
        commitLayers(next)
      }
      if (!options?.silent) notifyClosed([target])
    },
    [cancelExit, commitLayers, notifyClosed, playExit],
  )

  const close = useCallback(
    (keyOrResult?: string | unknown, explicitResult?: unknown) => {
      const current = layersRef.current
      if (current.length === 0) return
      if (typeof keyOrResult === 'string') {
        const index = current.findIndex((layer) => layer.key === keyOrResult)
        if (index < 0) return
        closeAt(index, explicitResult)
        return
      }
      closeAt(current.length - 1, keyOrResult)
    },
    [closeAt],
  )

  const back = useCallback(() => close(), [close])

  const dismiss = useCallback(() => {
    const current = layersRef.current
    if (current.length === 0) return
    playExit(current)
    notifyClosed(current)
  }, [notifyClosed, playExit])

  const dismissNonSticky = useCallback(
    (keepPath?: string) => {
      const current = layersRef.current
      if (current.length === 0) return
      const kept = current.filter(
        (layer) =>
          layer.sticky || (keepPath !== undefined && layer.originPath === keepPath),
      )
      const removed = current.filter(
        (layer) =>
          !layer.sticky && (keepPath === undefined || layer.originPath !== keepPath),
      )
      if (removed.length === 0) return
      if (kept.length === 0) {
        playExit(removed)
      } else {
        commitLayers(kept)
      }
      notifyClosed(removed)
    },
    [commitLayers, notifyClosed, playExit],
  )

  useEffect(() => {
    const hasOpen = layers.length > 0
    if (!hasOpen) return
    const media = window.matchMedia('(max-width: 767px)')
    let locked = false
    const apply = () => {
      if (media.matches) {
        if (!locked) {
          locked = true
          document.body.style.overflow = 'hidden'
        }
      } else if (locked) {
        locked = false
        document.body.style.overflow = ''
      }
    }
    apply()
    media.addEventListener('change', apply)
    return () => {
      media.removeEventListener('change', apply)
      if (locked) document.body.style.overflow = ''
    }
  }, [layers.length])

  useEffect(() => {
    if (layers.length === 0) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [layers.length, close])

  useEffect(() => {
    if (layers.length === 0) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      const target = event.target
      if (!(target instanceof Element)) return
      const current = layersRef.current
      const topLayer = current.at(-1)
      if (!topLayer) return
      if (topLayer.key === 'object-context-actions') return
      if (target.closest('[data-native-sidebar-backdrop]')) return
      if (target.closest('[data-kylrix-context-menu="true"]')) return
      const clickedLayer = target.closest('[data-native-sidebar-layer]')
      if (clickedLayer?.getAttribute('data-native-sidebar-layer') === topLayer.key) return
      closeAt(current.length - 1)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [layers.length, closeAt])

  const top = layers.length > 0 ? layers[layers.length - 1] : null
  const displayLayers = layers.length > 0 ? layers : exitingLayers

  const value = useMemo<NativeSidebarContextValue>(
    () => ({
      open,
      push,
      swap,
      update,
      remove,
      back,
      close,
      dismiss,
      dismissNonSticky,
      send: sendToLayer,
      layers: layers.map((layer) => ({
        key: layer.key,
        width: layer.width,
        title: layer.title,
        sticky: layer.sticky,
      })),
      topKey: top?.key ?? null,
      width: top?.width ?? 0,
      isOpen: layers.length > 0,
    }),
    [
      open,
      push,
      swap,
      update,
      remove,
      back,
      close,
      dismiss,
      dismissNonSticky,
      sendToLayer,
      layers,
      top?.key,
      top?.width,
    ],
  )

  const hostValue = useMemo<NativeSidebarHostValue>(
    () => ({
      displayLayers,
      slideIn,
      hasOpenLayers: layers.length > 0,
      back,
    }),
    [displayLayers, slideIn, layers.length, back],
  )

  return (
    <NativeSidebarContext.Provider value={value}>
      <NativeSidebarHostContext.Provider value={hostValue}>
        {children}
      </NativeSidebarHostContext.Provider>
    </NativeSidebarContext.Provider>
  )
}

export function NativeSidebarHost() {
  const host = useContext(NativeSidebarHostContext)
  if (!host || host.displayLayers.length === 0) return null
  const { displayLayers, slideIn, hasOpenLayers, back } = host
  const topIndex = displayLayers.length - 1
  const active = displayLayers[topIndex]
  const topIsFullscreen = active.presentation === 'fullscreen'
  const exiting = !hasOpenLayers

  return (
    <>
      <button
        type="button"
        aria-label="Close sidebar"
        data-native-sidebar-backdrop="true"
        onClick={() => back()}
        className={`fixed inset-0 z-[1340] bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 md:hidden ${
          slideIn && hasOpenLayers ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      {displayLayers.map((layer, index) => {
        const isTopLayer = index === topIndex
        const presentation = layer.presentation
        const height = layer.mobileHeight
        const mobilePosition =
          presentation === 'top'
            ? 'inset-x-0 top-0 h-[var(--sb-h)] w-full rounded-b-[24px] border-b border-[var(--ob-border)] shadow-[0_24px_60px_rgba(0,0,0,0.55)]'
            : presentation === 'bottom'
              ? 'inset-x-0 bottom-0 h-[var(--sb-h)] w-full rounded-t-[28px] border-t border-[var(--ob-border)] shadow-[0_-24px_60px_rgba(0,0,0,0.85)]'
              : 'inset-0 h-dvh w-full'
        const topTransform = slideIn
          ? 'translate-y-0'
          : presentation === 'top'
            ? '-translate-y-[110%]'
            : 'translate-y-full'
        const mobileStackTransform =
          presentation === 'top'
            ? 'translate-y-3 scale-[0.94] origin-top'
            : presentation === 'bottom'
              ? '-translate-y-3 scale-[0.94] origin-bottom'
              : 'scale-[0.96] origin-top'
        const visibleMobile = isTopLayer || !topIsFullscreen
        const visibility = exiting
          ? isTopLayer
            ? 'flex'
            : 'hidden'
          : isTopLayer
            ? 'flex'
            : visibleMobile
              ? 'flex pointer-events-none'
              : 'hidden'
        const desktopVisibility = isTopLayer && !exiting ? 'md:flex' : 'md:hidden'
        const desktopTransform = exiting
          ? 'md:translate-x-full'
          : 'md:translate-x-0 md:translate-y-0 md:scale-100'
        return (
          <aside
            key={layer.key}
            data-native-sidebar-layer={layer.key}
            aria-label={layer.title || 'Side panel'}
            aria-modal={isTopLayer}
            aria-hidden={!isTopLayer}
            style={
              {
                '--sb-w': `${layer.width}px`,
                '--sb-h': `${height}dvh`,
                zIndex: 1350 + index,
              } as React.CSSProperties
            }
            className={`ob-depth-rail fixed flex-col overflow-hidden bg-[var(--ob-surface)] text-white transition-transform duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] ${mobilePosition} md:top-[var(--ob-sidebar-top)] md:right-0 md:bottom-0 md:left-auto md:h-auto md:max-h-[calc(100dvh-var(--ob-sidebar-top))] md:w-[var(--sb-w)] md:max-w-[100vw] md:rounded-none md:border-t-0 md:border-b-0 md:border-l md:border-[var(--ob-border)] md:shadow-none ${isTopLayer ? `${topTransform} ${desktopTransform} ${desktopVisibility}` : `${mobileStackTransform} ${visibility} md:translate-x-0 md:translate-y-0 md:scale-100 ${desktopVisibility}`} ${isTopLayer ? visibility : ''}`}
          >
            <div className="flex h-full min-h-0 w-full flex-col">
              {layer.render(layer.api)}
            </div>
          </aside>
        )
      })}
    </>
  )
}

export function useNativeSidebar(): NativeSidebarContextValue {
  const context = useContext(NativeSidebarContext)
  if (!context) {
    throw new Error('useNativeSidebar must be used inside NativeSidebarProvider')
  }
  return context
}

export function useSidebarPanel(
  open: boolean,
  options: {
    key: string
    width?: SidebarWidth
    sticky?: boolean
    presentation?: SidebarPresentation
    mobileHeight?: number
    revision?: unknown
    render: (api: SidebarLayerApi) => ReactNode
    onClose?: () => void
  },
) {
  const sidebar = useNativeSidebar()
  const sidebarRef = useRef(sidebar)
  sidebarRef.current = sidebar
  const renderRef = useRef(options.render)
  renderRef.current = options.render
  const onCloseRef = useRef(options.onClose)
  onCloseRef.current = options.onClose
  const { key, width, sticky, presentation, mobileHeight, revision } = options
  const optionsRef = useRef({ width, sticky, presentation, mobileHeight, revision })
  optionsRef.current = { width, sticky, presentation, mobileHeight, revision }
  const openRef = useRef(open)
  openRef.current = open
  const appliedRef = useRef<{
    key: string
    width?: SidebarWidth
    sticky?: boolean
    presentation?: SidebarPresentation
    mobileHeight?: number
    revision?: unknown
  } | null>(null)

  useEffect(() => {
    const activeSidebar = sidebarRef.current
    if (!open) {
      appliedRef.current = null
      activeSidebar.remove(key)
      return
    }
    const current = optionsRef.current
    const layerInput: SidebarLayerInput = {
      key,
      width: current.width,
      sticky: current.sticky,
      presentation: current.presentation,
      mobileHeight: current.mobileHeight,
      onClose: () => onCloseRef.current?.(),
      render: (api) => renderRef.current(api),
    }
    if (activeSidebar.layers.some((layer) => layer.key === key)) {
      activeSidebar.update(key, layerInput)
    } else {
      activeSidebar.push(layerInput)
    }
    appliedRef.current = { key, ...current }
    return () => {
      if (!openRef.current) return
      appliedRef.current = null
      sidebarRef.current.remove(key, { silent: true })
    }
  }, [open, key])

  useEffect(() => {
    if (!open) return
    const applied = appliedRef.current
    if (
      applied &&
      applied.key === key &&
      applied.width === width &&
      applied.sticky === sticky &&
      applied.presentation === presentation &&
      applied.mobileHeight === mobileHeight &&
      applied.revision === revision
    ) {
      return
    }
    const activeSidebar = sidebarRef.current
    if (!activeSidebar.layers.some((layer) => layer.key === key)) return
    activeSidebar.update(key, {
      key,
      width,
      sticky,
      presentation,
      mobileHeight,
      onClose: () => onCloseRef.current?.(),
      render: (api) => renderRef.current(api),
    })
    appliedRef.current = { key, width, sticky, presentation, mobileHeight, revision }
  }, [open, key, width, sticky, presentation, mobileHeight, revision])
}

export function SidebarCloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close sidebar"
      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)]"
    >
      <X size={15} />
    </button>
  )
}
