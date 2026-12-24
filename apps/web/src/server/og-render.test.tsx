import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const renders = vi.hoisted(() => [] as Array<{ element: any; options: any }>)

vi.mock('workers-og', () => ({
  ImageResponse: class {
    element: any
    options: any
    constructor(element: any, options: any) {
      this.element = element
      this.options = options
      renders.push({ element, options })
    }
  },
}))

vi.mock('./og-fonts', () => ({
  CLASH_DISPLAY_600_B64: 'AAECAw==',
  SATOSHI_500_B64: 'BAUGBw==',
  SATOSHI_700_B64: 'CAkKCw==',
}))

import { renderOgCard } from './og-render'

const baseModel = (overrides: Record<string, any> = {}) => ({
  kind: 'page',
  eyebrow: 'Product update',
  title: 'A clear idea',
  description: 'A short description for the card.',
  chips: ['Local-first', 'Agents', 'Vault'],
  accent: ['#A855F7', '#6366F1'],
  visual: 'idea',
  ...overrides,
})

const renderCard = async (overrides: Record<string, any> = {}) => {
  const model = baseModel(overrides)
  const response = await renderOgCard(model as any)
  const entry = renders.at(-1)!
  const html = renderToStaticMarkup(entry.element)
  return { response, options: entry.options, html, entry }
}

beforeEach(() => {
  renders.length = 0
})

