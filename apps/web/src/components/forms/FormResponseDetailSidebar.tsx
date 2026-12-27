import { useEffect, useMemo, useRef, useState } from 'react'
import { FileSpreadsheet, Loader2, MessageSquareText } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { SidebarCard, SidebarFrame, SidebarGhostButton } from '../sidebar/SidebarChrome'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { formatDateLabel } from '../../lib/format'
import { readCacheSync } from '../../lib/offline/store'
import type { Form, FormDetail, FormResponse } from '../../server/forms'
import { getFormDetail, getFormResponse } from '../../server/forms'

function readCachedResponse(formId: string, responseId: string): FormResponse | null {
  return (
    readCacheSync<FormResponse>(`form-responses:${formId}`)?.items.find(
      (row) => row.id === responseId,
    ) ?? null
  )
}

function readCachedForm(formId: string): FormDetail | null {
  const detail =
    readCacheSync<FormDetail>(`form:${formId}`)?.items.find((row) => row.id === formId) ?? null
  if (detail) return detail
  const listHit =
    readCacheSync<Form>(`forms`)?.items.find((row) => row.id === formId) ?? null
  return listHit ? { ...listHit, fields: [] } : null
}

function responseNumberFor(formId: string, responseId: string): number | null {
  const rows = readCacheSync<FormResponse>(`form-responses:${formId}`)?.items ?? []
  const index = rows.findIndex((row) => row.id === responseId)
  return index >= 0 ? rows.length - index : null
}

export function FormResponseDetailSidebar({
  api,
  formId,
  responseId,
}: {
  api: SidebarLayerApi
  formId: string
  responseId: string
}) {
  const initialResponse = useRef<FormResponse | null>(readCachedResponse(formId, responseId))
  const initialForm = useRef<FormDetail | null>(readCachedForm(formId))
  const loadedResponseRef = useRef(Boolean(initialResponse.current))
  const loadedFormRef = useRef(Boolean(initialForm.current?.fields.length))
  const [response, setResponse] = useState<FormResponse | null>(initialResponse.current)
  const [form, setForm] = useState<FormDetail | null>(initialForm.current)
  const [responseNumber] = useState<number | null>(() => responseNumberFor(formId, responseId))
  const [loading, setLoading] = useState(!initialResponse.current)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    const needsResponse = !loadedResponseRef.current || reloadTick > 0
    const needsForm = !loadedFormRef.current || reloadTick > 0
    if (!needsResponse && !needsForm) return
    if (needsResponse) {
      setLoading(true)
      setError(null)
    }
    void (async () => {
      const [responseResult, formResult] = await Promise.allSettled([
        needsResponse ? getFormResponse({ data: { formId, responseId } }) : Promise.resolve(null),
        needsForm ? getFormDetail({ data: { id: formId } }) : Promise.resolve(null),
      ])
      if (isCancelled()) return
      if (needsResponse) {
        if (responseResult.status === 'fulfilled') {
          if (responseResult.value) loadedResponseRef.current = true
          setResponse(responseResult.value)
          setError(null)
        } else {
          setError(
            responseResult.reason instanceof Error
              ? responseResult.reason.message
              : 'Could not load this response.',
          )
        }
        setLoading(false)
      }
      if (formResult.status === 'fulfilled' && formResult.value) {
        loadedFormRef.current = true
        setForm(formResult.value)
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [formId, responseId, reloadTick])

  const labelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const field of form?.fields ?? []) map.set(field.id, field.label)
    return map
  }, [form])

  const fieldOrder = useMemo(() => {
    const map = new Map<string, number>()
    ;(form?.fields ?? []).forEach((field, index) => map.set(field.id, index))
    return map
  }, [form])

  const answerEntries = useMemo(() => {
    if (!response) return []
    return Object.entries(response.answers).sort(([left], [right]) => {
      const leftIndex = fieldOrder.get(left) ?? Number.MAX_SAFE_INTEGER
      const rightIndex = fieldOrder.get(right) ?? Number.MAX_SAFE_INTEGER
      return leftIndex - rightIndex
    })
  }, [response, fieldOrder])

  const answeredCount = answerEntries.filter(([, value]) => Boolean(value && value.trim())).length
  const totalFields = form?.fieldCount || answerEntries.length
  const title = responseNumber ? `Response ${responseNumber}` : 'Response detail'

  return (
    <SidebarFrame
      icon={<MessageSquareText size={15} />}
      accent="#6366F1"
      title={title}
      subtitle={
        form?.title
          ? `${form.title} · ${response ? formatDateLabel(response.createdAt) : 'Loading…'}`
          : response
            ? formatDateLabel(response.createdAt)
            : 'Loading…'
      }
      onClose={() => api.close()}
      footer={
        response ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">
              {answeredCount} of {totalFields} answered
            </span>
            <span className="font-mono text-[10px] text-white">
              {formatDateLabel(response.createdAt)}
            </span>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <div className="flex flex-col items-center gap-2 py-14 text-center">
          <Loader2 size={18} className="animate-spin text-white" />
          <p className="text-xs font-semibold text-white">Loading response…</p>
        </div>
      ) : error ? (
        <SidebarCard className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm font-bold text-white">Could not load response</p>
          <p className="text-xs leading-5 text-white">{error}</p>
          <SidebarGhostButton onClick={() => setReloadTick((tick) => tick + 1)}>
            Retry
          </SidebarGhostButton>
        </SidebarCard>
      ) : !response ? (
        <SidebarCard className="flex flex-col items-center gap-2 py-10 text-center">
          <FileSpreadsheet size={22} className="text-white" />
          <p className="text-sm font-bold text-white">Response not found</p>
          <p className="text-xs leading-5 text-white">
            This response may have been removed or is no longer available.
          </p>
        </SidebarCard>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[#6366F1]/35 bg-[#6366F1]/15 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
              {response.id}
            </span>
            <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
              {formatDateLabel(response.createdAt)}
            </span>
          </div>
          {answerEntries.length === 0 ? (
            <SidebarCard className="py-8 text-center">
              <p className="text-sm font-bold text-white">No answers</p>
            </SidebarCard>
          ) : (
            answerEntries.map(([key, value]) => (
              <SidebarCard key={key} className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                  {labelById.get(key) ?? key}
                </span>
                {value ? (
                  <MarkdownContent content={value} className="break-words text-sm" />
                ) : (
                  <span className="text-sm text-white">—</span>
                )}
              </SidebarCard>
            ))
          )}
        </div>
      )}
    </SidebarFrame>
  )
}
