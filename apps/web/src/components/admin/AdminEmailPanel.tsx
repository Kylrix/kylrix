import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  ListPlus,
  Loader2,
  Mail,
  PenLine,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import {
  createAdminEmailList,
  createAdminEmailTemplate,
  deleteAdminEmailTemplate,
  getAdminEmailLoopsStatus,
  listAdminEmailRecipients,
  listAdminEmailTemplates,
  previewAdminEmailCampaign,
  renderAdminEmailCampaign,
  syncAdminEmailCampaign,
  syncAdminEmailContacts,
  updateAdminEmailTemplate,
} from '../../server/admin'
import type {
  AdminEmailCampaignSyncResult,
  AdminEmailContactSyncResult,
  AdminEmailLoopsStatus,
  AdminEmailRecipient,
  AdminEmailRecipientList,
  AdminEmailTemplate,
  AdminEmailTemplateDraft,
} from '../../server/admin'
import {
  FOUNDER_EMAIL_TEMPLATE,
  FOUNDER_EMAIL_TEMPLATE_ID,
  formatAdminEmailUsernameSource,
  renderAdminEmailPreviewHtml,
} from '../../lib/admin-email'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SIDEBAR_TEXTAREA,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../settings/SidebarChoiceField'
import type { ChoiceOption } from '../settings/SidebarChoiceField'
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_GHOST,
  ADMIN_BTN_PRIMARY,
  ADMIN_LABEL,
  ErrorNotice,
  StatusPill,
  errorMessage,
  formatDate,
  formatNumber,
} from './AdminUi'

const ACCENT = '#6366F1'
const RECIPIENT_LIMIT = 200

const SECTION_BLACK =
  'rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 sm:p-5'
const SECTION_GREY =
  'rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4 sm:p-5'
const PANEL_BLACK = 'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)]'
const PANEL_GREY = 'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]'
const SMALL_BTN =
  'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:cursor-not-allowed disabled:opacity-45'
const SMALL_BTN_SURFACE = `${SMALL_BTN} bg-[var(--ob-surface)]`
const SMALL_BTN_CANVAS = `${SMALL_BTN} bg-[var(--ob-canvas)]`

type TemplateSyncState = 'unsynced' | 'synced' | 'stale'

function templateSyncState(template: AdminEmailTemplate): TemplateSyncState {
  if (!template.loopsCampaignId || !template.loopsSyncedAt) return 'unsynced'
  const updated = new Date(template.updatedAt).getTime()
  const synced = new Date(template.loopsSyncedAt).getTime()
  if (Number.isFinite(updated) && Number.isFinite(synced) && updated > synced) {
    return 'stale'
  }
  return 'synced'
}

function syncStateLabel(state: TemplateSyncState): string {
  if (state === 'synced') return 'Draft synced'
  if (state === 'stale') return 'Edited since sync'
  return 'Not synced'
}

function syncStateTone(state: TemplateSyncState): 'success' | 'warning' | 'neutral' {
  if (state === 'synced') return 'success'
  if (state === 'stale') return 'warning'
  return 'neutral'
}

function safeCampaignUrl(url: string | null): string | null {
  if (!url) return null
  return /^https:\/\//i.test(url) ? url : null
}

function emptyTemplateDraft(): AdminEmailTemplateDraft {
  return {
    name: '',
    description: '',
    subject: '',
    previewText: '',
    fromName: 'Kylrix',
    fromEmail: FOUNDER_EMAIL_TEMPLATE.fromEmail,
    replyToEmail: FOUNDER_EMAIL_TEMPLATE.fromEmail,
    body: 'Hey {username},\n\nWrite your update here.\n\n— the Kylrix team',
    category: 'announcement',
  }
}

