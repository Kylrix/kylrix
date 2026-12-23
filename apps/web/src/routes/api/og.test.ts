import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveOgCard: vi.fn(),
  brandCard: vi.fn(() => ({ brand: true })),
  renderOgCard: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../../server/og-data', () => ({
  brandCard: mocks.brandCard,
  resolveOgCard: mocks.resolveOgCard,
}))

vi.mock('../../server/og-render', () => ({
  renderOgCard: mocks.renderOgCard,
}))

import { Route } from './og'

const get = (url: string) =>
  (Route as any).server.handlers.GET({ request: new Request(url) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveOgCard.mockResolvedValue({ card: 'resolved' })
  mocks.renderOgCard.mockResolvedValue(new Response('png', { status: 200 }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('OG image route', () => {
  it('resolves card parameters and renders the card', async () => {
    const response = await get('https://kylrix.tech/api/og?kind=idea&id=i1&slug=hello')
    expect(await response.text()).toBe('png')
    expect(mocks.resolveOgCard).toHaveBeenCalledWith({ kind: 'idea', id: 'i1', slug: 'hello' })
    expect(mocks.renderOgCard).toHaveBeenCalledWith({ card: 'resolved' })

    await get('https://kylrix.tech/api/og')
    expect(mocks.resolveOgCard).toHaveBeenLastCalledWith({ kind: 'brand', id: '', slug: '' })
  })

  it('logs failures and falls back to the brand card', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.resolveOgCard.mockRejectedValueOnce(new Error('lookup failed'))
    let response = await get('https://kylrix.tech/api/og?kind=goal&id=g1')
    expect(response.status).toBe(200)
    expect(mocks.renderOgCard).toHaveBeenLastCalledWith({ brand: true })
    expect(log).toHaveBeenCalledTimes(1)
    const entry = JSON.parse(log.mock.calls[0][0] as string)
    expect(entry.event).toBe('og.render_failed')
    expect(entry.kind).toBe('goal')
    expect(entry.message).toBe('lookup failed')

    mocks.resolveOgCard.mockRejectedValueOnce('string failure')
    response = await get('https://kylrix.tech/api/og')
    expect(response.status).toBe(200)
    const second = JSON.parse(log.mock.calls[1][0] as string)
    expect(second.message).toBe('string failure')
  })

  it('returns a 500 when the fallback card cannot render', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.resolveOgCard.mockRejectedValueOnce(new Error('lookup failed'))
    mocks.renderOgCard.mockRejectedValueOnce(new Error('render failed'))
    const response = await get('https://kylrix.tech/api/og')
    expect(response.status).toBe(500)
    expect(await response.text()).toBe('Unable to render preview image')
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(log).toHaveBeenCalledTimes(1)
  })
})
