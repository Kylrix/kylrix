import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  FLOW_ACTIONS,
  FLOW_TEMPLATES,
  actionLabel,
  catalogForPrompt,
  cloneTemplate,
  conditionIssue,
  draftFlowFromRules,
  getFlowAction,
  getFlowTemplate,
  getFlowTrigger,
  sanitizeFlowParams,
  sanitizeFlowStep,
  sanitizeFlowTrigger,
  summarizeFlowStep,
  summarizeFlowTrigger,
  triggerLabel,
  validateFlowDraft
  
  
} from './flow-catalog'
import type {FlowActionDef, FlowTemplate} from './flow-catalog';

const testAction: FlowActionDef = {
  id: 'test.types',
  label: 'Test All Types',
  description: 'Exercises every param kind',
  category: 'data',
  params: [
    { key: 'num', label: 'Number', type: 'number' },
    { key: 'bool', label: 'Boolean', type: 'boolean' },
    { key: 'pick', label: 'Pick', type: 'select' },
    { key: 'data', label: 'Data', type: 'json' },
    { key: 'nestedFlow', label: 'Flow', type: 'flow' },
    { key: 'unknown', label: 'Unknown', type: 'mystery' as never },
    { key: 'req', label: 'Required Thing', type: 'text', required: true },
  ],
}

beforeAll(() => {
  FLOW_ACTIONS.push(testAction)
})

afterAll(() => {
  const index = FLOW_ACTIONS.indexOf(testAction)
  if (index >= 0) FLOW_ACTIONS.splice(index, 1)
})

describe('catalog lookups and labels', () => {
  it('resolves actions and labels with defaults and fallbacks', () => {
    expect(getFlowAction(undefined)).toBeNull()
    expect(getFlowAction(null)).toBeNull()
    expect(getFlowAction('')).toBeNull()
    expect(getFlowAction('missing.action')).toBeNull()
    expect(getFlowAction('notify.user')).toBe(FLOW_ACTIONS.find((a) => a.id === 'notify.user'))

    expect(actionLabel('notify.user')).toBe('Notify me')
    expect(actionLabel('notify.user', 'Fallback')).toBe('Notify me')
    expect(actionLabel('missing.action')).toBe('Choose an action')
    expect(actionLabel(null, 'Fallback')).toBe('Fallback')
  })

  it('resolves triggers and labels with defaults and fallbacks', () => {
    expect(getFlowTrigger(undefined)).toBeNull()
    expect(getFlowTrigger(null)).toBeNull()
    expect(getFlowTrigger('')).toBeNull()
    expect(getFlowTrigger('missing.trigger')).toBeNull()
    expect(getFlowTrigger('manual')?.id).toBe('manual')

    expect(triggerLabel('manual')).toBe('Run manually')
    expect(triggerLabel('manual', 'Fallback')).toBe('Run manually')
    expect(triggerLabel('missing.trigger')).toBe('Choose a trigger')
    expect(triggerLabel(null, 'Fallback')).toBe('Fallback')
  })

  it('validates conditions', () => {
    expect(conditionIssue(undefined)).toBeNull()
    expect(conditionIssue(null)).toBeNull()
    expect(conditionIssue('')).toBeNull()
    expect(conditionIssue('   ')).toBeNull()
    expect(conditionIssue("object.status == 'done'")).toBeNull()
    expect(conditionIssue('a'.repeat(240))).toBeNull()
    expect(conditionIssue('a'.repeat(241))).toBe(
      'Conditions must be 240 characters or fewer.',
    )
    expect(conditionIssue('object.status == "done";')).toBe(
      'Conditions support simple comparisons and && / || only.',
    )
  })
})

