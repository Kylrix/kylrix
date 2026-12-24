// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  FlowBuilder,
  FlowRecipeSummary,
  FlowTemplateGallery
  
} from './FlowBuilder'
import type {FlowBuilderValue} from './FlowBuilder';
import { FLOW_TEMPLATES } from '../../lib/flows/flow-catalog'

const invokeOnClick = (element: HTMLElement) => {
  const key = Object.keys(element).find((item) => item.startsWith('__reactProps$'))
  const props = key ? (element as any)[key] : null
  if (!props?.onClick) throw new Error('missing onClick')
  act(() => props.onClick({ preventDefault() {} }))
}

function ControlledBuilder({
  initial,
  onChange,
  ...props
}: {
  initial: FlowBuilderValue
  onChange?: (next: FlowBuilderValue) => void
  flowOptions?: { id: string; name: string }[]
  currentFlowId?: string
  compact?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <FlowBuilder
      value={value}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
      {...props}
    />
  )
}

const baseTrigger = { type: 'manual' as const }

describe('FlowBuilder triggers', () => {
  it('handles empty state, variables panel, compatibility, and validation footer', () => {
    const view = render(
      <FlowBuilder value={{ steps: [], triggers: [] }} onChange={vi.fn()} compact={false} />,
    )
    expect(screen.getByText('Every flow needs at least one trigger.')).toBeInTheDocument()
    expect(screen.getByText('Add at least one action so this flow can do something.')).toBeInTheDocument()
    expect(screen.getByText('Before this flow can run')).toBeInTheDocument()
    expect(screen.getByText(/Add at least one trigger so the flow knows when to run\./)).toBeInTheDocument()
    expect(screen.queryByText(/Looks good/)).not.toBeInTheDocument()

    const variablesButton = screen.getByRole('button', { name: /Variables you can drop/ })
    expect(screen.getByText('SHOW')).toBeInTheDocument()
    fireEvent.click(variablesButton)
    expect(screen.getByText('HIDE')).toBeInTheDocument()
    expect(screen.getByText('{{object.title}}')).toBeInTheDocument()
    fireEvent.click(variablesButton)
    expect(screen.queryByText('{{object.title}}')).not.toBeInTheDocument()

    const validValue: FlowBuilderValue = {
      triggers: [baseTrigger],
      steps: [{ actionId: 'data.latest_digest' }],
    }
    view.rerender(<FlowBuilder value={validValue} onChange={vi.fn()} compact />)
    expect(screen.queryByText('Before this flow can run')).not.toBeInTheDocument()
    expect(screen.queryByText(/Looks good/)).not.toBeInTheDocument()

    view.rerender(<FlowBuilder value={validValue} onChange={vi.fn()} />)
    expect(screen.getByText('Looks good — this flow has everything it needs.')).toBeInTheDocument()
  })

  it('adds, edits, toggles kinds, moves, duplicates, and removes triggers', () => {
    const onChange = vi.fn()
    render(<ControlledBuilder initial={{ triggers: [], steps: [{ actionId: 'data.latest_digest' }] }} onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: /Add trigger/ }))
    let selects = screen.getAllByRole('combobox')
    const triggerSelect = selects[0] as HTMLSelectElement
    expect(triggerSelect.value).toBe('manual')
    expect(screen.getByText('Runs only when you press Run now (or call the run endpoint).')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Remove' })[0]).toBeDisabled()

    // Generic object trigger exposes kind toggles.
    fireEvent.change(triggerSelect, { target: { value: 'object.created' } })
    expect(screen.getByText('Only these kinds')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'idea' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'goal' }))
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        triggers: [expect.objectContaining({ type: 'object.created', entityKinds: ['goal'] })],
      }),
    )
    expect(screen.getByRole('button', { name: 'goal' })).toHaveClass('bg-[#A855F7]/15')
    fireEvent.click(screen.getByRole('button', { name: 'idea' }))
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        triggers: [expect.objectContaining({ entityKinds: ['goal', 'note'] })],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'goal' }))
    fireEvent.click(screen.getByRole('button', { name: 'idea' }))
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        triggers: [expect.objectContaining({ entityKinds: undefined })],
      }),
    )

    // A non-generic trigger removes the kind controls and shows its description.
    fireEvent.change(triggerSelect, { target: { value: 'note.created' } })
    expect(screen.queryByText('Only these kinds')).not.toBeInTheDocument()
    expect(screen.getByText('Fire when a new idea is saved.')).toBeInTheDocument()

    // Clearing the type shows no description.
    fireEvent.change(triggerSelect, { target: { value: '' } })
    expect(screen.queryByText('Fire when a new idea is saved.')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        triggers: [expect.objectContaining({ type: undefined, entityKinds: undefined })],
      }),
    )

    fireEvent.change(triggerSelect, { target: { value: 'manual' } })

    // Tags and condition fields.
    const tagsInput = screen.getByPlaceholderText('urgent, client')
    fireEvent.change(tagsInput, { target: { value: ' urgent, , client ' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        triggers: [expect.objectContaining({ tags: ['urgent', 'client'] })],
      }),
    )
    fireEvent.change(tagsInput, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ triggers: [expect.objectContaining({ tags: undefined })] }),
    )

    const conditionInput = screen.getAllByPlaceholderText("object.status == 'done'")[0]
    fireEvent.change(conditionInput, { target: { value: 'object.status;' } })
    expect(
      screen.getByText('Conditions support simple comparisons and && / || only.'),
    ).toBeInTheDocument()
    fireEvent.change(conditionInput, { target: { value: "object.status == 'done'" } })
    expect(
      screen.queryByText('Conditions support simple comparisons and && / || only.'),
    ).not.toBeInTheDocument()
    fireEvent.change(conditionInput, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ triggers: [expect.objectContaining({ condition: undefined })] }),
    )

    // Add a second trigger to exercise duplication, ordering, and boundaries.
    fireEvent.click(screen.getByRole('button', { name: /Add trigger/ }))
    selects = screen.getAllByRole('combobox')
    expect(selects.filter((select) => select.querySelector('option[value="object.created"]'))).toHaveLength(2)
    const triggerSelects = screen
      .getAllByRole('combobox')
      .filter((select) => select.querySelector('option[value="object.created"]'))
    fireEvent.change(triggerSelects[1], { target: { value: 'object.created' } })
    expect((triggerSelects[1] as HTMLSelectElement).value).toBe('object.created')

    fireEvent.click(screen.getAllByRole('button', { name: 'Move up' })[1])
    const reordered = screen
      .getAllByRole('combobox')
      .filter((select) => select.querySelector('option[value="object.created"]'))
    expect((reordered[0] as HTMLSelectElement).value).toBe('object.created')

    fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Duplicate' })[0])
    let triggerSelectCount = screen
      .getAllByRole('combobox')
      .filter((select) => select.querySelector('option[value="object.created"]')).length
    expect(triggerSelectCount).toBe(3)

    // Out-of-bounds move callbacks are no-ops even when invoked directly.
    const moveUps = screen.getAllByRole('button', { name: 'Move up' })
    invokeOnClick(moveUps[0])
    const moveDowns = screen.getAllByRole('button', { name: 'Move down' })
    invokeOnClick(moveDowns[moveDowns.length - 1])
    triggerSelectCount = screen
      .getAllByRole('combobox')
      .filter((select) => select.querySelector('option[value="object.created"]')).length
    expect(triggerSelectCount).toBe(3)

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    expect(
      screen
        .getAllByRole('combobox')
        .filter((select) => select.querySelector('option[value="object.created"]')).length,
    ).toBe(2)
  })
})

