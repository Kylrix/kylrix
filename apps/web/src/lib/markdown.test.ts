import { describe, expect, it } from 'vitest'
import { renderMarkdownHtml } from './markdown'

describe('renderMarkdownHtml', () => {
  it('returns empty string for empty input and normalizes CRLF', () => {
    expect(renderMarkdownHtml(null)).toBe('')
    expect(renderMarkdownHtml(undefined)).toBe('')
    expect(renderMarkdownHtml('')).toBe('')
    expect(renderMarkdownHtml('a\r\nb')).toBe('<p>a<br>b</p>\n')
  })

  it('escapes raw HTML', () => {
    const html = renderMarkdownHtml('<script>alert("x")</script>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('renders safe external links with noopener and title', () => {
    const html = renderMarkdownHtml('[site](https://example.com "Title")')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('title="Title"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('renders non-http links without target and strips unsafe schemes', () => {
    const mail = renderMarkdownHtml('[mail](mailto:hi@example.com)')
    expect(mail).toContain('href="mailto:hi@example.com"')
    expect(mail).not.toContain('target="_blank"')
    const tel = renderMarkdownHtml('[call](tel:+15551234)')
    expect(tel).toContain('href="tel:+15551234"')
    const voice = renderMarkdownHtml('[voice](voice:+15551234)')
    expect(voice).toContain('href="voice:+15551234"')
    const js = renderMarkdownHtml('[bad](javascript:alert(1))')
    expect(js).not.toContain('javascript:')
    expect(js).toContain('bad')
    const relative = renderMarkdownHtml('[rel](/docs)')
    expect(relative).toContain('href="/docs"')
    const empty = renderMarkdownHtml('[](   )')
    expect(empty).not.toContain('<a ')
    const control = renderMarkdownHtml('[ctrl](java\tscript:alert(1))')
    expect(control).not.toContain('<a ')
    const literal = renderMarkdownHtml('[str](str:foo)')
    expect(literal).not.toContain('<a ')
  })

  it('sanitizes images and allows safe data images', () => {
    const ok = renderMarkdownHtml('![alt](https://example.com/a.png "pic")')
    expect(ok).toContain('src="https://example.com/a.png"')
    expect(ok).toContain('alt="alt"')
    expect(ok).toContain('title="pic"')
    expect(ok).toContain('loading="lazy"')
    const data = renderMarkdownHtml('![alt](data:image/png;base64,AAAA)')
    expect(data).toContain('src="data:image/png;base64,AAAA"')
    const badData = renderMarkdownHtml('![alt](data:text/html;base64,AAAA)')
    expect(badData).not.toContain('<img')
    expect(badData).toContain('alt')
    const bad = renderMarkdownHtml('![evil](javascript:alert(1))')
    expect(bad).not.toContain('<img')
    const noAlt = renderMarkdownHtml('![](javascript:x)')
    expect(noAlt).toBe('<p></p>\n')
    const emptyAlt = renderMarkdownHtml('![](data:image/png;base64,AAAA)')
    expect(emptyAlt).toContain('src="data:image/png;base64,AAAA"')
    expect(emptyAlt).toContain('alt=""')
  })

  it('renders autolinks and inline formatting', () => {
    const html = renderMarkdownHtml('**bold** and <https://example.com>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
  })
})