describe('sanitizeFlowParams', () => {
  it('returns empty results for unknown actions and invalid raw records', () => {
    expect(sanitizeFlowParams('missing.action', {})).toEqual({ params: {}, missing: [] })
    expect(sanitizeFlowParams('notify.user', null)).toEqual({ params: {}, missing: [] })
    expect(sanitizeFlowParams('notify.user', 'bad')).toEqual({ params: {}, missing: [] })
    expect(sanitizeFlowParams('notify.user', ['bad'])).toEqual({ params: {}, missing: [] })
  })

  it('reports missing required labels and sanitizes text fields', () => {
    expect(sanitizeFlowParams('inbox.send', {})).toEqual({
      params: {},
      missing: ['Recipient user id', 'Message'],
    })
    expect(
      sanitizeFlowParams('notify.user', {
        title: '  Hello  ',
        body: 123,
        type: 'reminder',
        ctaUrl: '  /goals  ',
      }),
    ).toEqual({
      params: {
        title: 'Hello',
        type: 'reminder',
        ctaUrl: '/goals',
      },
      missing: [],
    })
    expect(sanitizeFlowParams('notify.user', { type: '' })).toEqual({
      params: {},
      missing: [],
    })
    expect(
      sanitizeFlowParams('notify.user', {
        type: 'unknown',
        title: 'x'.repeat(2100),
        body: '  ',
      }),
    ).toEqual({
      params: { title: 'x'.repeat(2000) },
      missing: [],
    })
    expect(
      sanitizeFlowParams('notify.user', {
        title: '  ',
        body: 'b'.repeat(9000),
        type: 42,
      }),
    ).toEqual({ params: { body: 'b'.repeat(8000) }, missing: [] })
  })

  it('sanitizes select, tags, boolean, flow, number, json, and unknown param types', () => {
    expect(
      sanitizeFlowParams('objects.goal.create', {
        status: ' in_progress ',
        priority: 'urgent',
        dueDate: ' 2026-01-31 ',
        tags: '  alpha , , beta ',
      }),
    ).toEqual({
      params: {
        status: 'in_progress',
        dueDate: '2026-01-31',
        tags: ['alpha', 'beta'],
      },
      missing: [],
    })
    expect(sanitizeFlowParams('objects.goal.create', { status: 1 }).params).toEqual({})

    const list = sanitizeFlowParams('objects.goal.create', {
      tags: [null, '  one ', 123, '', 'x'.repeat(80), ...Array.from({ length: 25 }, (_, i) => `t${i}`)],
    })
    expect(list.params.tags).toHaveLength(20)
    expect((list.params.tags as string[] | undefined)?.slice(0, 5)).toEqual(['one', '123', 'x'.repeat(60), 't0', 't1'])

    expect(
      sanitizeFlowParams('objects.goal.create', { tags: 42 }).params,
    ).toEqual({})

    expect(
      sanitizeFlowParams('objects.event.create', {
        startTime: 'start',
        endTime: 'end',
        isAllDay: true,
      }).params,
    ).toEqual({ startTime: 'start', endTime: 'end', isAllDay: true })
    expect(
      sanitizeFlowParams('objects.event.create', { isAllDay: 'true' }).params,
    ).toEqual({ isAllDay: true })
    expect(
      sanitizeFlowParams('objects.event.create', { isAllDay: 'false' }).params,
    ).toEqual({ isAllDay: false })
    expect(
      sanitizeFlowParams('objects.event.create', { isAllDay: false }).params,
    ).toEqual({ isAllDay: false })
    expect(
      sanitizeFlowParams('objects.event.create', { isAllDay: 'yes' }).params,
    ).toEqual({})

    expect(
      sanitizeFlowParams('flow.run', { flowId: '  flow_1  ' }).params,
    ).toEqual({ flowId: 'flow_1' })
    expect(sanitizeFlowParams('flow.run', { flowId: 42 }).missing).toEqual(['Flow'])

    expect(
      sanitizeFlowParams('test.types', {
        num: ' 42.5 ',
        bool: 'true',
        pick: '',
        nestedFlow: '  f  ',
        unknown: 'ignored',
        req: ' ok ',
      }),
    ).toEqual({
      params: { num: 42.5, bool: true, nestedFlow: 'f', req: 'ok' },
      missing: [],
    })
    expect(
      sanitizeFlowParams('test.types', {
        num: '',
        bool: 'false',
      }),
    ).toEqual({ params: { bool: false }, missing: ['Required Thing'] })
    expect(sanitizeFlowParams('test.types', { num: null }).missing).toEqual([
      'Required Thing',
    ])
    expect(sanitizeFlowParams('test.types', { num: 'nope' }).params).toEqual({})
    expect(sanitizeFlowParams('test.types', { num: Infinity }).params).toEqual({})
    expect(
      sanitizeFlowParams('test.types', { nestedFlow: 'f'.repeat(70) }).params,
    ).toEqual({ nestedFlow: 'f'.repeat(64) })
  })

  it('sanitizes JSON params from strings, objects, arrays, and rejects invalid input', () => {
    expect(sanitizeFlowParams('objects.form.create', { fields: null }).params).toEqual({})
    expect(sanitizeFlowParams('objects.form.create', { fields: '' }).params).toEqual({})
    expect(
      sanitizeFlowParams('objects.form.create', { fields: 'not json' }).params,
    ).toEqual({})
    expect(
      sanitizeFlowParams('objects.form.create', {
        fields: '[{"label":"Name","required":true,"count":2,"extra":null}]',
      }).params,
    ).toEqual({
      fields: [{ label: 'Name', required: true, count: 2, extra: null }],
    })
    expect(
      sanitizeFlowParams('objects.form.create', { fields: [1, 'two'] }).params,
    ).toEqual({ fields: [1, 'two'] })
    expect(
      sanitizeFlowParams('objects.form.create', { fields: '"text"' }).params,
    ).toEqual({ fields: 'text' })

    const dangerous = JSON.parse(
      '{"__proto__":1,"constructor":2,"prototype":3,"safe":4}',
    ) as Record<string, unknown>
    const sanitized = sanitizeFlowParams('objects.form.create', {
      fields: dangerous,
    }).params
    expect(sanitized).toEqual({ fields: { safe: 4 } })
    expect(Object.getPrototypeOf(sanitized.fields)).toBeNull()
  })

  it('bounds nested JSON values and drops unsupported entries', () => {
    const deep = sanitizeFlowParams('objects.form.create', {
      fields: { a: { b: { c: { d: { e: 1 }, kept: 2 } } } },
    }).params
    expect(deep).toEqual({ fields: { a: { b: { c: { d: {}, kept: 2 } } } } })

    const values = sanitizeFlowParams('objects.form.create', {
      fields: {
        finite: 1,
        infinite: Infinity,
        nan: NaN,
        text: 'x'.repeat(8001),
        arr: [1, NaN, 'ok', undefined, () => 1, ...Array.from({ length: 60 }, (_, i) => i)],
        fn: () => 1,
        undef: undefined,
        sym: Symbol('x'),
        big: 10n,
        ['k'.repeat(90)]: 'long key',
      },
    }).params
    const result = values.fields as Record<string, unknown>
    expect(result.finite).toBe(1)
    expect(result.infinite).toBeUndefined()
    expect(result.nan).toBeUndefined()
    expect((result.text as string).length).toBe(8000)
    expect(result.arr).toHaveLength(47)
    expect((result.arr as unknown[]).slice(0, 2)).toEqual([1, 'ok'])
    expect(result.fn).toBeUndefined()
    expect(result.undef).toBeUndefined()
    expect(result.sym).toBeUndefined()
    expect(result.big).toBeUndefined()
    expect((result['k'.repeat(80)] as string)).toBe('long key')

    const many: Record<string, number> = {}
    for (let i = 0; i < 60; i += 1) many[`k${i}`] = i
    const bounded = sanitizeFlowParams('objects.form.create', { fields: many }).params
    expect(Object.keys(bounded.fields as Record<string, unknown>)).toHaveLength(50)
  })
})

