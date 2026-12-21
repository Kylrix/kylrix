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

type NativeSidebarContextValue = {
  open: (input: SidebarLayerInput) => string
  push: (input: SidebarLayerInput) => string
  swap: (input: SidebarLayerInput) => string
  update: (key: string, patch: Partial<SidebarLayerInput>) => void
  back: () => void
  close: (keyOrResult?: string | unknown, result?: unknown) => void
  dismiss: () => void
  dismissNonSticky: () => void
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
      const api: SidebarLayerApi = {
        key,
        close: (result?: unknown) => {
          const index = layersRef.current.findIndex((layer) => layer.key === key)
          if (index < 0) return
          if (result !== undefined) record.onResult?.(result)
          const current = layersRef.current
          const next = current.slice(0, index)
          const removed = current.slice(index)
          if (next.length === 0) {
            cancelExit()
            commitLayers([])
            setExitingLayers([current[index]])
            setSlideIn(false)
            clearAnimationFrames()
            exitTimer.current = window.setTimeout(() => {
              setExitingLayers([])
              slideInRef.current = false
              setSlideIn(false)
            }, 300)
          } else {
            commitLayers(next)
          }
          notifyClosed(removed)
        },
        back: () => {
          const index = layersRef.current.findIndex((layer) => layer.key === key)
          if (index < 0) return
          const current = layersRef.current
          const next = current.slice(0, index)
          const removed = current.slice(index)
          if (next.length === 0) {
            cancelExit()
            commitLayers([])
            setExitingLayers([current[index]])
            setSlideIn(false)
            clearAnimationFrames()
            exitTimer.current = window.setTimeout(() => {
              setExitingLayers([])
              slideInRef.current = false
              setSlideIn(false)
            }, 300)
          } else {
            commitLayers(next)
          }
          notifyClosed(removed)
        },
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
      record.mobileHeight =
        input.mobileHeight ??
        (record.presentation === 'top' ? 64 : record.presentation === 'bottom' ? 60 : 100)
      record.render = input.render
      record.api = api
      record.onResult = input.onResult
      record.onMessage = input.onMessage
      record.onClose = input.onClose
      record.listeners = listeners
      return record
    },
    [cancelExit, clearAnimationFrames, commitLayers, notifyClosed, sendToLayer],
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
      processNext([layer], previous)
      return layer.key
    },
    [makeLayer, processNext],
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
      const layer = makeLayer(
        input,
        lower.map((entry) => entry.key),
      )
      processNext([...lower, layer], previous)
      return layer.key
    },
    [makeLayer, processNext],
  )

  const update = useCallback((key: string, patch: Partial<SidebarLayerInput>) => {
    const current = layersRef.current
    if (!current.some((layer) => layer.key === key)) return
    const next = current.map((layer) => {
      if (layer.key !== key) return layer
      const updated: SidebarLayerRecord = {
        ...layer,
        width: patch.width !== undefined ? resolveSidebarWidth(patch.width) : layer.width,
        title: patch.title !== undefined ? patch.title : layer.title,
        sticky: patch.sticky !== undefined ? patch.sticky : layer.sticky,
        presentation:
          patch.presentation !== undefined ? patch.presentation : layer.presentation,
        mobileHeight:
          patch.mobileHeight !== undefined ? patch.mobileHeight : layer.mobileHeight,
        render: patch.render ? patch.render : layer.render,
        onResult: patch.onResult !== undefined ? patch.onResult : layer.onResult,
        onMessage: patch.onMessage !== undefined ? patch.onMessage : layer.onMessage,
      }
      return updated
    })
    commitLayers(next)
  }, [commitLayers])

  const close = useCallback(
    (keyOrResult?: string | unknown, explicitResult?: unknown) => {
      const current = layersRef.current
      if (current.length === 0) return
      if (typeof keyOrResult === 'string') {
        const index = current.findIndex((layer) => layer.key === keyOrResult)
        if (index < 0) return
        const target = current[index]
        if (explicitResult !== undefined) target.onResult?.(explicitResult)
        const next = current.slice(0, index)
        const removed = current.slice(index)
        if (next.length === 0) {
          cancelExit()
          layersRef.current = []
          setLayers([])
          setExitingLayers([target])
          setSlideIn(false)
          clearAnimationFrames()
          exitTimer.current = window.setTimeout(() => {
            setExitingLayers([])
            slideInRef.current = false
            setSlideIn(false)
          }, 300)
        } else {
          commitLayers(next)
        }
        notifyClosed(removed)
        return
      }
      const top = current[current.length - 1]
      if (keyOrResult !== undefined) top.onResult?.(keyOrResult)
      const next = current.slice(0, -1)
      if (next.length === 0) {
        cancelExit()
        layersRef.current = []
        setLayers([])
        setExitingLayers([top])
        setSlideIn(false)
        clearAnimationFrames()
        exitTimer.current = window.setTimeout(() => {
          setExitingLayers([])
          slideInRef.current = false
          setSlideIn(false)
        }, 300)
      } else {
        commitLayers(next)
      }
      notifyClosed([top])
    },
    [cancelExit, clearAnimationFrames, commitLayers, clearExitTimer, notifyClosed],
  )

  const back = useCallback(() => close(), [close])

  const dismiss = useCallback(() => {
    const current = layersRef.current
    if (current.length === 0) return
    cancelExit()
    clearAnimationFrames()
    layersRef.current = []
    setLayers([])
    setExitingLayers(current)
    setSlideIn(false)
    exitTimer.current = window.setTimeout(() => {
      setExitingLayers([])
      slideInRef.current = false
      setSlideIn(false)
    }, 300)
    notifyClosed(current)
  }, [cancelExit, clearAnimationFrames, clearExitTimer, notifyClosed])

  const dismissNonSticky = useCallback(() => {
    const current = layersRef.current
    if (current.length === 0) return
    const next = current.filter((layer) => layer.sticky)
    if (next.length === current.length) return
    const removed = current.filter((layer) => !layer.sticky)
    if (next.length === 0) {
      dismiss()
    } else {
      commitLayers(next)
      notifyClosed(removed)
    }
  }, [commitLayers, dismiss, notifyClosed])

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
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        // Let the browser blur inputs first, then a second Escape closes the layer.
        return
      }
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [layers.length, close])

  const top = layers.length > 0 ? layers[layers.length - 1] : null
  const displayLayers = layers.length > 0 ? layers : exitingLayers
  const displayWidth = displayLayers.length > 0 ? displayLayers[displayLayers.length - 1].width : 0

  const value = useMemo<NativeSidebarContextValue>(
    () => ({
      open,
      push,
      swap,
      update,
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
  const active = displayLayers[displayLayers.length - 1]
  const presentation = active.presentation
  const width = active.width
  const isTop = presentation === 'top'
  const isBottom = presentation === 'bottom'
  const height = isBottom ? Math.min(active.mobileHeight, 60) : active.mobileHeight

  const mobilePosition = isTop
    ? 'inset-x-0 top-0 h-[var(--sb-h)] w-full rounded-b-[24px] border-b border-white/[0.16] shadow-[0_24px_60px_rgba(0,0,0,0.55)]'
    : isBottom
      ? 'inset-x-0 bottom-0 h-[var(--sb-h)] w-full rounded-t-[28px] border-t border-white/[0.08] shadow-[0_-24px_60px_rgba(0,0,0,0.85)]'
      : 'inset-0 h-dvh w-full'

  const transform = slideIn
    ? 'translate-y-0 md:translate-x-0 md:translate-y-0'
    : `${isTop ? '-translate-y-[110%]' : 'translate-y-full'} md:translate-x-full md:translate-y-0`

  return (
    <>
      <button
        type="button"
        aria-label="Close sidebar"
        onClick={() => back()}
        className={`fixed inset-0 z-[1340] bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 md:hidden ${
          slideIn && hasOpenLayers ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        aria-label="Side panel"
        aria-modal="true"
        style={
          {
            '--sb-w': `${width}px`,
            '--sb-h': `${height}dvh`,
          } as React.CSSProperties
        }
        className={`ob-depth-rail fixed z-[1350] flex flex-col overflow-hidden bg-[var(--ob-panel)] text-white transition-transform duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] ${mobilePosition} md:inset-auto md:top-[88px] md:right-0 md:bottom-0 md:left-auto md:h-auto md:w-[var(--sb-w)] md:rounded-none md:border-t-0 md:border-b-0 md:border-l md:border-white/[0.14] md:shadow-none ${transform}`}
      >
        {displayLayers.map((layer, index) => {
          const isTopLayer = index === displayLayers.length - 1
          return (
            <div
              key={layer.key}
              className={isTopLayer ? 'flex h-full min-h-0 w-full flex-col' : 'hidden'}
            >
              {layer.render(layer.api)}
            </div>
          )
        })}
      </aside>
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
    render: (api: SidebarLayerApi) => ReactNode
    onClose?: () => void
  },
) {
  const sidebar = useNativeSidebar()
  const renderRef = useRef(options.render)
  renderRef.current = options.render
  const onCloseRef = useRef(options.onClose)
  onCloseRef.current = options.onClose
  const { key, width, sticky, presentation, mobileHeight } = options

  useEffect(() => {
    if (!open) {
      sidebar.close(key)
      return
    }
    sidebar.open({
      key,
      width,
      sticky,
      presentation,
      mobileHeight,
      onClose: () => onCloseRef.current?.(),
      render: (api) => renderRef.current(api),
    })
    // The layer is created once per open transition. Render closures read refs;
    // route-driven page state remains inside the rendered child component.
  }, [open, key, width, sticky, presentation, mobileHeight])
}

export function SidebarCloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close sidebar"
      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[var(--ob-surface)] text-white transition-all hover:border-white/20 hover:text-white"
    >
      <X size={15} />
    </button>
  )
}
