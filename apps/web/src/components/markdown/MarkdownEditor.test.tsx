// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const range = vi.fn((from: number, to: number) => ({ from, to }))
  const decorationReplace = vi.fn(() => ({ range }))
  return {
    views: [] as any[],
    states: [] as any[],
    viewsCtor: vi.fn(),
    stateCreate: vi.fn(),
    updateListener: null as null | ((update: any) => void),
    domHandlers: null as null | Record<string, (event: unknown) => boolean>,
    pluginClass: null as null | (new (view: any) => any),
    pluginSpec: null as null | { decorations: (plugin: any) => unknown },
    dispatchHook: null as null | ((spec: any, view: any) => void),
    editableOf: vi.fn((value: boolean) => ({ editable: value })),
    ensureSyntaxTree: vi.fn(),
    syntaxTree: vi.fn(),
    range,
    decorationReplace,
    decorationSet: vi.fn((ranges: unknown[], sort: boolean) => ({ ranges, sort })),
    cmPlaceholder: vi.fn((text: string) => ({ placeholder: text })),
    history: vi.fn(() => ({ history: true })),
    keymapOf: vi.fn((bindings: unknown) => ({ keymap: bindings })),
    markdown: vi.fn((config: unknown) => ({ markdown: config })),
    syntaxHighlighting: vi.fn((style: unknown) => ({ syntaxHighlighting: style })),
    highlightDefine: vi.fn((style: unknown) => ({ highlight: style })),
  }
})

vi.mock('@codemirror/state', () => {
  class Compartment {
    of(extension: unknown) {
      return { type: 'compartmentOf', extension }
    }
    reconfigure(extension: unknown) {
      return { type: 'reconfigure', extension }
    }
  }
  const EditorState = {
    create: (config: any) => {
      mocks.stateCreate(config)
      const state: any = {
        doc: { toString: () => config.doc },
        selection: { main: { from: 0, to: 0 } },
        config,
        nodes: [],
        editableValue: true,
      }
      state.tree = {
        iterate: ({ enter }: { enter: (node: any) => void }) => {
          for (const node of state.nodes) enter(node)
        },
      }
      state.facet = () => state.editableValue
      mocks.states.push(state)
      return state
    },
  }
  return { Compartment, EditorState }
})

vi.mock('@codemirror/view', () => {
  const editable = Object.assign(() => undefined, { of: mocks.editableOf })
  const updateListener = {
    of: vi.fn((fn: (update: any) => void) => {
      mocks.updateListener = fn
      return { updateListener: fn }
    }),
  }
  const domEventHandlers = vi.fn((handlers: Record<string, (event: unknown) => boolean>) => {
    mocks.domHandlers = handlers
    return { domEventHandlers: handlers }
  })
  class EditorView {
    static theme = vi.fn((spec: unknown) => ({ theme: spec }))
    static lineWrapping = { lineWrapping: true }
    static editable = editable
    static updateListener = updateListener
    static domEventHandlers = domEventHandlers
    state: any
    parent: unknown
    hasFocus = true
    visibleRanges = [{ from: 0, to: 100 }]
    viewport = { to: 100 }
    focus = vi.fn()
    destroy = vi.fn()
    dispatch = vi.fn((spec: any) => {
      if (spec?.changes) {
        this.state.doc = { toString: () => spec.changes.insert }
      }
      mocks.dispatchHook?.(spec, this)
    })
    constructor(config: any) {
      this.state = config.state
      this.parent = config.parent
      mocks.viewsCtor(config)
      mocks.views.push(this)
    }
  }
  return {
    Decoration: {
      replace: mocks.decorationReplace,
      set: mocks.decorationSet,
    },
    EditorView,
    ViewPlugin: {
      fromClass: vi.fn((cls: any, spec: any) => {
        mocks.pluginClass = cls
        mocks.pluginSpec = spec
        return { cls, spec }
      }),
    },
    keymap: { of: mocks.keymapOf },
    placeholder: mocks.cmPlaceholder,
  }
})

vi.mock('@codemirror/commands', () => ({
  defaultKeymap: ['defaultKeymap'],
  history: mocks.history,
  historyKeymap: ['historyKeymap'],
}))