describe('sanitizeFlowStep and sanitizeFlowTrigger', () => {
  it('rejects invalid step shapes and sanitizes executable steps', () => {
    expect(sanitizeFlowStep(null)).toBeNull()
    expect(sanitizeFlowStep('step')).toBeNull()
    expect(sanitizeFlowStep([])).toBeNull()

    expect(
      sanitizeFlowStep({
        actionId: 'notify.user',
        title: '  Title  ',
        detail: '  Detail  ',
        condition: ' object.status == "done" ',
        continueOnError: true,
        params: { title: ' Hi ', body: '' },
        extra: 'ignored',
      }),
    ).toEqual({
      actionId: 'notify.user',
      params: { title: 'Hi' },
      condition: 'object.status == "done"',
      continueOnError: true,
      title: 'Title',
      detail: 'Detail',
    })

    expect(
      sanitizeFlowStep({
        name: 'Name alias',
        description: 'Description alias',
        actionId: '  notify.user  ',
        condition: 123,
        continueOnError: 'yes',
        params: null,
      }),
    ).toEqual({ actionId: 'notify.user', title: 'Name alias', detail: 'Description alias' })

    expect(
      sanitizeFlowStep({
        flowId: '  flow_1  ',
        condition: 'a > 1',
        continueOnError: true,
        title: 'Run child',
        detail: 'Child detail',
      }),
    ).toEqual({
      flowId: 'flow_1',
      condition: 'a > 1',
      continueOnError: true,
      title: 'Run child',
      detail: 'Child detail',
    })

    expect(sanitizeFlowStep({ actionId: 'notify.user' })).toEqual({
      actionId: 'notify.user',
    })
    expect(sanitizeFlowStep({ flowId: 'flow_2' })).toEqual({ flowId: 'flow_2' })
    expect(
      sanitizeFlowStep({ actionId: 'missing', title: ' Note title', detail: 'Note detail' }),
    ).toEqual({ title: 'Note title', detail: 'Note detail' })
    expect(sanitizeFlowStep({ title: 'Only title' })).toEqual({ title: 'Only title' })
    expect(sanitizeFlowStep({ detail: 'Only detail' })).toEqual({ detail: 'Only detail' })
    expect(sanitizeFlowStep({ flowId: 'bad id', title: 'bad', detail: '' })).toEqual({
      flowId: 'bad id',
      title: 'bad',
    })
    expect(sanitizeFlowStep({})).toBeNull()
    expect(sanitizeFlowStep({ actionId: 3, flowId: 4 })).toBeNull()

    expect(
      sanitizeFlowStep({
        actionId: 'notify.user',
        title: 't'.repeat(150),
        detail: 'd'.repeat(4100),
        condition: 'c'.repeat(250),
      }),
    ).toMatchObject({
      title: 't'.repeat(140),
      detail: 'd'.repeat(4000),
      condition: 'c'.repeat(240),
    })
  })

  it('rejects invalid trigger shapes and sanitizes triggers', () => {
    expect(sanitizeFlowTrigger(null)).toBeNull()
    expect(sanitizeFlowTrigger(1)).toBeNull()
    expect(sanitizeFlowTrigger([])).toBeNull()

    expect(
      sanitizeFlowTrigger({
        type: '  note.created  ',
        entityKinds: [' note ', '', 'goal'],
        tags: 'a, b, ',
        condition: ' object.status == "done" ',
        title: 'Title',
        detail: 'Detail',
      }),
    ).toEqual({
      type: 'note.created',
      entityKinds: ['note', 'goal'],
      tags: ['a', 'b'],
      condition: 'object.status == "done"',
      title: 'Title',
      detail: 'Detail',
    })

    expect(
      sanitizeFlowTrigger({
        name: 'Name alias',
        description: 'Description alias',
        type: 'object.created',
        kinds: 'note,goal',
        tags: [null, ' hello ', 5, ''],
        condition: 12,
      }),
    ).toEqual({
      type: 'object.created',
      entityKinds: ['note', 'goal'],
      tags: ['hello', '5'],
      title: 'Name alias',
      detail: 'Description alias',
    })

    expect(sanitizeFlowTrigger({ type: 'manual' })).toEqual({ type: 'manual' })
    expect(
      sanitizeFlowTrigger({
        type: 'not-a-trigger',
        entityKinds: ['note'],
        tags: ['a'],
        condition: 'x',
        title: 'Prose title',
      }),
    ).toEqual({ title: 'Prose title' })
    expect(sanitizeFlowTrigger({ type: 'not-a-trigger', detail: 'Prose detail' })).toEqual({
      detail: 'Prose detail',
    })
    expect(sanitizeFlowTrigger({ type: 'not-a-trigger' })).toBeNull()
    expect(sanitizeFlowTrigger({ type: 1, title: '  ', detail: '' })).toBeNull()

    const many = sanitizeFlowTrigger({
      type: 'note.created',
      entityKinds: Array.from({ length: 15 }, (_, i) => `k${i}`),
      tags: Array.from({ length: 25 }, (_, i) => `t${i}`),
    })
    expect(many?.entityKinds).toHaveLength(12)
    expect(many?.tags).toHaveLength(20)
  })
})

