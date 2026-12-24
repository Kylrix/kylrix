// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  api: { close: vi.fn() },
  useWorkspace: vi.fn(),
  workspaceScopeId: vi.fn(),
  getStoredActiveWorkspaceId: vi.fn(),
  buildLocalFlow: vi.fn(),
  saveLocalFlow: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  cloneTemplate: vi.fn(),
  getFlowTemplate: vi.fn(),
  sanitizeFlowStep: vi.fn(),
  sanitizeFlowTrigger: vi.fn(),
  validateFlowDraft: vi.fn(),
  draftFlowFromPrompt: vi.fn(),
  builderProps: null as null | {
    value: unknown
    onChange: (next: { steps: unknown[]; triggers: unknown[] }) => void
    currentFlowId?: string
  },
  galleryProps: null as null | { onUse: (template: unknown) => void; limit: number },
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder?: string
  }) => (
    <textarea
      aria-label="Description editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: mocks.useWorkspace,
  workspaceScopeId: mocks.workspaceScopeId,
  getStoredActiveWorkspaceId: mocks.getStoredActiveWorkspaceId,
}))

vi.mock('../../lib/offline/flow-store', () => ({
  buildLocalFlow: mocks.buildLocalFlow,
  saveLocalFlow: mocks.saveLocalFlow,
}))

vi.mock('../../lib/local-first/queue', () => ({
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../../lib/flows/flow-catalog', () => ({
  cloneTemplate: mocks.cloneTemplate,
  getFlowTemplate: mocks.getFlowTemplate,
  sanitizeFlowStep: mocks.sanitizeFlowStep,
  sanitizeFlowTrigger: mocks.sanitizeFlowTrigger,
  validateFlowDraft: mocks.validateFlowDraft,
}))

vi.mock('../../server/flow-draft', () => ({
  draftFlowFromPrompt: mocks.draftFlowFromPrompt,
}))

vi.mock('./FlowBuilder', () => ({
  FlowBuilder: (props: NonNullable<typeof mocks.builderProps>) => {
    mocks.builderProps = props
    return (
      <div data-testid="flow-builder">
        <button
          type="button"
          onClick={() =>
            props.onChange({
              steps: [{ actionId: 'notify.user', params: {} }],
              triggers: [{ type: 'schedule', title: 'Weekly check' }],
            })
          }
        >
          builder-update
        </button>
      </div>
    )
  },
  FlowTemplateGallery: (props: NonNullable<typeof mocks.galleryProps>) => {
    mocks.galleryProps = props
    return (
      <button
        type="button"
        onClick={() =>
          props.onUse({
            id: 'tpl-gallery',
            name: 'Gallery Template',
            description: 'From gallery',
            kind: 'template',
            triggers: [{ type: 'manual', title: 'Manual trigger' }],
            steps: [{ actionId: 'notify.user', params: { title: 'Hi' } }],
          })
        }
      >
        use-gallery-template
      </button>
    )
  },
}))

