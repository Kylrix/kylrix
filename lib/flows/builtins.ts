import type { DiscoverFlow } from '@/lib/flows/types';
import { KYLRIX_PUBLISHER } from '@/lib/flows/types';
import { getPublicProductName } from '@/lib/config/product-client';

const BRAND = getPublicProductName();
import type { FlowManifest } from '@/lib/flows/manifest';

function manifest(base: Omit<FlowManifest, 'manifestVersion'>): FlowManifest {
  return { manifestVersion: 1, ...base };
}

const step = (actionId: string, extra: Record<string, unknown> = {}) => ({
  actionId,
  timestamp: '',
  importance: 'high' as const,
  ...extra,
});

/** System flows shipped with Kylrix — always discoverable. */
export const BUILTIN_FLOWS: DiscoverFlow[] = [
  {
    id: 'kylrix-sidekick',
    name: 'Sidekick',
    description:
      'Per-object companion — one agentic session per note/idea/goal with summary, one-liners, and mind-map. Chat persists for months.',
    niche: 'workspace',
    steps: [
      step('ui.open_sidekick'),
      step('tool.sidekick.summarize'),
      step('tool.agentic.chat'),
      step('tool.object.map.render'),
      step('tool.sidekick.persist'),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    preInstalled: true,
    manifest: manifest({
      kind: 'ui',
      surfaces: ['web'],
      triggers: [{ type: 'manual' }],
      steps: [step('ui.open_sidekick')],
      ui: [
        {
          slot: 'object-toolbar',
          type: 'button',
          preset: 'sidekick.open',
          label: 'Ask Sidekick',
          icon: 'sparkles',
          actionId: 'ui.open_sidekick',
          order: 10,
        },
        {
          slot: 'note-card',
          type: 'button',
          preset: 'sidekick.open',
          label: 'Sidekick',
          icon: 'sparkles',
          order: 30,
        },
      ],
      capabilities: ['ui.open_sidekick'],
    }),
  },
  {
    id: 'kylrix-custom-agent',
    name: 'Custom Agent',
    description:
      `Every agent is its prompt. View and inspect the exact system prompts powering ${BRAND} — Sidekick, agentic, vault and flow templates. Read-only, pre-installed.`,
    niche: 'workspace',
    steps: [
      step('tool.prompt.view'),
      step('tool.prompt.inspect'),
      step('tool.system.prompt.read'),
      step('tool.prompt.template.view'),
      step('tool.agent.prompt.render'),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-01-02T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    preInstalled: true,
    manifest: manifest({
      kind: 'agent',
      surfaces: ['web'],
      triggers: [{ type: 'manual' }],
      steps: [step('ui.notify')],
      ui: [
        {
          slot: 'agent-header',
          type: 'button',
          preset: 'agent.prompts',
          label: 'Prompts',
          icon: 'code',
          order: 20,
        },
      ],
      capabilities: ['tool.prompt.view'],
    }),
  },
  {
    id: 'kylrix-math-mode',
    name: 'Math Mode',
    description:
      'Write math, solve equations, and plot charts right in your ideas. Install this flow to turn it on. Web only — never runs over MCP or the API.',
    niche: 'workspace',
    steps: [
      step('markdown.transform'),
      step('markdown.math.render'),
      step('math.solve'),
      step('markdown.chart.render'),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-08-02T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'ui',
      // UI primitive: explicitly blocked from mcp/api.
      surfaces: ['web'],
      triggers: [{ type: 'manual' }],
      steps: [step('markdown.transform')],
      ui: [
        {
          slot: 'object-toolbar',
          type: 'mode',
          preset: 'markdown.math',
          label: 'Math Mode',
          icon: 'sigma',
          order: 60,
        },
      ],
      capabilities: ['markdown.transform'],
    }),
  },
  {
    id: 'kylrix-edit-notifier',
    name: 'Edit Notifier',
    description:
      'Drop a teammate user ID in the config and they get an inbox message the moment one of your ideas or goals changes. Inbox only — no email or Telegram spam.',
    niche: 'workspace',
    steps: [step('inbox.send', { params: { recipientId: '{{config.recipientId}}', content: '{{actor.name}} edited “{{object.title}}”' } })],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-11-20T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [
        { type: 'note.updated' },
        { type: 'goal.updated' },
        { type: 'form.updated' },
      ],
      steps: [
        step('inbox.send', {
          params: {
            recipientId: '{{config.recipientId}}',
            content: '{{actor.name}} edited “{{object.title}}”',
            type: 'flow',
          },
          condition: 'config.recipientId',
        }),
      ],
      config: {
        recipientId: { type: 'string', label: 'Collaborator user ID', default: '' },
      },
      capabilities: ['inbox.send'],
    }),
  },
  {
    id: 'kylrix-goal-from-note',
    name: 'Goal From Idea',
    description:
      'Tag an idea with “goal” and it spins up a matching goal automatically. A tiny flow you can chain into bigger ones.',
    niche: 'workspace',
    steps: [
      step('objects.goal.create', {
        params: { title: '{{object.title}}', description: '{{object.content}}', niche: 'general' },
      }),
      step('ui.toast', { params: { message: 'Goal created from idea' } }),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-11-21T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [{ type: 'note.created', tags: ['goal'] }],
      steps: [
        step('objects.goal.create', {
          params: { title: '{{object.title}}', description: '{{object.content}}', niche: 'general' },
        }),
        step('ui.toast', { params: { message: 'Goal created from idea' }, continueOnError: true }),
      ],
      capabilities: ['objects.goal.create', 'ui.toast'],
    }),
  },
  {
    id: 'kylrix-quick-capture',
    name: 'Quick Capture',
    description:
      'Puts a capture button in the topbar and sidebar so you can drop an idea from anywhere without losing your place.',
    niche: 'workspace',
    steps: [step('ui.notify', { params: { message: 'Quick capture opened' } })],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-11-22T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'ui',
      surfaces: ['web'],
      triggers: [{ type: 'manual' }],
      steps: [step('ui.notify', { params: { message: 'Quick capture opened' } })],
      ui: [
        {
          slot: 'topbar',
          type: 'widget',
          preset: 'capture.quick',
          label: 'Capture',
          icon: 'plus',
          order: 100,
        },
        {
          slot: 'sidebar',
          type: 'button',
          preset: 'capture.quick',
          label: 'Quick Capture',
          icon: 'plus',
          order: 120,
        },
      ],
      capabilities: ['objects.idea.create', 'ui.notify'],
    }),
  },
  {
    id: 'kylrix-sidebar-pins',
    name: 'Sidebar Pins',
    description:
      'Adds a compact pinned-items rail entry to the sidebar so your starred objects are always one click away.',
    niche: 'workspace',
    steps: [step('ui.navigate', { params: { url: '/app' } })],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-11-23T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'ui',
      surfaces: ['web'],
      triggers: [{ type: 'manual' }],
      steps: [step('ui.navigate', { params: { url: '/app' }, continueOnError: true })],
      ui: [
        {
          slot: 'sidebar',
          type: 'button',
          preset: 'nav.link',
          label: 'Pinned Ideas',
          icon: 'pin',
          params: { url: '/app' },
          order: 140,
        },
      ],
      capabilities: ['ui.navigate'],
    }),
  },
  {
    id: 'kylrix-weekly-digest',
    name: 'Weekly Digest',
    description:
      'Every week, sends an inbox summary to the teammate in your config. Downstream email/Telegram stays under your inbox rules.',
    niche: 'workspace',
    steps: [
      step('inbox.send', {
        params: {
          recipientId: '{{config.recipientId}}',
          content: 'Weekly digest: {{object.count}} items active.',
          type: 'digest',
        },
      }),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-11-24T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [{ type: 'schedule', every: '7d' }],
      steps: [
        step('inbox.send', {
          params: {
            recipientId: '{{config.recipientId}}',
            content: 'Weekly digest: {{object.count}} items active.',
            type: 'digest',
          },
          condition: 'config.recipientId',
        }),
      ],
      config: { recipientId: { type: 'string', label: 'Recipient user ID', default: '' } },
      capabilities: ['inbox.send'],
    }),
  },
  {
    id: 'kylrix-latest-digest',
    name: 'Latest idea + goal check-in',
    description:
      `Gathers your newest idea and newest goal, then asks ${BRAND} to notify you. Delivery is chosen for you: Telegram first, then your ${BRAND} inbox, then email as a last resort.`,
    niche: 'workspace',
    steps: [
      step('data.latest_digest'),
      step('notify.user', {
        params: {
          title: '{{steps.0.title}}',
          body: '{{steps.0.body}}',
          ctaUrl: '{{steps.0.ctaUrl}}',
          type: 'digest',
        },
      }),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-12-05T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    preInstalled: true,
    manifest: manifest({
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [{ type: 'manual' }],
      steps: [
        step('data.latest_digest'),
        step('notify.user', {
          params: {
            title: '{{steps.0.title}}',
            body: '{{steps.0.body}}',
            ctaUrl: '{{steps.0.ctaUrl}}',
            type: 'digest',
          },
        }),
      ],
      capabilities: ['data.latest_digest', 'notify.user'],
    }),
  },
  {
    id: 'kylrix-idea-to-goal',
    name: 'Idea → Goal composer',
    description:
      'Demonstrates composition: this flow adds an object-toolbar button, then chains into Goal From Idea to do the actual work.',
    niche: 'workspace',
    steps: [
      step('objects.goal.create', {
        params: { title: '{{object.title}}', description: '{{object.content}}' },
      }),
      step('ui.toast', { params: { message: 'Promoted idea to goal' }, continueOnError: true }),
    ],
    isPublic: true,
    isAnonymized: true,
    createdAt: '2026-11-25T00:00:00.000Z',
    publisher: KYLRIX_PUBLISHER,
    source: 'builtin',
    manifest: manifest({
      kind: 'automation',
      surfaces: ['web'],
      triggers: [{ type: 'manual', entityKinds: ['note'] }],
      steps: [
        step('objects.goal.create', {
          params: { title: '{{object.title}}', description: '{{object.content}}' },
        }),
        step('ui.toast', { params: { message: 'Promoted idea to goal' }, continueOnError: true }),
      ],
      ui: [
        {
          slot: 'object-toolbar',
          type: 'button',
          preset: 'flow.run',
          label: 'Promote to Goal',
          icon: 'target',
          order: 200,
        },
      ],
      composes: ['kylrix-goal-from-note'],
      capabilities: ['objects.goal.create', 'ui.toast'],
    }),
  },
];

export function getBuiltinFlow(id: string): DiscoverFlow | null {
  return BUILTIN_FLOWS.find((f) => f.id === id) || null;
}
