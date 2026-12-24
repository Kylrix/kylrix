// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  customAction: {
    id: 'custom.number',
    label: 'Custom number',
    description: 'Custom synthetic action',
    category: 'data',
    params: [
      { key: 'count', label: 'Count', type: 'number', required: true, placeholder: '3' },
      { key: 'mode', label: 'Mode', type: 'select' },
    ],
  } as any,
}))

vi.mock('../../lib/flows/flow-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/flows/flow-catalog')>()
  return {
    ...actual,
    FLOW_ACTIONS: [...actual.FLOW_ACTIONS, mocks.customAction],
    FLOW_TEMPLATES: [
      ...actual.FLOW_TEMPLATES,
      {
        id: 'multi-trigger',
        name: 'Multi trigger template',
        description: 'Template with two triggers.',
        category: 'notify',
        kind: 'automation',
        triggers: [{ type: 'manual' }, { type: 'note.created' }],
        steps: [{ actionId: 'data.latest_digest' }],
        highlights: ['Two triggers'],
      },
    ],
    getFlowAction: (id: string | undefined | null) =>
      id === mocks.customAction.id ? mocks.customAction : actual.getFlowAction(id),
    sanitizeFlowParams: (id: string, raw: unknown) =>
      id === mocks.customAction.id
        ? { params: (raw && typeof raw === 'object' ? raw : {}) as any, missing: ['Count'] }
        : actual.sanitizeFlowParams(id, raw),
  }
})

import { FlowBuilder, FlowTemplateGallery } from './FlowBuilder'

describe('FlowBuilder synthetic catalog edges', () => {
  it('renders number and optionless select params and actions without output', () => {
    const onChange = vi.fn()
    render(
      <FlowBuilder
        value={{
          triggers: [{ type: 'manual' }],
          steps: [
            {
              actionId: 'custom.number',
              params: { count: 7, mode: 'custom' },
            },
          ],
        }}
        onChange={onChange}
      />,
    )
    const count = screen.getByPlaceholderText('3') as HTMLInputElement
    expect(count.type).toBe('number')
    expect(count.value).toBe('7')
    expect(screen.queryByText(/^Output:/)).not.toBeInTheDocument()
    fireEvent.change(count, { target: { value: '8' } })
    fireEvent.change(count, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: { count: undefined, mode: 'custom' } })],
      }),
    )

    const select = screen.getByDisplayValue('Default') as HTMLSelectElement
    expect(select.options).toHaveLength(1)
    fireEvent.change(select, { target: { value: '' } })
  })

  it('uses plural trigger copy for templates with multiple triggers', () => {
    const onUse = vi.fn()
    render(<FlowTemplateGallery onUse={onUse} />)
    expect(screen.getByText(/Multi trigger template/)).toBeInTheDocument()
    expect(screen.getAllByText(/2 triggers · 1 step · Use →/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Multi trigger template/ }))
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'multi-trigger', triggers: [{ type: 'manual' }, { type: 'note.created' }] }),
    )
  })
})
