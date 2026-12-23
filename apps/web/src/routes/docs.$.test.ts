import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
  redirect: (options: unknown) => ({ __redirect: options }),
}))

import { Route } from './docs.$'

function callBeforeLoad(splat?: string) {
  let caught: unknown
  try {
    ;(Route as any).beforeLoad({ params: { _splat: splat } })
  } catch (error) {
    caught = error
  }
  return caught
}

describe('docs splat route', () => {
  it('lets the bare docs path render the parent page', () => {
    expect(callBeforeLoad()).toBeUndefined()
    expect(callBeforeLoad('')).toBeUndefined()
    expect(callBeforeLoad('///')).toBeUndefined()
  })

  it('redirects known docs to their markdown files', () => {
    const known: Record<string, string> = {
      api: 'https://github.com/Kylrix/kylrix/blob/master/docs/api.md',
      mcp: 'https://github.com/Kylrix/kylrix/blob/master/docs/mcp.md',
      oauth2: 'https://github.com/Kylrix/kylrix/blob/master/docs/oauth2.md',
      agents: 'https://github.com/Kylrix/kylrix/blob/master/docs/agents.md',
      markdown: 'https://github.com/Kylrix/kylrix/blob/master/docs/markdown.md',
    }
    for (const [slug, href] of Object.entries(known)) {
      expect(callBeforeLoad(`${slug}/extra`)).toEqual({ __redirect: { href } })
    }
    expect(callBeforeLoad('unknown/page')).toEqual({
      __redirect: { href: 'https://github.com/Kylrix/kylrix/tree/master/docs' },
    })
  })
})