vi.mock('@codemirror/lang-markdown', () => ({
  markdown: mocks.markdown,
  markdownLanguage: { name: 'markdown' },
}))

vi.mock('@codemirror/language', () => ({
  HighlightStyle: { define: mocks.highlightDefine },
  ensureSyntaxTree: mocks.ensureSyntaxTree,
  syntaxHighlighting: mocks.syntaxHighlighting,
  syntaxTree: mocks.syntaxTree,
}))

import { MarkdownEditor } from './MarkdownEditor'

const doc = (text: string) => ({ toString: () => text, length: text.length })

const markNode = (
  name: string,
  from: number,
  to: number,
  parent: { name: string; from: number; to: number } | null = null,
) => ({
  name,
  from,
  to,
  node: { parent },
})

const makePluginView = ({
  nodes,
  editable = true,
  focused = true,
  selection = { from: 0, to: 0 },
  visibleRanges = [{ from: 0, to: 100 }],
}: {
  nodes: ReturnType<typeof markNode>[]
  editable?: boolean
  focused?: boolean
  selection?: { from: number; to: number }
  visibleRanges?: Array<{ from: number; to: number }>
}) => {
  const state: any = {
    nodes,
    editableValue: editable,
    selection: { main: selection },
  }
  state.tree = {
    iterate: ({ enter }: { enter: (node: any) => void }) => {
      for (const node of state.nodes) enter(node)
    },
  }
  state.facet = () => state.editableValue
  return {
    state,
    viewport: { to: 100 },
    visibleRanges,
    hasFocus: focused,
  }
}