describe('validateFlowDraft and summaries', () => {
  it('reports missing triggers, steps, required params, and invalid conditions', () => {
    expect(validateFlowDraft({ steps: [], triggers: [] })).toEqual([
      'Add at least one trigger so the flow knows when to run.',
      'Add at least one executable step.',
    ])

    expect(
      validateFlowDraft({
        triggers: [
          { title: 'Missing type' },
          { type: 'manual', condition: 'bad; condition' },
        ],
        steps: [
          { title: 'Just a note' },
          { actionId: 'inbox.send', condition: 'bad; condition' },
          { actionId: 'notify.user', condition: 'object.status == "done"' },
          { flowId: 'child', condition: 'bad; condition' },
        ],
      }),
    ).toEqual([
      'Trigger 1 needs a type.',
      'Trigger 2: Conditions support simple comparisons and && / || only.',
      'Step 1 is a note only. Pick an action so it can run.',
      'Step 2 needs recipient user id.',
      'Step 2 needs message.',
      'Step 2: Conditions support simple comparisons and && / || only.',
      'Step 4: Conditions support simple comparisons and && / || only.',
    ])

    expect(
      validateFlowDraft({
        triggers: [{ type: 'manual' }],
        steps: [{ actionId: 'notify.user' }, { flowId: 'child' }],
      }),
    ).toEqual([])
  })

  it('summarizes steps across action, flow, note, and parameter shapes', () => {
    expect(summarizeFlowStep({ flowId: 'child' })).toBe('Run flow child')
    expect(summarizeFlowStep({ flowId: 'child', actionId: 'notify.user' })).toBe('Notify me')
    expect(summarizeFlowStep({ actionId: 'missing' })).toBe('No action selected')
    expect(summarizeFlowStep({ actionId: 'missing', title: 'Draft' })).toBe(
      'Draft (not runnable yet)',
    )
    expect(summarizeFlowStep({ actionId: 'notify.user' })).toBe('Notify me')
    expect(
      summarizeFlowStep({
        actionId: 'notify.user',
        params: {
          title: '',
          body: null,
          type: 'reminder',
          ctaUrl: '/goals',
        },
      }),
    ).toBe('Notify me: reminder · /goals')
    expect(
      summarizeFlowStep({
        actionId: 'notify.user',
        params: { title: 'Hello', body: 'World', type: 'flow' },
      }),
    ).toBe('Notify me: Hello · World')
    expect(
      summarizeFlowStep({
        actionId: 'objects.idea.create',
        params: {
          title: 'Idea',
          tags: ['a', 'b'],
          category: 'cat',
        },
      }),
    ).toBe('Create an idea: Idea · a, b')
    expect(
      summarizeFlowStep({
        actionId: 'objects.form.create',
        params: { fields: { a: 'x'.repeat(100) } },
      }),
    ).toBe(`Create a form: ${JSON.stringify({ a: 'x'.repeat(100) }).slice(0, 80)}`)
    expect(
      summarizeFlowStep({
        actionId: 'notify.user',
        params: { title: 'z'.repeat(100) },
      }),
    ).toBe(`Notify me: ${'z'.repeat(80)}`)
  })

  it('summarizes triggers with fallbacks and extras', () => {
    expect(summarizeFlowTrigger({})).toBe('No trigger selected')
    expect(summarizeFlowTrigger({ type: 'missing', title: 'Custom' })).toBe('Custom')
    expect(summarizeFlowTrigger({ type: 'manual' })).toBe('Run manually')
    expect(
      summarizeFlowTrigger({
        type: 'note.created',
        entityKinds: ['note'],
        tags: ['follow-up'],
        condition: 'object.status == "done"',
      }),
    ).toBe("An idea is created (only note; tagged follow-up; when object.status == \"done\")")
    expect(summarizeFlowTrigger({ type: 'manual', tags: ['x'] })).toBe(
      'Run manually (tagged x)',
    )
    expect(summarizeFlowTrigger({ type: 'manual', entityKinds: ['note'] })).toBe(
      'Run manually (only note)',
    )
  })
})