import { FlowComposer } from './FlowComposer'

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const renderComposer = (props: {
  templateId?: string | null
  onSaved?: () => void
  onClose?: () => void
  apiClose?: ReturnType<typeof vi.fn>
} = {}) => {
  const onClose = props.onClose ?? vi.fn()
  const api = { close: props.apiClose ?? mocks.api.close }
  const outer = render(
    <FlowComposer
      open
      onClose={onClose}
      onSaved={props.onSaved}
      templateId={props.templateId}
    />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(api as any)}</>)
  return {
    outer,
    content,
    panel,
    onClose,
    api,
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

const descriptionEditor = () => screen.getByLabelText('Description editor')
const titleField = () => screen.getByPlaceholderText('Untitled flow')
const assistPrompt = () =>
  screen.getByPlaceholderText(
    'When I save a new idea tagged urgent, create a high-priority goal and notify me.',
  )

beforeEach(() => {
  vi.resetAllMocks()
  mocks.panelConfig = null
  mocks.builderProps = null
  mocks.galleryProps = null
  mocks.useWorkspace.mockReturnValue({ active: { id: 'ws-active' } })
  mocks.workspaceScopeId.mockImplementation(
    (workspace: { id?: string; isPersonal?: boolean } | null) =>
      workspace ? (workspace.isPersonal ? null : workspace.id) : null,
  )
  mocks.getStoredActiveWorkspaceId.mockReturnValue('stored-ws')
  mocks.buildLocalFlow.mockImplementation((input: Record<string, unknown>) => ({
    id: 'flow-1',
    ...input,
  }))
  mocks.saveLocalFlow.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.nudgeSync.mockReturnValue(undefined)
  mocks.cloneTemplate.mockImplementation((template: unknown) => template)
  mocks.getFlowTemplate.mockReturnValue(undefined)
  mocks.sanitizeFlowStep.mockImplementation((step: unknown) => step)
  mocks.sanitizeFlowTrigger.mockImplementation((trigger: unknown) => trigger)
  mocks.validateFlowDraft.mockReturnValue([])
  mocks.draftFlowFromPrompt.mockResolvedValue({
    draft: {
      name: 'AI Flow',
      description: 'AI description',
      kind: 'agent',
      triggers: [{ type: 'manual', title: 'Start' }],
      steps: [{ actionId: 'notify.user', params: {} }],
    },
    note: 'AI note',
    issues: ['Check action'],
  })
})

describe('FlowComposer', () => {
  it('configures the panel, validates names, updates builder state, resets, and closes', async () => {
    renderComposer()
    const panel = mocks.panelConfig!
    expect(panel).toMatchObject({
      key: 'flow-composer',
      width: 520,
      presentation: 'bottom',
      mobileHeight: 92,
    })
    expect(screen.getByText('New Flow')).toBeInTheDocument()
    expect(screen.getByText('0 steps · 1 triggers')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create flow' })).toBeDisabled()
    expect(screen.queryByPlaceholderText('Untitled flow')).not.toBeInTheDocument()

    fireEvent.change(descriptionEditor(), { target: { value: 'My automation' } })
    expect(titleField()).toHaveValue('My automation')
    expect(screen.getByRole('button', { name: 'Create flow' })).toBeEnabled()

    fireEvent.change(titleField(), { target: { value: '  ' } })
    expect(screen.getByText('Edited')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create flow' })).toBeDisabled()

    fireEvent.change(titleField(), { target: { value: 'My named flow' } })
    fireEvent.click(screen.getByRole('button', { name: /^agent$/ }))
    fireEvent.click(screen.getByRole('button', { name: /^template$/ }))
    fireEvent.click(screen.getByRole('button', { name: /^automation$/ }))

    fireEvent.click(screen.getByRole('button', { name: 'builder-update' }))
    expect(screen.getByText('1 steps · 1 triggers')).toBeInTheDocument()
    expect(titleField()).toHaveValue('My named flow')
    expect(screen.queryByRole('button', { name: /Add your first action/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'use-gallery-template' }))
    expect(titleField()).toHaveValue('Gallery Template')
    expect(screen.getByText('Loaded template: Gallery Template. Adjust anything you like.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(descriptionEditor()).toHaveValue('')
    expect(screen.getByText('0 steps · 1 triggers')).toBeInTheDocument()
    expect(screen.queryByText(/Loaded template/)).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Untitled flow')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add your first action' }))
    expect(screen.getByText('1 steps · 1 triggers')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })

  it('uses stored workspace fallback and triggers title derivation from first trigger title', async () => {
    mocks.useWorkspace.mockReturnValue({ active: null })
    renderComposer()
    expect(mocks.workspaceScopeId).not.toHaveBeenCalled()

    mocks.builderProps!.onChange({
      steps: [],
      triggers: [
        { type: 'schedule' },
        { type: 'webhook', title: 'On webhook' },
      ],
    })
    await flush()
    expect(titleField()).toHaveValue('On webhook')

    mocks.builderProps!.onChange({
      steps: [],
      triggers: [{ type: 'schedule' }],
    })
    await flush()
    expect(screen.queryByPlaceholderText('Untitled flow')).not.toBeInTheDocument()
  })

  it('loads valid templates once and ignores unknown or missing templates', async () => {
    mocks.useWorkspace.mockReturnValue({ active: { id: 'ignored', isPersonal: true } })
    mocks.getFlowTemplate.mockReturnValueOnce(undefined)
    const missing = renderComposer({ templateId: 'missing' })
    expect(mocks.getFlowTemplate).toHaveBeenCalledWith('missing')
    expect(screen.queryByText(/Loaded template/)).not.toBeInTheDocument()
    missing.unmount()

    const template = {
      id: 'tpl-1',
      name: 'Template One',
      description: 'Template description',
      kind: 'agent',
      triggers: [{ type: 'manual', title: 'Start' }],
      steps: [{ actionId: 'notify.user', params: {} }],
    }
    mocks.validateFlowDraft.mockClear()
    mocks.getFlowTemplate.mockReturnValueOnce(template)
    const loaded = renderComposer({ templateId: 'tpl-1' })
    expect(titleField()).toHaveValue('Template One')
    expect(screen.getByText('Loaded template: Template One. Adjust anything you like.')).toBeInTheDocument()
    expect(descriptionEditor()).toHaveValue('Template description')
    expect(screen.getByText('1 steps · 1 triggers')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^agent$/ })).toHaveClass('border-[#A855F7]/50')
    loaded.unmount()

    const bare = renderComposer({ templateId: null })
    expect(mocks.getFlowTemplate).toHaveBeenCalledTimes(2)
    bare.unmount()
  })

  it('drafts flows with AI, validates prompts, shows issues, and handles failures', async () => {
    let resolveDraft!: (value: unknown) => void
    mocks.draftFlowFromPrompt.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDraft = resolve
      }),
    )
    renderComposer()
    const draftButton = screen.getByRole('button', { name: /Draft flow/ })
    expect(draftButton).toBeDisabled()

    fireEvent.change(assistPrompt(), { target: { value: '   ' } })
    expect(draftButton).toBeDisabled()

    fireEvent.change(assistPrompt(), { target: { value: 'Make a weekly review' } })
    fireEvent.click(draftButton)
    expect(screen.getByRole('button', { name: /Drafting/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Create flow' })).toBeDisabled()

    await act(async () => {
      resolveDraft({
        draft: {
          name: 'AI Flow',
          description: 'AI description',
          kind: 'agent',
          triggers: [{ type: 'manual', title: 'Start' }],
          steps: [{ actionId: 'notify.user', params: {} }],
        },
        note: 'AI note',
        issues: ['One', 'Two', 'Three', 'Four', 'Five'],
      })
    })
    await flush()
    expect(mocks.draftFlowFromPrompt).toHaveBeenCalledWith({
      data: { prompt: 'Make a weekly review', workspaceId: 'ws-active' },
    })
    expect(titleField()).toHaveValue('AI Flow')
    expect(descriptionEditor()).toHaveValue('AI description')
    expect(screen.getByText('AI note')).toBeInTheDocument()
    expect(screen.getByText('5 suggestion(s) to review')).toBeInTheDocument()
    expect(screen.getAllByText(/^• /)).toHaveLength(4)
    expect(screen.getByRole('button', { name: /^agent$/ })).toHaveClass('border-[#A855F7]/50')
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled()

    mocks.draftFlowFromPrompt.mockResolvedValueOnce({
      draft: {
        name: 'Kind fallback',
        description: 'Kind kept',
        kind: 'unknown-kind',
        triggers: [],
        steps: [],
      },
      note: null,
      issues: [],
    })
    fireEvent.click(screen.getByRole('button', { name: /Draft flow/ }))
    await flush()
    expect(screen.getByRole('button', { name: /^agent$/ })).toHaveClass('border-[#A855F7]/50')
    expect(screen.getByText('Only flow text is sent.')).toBeInTheDocument()

    mocks.draftFlowFromPrompt.mockRejectedValueOnce(new Error('AI unavailable'))
    fireEvent.click(screen.getByRole('button', { name: /Draft flow/ }))
    await flush()
    expect(screen.getByText('AI unavailable')).toBeInTheDocument()

    mocks.draftFlowFromPrompt.mockRejectedValueOnce('down')
    fireEvent.click(screen.getByRole('button', { name: /Draft flow/ }))
    await flush()
    expect(screen.getByText('Could not draft this flow right now.')).toBeInTheDocument()
  })

  it('uses stored workspace and null fallbacks for AI drafts', async () => {
    mocks.useWorkspace.mockReturnValue({ active: null })
    const first = renderComposer()
    fireEvent.change(assistPrompt(), { target: { value: 'Prompt' } })
    fireEvent.click(screen.getByRole('button', { name: /Draft flow/ }))
    await flush()
    expect(mocks.draftFlowFromPrompt).toHaveBeenCalledWith({
      data: { prompt: 'Prompt', workspaceId: 'stored-ws' },
    })
    first.unmount()

    mocks.getStoredActiveWorkspaceId.mockReturnValue(null)
    renderComposer()
    fireEvent.change(assistPrompt(), { target: { value: 'No workspace' } })
    fireEvent.click(screen.getByRole('button', { name: /Draft flow/ }))
    await flush()
    expect(mocks.draftFlowFromPrompt).toHaveBeenLastCalledWith({
      data: { prompt: 'No workspace', workspaceId: null },
    })
  })

  it('validates sanitized steps and triggers before saving', async () => {
    mocks.validateFlowDraft.mockReturnValueOnce([])
    renderComposer()
    fireEvent.change(descriptionEditor(), { target: { value: 'Name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add your first action' }))
    mocks.sanitizeFlowStep.mockImplementationOnce(() => undefined)
    mocks.sanitizeFlowTrigger.mockImplementationOnce(() => undefined)
    mocks.validateFlowDraft.mockReturnValueOnce(['Fix it'])
    fireEvent.click(screen.getByRole('button', { name: 'Create flow' }))
    await flush()
    expect(mocks.sanitizeFlowStep).toHaveBeenCalled()
    expect(mocks.sanitizeFlowTrigger).toHaveBeenCalled()
    expect(mocks.validateFlowDraft).toHaveBeenCalledWith({
      steps: [],
      triggers: [],
    })
    expect(screen.getByText('Fix it')).toBeInTheDocument()
    expect(mocks.saveLocalFlow).not.toHaveBeenCalled()
    mocks.sanitizeFlowStep.mockReset()
    mocks.sanitizeFlowTrigger.mockReset()
  })

  it('saves flows with sanitized content, supports optional onSaved, and resets state', async () => {
    mocks.validateFlowDraft.mockReturnValueOnce([])
    const onSaved = vi.fn()
    const view = renderComposer({ onSaved })
    fireEvent.change(descriptionEditor(), { target: { value: 'Save me' } })
    fireEvent.click(screen.getByRole('button', { name: 'builder-update' }))
    mocks.sanitizeFlowStep.mockImplementation((step: unknown) => step)
    mocks.sanitizeFlowTrigger.mockImplementation((trigger: unknown) => trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Create flow' }))
    await flush()
    expect(mocks.buildLocalFlow).toHaveBeenCalledWith({
      name: 'Save me',
      description: 'Save me',
      kind: 'automation',
      workspaceId: 'ws-active',
    })
    expect(mocks.saveLocalFlow).toHaveBeenCalledWith({
      id: 'flow-1',
      name: 'Save me',
      description: 'Save me',
      kind: 'automation',
      workspaceId: 'ws-active',
      detailSteps: [{ actionId: 'notify.user', params: {} }],
      detailTriggers: [{ type: 'schedule', title: 'Weekly check' }],
      stepCount: 1,
      triggerCount: 1,
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'flow-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledWith()
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(view.onClose).toHaveBeenCalledTimes(1)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(descriptionEditor()).toHaveValue('')
  })

  it('renders issue counts from validation in the footer', async () => {
    mocks.validateFlowDraft.mockReturnValue(['Missing trigger', 'Missing action'])
    renderComposer()
    expect(screen.getByText('0 steps · 1 triggers · 2 to fix')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create flow' })).toBeDisabled()
  })
})