const changesDispatches = (view: any) =>
  view.dispatch.mock.calls.filter((call: any[]) => Boolean(call[0]?.changes))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
  mocks.views = []
  mocks.states = []
  mocks.updateListener = null
  mocks.domHandlers = null
  mocks.dispatchHook = null
  mocks.ensureSyntaxTree.mockReset()
  mocks.syntaxTree.mockReset()
  mocks.syntaxTree.mockImplementation((state: any) => state.tree)
  mocks.decorationSet.mockClear()
  mocks.range.mockClear()
  mocks.editableOf.mockClear()
  mocks.cmPlaceholder.mockClear()
  mocks.history.mockClear()
  mocks.keymapOf.mockClear()
  mocks.markdown.mockClear()
  mocks.syntaxHighlighting.mockClear()
  mocks.highlightDefine.mockClear()
  mocks.viewsCtor.mockClear()
  mocks.stateCreate.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('MarkdownEditor', () => {
  it('builds hidden markdown decorations across node, selection, and readonly cases', () => {
    const nodes = [
      markNode('Paragraph', 0, 1),
      markNode('HeaderMark', 2, 2),
      markNode('URL', 3, 5, { name: 'Paragraph', from: 0, to: 10 }),
      markNode('URL', 3, 5, null),
      markNode('HeaderMark', 6, 8, { name: 'Heading', from: 20, to: 30 }),
      markNode('EmphasisMark', 11, 12, null),
      markNode('StrongMark', 5, 6, { name: 'Strong', from: 0, to: 8 }),
      markNode('URL', 4, 5, { name: 'Link', from: 0, to: 8 }),
      markNode('CodeMark', 10, 11, { name: 'InlineCode', from: 10, to: 15 }),
    ]
    const editableFocused = makePluginView({
      nodes,
      selection: { from: 10, to: 10 },
    })
    const Plugin = mocks.pluginClass!
    const plugin = new Plugin(editableFocused)
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledWith(editableFocused.state, 100, 150)
    const firstSet = mocks.decorationSet.mock.calls.at(-1)!
    expect(firstSet[1]).toBe(true)
    expect(firstSet[0].map((entry: any) => [entry.from, entry.to])).toEqual([
      [6, 8],
      [11, 12],
      [5, 6],
      [4, 5],
    ])
    expect(mocks.pluginSpec!.decorations(plugin)).toBe(plugin.decorations)

    const editableUnfocused = makePluginView({
      nodes: [markNode('HeaderMark', 1, 2, null)],
      focused: false,
    })
    new Plugin(editableUnfocused)
    expect(mocks.decorationSet.mock.calls.at(-1)![0]).toHaveLength(1)

    const readonly = makePluginView({
      nodes: [markNode('HeaderMark', 1, 2, null)],
      editable: false,
    })
    new Plugin(readonly)
    expect(mocks.decorationSet.mock.calls.at(-1)![0]).toHaveLength(1)
  })

  it('rebuilds decorations only for relevant view updates', () => {
    const view = makePluginView({ nodes: [markNode('HeaderMark', 1, 2, null)] })
    const Plugin = mocks.pluginClass!
    const plugin = new Plugin(view)
    mocks.ensureSyntaxTree.mockClear()
    const otherTree = { iterate: vi.fn() }
    const baseUpdate = (overrides: Record<string, unknown> = {}) => ({
      view,
      docChanged: false,
      selectionSet: false,
      viewportChanged: false,
      focusChanged: false,
      startState: view.state,
      state: view.state,
      ...overrides,
    })

    plugin.update(baseUpdate({ docChanged: true }))
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledTimes(1)
    plugin.update(baseUpdate({ selectionSet: true }))
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledTimes(2)
    plugin.update(baseUpdate({ viewportChanged: true }))
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledTimes(3)
    plugin.update(baseUpdate({ focusChanged: true }))
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledTimes(4)
    plugin.update(baseUpdate({ startState: { tree: otherTree } }))
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledTimes(5)
    plugin.update(baseUpdate())
    expect(mocks.ensureSyntaxTree).toHaveBeenCalledTimes(5)
    expect(mocks.pluginSpec!.decorations(plugin)).toBe(plugin.decorations)
  })

  it('creates the editor, emits user changes, handles keys, and destroys on unmount', () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor value="hello" onChange={onChange} />)

    expect(view.container.firstChild).toHaveClass('kylrix-wysiwyg-wrapper')
    expect(mocks.cmPlaceholder).toHaveBeenCalledWith('Write in markdown…')
    expect(mocks.editableOf).toHaveBeenCalledWith(true)
    expect(mocks.stateCreate).toHaveBeenCalledTimes(1)
    expect(mocks.stateCreate.mock.calls[0]![0].doc).toBe('hello')
    expect(mocks.history).toHaveBeenCalledTimes(1)
    expect(mocks.keymapOf).toHaveBeenCalledTimes(1)
    expect(mocks.markdown).toHaveBeenCalledWith({ base: { name: 'markdown' } })
    expect(mocks.syntaxHighlighting).toHaveBeenCalledTimes(1)
    expect(mocks.viewsCtor).toHaveBeenCalledTimes(1)
    expect(mocks.views).toHaveLength(1)
    const editorView = mocks.views[0]
    expect(editorView.focus).not.toHaveBeenCalled()
    expect(editorView.dispatch).toHaveBeenCalledWith({
      effects: {
        type: 'reconfigure',
        extension: { editable: true },
      },
    })

    const listener = mocks.updateListener!
    expect(listener({ docChanged: false })).toBeUndefined()
    expect(onChange).not.toHaveBeenCalled()

    listener({
      docChanged: true,
      transactions: [{ isUserEvent: () => false }],
      state: { doc: { toString: () => 'non-user' } },
    })
    expect(onChange).not.toHaveBeenCalled()

    for (const eventName of ['input', 'delete', 'undo', 'redo', 'drop', 'paste']) {
      listener({
        docChanged: true,
        transactions: [{ isUserEvent: (name: string) => name === eventName }],
        state: { doc: { toString: () => `typed-${eventName}` } },
      })
    }
    expect(onChange.mock.calls.map((call) => call[0])).toEqual([
      'typed-input',
      'typed-delete',
      'typed-undo',
      'typed-redo',
      'typed-drop',
      'typed-paste',
    ])

    const keydown = mocks.domHandlers!.keydown
    expect(keydown({ key: 'a' })).toBe(false)

    view.unmount()
    expect(editorView.destroy).toHaveBeenCalledTimes(1)
  })

  it('applies custom props, autofocus, read-only reconfiguration, and keydown handlers', () => {
    const onChange = vi.fn()
    const onKeyDown = vi.fn()
    const view = render(
      <MarkdownEditor
        value="first"
        onChange={onChange}
        placeholder="Type here"
        readOnly
        minHeight="240px"
        className="extra"
        autoFocus
        onKeyDown={onKeyDown}
      />,
    )
    expect(mocks.cmPlaceholder).toHaveBeenCalledWith('Type here')
    expect(mocks.editableOf).toHaveBeenCalledWith(false)
    const editorView = mocks.views[0]
    expect(editorView.focus).toHaveBeenCalledTimes(1)
    expect(view.container.firstChild).toHaveClass('extra')
    expect(view.container.querySelector('.kylrix-cm-container')).toHaveStyle({
      minHeight: '240px',
    })
    expect(editorView.dispatch).toHaveBeenLastCalledWith({
      effects: {
        type: 'reconfigure',
        extension: { editable: false },
      },
    })

    const event = { key: 'Enter' }
    expect(mocks.domHandlers!.keydown(event)).toBe(false)
    expect(onKeyDown).toHaveBeenCalledWith(event)

    const nextOnChange = vi.fn()
    view.rerender(
      <MarkdownEditor
        value="first"
        onChange={nextOnChange}
        placeholder="Type here"
        readOnly={false}
        minHeight="240px"
        className="extra"
        autoFocus
        onKeyDown={onKeyDown}
      />,
    )
    expect(editorView.dispatch).toHaveBeenLastCalledWith({
      effects: {
        type: 'reconfigure',
        extension: { editable: true },
      },
    })
    act(() => {
      mocks.updateListener!({
        docChanged: true,
        transactions: [{ isUserEvent: (name: string) => name === 'input' }],
        state: { doc: { toString: () => 'updated' } },
      })
    })
    expect(nextOnChange).toHaveBeenCalledWith('updated')
    expect(onChange).not.toHaveBeenCalled()
    view.unmount()
    expect(editorView.destroy).toHaveBeenCalledTimes(1)
  })

  it('synchronizes external values while respecting focus, edits, selection, and sync guards', () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor value="initial" onChange={onChange} />)
    const editorView = mocks.views[0]
    expect(changesDispatches(editorView)).toHaveLength(0)

    editorView.hasFocus = false
    editorView.state.doc = doc('same')
    view.rerender(<MarkdownEditor value="same" onChange={onChange} />)
    expect(changesDispatches(editorView)).toHaveLength(0)

    editorView.state.selection = { main: { from: 1, to: 3 } }
    view.rerender(<MarkdownEditor value="next-value" onChange={onChange} />)
    expect(changesDispatches(editorView)).toHaveLength(1)
    expect(changesDispatches(editorView)[0][0]).toEqual({
      changes: { from: 0, to: 4, insert: 'next-value' },
      selection: { main: { from: 1, to: 3 } },
    })

    editorView.hasFocus = true
    editorView.state.doc = doc('initial-typed')
    act(() => {
      mocks.updateListener!({
        docChanged: true,
        transactions: [{ isUserEvent: (name: string) => name === 'input' }],
        state: { doc: { toString: () => 'initial-typed' } },
      })
    })
    expect(onChange).toHaveBeenLastCalledWith('initial-typed')

    view.rerender(<MarkdownEditor value="external" onChange={onChange} />)
    expect(changesDispatches(editorView)).toHaveLength(1)

    vi.advanceTimersByTime(2500)
    editorView.state.doc = doc('initial-typed')
    editorView.state.selection = { main: { from: 0, to: 50 } }
    let listenerInvoked = false
    const callsBefore = onChange.mock.calls.length
    mocks.dispatchHook = (spec) => {
      if (spec?.changes) {
        listenerInvoked = true
        mocks.updateListener!({
          docChanged: true,
          transactions: [{ isUserEvent: (name: string) => name === 'input' }],
          state: { doc: { toString: () => 'ext' } },
        })
      }
    }
    view.rerender(<MarkdownEditor value="ext" onChange={onChange} />)
    expect(listenerInvoked).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(callsBefore)
    expect(changesDispatches(editorView)).toHaveLength(2)
    expect(changesDispatches(editorView)[1][0]).toEqual({
      changes: { from: 0, to: 13, insert: 'ext' },
      selection: undefined,
    })
    expect(editorView.destroy).not.toHaveBeenCalled()
    view.unmount()
    expect(editorView.destroy).toHaveBeenCalledTimes(1)
  })
})