describe('FlowBuilder steps and parameters', () => {
  it('renders legacy steps, switches actions, and updates conditions and error policy', () => {
    const onChange = vi.fn()
    render(
      <ControlledBuilder
        initial={{
          triggers: [baseTrigger],
          steps: [
            { title: 'Old note' },
            { detail: 'Detail only' },
            { actionId: 'unknown.action' },
            { flowId: 'other-flow' },
          ],
        }}
        onChange={onChange}
      />,
    )
    expect(screen.getAllByText(/This existing note is visible but will not run/)).toHaveLength(2)
    expect(screen.getByText(/\(Old note\)/, { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText('Convert this note into an action…')).toHaveLength(2)
    const actionSelects = screen
      .getAllByRole('combobox')
      .filter((select) => select.querySelector('option[value="notify.user"]'))
    expect(actionSelects).toHaveLength(4)
    expect(screen.getAllByText(/This existing note is visible but will not run/)).toHaveLength(2)
    expect(screen.getByText(/Step 1 is a note only/)).toBeInTheDocument()

    // Choosing an action converts the first legacy note.
    fireEvent.change(actionSelects[0], { target: { value: 'notify.user' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [
          expect.objectContaining({ actionId: 'notify.user', flowId: undefined, params: {} }),
          expect.objectContaining({ detail: 'Detail only' }),
          expect.objectContaining({ actionId: 'unknown.action' }),
          expect.objectContaining({ flowId: 'other-flow' }),
        ],
      }),
    )
    expect(screen.getByText('Send yourself a notification in the app (and Telegram when connected).')).toBeInTheDocument()
    expect(screen.getAllByText(/This existing note is visible but will not run/)).toHaveLength(1)

    // Clearing action returns the step to legacy mode.
    fireEvent.change(actionSelects[0], { target: { value: '' } })
    const clearedStep = onChange.mock.calls.at(-1)![0].steps[0]
    expect(clearedStep.actionId).toBeUndefined()
    expect(clearedStep.flowId).toBeUndefined()
    expect(clearedStep.params).toEqual({})
    expect(screen.getAllByText(/This existing note is visible but will not run/)).toHaveLength(2)

    // Missing required parameters.
    const convertedSelects = screen
      .getAllByRole('combobox')
      .filter((select) => select.querySelector('option[value="inbox.send"]'))
    fireEvent.change(convertedSelects[0], { target: { value: 'inbox.send' } })
    expect(screen.getByText('Needs: Recipient user id, Message')).toBeInTheDocument()
    expect(screen.getByText(/Step 1 needs recipient user id/)).toBeInTheDocument()

    const recipient = screen.getByPlaceholderText('usr_…')
    fireEvent.change(recipient, { target: { value: 'usr_1' } })
    expect(screen.getByText('Needs: Message')).toBeInTheDocument()
    const message = screen.getByPlaceholderText('New idea: {{object.title}}')
    fireEvent.change(message, { target: { value: 'Hi' } })
    expect(screen.queryByText(/Needs:/)).not.toBeInTheDocument()

    // Condition field and error policy toggle.
    const conditionInputs = screen.getAllByPlaceholderText("object.status == 'done'")
    const stepCondition = conditionInputs[1]
    fireEvent.change(stepCondition, { target: { value: 'bad;' } })
    expect(screen.getByText('Conditions support simple comparisons and && / || only.')).toBeInTheDocument()
    fireEvent.change(stepCondition, { target: { value: "object.status == 'done'" } })
    fireEvent.change(stepCondition, { target: { value: '' } })
    expect(onChange.mock.calls.at(-1)![0].steps[0].condition).toBeUndefined()

    const errorButton = () => screen.getAllByRole('button', { name: /On error/ })[0]
    expect(errorButton().textContent).toBe('Stop flow')
    fireEvent.click(errorButton())
    expect(errorButton().textContent).toBe('Continue')
    fireEvent.click(errorButton())
    expect(errorButton().textContent).toBe('Stop flow')
  })

  it('renders and updates notify.user parameter types', () => {
    const onChange = vi.fn()
    render(
      <ControlledBuilder
        initial={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'notify.user', params: { body: 42 } }],
        }}
        onChange={onChange}
      />,
    )
    expect(screen.getByText('Title · optional')).toBeInTheDocument()
    expect(screen.getByText(/Use \{\{object.title\}\}/)).toBeInTheDocument()
    const title = screen.getByPlaceholderText('Daily focus') as HTMLInputElement
    expect(title.value).toBe('')
    fireEvent.change(title, { target: { value: '  Notice  ' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.objectContaining({ title: 'Notice' }) })],
      }),
    )
    expect(title.value).toBe('Notice')
    fireEvent.change(title, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.not.objectContaining({ title: expect.anything() }) })],
      }),
    )

    const body = screen.getByPlaceholderText(
      'Here is your latest idea: {{object.title}}',
    ) as HTMLTextAreaElement
    expect(body.value).toBe('')
    fireEvent.change(body, { target: { value: '  Message line\n' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.objectContaining({ body: 'Message line' }) })],
      }),
    )
    expect(body.value).toBe('Message line')

    const select = screen.getByDisplayValue('Default') as HTMLSelectElement
    fireEvent.change(select, { target: { value: 'reminder' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.objectContaining({ type: 'reminder' }) })],
      }),
    )
    expect(select.value).toBe('reminder')
    fireEvent.change(select, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.not.objectContaining({ type: 'reminder' }) })],
      }),
    )

    const cta = screen.getByPlaceholderText('/goals or https://…')
    fireEvent.change(cta, { target: { value: '/goals' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.objectContaining({ ctaUrl: '/goals' }) })],
      }),
    )
    expect(screen.getByText('Output: delivered')).toBeInTheDocument()
  })

  it('renders inbox, idea tags, form JSON, event boolean, and flow-runner parameters', () => {
    // Required inbox params include help and labels without optional suffix.
    const inbox = render(
      <ControlledBuilder
        initial={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'inbox.send', params: { content: 9, channelId: 'ch' } }],
        }}
      />,
    )
    expect(screen.getByText('Recipient user id')).toBeInTheDocument()
    expect(screen.getByText('Message')).toBeInTheDocument()
    expect(screen.getByText('Optional channel id · optional')).toBeInTheDocument()
    expect(
      screen.getByText('Only people who share a workspace with you can receive flow messages.'),
    ).toBeInTheDocument()
    expect(screen.getByPlaceholderText('usr_…')).toBeInTheDocument()
    expect((screen.getByPlaceholderText('New idea: {{object.title}}') as HTMLTextAreaElement).value).toBe('')
    inbox.unmount()

    // Tags (CSV) with array, non-array, add, clear, and external resets.
    const tagsView = render(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.idea.create', params: { tags: [1, 2] } }],
        }}
        onChange={vi.fn()}
      />,
    )
    const tagsInput = screen.getByPlaceholderText('follow-up, flow') as HTMLInputElement
    expect(tagsInput.value).toBe('1, 2')
    tagsView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.idea.create', params: { tags: 'not-an-array' } }],
        }}
        onChange={vi.fn()}
      />,
    )
    expect(tagsInput.value).toBe('')
    const tagsOnChange = vi.fn()
    tagsView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.idea.create', params: { tags: ['a'] } }],
        }}
        onChange={tagsOnChange}
      />,
    )
    fireEvent.change(tagsInput, { target: { value: ' one, two ' } })
    expect(tagsOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.objectContaining({ tags: ['one', 'two'] }) })],
      }),
    )
    fireEvent.change(tagsInput, { target: { value: '' } })
    expect(tagsOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.not.objectContaining({ tags: expect.anything() }) })],
      }),
    )
    tagsView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.idea.create', params: { tags: ['x', 'y'] } }],
        }}
        onChange={tagsOnChange}
      />,
    )
    expect(tagsInput.value).toBe('x, y')
    tagsView.unmount()

    // JSON field: object, invalid JSON, valid JSON, blank input, string, undefined, external reset.
    const jsonOnChange = vi.fn()
    const jsonView = render(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.form.create', params: { fields: { a: 1 } } }],
        }}
        onChange={jsonOnChange}
      />,
    )
    const jsonInput = screen.getByPlaceholderText('[{"label":"Name","type":"text"}]') as HTMLTextAreaElement
    expect(jsonInput.value).toContain('"a": 1')
    fireEvent.change(jsonInput, { target: { value: '{"b":' } })
    expect(screen.getByText('Not valid JSON yet.')).toBeInTheDocument()
    fireEvent.change(jsonInput, { target: { value: '[{"label":"Name","type":"text"}]' } })
    expect(screen.queryByText('Not valid JSON yet.')).not.toBeInTheDocument()
    expect(jsonOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [
          expect.objectContaining({
            params: expect.objectContaining({ fields: [{ label: 'Name', type: 'text' }] }),
          }),
        ],
      }),
    )
    fireEvent.change(jsonInput, { target: { value: '   ' } })
    expect(jsonOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: expect.not.objectContaining({ fields: expect.anything() }) })],
      }),
    )
    jsonView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.form.create', params: { fields: 'raw text' } }],
        }}
        onChange={jsonOnChange}
      />,
    )
    expect(jsonInput.value).toBe('raw text')
    jsonView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.form.create' }],
        }}
        onChange={jsonOnChange}
      />,
    )
    expect(jsonInput.value).toBe('')
    fireEvent.change(jsonInput, { target: { value: '{bad' } })
    expect(screen.getByText('Not valid JSON yet.')).toBeInTheDocument()
    jsonView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.form.create', params: { fields: { c: 3 } } }],
        }}
        onChange={jsonOnChange}
      />,
    )
    expect(screen.queryByText('Not valid JSON yet.')).not.toBeInTheDocument()
    expect(jsonInput.value).toContain('"c": 3')
    jsonView.unmount()

    // Boolean toggle.
    const eventView = render(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.event.create', params: { isAllDay: true } }],
        }}
        onChange={jsonOnChange}
      />,
    )
    const allDay = screen.getByRole('button', { name: /All day/ })
    expect(allDay.textContent).toContain('Yes')
    fireEvent.click(allDay)
    expect(jsonOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: { isAllDay: false } })],
      }),
    )
    eventView.unmount()

    const eventView2 = render(
      <ControlledBuilder
        initial={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'objects.event.create' }],
        }}
      />,
    )
    const allDayOff = screen.getByRole('button', { name: /All day/ })
    expect(allDayOff.textContent).toContain('No')
    fireEvent.click(allDayOff)
    expect(screen.getByRole('button', { name: /All day/ }).textContent).toContain('Yes')
    fireEvent.click(screen.getByRole('button', { name: /All day/ }))
    expect(screen.getByRole('button', { name: /All day/ }).textContent).toContain('No')
    eventView2.unmount()

    // Flow runner with no flow options falls back to a text input.
    const flowInputView = render(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'flow.run', params: { flowId: 'flow-a' } }],
        }}
        onChange={jsonOnChange}
      />,
    )
    const flowInput = screen.getByPlaceholderText('Paste another flow id') as HTMLInputElement
    expect(flowInput.value).toBe('flow-a')
    fireEvent.change(flowInput, { target: { value: 'flow-b' } })
    expect(jsonOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: { flowId: 'flow-b' } })],
      }),
    )
    expect(screen.getByText('Great for composing small flows into a bigger routine.')).toBeInTheDocument()
    flowInputView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'flow.run', params: { flowId: 42 } }],
        }}
        onChange={jsonOnChange}
      />,
    )
    expect(flowInput.value).toBe('')
    flowInputView.unmount()

    // Flow runner with selectable flows filters out the current flow.
    const flowSelectView = render(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'flow.run', params: { flowId: 'other' } }],
        }}
        onChange={jsonOnChange}
        flowOptions={[
          { id: 'current', name: 'Current' },
          { id: 'other', name: 'Other' },
        ]}
        currentFlowId="current"
      />,
    )
    const flowSelect = screen.getByDisplayValue('Other') as HTMLSelectElement
    expect(flowSelect.querySelector('option[value="current"]')).toBeNull()
    fireEvent.change(flowSelect, { target: { value: '' } })
    expect(jsonOnChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        steps: [expect.objectContaining({ params: {} })],
      }),
    )
    flowSelectView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'flow.run', params: { flowId: 42 } }],
        }}
        onChange={jsonOnChange}
        flowOptions={[{ id: 'other', name: 'Other' }]}
        currentFlowId="current"
      />,
    )
    expect((screen.getByDisplayValue('Choose a flow…') as HTMLSelectElement).value).toBe('')
    flowSelectView.rerender(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'flow.run', params: { flowId: 42 } }],
        }}
        onChange={jsonOnChange}
        flowOptions={[{ id: 'current', name: 'Current' }]}
        currentFlowId="current"
      />,
    )
    expect(screen.getByPlaceholderText('Paste another flow id')).toHaveValue('')
    flowSelectView.unmount()
  })

  it('adds, reorders, duplicates, and removes steps with boundary guards', () => {
    const onChange = vi.fn()
    render(
      <ControlledBuilder
        initial={{
          triggers: [baseTrigger],
          steps: [
            { actionId: 'notify.user', params: { title: 'First' } },
            { actionId: 'data.latest_digest' },
          ],
        }}
        onChange={onChange}
      />,
    )
    const actionSelects = () =>
      screen
        .getAllByRole('combobox')
        .filter((select) => select.querySelector('option[value="notify.user"]'))
    expect(actionSelects()).toHaveLength(2)
    expect((actionSelects()[0] as HTMLSelectElement).value).toBe('notify.user')
    expect((actionSelects()[1] as HTMLSelectElement).value).toBe('data.latest_digest')

    fireEvent.click(screen.getByRole('button', { name: /Add step/ }))
    expect(actionSelects()).toHaveLength(3)
    expect(screen.getByText('Chain into "Notify me" with {{steps.0.title}} and {{steps.0.body}}.')).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Move up' })[2])
    expect((actionSelects()[0] as HTMLSelectElement).value).toBe('data.latest_digest')
    fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[1])
    expect((actionSelects()[0] as HTMLSelectElement).value).toBe('notify.user')

    fireEvent.click(screen.getAllByRole('button', { name: 'Duplicate' })[1])
    expect(actionSelects()).toHaveLength(4)
    fireEvent.click(screen.getAllByRole('button', { name: 'Duplicate' })[2])
    expect(actionSelects()).toHaveLength(5)

    const moveUps = screen.getAllByRole('button', { name: 'Move up' })
    invokeOnClick(moveUps[1])
    const moveDowns = screen.getAllByRole('button', { name: 'Move down' })
    invokeOnClick(moveDowns[moveDowns.length - 1])
    expect(actionSelects()).toHaveLength(5)

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1])
    expect(actionSelects()).toHaveLength(4)
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1])
    expect(actionSelects()).toHaveLength(3)
  })

  it('renders actions without params and chainable notes', () => {
    const view = render(
      <FlowBuilder
        value={{
          triggers: [baseTrigger],
          steps: [{ actionId: 'data.latest_digest', condition: 'ok', continueOnError: true }],
        }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText('Chain into "Notify me" with {{steps.0.title}} and {{steps.0.body}}.')).toBeInTheDocument()
    expect(screen.getByText('Output: title, body, ctaUrl, idea, goal')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /On error/ })[0].textContent).toBe('Continue')
    view.unmount()
  })
})