export function AdminEmailPanel() {
  const openChoice = useSidebarChoice()
  const [templates, setTemplates] = useState<AdminEmailTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [loopsStatus, setLoopsStatus] = useState<AdminEmailLoopsStatus | null>(null)
  const [recipientList, setRecipientList] = useState<AdminEmailRecipientList | null>(null)
  const [search, setSearch] = useState('')
  const [verifiedOnly, setVerifiedOnly] = useState(true)
  const [selectedRecipients, setSelectedRecipients] = useState<Record<string, boolean>>({})
  const [selectAllMatching, setSelectAllMatching] = useState(false)
  const [excludedRecipients, setExcludedRecipients] = useState<Record<string, boolean>>({})
  const [selectedListId, setSelectedListId] = useState('')
  const [listTouched, setListTouched] = useState(false)
  const [previewUsername, setPreviewUsername] = useState('nathfavour')
  const [editor, setEditor] = useState<
    | { mode: 'create' }
    | { mode: 'edit'; template: AdminEmailTemplate }
    | null
  >(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [listEditorOpen, setListEditorOpen] = useState(false)
  const [booting, setBooting] = useState(true)
  const [refreshingLoops, setRefreshingLoops] = useState(false)
  const [loadingRecipients, setLoadingRecipients] = useState(false)
  const [loadingMoreRecipients, setLoadingMoreRecipients] = useState(false)
  const [syncingContacts, setSyncingContacts] = useState(false)
  const [syncingCampaign, setSyncingCampaign] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [contactResult, setContactResult] = useState<AdminEmailContactSyncResult | null>(null)
  const [campaignResult, setCampaignResult] = useState<AdminEmailCampaignSyncResult | null>(null)

  useEffect(() => {
    let active = true
    const boot = async () => {
      setBooting(true)
      setError(null)
      const [templatesResult, loopsResult, recipientsResult] = await Promise.allSettled([
        listAdminEmailTemplates(),
        getAdminEmailLoopsStatus(),
        listAdminEmailRecipients({
          data: { search: '', verifiedOnly: true, limit: RECIPIENT_LIMIT, offset: 0 },
        }),
      ])
      if (!active) return
      const errors: string[] = []
      if (templatesResult.status === 'fulfilled') {
        setTemplates(templatesResult.value)
      } else {
        errors.push(errorMessage(templatesResult.reason, 'Could not load email templates.'))
      }
      if (loopsResult.status === 'fulfilled') {
        setLoopsStatus(loopsResult.value)
      } else {
        errors.push(errorMessage(loopsResult.reason, 'Could not load Loops status.'))
      }
      if (recipientsResult.status === 'fulfilled') {
        setRecipientList(recipientsResult.value)
      } else {
        errors.push(errorMessage(recipientsResult.reason, 'Could not load recipients.'))
      }
      if (errors.length > 0) setError(errors.join(' · '))
      setBooting(false)
    }
    void boot()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    setSelectedTemplateId((current) => {
      if (current && templates.some((template) => template.id === current)) return current
      return (
        templates.find((template) => template.id === FOUNDER_EMAIL_TEMPLATE_ID)?.id ??
        templates[0]?.id ??
        null
      )
    })
  }, [templates])

  useEffect(() => {
    if (!loopsStatus) return
    setSelectedListId((current) =>
      current && loopsStatus.lists.some((list) => list.id === current) ? current : '',
    )
  }, [loopsStatus])

  useEffect(() => {
    setDeleteConfirmId(null)
    setCampaignResult(null)
  }, [selectedTemplateId])

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  )

  const selectedList = useMemo(
    () => loopsStatus?.lists.find((list) => list.id === selectedListId) ?? null,
    [loopsStatus, selectedListId],
  )

  const usernamePropertyReady = useMemo(
    () =>
      Boolean(
        loopsStatus?.contactProperties.some(
          (property) => property.name.toLowerCase() === 'username',
        ),
      ),
    [loopsStatus],
  )

  const selectedRecipientIds = useMemo(
    () => Object.keys(selectedRecipients).filter((id) => selectedRecipients[id]),
    [selectedRecipients],
  )
  const excludedRecipientIds = useMemo(
    () => Object.keys(excludedRecipients).filter((id) => excludedRecipients[id]),
    [excludedRecipients],
  )

  const recipients = recipientList?.recipients ?? []
  const rawTotal = recipientList?.rawTotal ?? 0
  const selectedCount = selectAllMatching
    ? Math.max(rawTotal - excludedRecipientIds.length, 0)
    : selectedRecipientIds.length
  const isRecipientSelected = (id: string) =>
    selectAllMatching ? !excludedRecipients[id] : Boolean(selectedRecipients[id])
  const trimmedSearch = search.trim()
  const filterActive = Boolean(trimmedSearch) || !verifiedOnly

  const previewHtml = useMemo(
    () =>
      renderAdminEmailPreviewHtml(
        selectedTemplate?.body ?? '',
        previewUsername || 'there',
        selectedTemplate?.category ?? '',
      ),
    [selectedTemplate?.body, selectedTemplate?.category, previewUsername],
  )

  const loadRecipients = async (searchValue: string, verifiedValue: boolean) => {
    setLoadingRecipients(true)
    setError(null)
    try {
      const result = await listAdminEmailRecipients({
        data: {
          search: searchValue,
          verifiedOnly: verifiedValue,
          limit: RECIPIENT_LIMIT,
          offset: 0,
        },
      })
      setRecipientList(result)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load recipients.'))
    } finally {
      setLoadingRecipients(false)
    }
  }

  const loadMoreRecipients = async () => {
    if (!recipientList?.hasMore || loadingMoreRecipients) return
    setLoadingMoreRecipients(true)
    setError(null)
    try {
      const result = await listAdminEmailRecipients({
        data: {
          search: trimmedSearch,
          verifiedOnly,
          limit: RECIPIENT_LIMIT,
          offset: recipients.length,
        },
      })
      setRecipientList((current) => {
        if (!current) return result
        const seen = new Set(current.recipients.map((recipient) => recipient.id))
        const merged = [
          ...current.recipients,
          ...result.recipients.filter((recipient) => !seen.has(recipient.id)),
        ]
        return {
          recipients: merged,
          total: merged.length,
          rawTotal: result.rawTotal,
          hasMore: result.hasMore,
          verifiedCount: result.verifiedCount,
          offset: 0,
        }
      })
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load more recipients.'))
    } finally {
      setLoadingMoreRecipients(false)
    }
  }

  const applyRecipientFilter = (searchValue: string, verifiedValue: boolean) => {
    setSearch(searchValue.trim())
    setVerifiedOnly(verifiedValue)
    setSelectedRecipients({})
    setSelectAllMatching(false)
    setExcludedRecipients({})
    void loadRecipients(searchValue.trim(), verifiedValue)
  }

  const clearRecipientSelection = () => {
    setSelectedRecipients({})
    setSelectAllMatching(false)
    setExcludedRecipients({})
  }

  const selectAllRecipients = () => {
    setSelectedRecipients({})
    setExcludedRecipients({})
    setSelectAllMatching(true)
  }

  const toggleRecipient = (id: string, next: boolean) => {
    if (selectAllMatching) {
      setExcludedRecipients((current) => {
        const updated = { ...current }
        if (next) delete updated[id]
        else updated[id] = true
        return updated
      })
      return
    }
    setSelectedRecipients((current) => ({ ...current, [id]: next }))
  }

  const refreshLoopsStatus = async () => {
    setRefreshingLoops(true)
    setError(null)
    try {
      const result = await getAdminEmailLoopsStatus()
      setLoopsStatus(result)
      if (result.error) setError(result.error)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load Loops status.'))
    } finally {
      setRefreshingLoops(false)
    }
  }

  const refreshAll = async () => {
    setBooting(true)
    setError(null)
    try {
      const [templatesResult, loopsResult, recipientsResult] = await Promise.allSettled([
        listAdminEmailTemplates(),
        getAdminEmailLoopsStatus(),
        listAdminEmailRecipients({
          data: { search: trimmedSearch, verifiedOnly, limit: RECIPIENT_LIMIT, offset: 0 },
        }),
      ])
      const errors: string[] = []
      if (templatesResult.status === 'fulfilled') setTemplates(templatesResult.value)
      else errors.push(errorMessage(templatesResult.reason, 'Could not load templates.'))
      if (loopsResult.status === 'fulfilled') setLoopsStatus(loopsResult.value)
      else errors.push(errorMessage(loopsResult.reason, 'Could not load Loops status.'))
      if (recipientsResult.status === 'fulfilled') setRecipientList(recipientsResult.value)
      else errors.push(errorMessage(recipientsResult.reason, 'Could not load recipients.'))
      if (errors.length > 0) setError(errors.join(' · '))
    } finally {
      setBooting(false)
    }
  }

  const handleTemplateSaved = (saved: AdminEmailTemplate, mode: 'create' | 'edit') => {
    setTemplates((current) => {
      const exists = current.some((template) => template.id === saved.id)
      return exists
        ? current.map((template) => (template.id === saved.id ? saved : template))
        : [saved, ...current]
    })
    setSelectedTemplateId(saved.id)
    setNotice(mode === 'create' ? 'Template created.' : 'Template updated.')
  }

  const removeTemplate = async (template: AdminEmailTemplate) => {
    setDeletingId(template.id)
    setError(null)
    setNotice(null)
    try {
      const result = await deleteAdminEmailTemplate({
        data: { templateId: template.id },
      })
      setTemplates((current) => current.filter((entry) => entry.id !== template.id))
      setDeleteConfirmId(null)
      if (result.warning) {
        setError(result.warning)
      } else if (result.loopsDraftDeleted) {
        setNotice('Template deleted, including its Loops draft campaign.')
      } else {
        setNotice('Template deleted.')
      }
    } catch (caught) {
      setError(errorMessage(caught, 'Could not delete the template.'))
    } finally {
      setDeletingId(null)
    }
  }

  const syncContacts = async () => {
    if (selectedCount === 0) return
    setSyncingContacts(true)
    setError(null)
    setNotice(null)
    setContactResult(null)
    try {
      const result = await syncAdminEmailContacts({
        data: {
          recipientIds: selectAllMatching ? [] : selectedRecipientIds,
          selectAllMatching,
          excludedRecipientIds: selectAllMatching ? excludedRecipientIds : [],
          mailingListId: selectedListId || null,
          search: trimmedSearch,
          verifiedOnly,
          limit: RECIPIENT_LIMIT,
        },
      })
      setContactResult(result)
      setNotice(
        result.failed === 0
          ? `Synced ${result.synced} contact${result.synced === 1 ? '' : 's'} to Loops${selectedList ? ` (${selectedList.name})` : ''}.`
          : `Synced ${result.synced} contacts; ${result.failed} failed.`,
      )
    } catch (caught) {
      setError(errorMessage(caught, 'Could not sync contacts to Loops.'))
    } finally {
      setSyncingContacts(false)
    }
  }

  const syncCampaign = async () => {
    if (!selectedTemplate) return
    setSyncingCampaign(true)
    setError(null)
    setNotice(null)
    setCampaignResult(null)
    try {
      const includeList =
        Boolean(selectedListId) || listTouched || !selectedTemplate.loopsCampaignId
      const result = await syncAdminEmailCampaign({
        data: {
          templateId: selectedTemplate.id,
          ...(includeList ? { mailingListId: selectedListId || null } : {}),
        },
      })
      setTemplates((current) =>
        current.map((template) =>
          template.id === result.template.id ? result.template : template,
        ),
      )
      setCampaignResult(result)
      setNotice(
        `Loops draft "${result.template.name}" ${templateSyncState(selectedTemplate) === 'unsynced' ? 'created' : 'updated'}. Nothing was sent.`,
      )
    } catch (caught) {
      setError(errorMessage(caught, 'Could not sync the Loops draft.'))
    } finally {
      setSyncingCampaign(false)
    }
  }

  const handleListCreated = (list: AdminEmailLoopsStatus['lists'][number]) => {
    setLoopsStatus((current) => {
      if (!current) {
        return {
          configured: true,
          lists: [list],
          contactProperties: [],
          error: null,
        }
      }
      if (current.lists.some((entry) => entry.id === list.id)) return current
      return { ...current, lists: [...current.lists, list] }
    })
    setSelectedListId(list.id)
    setListTouched(true)
    setNotice(`Mailing list "${list.name}" created in Loops.`)
  }

  const listOptions: ChoiceOption[] = [
    {
      value: '',
      label: 'No mailing list',
      description: 'Sync contacts as contacts only; pick a list before drafting a campaign.',
    },
    ...(loopsStatus?.lists ?? []).map((list) => ({
      value: list.id,
      label: list.name,
      description: list.description || (list.isPublic ? 'Public list' : 'Private list'),
    })),
  ]

  const loopsConfigured = Boolean(loopsStatus?.configured)
  const selectedSyncState = selectedTemplate ? templateSyncState(selectedTemplate) : 'unsynced'
  const campaignUrl = safeCampaignUrl(
    campaignResult?.campaign.url ?? selectedTemplate?.loopsCampaignUrl ?? null,
  )

  return (
    <div className="flex flex-col gap-4 pb-10">
      <header className={SECTION_BLACK}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)]">
              <Mail size={18} className="text-white" />
            </div>
            <div>
              <h2 className="m-0 text-lg leading-tight font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                Email studio
              </h2>
              <p className="m-0 mt-1 max-w-2xl text-xs leading-5 font-medium text-white">
                Design templates, preview them, curate contacts, and sync Loops drafts. Loops
                only publishes and sends campaigns from its own app.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={booting}
            className={ADMIN_BTN_GHOST}
          >
            {booting ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Refresh
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-[11px] font-bold text-white">
            <ShieldCheck size={13} />
            Draft-only · no campaign sends
          </span>
          <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 font-mono text-[10px] font-bold text-white uppercase">
            {formatNumber(templates.length)} template{templates.length === 1 ? '' : 's'}
          </span>
          <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 font-mono text-[10px] font-bold text-white uppercase">
            {formatNumber(recipientList?.verifiedCount ?? 0)} verified
          </span>
          <StatusPill tone={loopsConfigured ? 'success' : 'warning'}>
            Loops {loopsConfigured ? 'connected' : 'not configured'}
          </StatusPill>
          <StatusPill tone={usernamePropertyReady ? 'success' : 'info'}>
            username {usernamePropertyReady ? 'ready' : 'created on sync'}
          </StatusPill>
        </div>

        {error && <ErrorNotice message={error} className="mt-4" />}
        {notice && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2">
            <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-white" />
            <p className="m-0 text-xs leading-5 font-medium text-white">{notice}</p>
          </div>
        )}
      </header>

      <section className={SECTION_GREY}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Templates{' '}
              <span className="font-mono text-[10px] font-bold text-white">
                ({templates.length})
              </span>
            </h3>
            <p className="m-0 mt-0.5 text-[11px] font-medium text-white">
              Pick a template to review, edit, and sync as a Loops draft.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditor({ mode: 'create' })}
            className={ADMIN_BTN_PRIMARY}
          >
            <Plus size={13} />
            New template
          </button>
        </div>

        <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <div className={`${PANEL_BLACK} max-h-[620px] overflow-y-auto p-2`}>
            {templates.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
                <FileText size={18} className="text-white" />
                <p className="m-0 text-xs font-bold text-[var(--ob-text-strong)]">
                  {booting ? 'Loading templates…' : 'No templates yet'}
                </p>
                <p className="m-0 text-[11px] font-medium text-white">
                  {booting
                    ? 'Fetching your saved templates.'
                    : 'Create the first template to get started.'}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {templates.map((template) => {
                  const selected = template.id === selectedTemplateId
                  const state = templateSyncState(template)
                  return (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(template.id)}
                      className={`w-full cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        selected
                          ? 'border-[var(--ob-primary)] bg-[var(--ob-canvas)]'
                          : 'border-transparent hover:border-[var(--ob-border)] hover:bg-[var(--ob-canvas)]'
                      }`}
                    >
                      <span className="block truncate text-xs font-bold text-[var(--ob-text-strong)]">
                        {template.name}
                      </span>
                      <span className="mt-0.5 block line-clamp-2 text-[11px] leading-4 font-medium text-white">
                        {template.subject}
                      </span>
                      <span className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusPill>{template.category || 'announcement'}</StatusPill>
                        <StatusPill tone={syncStateTone(state)}>
                          {syncStateLabel(state)}
                        </StatusPill>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className={`${PANEL_BLACK} p-4 sm:p-5`}>
            {!selectedTemplate ? (
              <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-center">
                <FileText size={22} className="text-white" />
                <p className="m-0 text-sm font-bold text-[var(--ob-text-strong)]">
                  {booting ? 'Loading your email templates…' : 'No template selected'}
                </p>
                <p className="m-0 max-w-md text-xs font-medium text-white">
                  Pick a template on the left or create a new one. Templates stay in Kylrix
                  until you sync a draft to Loops.
                </p>
                {!booting && (
                  <button
                    type="button"
                    onClick={() => setEditor({ mode: 'create' })}
                    className={ADMIN_BTN_PRIMARY}
                  >
                    <Plus size={13} />
                    New template
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="m-0 text-base leading-tight font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                        {selectedTemplate.name}
                      </h4>
                      <StatusPill tone={syncStateTone(selectedSyncState)}>
                        {syncStateLabel(selectedSyncState)}
                      </StatusPill>
                      {selectedTemplate.isSeeded && <StatusPill tone="info">Founder</StatusPill>}
                    </div>
                    {selectedTemplate.description && (
                      <p className="m-0 mt-1 max-w-2xl text-xs leading-5 font-medium text-white">
                        {selectedTemplate.description}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className={ADMIN_BTN_GHOST}
                      title="Choose which username to preview"
                    >
                      <Eye size={13} />
                      Preview as {previewUsername || 'there'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditor({ mode: 'edit', template: selectedTemplate })}
                      className={ADMIN_BTN_GHOST}
                    >
                      <PenLine size={13} />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void syncCampaign()}
                      disabled={syncingCampaign || !loopsConfigured}
                      title={
                        loopsConfigured
                          ? 'Create or update the Loops draft without sending'
                          : 'Loops is not configured on the server (LOOPS_API).'
                      }
                      className={ADMIN_BTN_PRIMARY}
                    >
                      {syncingCampaign ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <RefreshCw size={13} />
                      )}
                      {selectedTemplate.loopsCampaignId ? 'Sync draft' : 'Create draft'}
                    </button>
                    {deleteConfirmId !== selectedTemplate.id && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(selectedTemplate.id)}
                        className={ADMIN_BTN_DANGER}
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {deleteConfirmId === selectedTemplate.id && (
                  <div className="mt-4 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-canvas)] p-3.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-white" />
                      <div>
                        <p className="m-0 text-xs font-bold text-[var(--ob-text-strong)]">
                          Delete “{selectedTemplate.name}”?
                        </p>
                        <p className="m-0 mt-1 text-[11px] leading-4 font-medium text-white">
                          {selectedTemplate.loopsCampaignId
                            ? 'The local template and its linked Loops draft campaign will be deleted. Sent campaigns are not touched.'
                            : 'This removes the template from Kylrix. This cannot be undone.'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        disabled={deletingId === selectedTemplate.id}
                        className={ADMIN_BTN_GHOST}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeTemplate(selectedTemplate)}
                        disabled={deletingId === selectedTemplate.id}
                        className={ADMIN_BTN_DANGER}
                      >
                        {deletingId === selectedTemplate.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Trash2 size={13} />
                        )}
                        Delete template
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid gap-x-4 gap-y-2 border-y border-[var(--ob-border)] py-3 text-[11px] sm:grid-cols-[96px_minmax(0,1fr)]">
                  <span className={`${ADMIN_LABEL} self-start`}>From</span>
                  <span className="break-words font-medium text-white">
                    {selectedTemplate.fromName || 'Kylrix'} &lt;{selectedTemplate.fromEmail}&gt;
                  </span>
                  <span className={`${ADMIN_LABEL} self-start`}>Reply-To</span>
                  <span className="break-words font-medium text-white">
                    {selectedTemplate.replyToEmail || '—'}
                  </span>
                  <span className={`${ADMIN_LABEL} self-start`}>Subject</span>
                  <span className="break-words font-bold text-[var(--ob-text-strong)]">
                    {selectedTemplate.subject}
                  </span>
                  <span className={`${ADMIN_LABEL} self-start`}>Preview text</span>
                  <span className="break-words font-medium text-white">
                    {selectedTemplate.previewText || '—'}
                  </span>
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className={ADMIN_LABEL}>Email preview</span>
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className="cursor-pointer font-mono text-[10px] font-bold text-white underline decoration-[var(--ob-border-strong)] underline-offset-2"
                    >
                      as {previewUsername || 'there'}
                    </button>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-[var(--ob-border)] bg-white">
                    <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                    <p className="m-0 border-t border-[#e5e7eb] bg-white px-4 py-3 text-center text-[11px] leading-4 font-medium text-[#6b7280]">
                      Fixed light email palette · Loops appends the unsubscribe link and
                      company address footer to campaign emails.
                    </p>
                  </div>
                </div>

                {(campaignResult || selectedTemplate.loopsCampaignId) && (
                  <div className="mt-4 flex flex-col gap-2 border-t border-[var(--ob-border)] pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <span className={ADMIN_LABEL}>Loops draft</span>
                      <p className="m-0 mt-1 text-[11px] leading-4 font-medium text-white">
                        {campaignResult
                          ? `Synced ${formatDate(campaignResult.syncedAt)} · status ${campaignResult.campaign.status} · no campaign was sent`
                          : `Last synced ${formatDate(selectedTemplate.loopsSyncedAt)} · no campaign was sent`}
                        {' · '}Preview renders and test emails live in the preview sidebar.
                      </p>
                    </div>
                    {campaignUrl && (
                      <a
                        href={campaignUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={ADMIN_BTN_GHOST}
                      >
                        <ExternalLink size={13} />
                        Open in Loops to publish
                      </a>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      <section className={SECTION_BLACK}>
        <div className="flex items-start gap-2.5">
          <Users size={16} className="mt-0.5 shrink-0 text-white" />
          <div>
            <h3 className="m-0 text-sm font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
              Audience &amp; delivery
            </h3>
            <p className="m-0 mt-0.5 text-[11px] leading-4 font-medium text-white">
              Select recipients, sync them as Loops contacts, and choose the target list.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className={`${PANEL_GREY} flex min-w-0 flex-col p-4`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="m-0 text-xs font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                    Recipients
                  </h4>
                  <span className="font-mono text-[10px] font-bold text-white">
                    {selectAllMatching
                      ? `${formatNumber(selectedCount)} of ${formatNumber(rawTotal)} matching selected`
                      : `${formatNumber(selectedRecipientIds.length)} selected`}
                  </span>
                </div>
                <p className="m-0 mt-0.5 text-[11px] leading-4 font-medium text-white">
                  Usernames resolve: handle → account name → email local part.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllRecipients}
                  disabled={rawTotal === 0 || selectAllMatching}
                  className={SMALL_BTN_SURFACE}
                >
                  {selectAllMatching
                    ? `All ${formatNumber(rawTotal)} selected`
                    : `Select all ${formatNumber(rawTotal)}`}
                </button>
                <button
                  type="button"
                  onClick={clearRecipientSelection}
                  disabled={selectedCount === 0 && selectedRecipientIds.length === 0}
                  className={SMALL_BTN_SURFACE}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2">
              <span className="min-w-0 truncate text-[11px] font-medium text-white">
                <span className="font-bold text-[var(--ob-text-strong)]">
                  {verifiedOnly ? 'Verified recipients' : 'All recipients'}
                </span>
                {trimmedSearch ? ` · search “${trimmedSearch}”` : ''}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {filterActive && (
                  <button
                    type="button"
                    onClick={() => applyRecipientFilter('', true)}
                    disabled={loadingRecipients}
                    className={SMALL_BTN_CANVAS}
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFilterOpen(true)}
                  className={SMALL_BTN_CANVAS}
                >
                  <Filter size={12} />
                  Filter
                </button>
              </div>
            </div>

            <div className="mt-3 max-h-[440px] overflow-y-auto rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
              {loadingRecipients && !recipientList ? (
                <div className="flex items-center justify-center gap-2 px-3 py-10 text-xs font-medium text-white">
                  <Loader2 size={14} className="animate-spin" />
                  Loading recipients…
                </div>
              ) : recipients.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <Users size={18} className="text-white" />
                  <p className="m-0 text-xs font-bold text-[var(--ob-text-strong)]">
                    {loadingRecipients
                      ? 'Loading recipients…'
                      : 'No recipients match this filter.'}
                  </p>
                  <p className="m-0 text-[11px] font-medium text-white">
                    {loadingRecipients
                      ? 'Fetching accounts.'
                      : 'Try a different search or include unverified recipients.'}
                  </p>
                  {!loadingRecipients && filterActive && (
                    <button
                      type="button"
                      onClick={() => applyRecipientFilter('', true)}
                      className={SMALL_BTN_CANVAS}
                    >
                      Reset filter
                    </button>
                  )}
                </div>
              ) : (
                <ul className="m-0 list-none divide-y divide-[var(--ob-border)] p-0">
                  {recipients.map((recipient) => (
                    <RecipientRow
                      key={recipient.id}
                      recipient={recipient}
                      checked={isRecipientSelected(recipient.id)}
                      onToggle={(next) => toggleRecipient(recipient.id, next)}
                    />
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-white">
              <span>
                {formatNumber(rawTotal)} emails match ·{' '}
                {formatNumber(recipientList?.verifiedCount ?? 0)} verified
                {recipients.length < rawTotal
                  ? ` · showing ${formatNumber(recipients.length)}`
                  : ''}
              </span>
              {recipientList?.hasMore && (
                <button
                  type="button"
                  onClick={() => void loadMoreRecipients()}
                  disabled={loadingMoreRecipients}
                  className={SMALL_BTN_SURFACE}
                >
                  {loadingMoreRecipients ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Plus size={12} />
                  )}
                  Load more
                </button>
              )}
            </div>
          </div>

          <div className={`${PANEL_GREY} flex min-w-0 flex-col gap-3 p-4`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ListPlus size={16} className="mt-0.5 shrink-0 text-white" />
                <div>
                  <h4 className="m-0 text-xs font-black text-[var(--ob-text-strong)] [font-family:var(--font-display)]">
                    Loops delivery
                  </h4>
                  <p className="m-0 mt-0.5 text-[11px] leading-4 font-medium text-white">
                    Target list and contact sync.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void refreshLoopsStatus()}
                disabled={refreshingLoops}
                className={SMALL_BTN_SURFACE}
              >
                {refreshingLoops ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <RefreshCw size={12} />
                )}
                Refresh
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={loopsConfigured ? 'success' : 'danger'}>
                {loopsConfigured ? 'Loops API configured' : 'LOOPS_API missing'}
              </StatusPill>
              <StatusPill tone={usernamePropertyReady ? 'success' : 'info'}>
                {usernamePropertyReady
                  ? 'username property ready'
                  : 'username property created on sync'}
              </StatusPill>
            </div>

            {loopsStatus?.error && <ErrorNotice message={loopsStatus.error} />}

            <div className="flex flex-col gap-2">
              <span className={ADMIN_LABEL}>Target mailing list</span>
              <SidebarChoiceButton
                value={selectedList?.name ?? ''}
                placeholder="No mailing list"
                disabled={!loopsConfigured}
                surface="surface"
                onClick={() =>
                  openChoice({
                    title: 'Target mailing list',
                    subtitle: 'Used when syncing contacts and Loops drafts',
                    options: listOptions,
                    value: selectedListId,
                    accent: ACCENT,
                    searchable: loopsStatus?.lists.length
                      ? loopsStatus.lists.length > 6
                      : false,
                    searchPlaceholder: 'Search mailing lists',
                    onSelect: (value) => {
                      setSelectedListId(value)
                      setListTouched(true)
                    },
                  })
                }
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] leading-4 font-medium text-white">
                  {selectedList
                    ? selectedList.description ||
                      (selectedList.isPublic ? 'Public list' : 'Private list')
                    : 'Optional for contacts; needed for campaign drafts.'}
                </span>
                <button
                  type="button"
                  onClick={() => setListEditorOpen(true)}
                  disabled={!loopsConfigured}
                  className={SMALL_BTN_SURFACE}
                >
                  <Plus size={12} />
                  New list
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-3">
              <span className={ADMIN_LABEL}>Contacts</span>
              <button
                type="button"
                onClick={() => void syncContacts()}
                disabled={selectedCount === 0 || syncingContacts || !loopsConfigured}
                className={`${ADMIN_BTN_PRIMARY} w-full`}
                title={
                  loopsConfigured
                    ? 'Upsert selected users as Loops contacts'
                    : 'Loops is not configured on the server (LOOPS_API).'
                }
              >
                {syncingContacts ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Users size={13} />
                )}
                Sync {selectedCount || ''} contact
                {selectedCount === 1 ? '' : 's'}
              </button>
              <p className="m-0 text-[11px] leading-4 font-medium text-white">
                {selectedCount === 0
                  ? 'Select recipients on the left to enable contact sync.'
                  : selectAllMatching
                    ? 'Upserts every recipient matching the current filter (minus any unchecked rows), and adds them to the target list.'
                    : 'Upserts names and usernames, and adds selected contacts to the target list.'}
              </p>
              <ErrorNotice
                message={
                  contactResult && contactResult.failed > 0
                    ? `${contactResult.failed} contact sync${contactResult.failed === 1 ? '' : 's'} failed.`
                    : null
                }
              />
              {contactResult && (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                  <ul className="m-0 list-none divide-y divide-[var(--ob-border)] p-0">
                    {contactResult.results.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-3 px-2.5 py-2 text-[11px]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-[var(--ob-text-strong)]">
                            {entry.email}
                          </span>
                          <span className="block truncate font-medium text-white">
                            {entry.username} ·{' '}
                            {formatAdminEmailUsernameSource(entry.usernameSource)}
                            {entry.error ? ` · ${entry.error}` : ''}
                          </span>
                        </span>
                        <StatusPill tone={entry.status === 'synced' ? 'success' : 'danger'}>
                          {entry.status}
                        </StatusPill>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <p className="m-0 border-t border-[var(--ob-border)] pt-3 text-[11px] leading-4 font-medium text-white">
              Contacts, content, preview renders, test previews, and draft sync all happen here.
              Loops' API has no campaign send endpoint, so publishing the final campaign is
              done in the Loops app.
            </p>

            <div className="flex flex-col gap-1">
              <span className={ADMIN_LABEL}>Contact properties</span>
              <p className="m-0 text-[11px] leading-4 font-medium text-white">
                {(loopsStatus?.contactProperties.length ?? 0) === 0
                  ? 'No custom properties loaded yet.'
                  : loopsStatus?.contactProperties
                      .slice(0, 8)
                      .map((property) => property.name)
                      .join(', ')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {editor && (
        <AdminEmailTemplateSidebar
          key={editor.mode === 'edit' ? editor.template.id : 'new-template'}
          mode={editor.mode}
          template={editor.mode === 'edit' ? editor.template : null}
          onClose={() => setEditor(null)}
          onSaved={(saved, mode) => handleTemplateSaved(saved, mode)}
        />
      )}

      {previewOpen && selectedTemplate && (
        <AdminEmailPreviewSidebar
          key={selectedTemplate.id}
          template={selectedTemplate}
          username={previewUsername}
          onClose={() => setPreviewOpen(false)}
          onApply={(nextUsername) => setPreviewUsername(nextUsername)}
        />
      )}

      {filterOpen && (
        <AdminEmailRecipientFilterSidebar
          initialSearch={search}
          initialVerifiedOnly={verifiedOnly}
          onClose={() => setFilterOpen(false)}
          onApply={(nextSearch, nextVerifiedOnly) =>
            applyRecipientFilter(nextSearch, nextVerifiedOnly)
          }
        />
      )}

      {listEditorOpen && (
        <AdminEmailListSidebar
          onClose={() => setListEditorOpen(false)}
          onCreated={(list) => handleListCreated(list)}
        />
      )}
    </div>
  )
}

function RecipientRow({
  recipient,
  checked,
  onToggle,
}: {
  recipient: AdminEmailRecipient
  checked: boolean
  onToggle: (next: boolean) => void
}) {
  return (
    <li
      className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${
        checked
          ? 'bg-[var(--ob-canvas)]'
          : 'bg-[var(--ob-surface)] hover:bg-[var(--ob-canvas)]'
      }`}
    >
      <SettingsSwitch
        checked={checked}
        label={`Select ${recipient.email}`}
        onChange={onToggle}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-xs font-bold text-[var(--ob-text-strong)]">
            Hey {recipient.username},
          </span>
          <StatusPill tone={recipient.usernameSource === 'username' ? 'success' : 'neutral'}>
            {formatAdminEmailUsernameSource(recipient.usernameSource)}
          </StatusPill>
          {!recipient.emailVerified && <StatusPill tone="warning">Unverified</StatusPill>}
        </div>
        <p className="m-0 mt-0.5 truncate text-[11px] font-medium text-white">
          {recipient.name} · {recipient.email}
        </p>
      </div>
    </li>
  )
}

function AdminEmailPreviewSidebar({
  template,
  username,
  onClose,
  onApply,
}: {
  template: AdminEmailTemplate
  username: string
  onClose: () => void
  onApply: (nextUsername: string) => void
}) {
  useSidebarPanel(true, {
    key: 'admin-email-preview',
    width: 620,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <AdminEmailPreviewEditor
        api={api}
        template={template}
        username={username}
        onApply={onApply}
      />
    ),
  })

  return null
}

function AdminEmailPreviewEditor({
  api,
  template,
  username,
  onApply,
}: {
  api: SidebarLayerApi
  template: AdminEmailTemplate
  username: string
  onApply: (nextUsername: string) => void
}) {
  const [value, setValue] = useState(username)
  const [loopsHtml, setLoopsHtml] = useState('')
  const [renderError, setRenderError] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)
  const [testEmails, setTestEmails] = useState('')
  const [sendingPreview, setSendingPreview] = useState(false)
  const [previewSentTo, setPreviewSentTo] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const preview = useMemo(
    () =>
      renderAdminEmailPreviewHtml(
        template.body,
        value.trim() || 'there',
        template.category,
      ),
    [template.body, template.category, value],
  )
  const synced = Boolean(template.loopsEmailMessageId)

  const apply = () => {
    onApply(value.trim() || 'there')
    api.close()
  }

  const renderFromLoops = async () => {
    if (rendering || !synced) return
    setRendering(true)
    setRenderError(null)
    try {
      const result = await renderAdminEmailCampaign({
        data: { templateId: template.id, username: value.trim() || 'there' },
      })
      setLoopsHtml(result.html)
    } catch (caught) {
      setRenderError(errorMessage(caught, 'Could not render the Loops email.'))
    } finally {
      setRendering(false)
    }
  }

  const sendTestPreview = async () => {
    if (sendingPreview || !synced) return
    const emails = testEmails
      .split(/[\s,;]+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
    if (emails.length === 0) {
      setPreviewError('Enter at least one email address for the test preview.')
      return
    }
    setSendingPreview(true)
    setPreviewError(null)
    setPreviewSentTo(null)
    try {
      const result = await previewAdminEmailCampaign({
        data: {
          templateId: template.id,
          emails,
          username: value.trim() || 'there',
        },
      })
      setPreviewSentTo(result.emails.join(', '))
    } catch (caught) {
      setPreviewError(errorMessage(caught, 'Could not send the test preview.'))
    } finally {
      setSendingPreview(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Eye size={15} />}
      accent={ACCENT}
      title="Preview email"
      subtitle="Theme-independent layout, Loops render, and test sends"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} className="flex-1">
            Close
          </SidebarGhostButton>
          <SidebarPrimaryButton onClick={apply} accent={ACCENT} className="flex-[1.4]">
            Apply preview
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          apply()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Preview username</SidebarLabel>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={60}
            placeholder="username"
            autoFocus
            className={SIDEBAR_INPUT}
          />
          <span className="text-[11px] leading-4 font-medium text-white">
            Rendered as “Hey {value.trim() || 'there'},” in the preview and test emails.
          </span>
        </label>

        <div className="flex flex-col gap-2">
          <SidebarLabel>Designed email preview</SidebarLabel>
          <div className="overflow-hidden rounded-xl border border-[var(--ob-border)] bg-white">
            <div dangerouslySetInnerHTML={{ __html: preview }} />
          </div>
          <span className="text-[11px] leading-4 font-medium text-white">
            Explicit light colors and layout, independent of device or app theme. Loops appends
            the unsubscribe link and company address footer automatically.
          </span>
        </div>

        <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-4">
          <SidebarLabel>Loops final render</SidebarLabel>
          <p className="m-0 text-[11px] leading-4 font-medium text-white">
            Fetch the exact HTML Loops will send, including its footer. Requires a synced draft.
          </p>
          {!synced && (
            <p className="m-0 text-[11px] leading-4 font-medium text-white">
              Sync this template to a Loops draft first.
            </p>
          )}
          <button
            type="button"
            onClick={() => void renderFromLoops()}
            disabled={!synced || rendering}
            className={`${ADMIN_BTN_GHOST} w-full justify-center`}
          >
            {rendering ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RefreshCw size={13} />
            )}
            {rendering ? 'Rendering…' : 'Render final from Loops'}
          </button>
          {renderError && <ErrorNotice message={renderError} />}
          {loopsHtml && (
            <iframe
              title="Loops rendered email preview"
              sandbox=""
              srcDoc={loopsHtml}
              className="h-[560px] w-full rounded-xl border border-[var(--ob-border)] bg-white"
            />
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-4">
          <SidebarLabel>Send test preview</SidebarLabel>
          <p className="m-0 text-[11px] leading-4 font-medium text-white">
            Sends only a test preview to these addresses via Loops (up to 5). This does not send
            the campaign.
          </p>
          <input
            value={testEmails}
            onChange={(event) => setTestEmails(event.target.value)}
            placeholder="you@example.com, teammate@example.com"
            className={SIDEBAR_INPUT}
          />
          <button
            type="button"
            onClick={() => void sendTestPreview()}
            disabled={!synced || sendingPreview}
            className={`${ADMIN_BTN_PRIMARY} w-full justify-center`}
          >
            {sendingPreview ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Send size={13} />
            )}
            {sendingPreview ? 'Sending preview…' : 'Send test preview'}
          </button>
          {previewError && <ErrorNotice message={previewError} />}
          {previewSentTo && (
            <p className="m-0 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-[11px] leading-4 font-medium text-white">
              Test preview queued for {previewSentTo}.
            </p>
          )}
        </div>
      </form>
    </SidebarFrame>
  )
}

function AdminEmailRecipientFilterSidebar({
  initialSearch,
  initialVerifiedOnly,
  onClose,
  onApply,
}: {
  initialSearch: string
  initialVerifiedOnly: boolean
  onClose: () => void
  onApply: (search: string, verifiedOnly: boolean) => void
}) {
  useSidebarPanel(true, {
    key: 'admin-email-recipient-filter',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 72,
    onClose,
    render: (api) => (
      <AdminEmailRecipientFilterEditor
        api={api}
        initialSearch={initialSearch}
        initialVerifiedOnly={initialVerifiedOnly}
        onApply={onApply}
      />
    ),
  })

  return null
}

function AdminEmailRecipientFilterEditor({
  api,
  initialSearch,
  initialVerifiedOnly,
  onApply,
}: {
  api: SidebarLayerApi
  initialSearch: string
  initialVerifiedOnly: boolean
  onApply: (search: string, verifiedOnly: boolean) => void
}) {
  const [query, setQuery] = useState(initialSearch)
  const [verifiedOnly, setVerifiedOnly] = useState(initialVerifiedOnly)

  const apply = () => {
    onApply(query.trim(), verifiedOnly)
    api.close()
  }

  return (
    <SidebarFrame
      icon={<Filter size={15} />}
      accent={ACCENT}
      title="Filter recipients"
      subtitle="Narrow the audience list"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton
            onClick={() => {
              setQuery('')
              setVerifiedOnly(true)
            }}
            className="flex-1"
          >
            Reset
          </SidebarGhostButton>
          <SidebarPrimaryButton onClick={apply} accent={ACCENT} className="flex-[1.4]">
            Apply filter
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          apply()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Search</SidebarLabel>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={200}
            placeholder="Name, email, or username"
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5">
          <div>
            <span className="block text-xs font-bold text-[var(--ob-text-strong)]">
              Verified recipients only
            </span>
            <span className="block text-[11px] font-medium text-white">
              Hide accounts whose email is not verified.
            </span>
          </div>
          <SettingsSwitch
            checked={verifiedOnly}
            label="Verified recipients only"
            onChange={setVerifiedOnly}
          />
        </div>
        <SidebarCard>
          <p className="m-0 text-xs leading-5 font-medium text-white">
            Usernames resolve in order: handle, account name, then the email local part with
            digits and symbols stripped.
          </p>
        </SidebarCard>
      </form>
    </SidebarFrame>
  )
}

function AdminEmailTemplateSidebar({
  mode,
  template,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit'
  template: AdminEmailTemplate | null
  onClose: () => void
  onSaved: (saved: AdminEmailTemplate, mode: 'create' | 'edit') => void
}) {
  useSidebarPanel(true, {
    key: `admin-email-template-${mode === 'edit' ? template?.id ?? 'edit' : 'new'}`,
    width: 640,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <AdminEmailTemplateEditor
        api={api}
        mode={mode}
        template={template}
        onSaved={onSaved}
      />
    ),
  })

  return null
}

function AdminEmailTemplateEditor({
  api,
  mode,
  template,
  onSaved,
}: {
  api: SidebarLayerApi
  mode: 'create' | 'edit'
  template: AdminEmailTemplate | null
  onSaved: (saved: AdminEmailTemplate, mode: 'create' | 'edit') => void
}) {
  const initial = useMemo<AdminEmailTemplateDraft>(() => {
    if (!template) return emptyTemplateDraft()
    return {
      name: template.name,
      description: template.description,
      subject: template.subject,
      previewText: template.previewText,
      fromName: template.fromName,
      fromEmail: template.fromEmail,
      replyToEmail: template.replyToEmail,
      body: template.body,
      category: template.category,
    }
  }, [template])
  const [draft, setDraft] = useState<AdminEmailTemplateDraft>(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const patch = (fields: Partial<AdminEmailTemplateDraft>) =>
    setDraft((current) => ({ ...current, ...fields }))
  const canSave = Boolean(draft.name.trim() && draft.subject.trim() && draft.body.trim())

  const save = async () => {
    if (saving || !canSave) return
    setSaving(true)
    setError(null)
    try {
      const saved =
        mode === 'create' || !template
          ? await createAdminEmailTemplate({ data: draft })
          : await updateAdminEmailTemplate({
              data: { ...draft, templateId: template.id },
            })
      onSaved(saved, mode)
      api.close()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save the template.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SidebarFrame
      icon={<PenLine size={15} />}
      accent={ACCENT}
      title={mode === 'create' ? 'New email template' : 'Edit email template'}
      subtitle="Markdown-lite design · {username} personalizes per contact"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={saving} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void save()}
            disabled={saving || !canSave}
            accent={ACCENT}
            className="flex-[1.4]"
          >
            {saving ? 'Saving…' : mode === 'create' ? 'Create template' : 'Save changes'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        className="flex flex-col gap-4"
      >
        {template?.isSeeded && (
          <SidebarCard className="border-[#6366F1]/40">
            <p className="m-0 text-xs leading-5 font-medium text-white">
              This is the founder template. Editing it marks the Loops draft as stale until you
              sync it again.
            </p>
          </SidebarCard>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Template name</SidebarLabel>
            <input
              value={draft.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Founder note"
              maxLength={120}
              autoFocus
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Description</SidebarLabel>
            <input
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder="Internal note about this campaign"
              maxLength={500}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Category</SidebarLabel>
            <input
              value={draft.category}
              onChange={(event) => patch({ category: event.target.value })}
              placeholder="announcement"
              maxLength={60}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>From name</SidebarLabel>
            <input
              value={draft.fromName}
              onChange={(event) => patch({ fromName: event.target.value })}
              placeholder="nath from Kylrix"
              maxLength={120}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>From email</SidebarLabel>
            <input
              value={draft.fromEmail}
              onChange={(event) => patch({ fromEmail: event.target.value })}
              placeholder="nathfavour@mail.kylrix.tech"
              maxLength={200}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Reply-To</SidebarLabel>
            <input
              value={draft.replyToEmail}
              onChange={(event) => patch({ replyToEmail: event.target.value })}
              placeholder="nathfavour@mail.kylrix.tech"
              maxLength={200}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Subject</SidebarLabel>
            <input
              value={draft.subject}
              onChange={(event) => patch({ subject: event.target.value })}
              placeholder="nath from Kylrix (yes, an actual email)"
              maxLength={240}
              className={SIDEBAR_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <SidebarLabel>Preview text</SidebarLabel>
            <input
              value={draft.previewText}
              onChange={(event) => patch({ previewText: event.target.value })}
              placeholder="Short inbox snippet"
              maxLength={300}
              className={SIDEBAR_INPUT}
            />
          </label>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Body</SidebarLabel>
            <span className="font-mono text-[10px] text-white">
              {draft.body.length}/50000
            </span>
          </div>
          <textarea
            value={draft.body}
            onChange={(event) => patch({ body: event.target.value })}
            rows={16}
            maxLength={50000}
            placeholder={'Hey {username},\n\nWrite your update here.'}
            className={`${SIDEBAR_TEXTAREA} min-h-72 font-mono text-xs leading-6`}
          />
          <p className="m-0 text-[11px] leading-4 font-medium text-white">
            Supports **bold**, *italic*, ## headings, - lists, &gt; quotes, [links](https://example.com),
            and a line that is only a URL link becomes a button. Use {'{username}'} and{' '}
            {'{unsubscribe_link}'}. Blank lines become paragraphs. Loops adds the campaign
            footer automatically.
          </p>
        </div>

        {error && (
          <p className="m-0 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-canvas)] px-3 py-2 text-xs font-semibold text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

function AdminEmailListSidebar({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (list: AdminEmailLoopsStatus['lists'][number]) => void
}) {
  useSidebarPanel(true, {
    key: 'admin-email-list-new',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 72,
    onClose,
    render: (api) => <AdminEmailListEditor api={api} onCreated={onCreated} />,
  })

  return null
}

function AdminEmailListEditor({
  api,
  onCreated,
}: {
  api: SidebarLayerApi
  onCreated: (list: AdminEmailLoopsStatus['lists'][number]) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function create() {
    if (!name.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      const list = await createAdminEmailList({
        data: { name: name.trim(), description: description.trim(), isPublic },
      })
      onCreated({
        id: list.id,
        name: list.name,
        description: list.description,
        isPublic: list.isPublic,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
      })
      api.close()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not create the mailing list.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SidebarFrame
      icon={<ListPlus size={15} />}
      accent={ACCENT}
      title="New mailing list"
      subtitle="Creates the list in Loops"
      onClose={() => api.close()}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={saving} className="flex-1">
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            onClick={() => void create()}
            disabled={saving || !name.trim()}
            accent={ACCENT}
            className="flex-[1.4]"
          >
            {saving ? 'Creating…' : 'Create list'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>List name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Kylrix founders note"
            maxLength={255}
            autoFocus
            className={SIDEBAR_INPUT}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Description</SidebarLabel>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Who belongs on this list"
            rows={3}
            maxLength={1000}
            className={SIDEBAR_TEXTAREA}
          />
        </label>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2.5">
          <div>
            <span className="block text-xs font-bold text-[var(--ob-text-strong)]">
              Public list
            </span>
            <span className="block text-[11px] font-medium text-white">
              Allow public signup in Loops.
            </span>
          </div>
          <SettingsSwitch
            checked={isPublic}
            label="Public mailing list"
            onChange={setIsPublic}
          />
        </div>
        {error && (
          <p className="m-0 rounded-xl border border-[var(--ob-danger)] bg-[var(--ob-canvas)] px-3 py-2 text-xs font-semibold text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
