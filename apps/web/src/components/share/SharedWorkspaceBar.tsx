import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@tanstack/react-router'
import {
  Bot,
  CheckCircle2,
  Code,
  FileText,
  Link as LinkIcon,
  Share2,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

export type SharedObjectData = {
  title?: string
  content?: string
  description?: string
  status?: string
  priority?: string
  dueDate?: string
  type?: string
  id?: string
  url?: string
  fields?: Array<{ label: string; value: string }>
  rawJson?: unknown
}

type AgentTab = 'claude' | 'cursor' | 'codex' | 'raw'

const AGENT_KEY = 'share-agent-panel'

function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    setDesktop(media.matches)
    const onChange = () => setDesktop(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return desktop
}

function AgentPanelBody({
  objectType,
  itemData,
  onClose,
}: {
  objectType: string
  itemData?: SharedObjectData
  onClose: () => void
}) {
  const [activeTab, setActiveTab] = useState<AgentTab>('claude')
  const [copied, setCopied] = useState(false)

  const pageUrl =
    typeof window !== 'undefined'
      ? window.location.href
      : (itemData?.url ?? '')
  const title = itemData?.title || `Shared ${objectType}`
  const content = itemData?.content || itemData?.description || ''

  const markdown = useMemo(() => {
    const lines: string[] = [`# ${title}`, '']
    lines.push(`> **Source**: [Kylrix Shared ${objectType}](${pageUrl})`)
    if (itemData?.status) lines.push(`> **Status**: ${itemData.status}`)
    if (itemData?.priority) lines.push(`> **Priority**: ${itemData.priority}`)
    if (itemData?.dueDate) lines.push(`> **Due Date**: ${itemData.dueDate}`)
    lines.push('')
    if (content) lines.push('## Details', '', content, '')
    if (itemData?.fields?.length) {
      lines.push('## Fields', '')
      for (const field of itemData.fields) {
        lines.push(`- **${field.label}**: ${field.value}`)
      }
      lines.push('')
    }
    lines.push('---', `*Exported from Kylrix — persistent agent memory* (${pageUrl})`)
    return lines.join('\n')
  }, [content, itemData, objectType, pageUrl, title])

  const snippet = useMemo(() => {
    if (activeTab === 'claude') {
      return `# Share with Claude Code
# Run this command in your terminal to feed this shared context to Claude Code:
claude "Read and inspect shared context from ${pageUrl} for '${title}'"

# Or pass directly as prompt context:
claude "${markdown.replace(/"/g, '\\"')}"`
    }
    if (activeTab === 'cursor') {
      return `/* Cursor / Windsurf Agent Prompt */
Please review and import the following shared ${objectType} context from Kylrix:

${markdown}

URL: ${pageUrl}`
    }
    if (activeTab === 'codex') {
      return `/* OpenAI Codex / Custom Agent Instruction */
SYSTEM: You are receiving persistent workspace context from Kylrix.
RESOURCE_TYPE: ${objectType}
RESOURCE_URL: ${pageUrl}

DATA_PAYLOAD:
${markdown}`
    }
    return JSON.stringify(
      {
        type: objectType,
        url: pageUrl,
        title,
        content: content || null,
        metadata: {
          status: itemData?.status,
          priority: itemData?.priority,
          fields: itemData?.fields,
          raw: itemData?.rawJson,
        },
      },
      null,
      2,
    )
  }, [activeTab, content, itemData, markdown, objectType, pageUrl, title])

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const tabClass = (tab: AgentTab) =>
    `inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 border border-[var(--ob-border)] text-[11px] font-bold transition-colors ${
      activeTab === tab
        ? 'bg-[#6366F1] text-[var(--ob-on-tone-fill)]'
        : 'bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
    }`

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-agent-panel-title"
      className="flex min-h-0 flex-1 flex-col bg-[var(--ob-surface)]"
    >
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--ob-border)] px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#6366F1]/25 bg-[#6366F1]/10 text-[var(--ob-on-tone-fill)]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2
              id="share-agent-panel-title"
              className="m-0 truncate text-sm font-black text-white [font-family:var(--font-display)]"
            >
              Share context with an AI agent
            </h2>
            <p className="m-0 text-[11px] text-white">
              Claude Code, Cursor, Codex, or raw JSON.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close agent panel"
          title="Close"
          className="rounded-lg border border-transparent p-1.5 text-white transition-colors hover:border-[var(--ob-border-strong)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Agent snippet formats"
        className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--ob-border)] px-4 py-2.5 sm:px-5"
      >
        <button type="button" role="tab" aria-selected={activeTab === 'claude'} onClick={() => setActiveTab('claude')} className={tabClass('claude')}>
          <Terminal className="h-3.5 w-3.5" />
          Claude Code
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'cursor'} onClick={() => setActiveTab('cursor')} className={tabClass('cursor')}>
          <Code className="h-3.5 w-3.5" />
          Cursor
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'codex'} onClick={() => setActiveTab('codex')} className={tabClass('codex')}>
          <Bot className="h-3.5 w-3.5" />
          Codex
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'raw'} onClick={() => setActiveTab('raw')} className={tabClass('raw')}>
          <Share2 className="h-3.5 w-3.5" />
          Raw JSON
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 font-mono text-[11px] leading-relaxed text-white">
          {snippet}
        </pre>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--ob-border)] px-4 py-3 sm:px-5">
        <p className="min-w-0 truncate text-[11px] text-white">
          Copy this prompt into your agent of choice.
        </p>
        <button
          type="button"
          onClick={() => void copySnippet()}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#6366F1] px-3 text-[11px] font-bold text-[var(--ob-on-tone-fill)] transition-colors hover:bg-[#5254E8]"
        >
          {copied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <LinkIcon className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy prompt'}
        </button>
      </div>
    </div>
  )
}

