'use client';

import React, { useState, useCallback } from 'react';
import { getPublicProductName } from '@/lib/config/product-client';
import { useAuth } from '@/context/auth/AuthContext';
import Link from 'next/link';
import { Drawer, useMediaQuery, useTheme } from '@/lib/openbricks/primitives';
import {
  FileText,
  Bot,
  Copy,
  CheckCircle2,
  Share2,
  X,
  Code,
  Terminal,
  Sparkles,
  Link as LinkIcon,
} from 'lucide-react';

export interface SharedObjectData {
  title?: string;
  content?: string;
  description?: string;
  status?: string;
  priority?: string;
  dueDate?: string;
  type?: string;
  id?: string;
  url?: string;
  fields?: Array<{ label: string; value: string }>;
  rawJson?: any;
}

interface SharedWorkspaceBarProps {
  objectType: 'note' | 'goal' | 'form' | 'event' | 'call' | 'session' | 'message' | 'credential' | 'totp' | string;
  itemData?: SharedObjectData;
  hideWorkspaceButton?: boolean;
}

export function SharedWorkspaceBar({ objectType, itemData, hideWorkspaceButton }: SharedWorkspaceBarProps) {
  const PRODUCT_NAME = getPublicProductName();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'), { noSsr: true });
  const { isAuthenticated, isLoading } = useAuth();
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showAgentPanel, setShowAgentPanel] = useState(false);
  const [activeTab, setActiveTab] = useState<'claude' | 'cursor' | 'codex' | 'raw'>('claude');

  const getPageUrl = useCallback(() => {
    if (typeof window !== 'undefined') {
      return window.location.href;
    }
    return itemData?.url || '';
  }, [itemData?.url]);

  const generateMarkdown = useCallback(() => {
    const title = itemData?.title || `Shared ${objectType}`;
    const pageUrl = getPageUrl();
    const content = itemData?.content || itemData?.description || '';

    let md = `# ${title}\n\n`;
    md += `> **Source**: [${PRODUCT_NAME} Shared ${objectType}](${pageUrl})\n`;
    if (itemData?.status) md += `> **Status**: ${itemData.status}\n`;
    if (itemData?.priority) md += `> **Priority**: ${itemData.priority}\n`;
    if (itemData?.dueDate) md += `> **Due Date**: ${itemData.dueDate}\n`;
    md += `\n`;

    if (content) {
      md += `## Details\n\n${content}\n\n`;
    }

    if (itemData?.fields && itemData.fields.length > 0) {
      md += `## Fields\n\n`;
      for (const f of itemData.fields) {
        md += `- **${f.label}**: ${f.value}\n`;
      }
      md += `\n`;
    }

    md += `---\n*Exported from ${PRODUCT_NAME} Sovereign Agent Memory* (${pageUrl})\n`;
    return md;
  }, [itemData, objectType, getPageUrl]);

  const handleCopyMarkdown = useCallback(async () => {
    try {
      const md = generateMarkdown();
      await navigator.clipboard.writeText(md);
      setCopiedField('markdown');
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback
    }
  }, [generateMarkdown]);

  const handleCopyLink = useCallback(async () => {
    try {
      const url = getPageUrl();
      await navigator.clipboard.writeText(url);
      setCopiedField('link');
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback
    }
  }, [getPageUrl]);

  const getAgentSnippet = useCallback((target: 'claude' | 'cursor' | 'codex' | 'raw') => {
    const url = getPageUrl();
    const title = itemData?.title || `Shared ${objectType}`;
    const md = generateMarkdown();

    if (target === 'claude') {
      return `# Share with Claude Code
# Run this command in your terminal to feed this shared context to Claude Code:
claude "Read and inspect shared context from ${url} for '${title}'"

# Or pass directly as prompt context:
claude "${md.replace(/"/g, '\\"')}"`;
    }

    if (target === 'cursor') {
      return `/* Cursor / Windsurf Agent Prompt */
Please review and import the following shared ${objectType} context from ${PRODUCT_NAME}:

${md}

URL: ${url}`;
    }

    if (target === 'codex') {
      return `/* OpenAI Codex / Custom Agent Instruction */
SYSTEM: You are receiving sovereign context from ${PRODUCT_NAME}.
RESOURCE_TYPE: ${objectType}
RESOURCE_URL: ${url}

DATA_PAYLOAD:
${md}`;
    }

    return JSON.stringify(
      {
        type: objectType,
        url,
        title,
        content: itemData?.content || itemData?.description || null,
        metadata: {
          status: itemData?.status,
          priority: itemData?.priority,
          fields: itemData?.fields,
        },
      },
      null,
      2
    );
  }, [getPageUrl, itemData, objectType, generateMarkdown]);

  const handleCopyAgentPrompt = useCallback(async (target: 'claude' | 'cursor' | 'codex' | 'raw') => {
    try {
      const snippet = getAgentSnippet(target);
      await navigator.clipboard.writeText(snippet);
      setCopiedField(`agent-${target}`);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback
    }
  }, [getAgentSnippet]);

  if (isLoading) return null;

  const tabButtonClass = (tab: typeof activeTab) =>
    `inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold transition-colors focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none ${
      activeTab === tab
        ? 'bg-[#6366F1] text-white'
        : 'bg-white/[0.04] text-white/60 hover:bg-white/[0.08] hover:text-white'
    }`;

  return (
    <>
      <div
        role="region"
        aria-label="Shared resource toolbar"
        className="mb-4 flex h-11 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#161412] pl-3 pr-1.5"
      >
        <span className="hidden min-w-0 truncate font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#9B9691] sm:block">
          Shared {objectType}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            aria-label="Copy as Markdown"
            title="Copy as Markdown"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0A09] px-2 text-[11px] font-bold text-white/75 transition-colors hover:border-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
          >
            {copiedField === 'markdown' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <FileText className="h-4 w-4 text-[#6366F1]" />
            )}
            <span className="hidden md:inline">{copiedField === 'markdown' ? 'Copied' : 'Markdown'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAgentPanel(true)}
            aria-label="Share with Agent"
            title="Share with Agent"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/10 px-2 text-[11px] font-bold text-[#A855F7] transition-colors hover:border-[#6366F1]/50 hover:bg-[#6366F1]/20 focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
          >
            <Bot className="h-4 w-4" />
            <span className="hidden md:inline">Share with Agent</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy share link"
            title="Copy share link"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0A09] text-white/70 transition-colors hover:border-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
          >
            {copiedField === 'link' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <LinkIcon className="h-4 w-4" />
            )}
          </button>

          {!hideWorkspaceButton && (
            isAuthenticated ? (
              <Link
                href="/app"
                className="inline-flex h-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0A09] px-2.5 text-[11px] font-bold text-white transition-colors hover:border-white/15 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
              >
                Workspace
              </Link>
            ) : (
              <Link
                href="/app"
                className="inline-flex h-8 items-center justify-center rounded-lg bg-[#6366F1] px-2.5 text-[11px] font-black text-white transition-colors hover:bg-[#5254E8] focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
              >
                Join
              </Link>
            )
          )}
        </div>
      </div>

      {showAgentPanel && (
        <Drawer
          anchor={isMobile ? 'bottom' : 'right'}
          open
          onClose={() => setShowAgentPanel(false)}
          ModalProps={{ keepMounted: false, disablePortal: true }}
          PaperProps={{
            sx: {
              width: isMobile ? '100vw' : 'min(540px, 92vw)',
              maxWidth: isMobile ? '100vw' : '540px',
              height: isMobile ? 'auto' : '100dvh',
              maxHeight: isMobile ? '86vh' : '100dvh',
              bgcolor: '#161412',
              border: 'none',
              borderRadius: isMobile ? '24px 24px 0 0' : 0,
              backgroundImage: 'none',
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            },
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-agent-panel-title"
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#6366F1]/25 bg-[#6366F1]/10 text-[#A855F7]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 id="share-agent-panel-title" className="m-0 truncate font-clash text-sm font-black text-white">
                    Share context with an AI agent
                  </h2>
                  <p className="m-0 text-[11px] text-white/45">Claude Code, Cursor, Codex, or raw JSON.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAgentPanel(false)}
                aria-label="Close agent panel"
                title="Close"
                className="rounded-lg p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Agent snippet formats"
              className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/[0.06] px-4 py-2.5 sm:px-5"
            >
              <button type="button" role="tab" aria-selected={activeTab === 'claude'} onClick={() => setActiveTab('claude')} className={tabButtonClass('claude')}>
                <Terminal className="h-3.5 w-3.5" />
                Claude Code
              </button>
              <button type="button" role="tab" aria-selected={activeTab === 'cursor'} onClick={() => setActiveTab('cursor')} className={tabButtonClass('cursor')}>
                <Code className="h-3.5 w-3.5" />
                Cursor
              </button>
              <button type="button" role="tab" aria-selected={activeTab === 'codex'} onClick={() => setActiveTab('codex')} className={tabButtonClass('codex')}>
                <Bot className="h-3.5 w-3.5" />
                Codex
              </button>
              <button type="button" role="tab" aria-selected={activeTab === 'raw'} onClick={() => setActiveTab('raw')} className={tabButtonClass('raw')}>
                <Share2 className="h-3.5 w-3.5" />
                Raw JSON
              </button>
            </div>

            <div className="min-h-0 flex-1 px-4 py-3 sm:px-5">
              <pre
                className={`m-0 select-all whitespace-pre-wrap break-all rounded-xl border border-white/[0.08] bg-[#0B0A09] p-3 font-mono text-[11px] leading-relaxed text-emerald-400 ${
                  isMobile ? 'max-h-[46vh] overflow-auto' : 'h-full overflow-auto'
                }`}
              >
                {getAgentSnippet(activeTab)}
              </pre>
            </div>

            <div className="shrink-0 border-t border-white/[0.08] p-3 sm:p-4">
              <button
                type="button"
                onClick={() => handleCopyAgentPrompt(activeTab)}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#6366F1] px-4 text-xs font-bold text-white transition-colors hover:bg-[#5254E8] focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:outline-none"
              >
                {copiedField === `agent-${activeTab}` ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Copied prompt</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copy prompt</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </Drawer>
      )}
    </>
  );
}
