// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  push: vi.fn(),
}))

vi.mock('./NativeSidebar', () => ({
  useNativeSidebar: () => ({ open: mocks.open, push: mocks.push }),
}))

vi.mock('../ideas/IdeaDetailSidebar', () => ({
  IdeaDetailSidebar: (p: { id: string }) => <div data-testid="detail">idea:{p.id}</div>,
}))
vi.mock('../goals/GoalDetailSidebar', () => ({
  GoalDetailSidebar: (p: { id: string }) => <div data-testid="detail">goal:{p.id}</div>,
}))
vi.mock('../events/EventDetailSidebar', () => ({
  EventDetailSidebar: (p: { id: string }) => <div data-testid="detail">event:{p.id}</div>,
}))
vi.mock('../forms/FormDetailSidebar', () => ({
  FormDetailSidebar: (p: { id: string }) => <div data-testid="detail">form:{p.id}</div>,
}))
vi.mock('../flows/FlowDetailSidebar', () => ({
  FlowDetailSidebar: (p: { id: string }) => <div data-testid="detail">flow:{p.id}</div>,
}))
vi.mock('../agents/AgentDetailSidebar', () => ({
  AgentDetailSidebar: (p: { id: string }) => <div data-testid="detail">agent:{p.id}</div>,
}))
vi.mock('../vault/VaultDetailSidebar', () => ({
  VaultDetailSidebar: (p: { id: string }) => <div data-testid="detail">vault:{p.id}</div>,
}))
vi.mock('../vault/VaultEnvPruneSidebar', () => ({
  VaultEnvPruneSidebar: (p: { id: string; title?: string }) => (
    <div data-testid="env-prune">
      {p.id}:{p.title ?? ''}
    </div>
  ),
}))
vi.mock('../vault/TotpDetailSidebar', () => ({
  TotpDetailSidebar: (p: { id: string }) => <div data-testid="detail">totp:{p.id}</div>,
}))
vi.mock('../collaborators/CollaboratorKeysSidebar', () => ({
  CollaboratorKeysSidebar: (p: { resourceType: string; resourceId: string; title?: string }) => (
    <div data-testid="collab">
      {p.resourceType}:{p.resourceId}:{p.title ?? ''}
    </div>
  ),
}))
vi.mock('./DeleteConfirmSidebar', () => ({
  DeleteConfirmSidebar: (p: { title: string; kindLabel: string }) => (
    <div data-testid="delete">{p.title}:{p.kindLabel}</div>
  ),
}))

import { ObjectSidebarProvider } from './ObjectSidebarProvider'
import { useObjectSidebar } from './object-sidebar-context'

let api: ReturnType<typeof useObjectSidebar>

function Consumer() {
  api = useObjectSidebar()
  return <div>child</div>
}

const expectedLabels: Record<string, string> = {
  idea: 'idea:Idea',
  goal: 'goal:Goal',
  event: 'event:Event',
  form: 'form:Form',
  flow: 'flow:Flow',
  agent: 'agent:Agent session',
  vault: 'vault:Vault item',
  totp: 'totp:Smart code',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ObjectSidebarProvider', () => {
  it('opens every detail kind with the right width and rendered sidebar', () => {
    render(
      <ObjectSidebarProvider>
        <Consumer />
      </ObjectSidebarProvider>,
    )
    expect(screen.getByText('child')).toBeInTheDocument()
    const widths: Record<string, number> = {
      idea: 480,
      goal: 480,
      event: 480,
      form: 560,
      flow: 480,
      agent: 480,
      vault: 520,
      totp: 480,
    }
    for (const kind of Object.keys(widths)) {
      act(() => api.openDetail(kind as never, 'id-1'))
      const config = mocks.open.mock.calls.at(-1)![0]
      expect(config).toMatchObject({
        key: `${kind}-detail-id-1`,
        width: widths[kind],
        presentation: 'bottom',
        mobileHeight: 92,
      })
      const view = render(config.render({ close: vi.fn() }))
      expect(screen.getByTestId('detail')).toHaveTextContent(`${kind}:id-1`)
      view.unmount()
    }
  })

  it('opens collaborator keys, env prune, and delete confirmations', () => {
    render(
      <ObjectSidebarProvider>
        <Consumer />
      </ObjectSidebarProvider>,
    )
    act(() => api.openCollaboratorKeys('idea', 'id-1', 'Title'))
    let config = mocks.push.mock.calls.at(-1)![0]
    expect(config).toMatchObject({
      key: 'collaborator-keys-idea-id-1',
      width: 520,
      presentation: 'bottom',
      mobileHeight: 88,
    })
    let view = render(config.render({ close: vi.fn() }))
    expect(screen.getByTestId('collab')).toHaveTextContent('idea:id-1:Title')
    view.unmount()

    act(() => api.openCollaboratorKeys('goal', 'id-2'))
    config = mocks.push.mock.calls.at(-1)![0]
    view = render(config.render({ close: vi.fn() }))
    expect(screen.getByTestId('collab')).toHaveTextContent('goal:id-2:')
    view.unmount()

    act(() => api.openEnvPrune('v-1'))
    config = mocks.push.mock.calls.at(-1)![0]
    expect(config).toMatchObject({
      key: 'vault-prune-v-1',
      width: 520,
      presentation: 'bottom',
      mobileHeight: 88,
    })
    view = render(config.render({ close: vi.fn() }))
    expect(screen.getByTestId('env-prune')).toHaveTextContent('v-1:')
    view.unmount()

    for (const [kind, label] of Object.entries(expectedLabels)) {
      act(() =>
        api.confirmDelete({ kind: kind as never, id: 'd1', title: 'My item', onConfirm: vi.fn() }),
      )
      config = mocks.push.mock.calls.at(-1)![0]
      expect(config).toMatchObject({
        key: `delete-confirm-${kind}-d1`,
        width: 420,
        presentation: 'bottom',
        mobileHeight: 42,
      })
      view = render(config.render({ close: vi.fn() }))
      expect(screen.getByTestId('delete')).toHaveTextContent(`My item:${label.split(':')[1]}`)
      view.unmount()
    }
  })
})