describe('templates, cloning, prompt catalog, and rule drafts', () => {
  it('finds templates and returns null for missing ids', () => {
    expect(getFlowTemplate(undefined)).toBeNull()
    expect(getFlowTemplate(null)).toBeNull()
    expect(getFlowTemplate('')).toBeNull()
    expect(getFlowTemplate('missing')).toBeNull()
    expect(getFlowTemplate('daily-focus')).toBe(
      FLOW_TEMPLATES.find((template) => template.id === 'daily-focus'),
    )
  })

  it('deep clones trigger lists, tags, and params', () => {
    const template: FlowTemplate = {
      id: 'custom',
      name: 'Custom',
      description: 'Desc',
      category: 'notify',
      kind: 'agent',
      triggers: [
        { title: 'Plain' },
        {
          type: 'note.created',
          entityKinds: ['note'],
          tags: ['a'],
        },
      ],
      steps: [
        { title: 'Plain step' },
        {
          actionId: 'notify.user',
          params: { title: 'Hello', tags: ['a'] },
        },
      ],
      highlights: ['h'],
    }

    const cloned = cloneTemplate(template)
    expect(cloned).toEqual({
      name: template.name,
      description: template.description,
      kind: template.kind,
      triggers: template.triggers,
      steps: template.steps,
    })
    expect(cloned).not.toBe(template)
    expect(cloned.triggers[0]).not.toBe(template.triggers[0])
    expect(cloned.steps[0]).not.toBe(template.steps[0])
    expect(cloned.triggers[1].entityKinds).not.toBe(template.triggers[1].entityKinds)
    expect(cloned.triggers[1].tags).not.toBe(template.triggers[1].tags)
    expect(cloned.steps[1].params).not.toBe(template.steps[1].params)
  })

  it('builds a prompt catalog with action params and trigger kinds', () => {
    const catalog = catalogForPrompt()
    expect(catalog).toContain('ACTIONS:\n')
    expect(catalog).toContain('- notify.user (Notify me) params { title:text, body:textarea, type:select, ctaUrl:text }')
    expect(catalog).toContain('- data.latest_digest (Get my latest idea + goal) params { none }')
    expect(catalog).toContain('- inbox.send (Send an inbox message) params { recipientId*:text, content*:textarea, channelId:text }')
    expect(catalog).toContain('\n\nTRIGGERS:\n')
    expect(catalog).toContain('- manual (Run manually)\n')
    expect(catalog).toContain('- note.created (An idea is created) kinds=note')
  })

  it('drafts from the best matching template and falls back to a notify flow', () => {
    const daily = draftFlowFromRules('  Daily FOCUS digest please ')
    expect(daily.matchedTemplateId).toBe('daily-focus')
    expect(daily.name).toBe('Daily focus nudge')
    expect(daily.steps).toEqual(
      FLOW_TEMPLATES.find((template) => template.id === 'daily-focus')?.steps,
    )

    const tie = draftFlowFromRules('goal weekly')
    expect(tie.matchedTemplateId).toBe('idea-to-goal')

    const custom = draftFlowFromRules('  Create something custom  ')
    expect(custom).toEqual({
      name: 'Create something custom',
      description: 'Create something custom',
      triggers: [{ type: 'manual' }],
      steps: [
        {
          actionId: 'notify.user',
          params: {
            title: 'Flow update',
            body: 'Create something custom',
          },
        },
      ],
      matchedTemplateId: null,
    })

    const empty = draftFlowFromRules('   ')
    expect(empty.name).toBe('New flow')
    expect(empty.description).toBe('')
    expect(empty.steps[0].params).toEqual({
      title: 'Flow update',
      body: 'This flow ran.',
    })

    const long = draftFlowFromRules(`  ${'a'.repeat(500)}  `)
    expect(long.name).toBe('a'.repeat(60))
    expect(long.description).toBe('a'.repeat(500))
    expect(long.steps[0].params?.body).toBe('a'.repeat(400))
  })
})
