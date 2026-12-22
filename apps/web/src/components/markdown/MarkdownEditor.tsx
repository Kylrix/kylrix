import { useEffect, useRef } from 'react'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  keymap,
  placeholder as cmPlaceholder,
} from '@codemirror/view'
import type { DecorationSet, ViewUpdate } from '@codemirror/view'
import { Compartment, EditorState } from '@codemirror/state'
import type { Range } from '@codemirror/state'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import {
  HighlightStyle,
  ensureSyntaxTree,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language'
import { tags } from '@lezer/highlight'

const MARKDOWN_MARK_NODES = new Set([
  'HeaderMark',
  'EmphasisMark',
  'StrongMark',
  'CodeMark',
  'LinkMark',
  'StrikethroughMark',
  'QuoteMark',
  'ListMark',
  'URL',
  'LinkTitle',
])

const liveMarkdownHighlight = HighlightStyle.define([
  {
    tag: tags.heading1,
    fontSize: '1.65rem',
    fontWeight: '800',
    fontFamily: 'var(--font-display)',
    color: 'var(--ob-text-strong)',
    lineHeight: '1.3',
  },
  {
    tag: tags.heading2,
    fontSize: '1.35rem',
    fontWeight: '800',
    fontFamily: 'var(--font-display)',
    color: 'var(--ob-text-strong)',
    lineHeight: '1.35',
  },
  {
    tag: tags.heading3,
    fontSize: '1.15rem',
    fontWeight: '700',
    fontFamily: 'var(--font-display)',
    color: 'var(--ob-text-strong)',
    lineHeight: '1.4',
  },
  {
    tag: tags.heading4,
    fontSize: '1.05rem',
    fontWeight: '700',
    fontFamily: 'var(--font-display)',
    color: 'var(--ob-text-strong)',
  },
  {
    tag: tags.heading5,
    fontSize: '1rem',
    fontWeight: '700',
    fontFamily: 'var(--font-display)',
    color: 'var(--ob-text-strong)',
  },
  {
    tag: tags.heading6,
    fontSize: '0.95rem',
    fontWeight: '700',
    fontFamily: 'var(--font-display)',
    color: 'var(--ob-text-strong)',
  },
  { tag: tags.strong, fontWeight: '800', color: 'var(--ob-text-strong)' },
  { tag: tags.emphasis, fontStyle: 'italic', color: 'var(--ob-text)' },
  { tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--ob-text-strong)' },
  {
    tag: tags.link,
    color: 'var(--ob-tone-indigo-soft, var(--ob-primary))',
    textDecoration: 'underline',
    textUnderlineOffset: '3px',
  },
  { tag: tags.url, color: 'var(--ob-tone-indigo-soft, var(--ob-primary))' },
  {
    tag: tags.monospace,
    fontFamily: 'var(--font-mono)',
    fontSize: '0.9em',
    color: 'var(--ob-text-strong)',
    backgroundColor: 'var(--ob-nested-surface, var(--ob-surface))',
    borderRadius: '4px',
  },
  { tag: tags.quote, color: 'var(--ob-text-strong)', fontStyle: 'italic' },
  { tag: tags.list, color: 'var(--ob-text)' },
  { tag: tags.processingInstruction, color: 'var(--ob-text-strong)' },
  { tag: tags.meta, color: 'var(--ob-text-strong)' },
  { tag: tags.contentSeparator, color: 'var(--ob-border)' },
])

const hiddenMarkDeco = Decoration.replace({})

function buildHiddenMarkdownMarks(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = []
  ensureSyntaxTree(view.state, view.viewport.to, 150)

  const selection = view.state.selection.main
  const editable = view.state.facet(EditorView.editable)
  const isFocused = view.hasFocus

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (!MARKDOWN_MARK_NODES.has(node.name)) return
        if (node.to <= node.from) return
        if (node.name === 'URL' && node.node.parent?.name !== 'Link') return

        if (editable && isFocused) {
          const parent = node.node.parent
          const regionFrom = parent ? parent.from : node.from
          const regionTo = parent ? parent.to : node.to
          if (selection.from <= regionTo && selection.to >= regionFrom) return
        }

        ranges.push(hiddenMarkDeco.range(node.from, node.to))
      },
    })
  }

  return Decoration.set(ranges, true)
}

