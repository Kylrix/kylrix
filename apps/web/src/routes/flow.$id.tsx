import { useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Check,
  Download,
  Layers,
  Settings2,
  Share2,
  Workflow,
} from 'lucide-react'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { ObjectComments } from '../components/comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { listObjectComments } from '../server/comments'
import { getFlow, getPublicFlow, installFlow } from '../server/flows'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'

export const Route = createFileRoute('/flow/$id')({
  loader: async ({ params }) => {
    const user = await getCurrentSession().catch(() => null)
    if (user) {
      const ownFlow = await getFlow({ data: { id: params.id } }).catch(() => null)
      if (ownFlow) throw redirect({ to: '/flows/$id', params: { id: params.id } })
    }
    const flow = await getPublicFlow({ data: { id: params.id } }).catch(() => null)
    const comments = flow
      ? await listObjectComments({ data: { targetType: 'flow', targetId: flow.id } }).catch(() => [])
      : []
    return { signedIn: Boolean(user), flow, comments }
  },
  head: ({ loaderData, params }) => {
    const flow = loaderData?.flow ?? null
    const title = flow?.name || 'Shared flow'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(flow?.description, 'A public automation flow on Kylrix.', 160),
      path: `/flow/${params.id}`,
      image: ogImageUrl({ kind: 'flow', id: params.id, version: flow?.version ? String(flow.version) : null }),
      imageAlt: title,
      type: 'article',
    })
  },
  component: PublicFlowPage,
})

function PublicFlowPage() {
  const { signedIn, flow, comments } = Route.useLoaderData()
  const router = useRouter()
  const { open: openLogin } = useLoginDrawer()
  const [installing, setInstalling] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!flow) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<Workflow size={22} />}
          title="This flow is not public"
          description="It may be private or the link is wrong."
        />
      </SharedPageShell>
    )
  }

  const shareUrl = typeof window !== 'undefined' ? window.location.href : ''

  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setError('Could not copy the link')
    }
  }

  const install = async () => {
    if (!signedIn) {
      openLogin()
      return
    }
    setInstalling(true)
    setError(null)
    try {
      const result = await installFlow({ data: { id: flow.id } })
      setInstalled(Boolean(result?.installed))
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not install this flow')
    } finally {
      setInstalling(false)
    }
  }

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-[640px] space-y-5 px-4 pb-12 pt-4 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/flows"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 text-sm font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            <ArrowLeft size={15} />
            Flows
          </Link>
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
            Shared flow
          </span>
        </div>

        <section className="space-y-4 rounded-[22px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 shadow-[0_22px_50px_-24px_rgba(0,0,0,0.95)]">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
              <Layers size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                {flow.kind} · v{flow.version}
              </p>
              <h1 className="mt-1 break-words text-2xl font-semibold leading-tight tracking-tight text-white [font-family:var(--font-display)]">
                {flow.name || 'Untitled flow'}
              </h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-white">
                <span>{flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'}</span>
                <span>·</span>
                <span>{flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'}</span>
                <span>·</span>
                <span>{flow.installCount} {flow.installCount === 1 ? 'install' : 'installs'}</span>
              </p>
            </div>
          </div>

          {flow.description && (
            <MarkdownContent
              content={flow.description}
              className="break-words text-sm leading-6 text-white"
            />
          )}

          {error && (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-white">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--ob-border)] pt-4">
            <button
              type="button"
              onClick={() => void install()}
              disabled={installing || installed}
              className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors ${
                installed
                  ? 'border border-emerald-500/40 bg-emerald-500/10 text-white'
                  : 'bg-[#6366F1] text-white hover:bg-[#5254E8] disabled:opacity-60'
              }`}
            >
              {installed ? <Check size={15} /> : <Download size={15} />}
              {installed ? 'Installed' : installing ? 'Installing…' : 'Install flow'}
            </button>
            <button
              type="button"
              onClick={() => void copyShare()}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 text-sm font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              {copied ? <Check size={15} /> : <Share2 size={15} />}
              {copied ? 'Link copied' : 'Share'}
            </button>
            {flow.isOwner && (
              <Link
                to="/flows/$id"
                params={{ id: flow.id }}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 text-sm font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
              >
                <Settings2 size={15} />
                Manage
              </Link>
            )}
          </div>
        </section>

        {flow.triggers.length > 0 && (
          <section className="space-y-3 rounded-[22px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
              Triggers
            </h2>
            <ol className="space-y-2">
              {flow.triggers.map((step, index) => (
                <li
                  key={`trigger-${index}-${step.title}`}
                  className="rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <p className="text-sm font-semibold text-white">{step.title}</p>
                  {step.detail && (
                    <MarkdownContent
                      content={step.detail}
                      className="mt-1 break-words font-mono text-xs leading-5 text-white"
                    />
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {flow.steps.length > 0 && (
          <section className="space-y-3 rounded-[22px] border-2 border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
              Steps
            </h2>
            <ol className="space-y-2">
              {flow.steps.map((step, index) => (
                <li
                  key={`step-${index}-${step.title}`}
                  className="flex items-start gap-3 rounded-xl border-2 border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] font-mono text-[11px] font-bold text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">{step.title}</p>
                    {step.detail && (
                      <MarkdownContent
                        content={step.detail}
                        className="mt-1 break-words font-mono text-xs leading-5 text-white"
                      />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <ObjectComments
          targetType="flow"
          targetId={flow.id}
          signedIn={signedIn}
          comments={comments}
        />
      </div>
    </SharedPageShell>
  )
}
