import { useMemo } from 'react'
import { renderMarkdownHtml } from '../../lib/markdown'

export function MarkdownContent({
  content,
  className = '',
}: {
  content: string | null | undefined
  className?: string
}) {
  const html = useMemo(() => renderMarkdownHtml(content), [content])
  if (!html) return null
  return (
    <div
      className={`kylrix-markdown ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