describe('renderOgCard', () => {
  it('renders the card shell, fonts, headers, and caches fonts', async () => {
    const first = await renderCard({ title: 'A clear idea' })
    expect(first.response).toBeInstanceOf(Object)
    expect(first.options).toMatchObject({
      width: 1200,
      height: 630,
      format: 'png',
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      },
    })
    expect(first.options.fonts).toEqual([
      expect.objectContaining({ name: 'Clash Display', weight: 600, style: 'normal' }),
      expect.objectContaining({ name: 'Satoshi', weight: 500, style: 'normal' }),
      expect.objectContaining({ name: 'Satoshi', weight: 700, style: 'normal' }),
    ])
    expect(first.html).toContain('Kylrix')
    expect(first.html).toContain('kylrix.tech')
    expect(first.html).toContain('A clear idea')
    expect(first.html).toContain('Local-first')

    const second = await renderCard({ title: 'Another card' })
    expect(second.options.fonts).toBe(first.options.fonts)
  })

  it('covers title length thresholds and description truncation', async () => {
    const long = await renderCard({
      title: 'T'.repeat(120),
      description: 'D'.repeat(300),
      eyebrow: 'E'.repeat(80),
      chips: ['C'.repeat(60), 'Short'],
    })
    expect(long.html).toContain('…')
    expect(long.options.fonts).toHaveLength(3)

    const mediumLong = await renderCard({ title: 'M'.repeat(60), description: 'short' })
    const medium = await renderCard({ title: 'N'.repeat(45), description: 'short' })
    const short = await renderCard({ title: 'Short', description: 'short' })
    expect(mediumLong.html).toContain('M'.repeat(58))
    expect(medium.html).toContain('N'.repeat(45))
    expect(short.html).toContain('Short')

    // Trimmed leading/trailing whitespace and empty chips still render.
    const trimmed = await renderCard({
      title: '  spaced  ',
      description: '  body  ',
      accent: ['#abc', '#zzz'],
      chips: [],
    })
    expect(trimmed.html).toContain('spaced')
  })

  it('renders idea panel with tags, defaults, and override tags', async () => {
    const noData = await renderCard({ visual: 'idea' })
    expect(noData.html).toContain('#notes')
    expect(noData.html).toContain('#shared')

    const withTags = await renderCard({
      visual: 'idea',
      data: { tags: ['alpha', 'a-very-long-tag-name-that-needs-truncation'] },
    })
    expect(withTags.html).toContain('#alpha')
    expect(withTags.html).toContain('#a-very-long-tag-n…')
  })

  it('renders goal panel for all statuses, priorities, and due dates', async () => {
    const done = await renderCard({
      visual: 'goal',
      title: 'Ship release',
      data: { status: 'done', priority: 'high', dueDate: '2026-12-31T00:00:00.000Z' },
    })
    expect(done.html).toContain('DONE')
    expect(done.html).toContain('Done')
    expect(done.html).toContain('100%')
    expect(done.html).toContain('Priority: high')
    expect(done.html).toContain('Due: 2026-12-31T00:0…')

    const inProgress = await renderCard({ visual: 'goal', data: { status: 'in_progress' } })
    expect(inProgress.html).toContain('IN PROGRESS')
    expect(inProgress.html).toContain('62%')
    expect(inProgress.html).toContain('Priority: medium')
    expect(inProgress.html).toContain('No due date')

    const blocked = await renderCard({ visual: 'goal', data: { status: 'blocked' } })
    expect(blocked.html).toContain('BLOCKED')
    expect(blocked.html).toContain('34%')

    const todo = await renderCard({ visual: 'goal', data: { status: 'todo' } })
    expect(todo.html).toContain('TO DO')
    expect(todo.html).toContain('12%')

    const noData = await renderCard({ visual: 'goal' })
    expect(noData.html).toContain('IN PROGRESS')
    expect(noData.html).toContain('No due date')
  })

  it('renders form panel with default, single, checkbox, and optional fields', async () => {
    const defaults = await renderCard({ visual: 'form' })
    expect(defaults.html).toContain('2 fields')
    expect(defaults.html).toContain('REQUIRED')

    const custom = await renderCard({
      visual: 'form',
      data: {
        fields: [
          { label: 'Subscribe', type: 'checkbox', required: false },
          { label: 'Name', type: 'text', required: true },
        ],
      },
    })
    expect(custom.html).toContain('2 fields')
    expect(custom.html).toContain('Subscribe')
    expect(custom.html).toContain('REQUIRED')

    const single = await renderCard({
      visual: 'form',
      data: { fields: [{ label: 'Email', type: 'text', required: true }] },
    })
    expect(single.html).toContain('1 field')
  })

  it('renders flow panel with default and custom steps and installs', async () => {
    const defaults = await renderCard({ visual: 'flow' })
    expect(defaults.html).toContain('3 STEPS')
    expect(defaults.html).toContain('0 installs')

    const custom = await renderCard({
      visual: 'flow',
      data: { steps: ['First', 'Second'], installs: 12 },
    })
    expect(custom.html).toContain('2 STEPS')
    expect(custom.html).toContain('12 installs')
    expect(custom.html).toContain('First')
  })

  it('renders event panel with defaults, provided details, and fallbacks', async () => {
    const defaults = await renderCard({ visual: 'event' })
    expect(defaults.html).toContain('EVENT')
    expect(defaults.html).toContain('--')
    expect(defaults.html).toContain('Save the date')
    expect(defaults.html).toContain('Event details on Kylrix')

    const details = await renderCard({
      visual: 'event',
      data: { dateMonth: 'DEC', dateDay: '24', dateTime: '10:00 UTC', location: 'Lagos, Nigeria' },
    })
    expect(details.html).toContain('DEC')
    expect(details.html).toContain('24')
    expect(details.html).toContain('10:00 UTC')
    expect(details.html).toContain('Lagos, Nigeria')

    const emptyDetails = await renderCard({
      visual: 'event',
      data: { dateMonth: '', dateDay: '', dateTime: '', location: '' },
    })
    expect(emptyDetails.html).toContain('Save the date')
    expect(emptyDetails.html).toContain('Event details on Kylrix')
  })

  it('renders auth code panel with digit and period bounds', async () => {
    const defaults = await renderCard({ visual: 'code' })
    expect(defaults.html).toContain('30s')
    expect(defaults.html).toContain('every 30 seconds')

    const small = await renderCard({
      visual: 'code',
      data: { codeDigits: 4, codePeriod: 5 },
    })
    expect(small.html).toContain('10s')
    expect(small.html).toContain('every 10 seconds')

    const large = await renderCard({
      visual: 'code',
      data: { codeDigits: 12, codePeriod: 60 },
    })
    expect(large.html).toContain('60s')
  })

  it('renders vault panel for default, custom, and fallback visual kinds', async () => {
    const defaults = await renderCard({ visual: 'vault' })
    expect(defaults.html).toContain('CREDENTIAL')

    const custom = await renderCard({
      visual: 'vault',
      data: { itemType: 'a-very-long-item-type-value' },
    })
    expect(custom.html).toContain('A-VERY-LONG-ITEM-TY…')

    const fallback = await renderCard({ visual: 'unknown-visual' })
    expect(fallback.html).toContain('VAULT · ENCRYPTED')
  })

  it('renders profile panels with data, model fallbacks, and empty fallback', async () => {
    const withData = await renderCard({
      visual: 'profile',
      title: 'unused title',
      description: 'desc',
      data: { displayName: 'Ada Lovelace', username: 'ada', bio: 'First programmer' },
    })
    expect(withData.html).toContain('A')
    expect(withData.html).toContain('Ada Lovelace')
    expect(withData.html).toContain('@ada')
    expect(withData.html).toContain('First programmer')

    const titleFallback = await renderCard({
      visual: 'profile',
      title: 'Grace',
      description: 'model desc',
      chips: [],
    })
    expect(titleFallback.html).toContain('G')
    expect(titleFallback.html).toContain('Grace')
    expect(titleFallback.html).toContain('@kylrix')
    expect(titleFallback.html).toContain('model desc')

    const empty = await renderCard({
      visual: 'profile',
      title: '',
      description: 'fallback bio',
      data: { displayName: '', username: '', bio: '' },
    })
    expect(empty.html).toContain('>K<')
    expect(empty.html).toContain('fallback bio')
  })

  it('renders workspace panel with default and custom counts and descriptions', async () => {
    const defaults = await renderCard({
      visual: 'workspace',
      title: 'Engineering',
      description: 'model description',
    })
    expect(defaults.html).toContain('E')
    expect(defaults.html).toContain('model description')
    expect(defaults.html).toContain('Ideas')
    expect(defaults.html).toContain('Goals')
    expect(defaults.html).toContain('Flows')

    const custom = await renderCard({
      visual: 'workspace',
      title: '',
      description: 'model description',
      data: { description: 'custom desc', counts: ['Notes', 'Tasks'] },
    })
    expect(custom.html).toContain('W')
    expect(custom.html).toContain('custom desc')
    expect(custom.html).toContain('Notes')
    expect(custom.html).toContain('Tasks')
  })

  it('renders agent panel with defaults and provided conversation data', async () => {
    const defaults = await renderCard({
      visual: 'agent',
      description: 'assistant fallback',
    })
    expect(defaults.html).toContain('Share this session from Kylrix.')
    expect(defaults.html).toContain('assistant fallback')
    expect(defaults.html).toContain('0 messages')

    const custom = await renderCard({
      visual: 'agent',
      description: 'ignored',
      data: { chatUser: 'Hello', chatAssistant: 'Hi there', messageCount: 5 },
    })
    expect(custom.html).toContain('Hello')
    expect(custom.html).toContain('Hi there')
    expect(custom.html).toContain('5 messages')
  })

  it('renders settings, tags, search, trash, and sponsor panels with default and custom data', async () => {
    const settingsDefault = await renderCard({ visual: 'settings' })
    expect(settingsDefault.html).toContain('Profile')
    expect(settingsDefault.html).toContain('Billing')

    const settingsCustom = await renderCard({ visual: 'settings', data: { counts: ['Only'] } })
    expect(settingsCustom.html).toContain('Only')

    const tagsDefault = await renderCard({ visual: 'tags' })
    expect(tagsDefault.html).toContain('#product')
    expect(tagsDefault.html).toContain('#docs')

    const tagsCustom = await renderCard({ visual: 'tags', data: { tags: ['one', 'two', 'three', 'four'] } })
    expect(tagsCustom.html).toContain('#one')
    expect(tagsCustom.html).toContain('#two')

    const searchDefault = await renderCard({ visual: 'search' })
    expect(searchDefault.html).toContain('Events')

    const searchCustom = await renderCard({ visual: 'search', data: { counts: ['Found'] } })
    expect(searchCustom.html).toContain('Found')

    const trashDefault = await renderCard({ visual: 'trash' })
    expect(trashDefault.html).toContain('Recoverable')

    const trashCustom = await renderCard({ visual: 'trash', data: { counts: ['Deleted item'] } })
    expect(trashCustom.html).toContain('Deleted item')

    const sponsorDefault = await renderCard({ visual: 'sponsor' })
    expect(sponsorDefault.html).toContain('Supporter')
    expect(sponsorDefault.html).toContain('Patron')
    expect(sponsorDefault.html).toContain('Maintainer')

    const sponsorCustom = await renderCard({ visual: 'sponsor', data: { counts: ['Backer', 'Patron'] } })
    expect(sponsorCustom.html).toContain('Backer')
  })

  it('renders plan, docs, legal, and auth panels', async () => {
    const plan = await renderCard({ visual: 'plan' })
    expect(plan.html).toContain('$12')
    expect(plan.html).toContain('$60')

    const docs = await renderCard({ visual: 'docs', chips: ['API', 'MCP'] })
    expect(docs.html).toContain('kylrix.tech/mcp')

    const legal = await renderCard({ visual: 'legal', title: 'Privacy policy' })
    expect(legal.html).toContain('Privacy policy')

    const auth = await renderCard({ visual: 'auth' })
    expect(auth.html).toContain('Continue with passkey')
  })

  it('renders unavailable private-link state before visual selection', async () => {
    const result = await renderCard({
      visual: 'idea',
      data: { unavailable: true },
    })
    expect(result.html).toContain('Private or unavailable')
    expect(result.html).toContain('NO ACCESS')
  })
})