describe('FlowTemplateGallery and FlowRecipeSummary', () => {
  it('renders template gallery defaults, custom copy, and uses templates', () => {
    const onUse = vi.fn()
    const view = render(<FlowTemplateGallery onUse={onUse} />)
    expect(screen.getByText('Start from a template')).toBeInTheDocument()
    expect(screen.getByText('Recipes you can run right away, then edit.')).toBeInTheDocument()
    expect(screen.getAllByText(/1 trigger · 2 steps/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/1 trigger · 1 step/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Daily focus nudge/ }))
    expect(onUse).toHaveBeenCalledWith(FLOW_TEMPLATES[0])
    view.unmount()

    const onUse2 = vi.fn()
    render(
      <FlowTemplateGallery
        onUse={onUse2}
        limit={1}
        title="Custom title"
        description="Custom description"
      />,
    )
    expect(screen.getByText('Custom title')).toBeInTheDocument()
    expect(screen.getByText('Custom description')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Use →/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Daily focus nudge/ }))
    expect(onUse2).toHaveBeenCalledWith(FLOW_TEMPLATES[0])
  })

  it('renders recipe summary variants for triggers and steps', () => {
    const view = render(<FlowRecipeSummary triggers={[]} steps={[]} />)
    expect(screen.getByText('No triggers yet.')).toBeInTheDocument()
    expect(screen.getByText('No steps yet.')).toBeInTheDocument()

    view.rerender(
      <FlowRecipeSummary
        triggers={[
          { type: 'manual' },
          {
            type: 'note.created',
            detail: 'Fires on ideas',
            entityKinds: ['note'],
            tags: ['urgent'],
            condition: "object.status == 'done'",
          },
          { title: 'Legacy trigger' },
          { title: '' },
          { title: 'With detail', detail: 'Extra detail' },
        ]}
        steps={[
          {
            actionId: 'notify.user',
            params: { title: 'Hi' },
            condition: 'x',
            continueOnError: true,
          },
          { flowId: 'flow-1' },
          { actionId: 'data.latest_digest', flowId: 'ignored', detail: 'Action detail' },
          { title: 'Old step', detail: 'Old detail' },
          { detail: 'Only detail' },
        ]}
      />,
    )
    expect(screen.getByText('Run manually')).toBeInTheDocument()
    expect(
      screen.getByText(
        "An idea is created (only note; tagged urgent; when object.status == 'done')",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Fires on ideas')).toBeInTheDocument()
    expect(screen.getByText('Legacy trigger')).toBeInTheDocument()
    expect(screen.getByText('Trigger')).toBeInTheDocument()
    expect(screen.getByText('With detail')).toBeInTheDocument()
    expect(screen.getByText('Extra detail')).toBeInTheDocument()

    expect(screen.getByText('Notify me: Hi')).toBeInTheDocument()
    expect(screen.getByText('continues on error')).toBeInTheDocument()
    expect(screen.getByText('when x')).toBeInTheDocument()
    expect(screen.getAllByText('Run flow flow-1')).toHaveLength(2)
    expect(screen.getAllByText('Get my latest idea + goal').length).toBeGreaterThan(0)
    expect(screen.getByText('Old step (not runnable yet)')).toBeInTheDocument()
    expect(screen.getAllByText('note only')).toHaveLength(2)
    expect(screen.getByText('Old detail')).toBeInTheDocument()
    expect(screen.getByText('No action selected')).toBeInTheDocument()
    expect(screen.getByText('Only detail')).toBeInTheDocument()
  })
})