export function SharedWorkspaceBar({
  objectType,
  itemData,
  signedIn,
  hideWorkspaceButton,
}: {
  objectType: string
  itemData?: SharedObjectData
  signedIn: boolean
  hideWorkspaceButton?: boolean
}) {
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false)
  const desktop = useDesktop()
  const { open: openLogin } = useLoginDrawer()
  const sidebar = useNativeSidebar()
  const sidebarRef = useRef(sidebar)
  sidebarRef.current = sidebar
  const openedRef = useRef(false)

  const pageUrl = () => window.location.href

  const generateMarkdown = useCallback(() => {
    const title = itemData?.title || `Shared ${objectType}`
    const url = pageUrl()
    const content = itemData?.content || itemData?.description || ''
    const lines: string[] = [`# ${title}`, '']
    lines.push(`> **Source**: [Kylrix Shared ${objectType}](${url})`)
    if (itemData?.status) lines.push(`> **Status**: ${itemData.status}`)
    if (itemData?.priority) lines.push(`> **Priority**: ${itemData.priority}`)
    if (itemData?.dueDate) lines.push(`> **Due Date**: ${itemData.dueDate}`)
    lines.push('')
    if (content) lines.push('## Details', '', content, '')
    if (itemData?.fields?.length) {
      lines.push('## Fields', '')
      for (const field of itemData.fields) {
        lines.push(`- **${field.label}**: ${field.value}`)
      }
      lines.push('')
    }
    lines.push('---', `*Exported from Kylrix — persistent agent memory* (${url})`)
    return lines.join('\n')
  }, [itemData, objectType])

  const markCopied = (field: string) => {
    setCopiedField(field)
    window.setTimeout(() => setCopiedField((current) => (current === field ? null : current)), 1800)
  }

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(generateMarkdown())
      markCopied('markdown')
    } catch {
      /* clipboard unavailable */
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl())
      markCopied('link')
    } catch {
      /* clipboard unavailable */
    }
  }

  const openAgent = () => {
    const isDesktop = window.matchMedia('(min-width: 768px)').matches
    if (!isDesktop && !desktop) {
      setMobileAgentOpen(true)
      return
    }
    const current = sidebarRef.current
    const render = (api: SidebarLayerApi): ReactNode => (
      <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-surface)] text-white">
        <AgentPanelBody
          objectType={objectType}
          itemData={itemData}
          onClose={() => api.close()}
        />
      </div>
    )
    if (current.layers.some((layer) => layer.key === AGENT_KEY)) {
      current.update(AGENT_KEY, { render })
    } else {
      current.push({
        key: AGENT_KEY,
        width: 'detail',
        title: 'Share with Agent',
        render,
      })
    }
    openedRef.current = true
  }

  useEffect(() => {
    return () => {
      if (!openedRef.current) return
      const current = sidebarRef.current
      if (current.layers.some((layer) => layer.key === AGENT_KEY)) {
        current.close(AGENT_KEY)
      }
      openedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (desktop && mobileAgentOpen) setMobileAgentOpen(false)
  }, [desktop, mobileAgentOpen])

  return (
    <>
      <div
        role="region"
        aria-label="Shared resource toolbar"
        className="mb-4 flex h-11 items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] pl-3 pr-1.5"
      >
        <span className="hidden min-w-0 truncate font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white sm:block">
          Shared {objectType}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void copyMarkdown()}
            aria-label="Copy as Markdown"
            title="Copy as Markdown"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            {copiedField === 'markdown' ? (
              <CheckCircle2 className="h-4 w-4 text-white" />
            ) : (
              <FileText className="h-4 w-4 text-white" />
            )}
            <span className="hidden md:inline">{copiedField === 'markdown' ? 'Copied' : 'Markdown'}</span>
          </button>

          <button
            type="button"
            onClick={openAgent}
            aria-label="Share with Agent"
            title="Share with Agent"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/10 px-2 text-[11px] font-bold text-white transition-colors hover:border-[#6366F1]/50 hover:bg-[#6366F1]/20"
          >
            <Bot className="h-4 w-4" />
            <span className="hidden md:inline">Share with Agent</span>
          </button>

          <button
            type="button"
            onClick={() => void copyLink()}
            aria-label="Copy share link"
            title="Copy share link"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            {copiedField === 'link' ? (
              <CheckCircle2 className="h-4 w-4 text-white" />
            ) : (
              <LinkIcon className="h-4 w-4" />
            )}
          </button>

          {!hideWorkspaceButton &&
            (signedIn ? (
              <Link
                to="/app"
                className="inline-flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
              >
                Workspace
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => openLogin()}
                className="inline-flex h-8 items-center justify-center rounded-lg bg-[#6366F1] px-2.5 text-[11px] font-black text-white transition-colors hover:bg-[#5254E8]"
              >
                Join
              </button>
            ))}
        </div>
      </div>

      {mobileAgentOpen && typeof document !== 'undefined' && !desktop
        ? createPortal(
            <>
              <div
                className="fixed inset-0 z-[10090] bg-black/60"
                onClick={() => setMobileAgentOpen(false)}
              />
              <div className="animate-slide-up fixed inset-x-0 bottom-0 z-[10100] mx-auto flex max-h-[60dvh] w-full max-w-lg flex-col rounded-t-[24px] border-t border-[var(--ob-border)] bg-[var(--ob-surface)] text-white shadow-[0_-24px_48px_rgba(0,0,0,0.8)]">
                <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-[#34322F]" />
                <AgentPanelBody
                  objectType={objectType}
                  itemData={itemData}
                  onClose={() => setMobileAgentOpen(false)}
                />
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  )
}