const liveMarkdownMarkHider = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = buildHiddenMarkdownMarks(view)
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildHiddenMarkdownMarks(update.view)
      }
    }
  },
  { decorations: (v) => v.decorations },
)

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'transparent',
    color: 'var(--ob-text-strong)',
    fontFamily: 'var(--font-satoshi)',
    fontSize: '14px',
  },
  '.cm-content': {
    padding: '8px 0',
    lineHeight: '1.75',
    caretColor: 'var(--ob-primary)',
  },
  '.cm-line': {
    padding: '0.15em 0',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-placeholder': {
    color: 'var(--ob-text-strong)',
    fontStyle: 'normal',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--ob-primary) 28%, transparent)',
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'color-mix(in srgb, var(--ob-primary) 34%, transparent)',
  },
})

export function MarkdownEditor({
  value,
  onChange,
  placeholder = 'Write in markdown…',
  readOnly = false,
  minHeight = '180px',
  className = '',
  autoFocus = false,
  onKeyDown,
}: {
  value: string
  onChange: (nextValue: string) => void
  placeholder?: string
  readOnly?: boolean
  minHeight?: string | number
  className?: string
  autoFocus?: boolean
  onKeyDown?: (event: KeyboardEvent) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const lastEmittedValueRef = useRef(value)
  const externalSyncRef = useRef(false)
  const lastEditAtRef = useRef(0)
  const onChangeRef = useRef(onChange)
  const onKeyDownRef = useRef(onKeyDown)
  const editableCompartmentRef = useRef(new Compartment())

  useEffect(() => {
    onChangeRef.current = onChange
    onKeyDownRef.current = onKeyDown
  }, [onChange, onKeyDown])

  useEffect(() => {
    if (!containerRef.current) return
    const state = EditorState.create({
      doc: value,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(liveMarkdownHighlight),
        liveMarkdownMarkHider,
        cmPlaceholder(placeholder),
        editorTheme,
        EditorView.lineWrapping,
        editableCompartmentRef.current.of(EditorView.editable.of(!readOnly)),
        EditorView.updateListener.of((update) => {
          if (externalSyncRef.current) return
          if (!update.docChanged) return
          lastEditAtRef.current = Date.now()
          const isUserChange = update.transactions.some(
            (tr) =>
              tr.isUserEvent('input') ||
              tr.isUserEvent('delete') ||
              tr.isUserEvent('undo') ||
              tr.isUserEvent('redo') ||
              tr.isUserEvent('drop') ||
              tr.isUserEvent('paste'),
          )
          const next = update.state.doc.toString()
          lastEmittedValueRef.current = next
          if (isUserChange) onChangeRef.current(next)
        }),
        EditorView.domEventHandlers({
          keydown: (event) => {
            onKeyDownRef.current?.(event)
            return false
          },
        }),
      ],
    })

    const view = new EditorView({
      state,
      parent: containerRef.current,
    })
    viewRef.current = view
    if (autoFocus) view.focus()

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: editableCompartmentRef.current.reconfigure(EditorView.editable.of(!readOnly)),
    })
  }, [readOnly])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    if (value === lastEmittedValueRef.current) return
    if (view.hasFocus && Date.now() - lastEditAtRef.current < 2500) return
    const currentDoc = view.state.doc.toString()
    if (value === currentDoc) return
    lastEmittedValueRef.current = value
    externalSyncRef.current = true
    try {
      const sel = view.state.selection
      const validSel = sel.main.to <= value.length ? sel : undefined
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
        selection: validSel,
      })
    } finally {
      externalSyncRef.current = false
    }
  }, [value])

  return (
    <div className={`kylrix-wysiwyg-wrapper flex w-full flex-col [font-family:var(--font-satoshi)] ${className}`.trim()}>
      <div
        ref={containerRef}
        style={{ minHeight }}
        className="kylrix-cm-container w-full flex-1 focus:outline-none"
      />
    </div>
  )
}
