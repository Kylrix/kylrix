import type { Metadata } from 'next';
import { count, eq, or } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { getProductName } from '@/lib/config/product';
import { resolveOwnerForOg } from './resolve-avatar';
import type { ObjectIconType, OgAccent } from './share-card';
import { buildOgMetadata } from './share-card';

const BRAND = getProductName();

export type OgKind =
  | 'idea'
  | 'goal'
  | 'form'
  | 'event'
  | 'vault'
  | 'totp'
  | 'flow'
  | 'workspace'
  | 'coupon'
  | 'agent-session'
  | 'agent-chat'
  | 'profile';

export type OgCardData = {
  kind: OgKind;
  shared: boolean;
  title: string;
  description: string;
  eyebrow: string;
  productLabel: string;
  accent: OgAccent;
  objectIcon: ObjectIconType;
  objectColor: string;
  chips: string[];
  ownerName?: string;
  ownerAvatarDataUrl?: string | null;
  cardType: 'object' | 'profile' | 'default';
  userId?: string | null;
  version: string;
  mediaDataUrl?: string | null;
};

type KindMeta = {
  productLabel: string;
  eyebrow: string;
  accent: OgAccent;
  icon: ObjectIconType;
  color: string;
  noun: string;
};

const KIND_META: Record<OgKind, KindMeta> = {
  idea: { productLabel: `${BRAND} Idea`, eyebrow: 'Shared idea', accent: 'indigo', icon: 'idea', color: '#6366F1', noun: 'idea' },
  goal: { productLabel: `${BRAND} Flow`, eyebrow: 'Shared goal', accent: 'violet', icon: 'goal', color: '#8B5CF6', noun: 'goal' },
  form: { productLabel: `${BRAND} Flow`, eyebrow: 'Shared form', accent: 'emerald', icon: 'form', color: '#10B981', noun: 'form' },
  event: { productLabel: `${BRAND} Flow`, eyebrow: 'Scheduled event', accent: 'amber', icon: 'event', color: '#F59E0B', noun: 'event' },
  vault: { productLabel: `${BRAND} Vault`, eyebrow: 'Shared credential', accent: 'amber', icon: 'vault', color: '#10B981', noun: 'credential' },
  totp: { productLabel: `${BRAND} Vault`, eyebrow: 'Shared authenticator', accent: 'rose', icon: 'totp', color: '#14B8A6', noun: 'authenticator' },
  flow: { productLabel: `${BRAND} Flows`, eyebrow: 'Shared flow', accent: 'indigo', icon: 'flow', color: '#6366F1', noun: 'flow' },
  workspace: { productLabel: `${BRAND} Workspace`, eyebrow: 'Shared workspace', accent: 'indigo', icon: 'workspace', color: '#818CF8', noun: 'workspace' },
  coupon: { productLabel: `${BRAND} Billing`, eyebrow: 'Shared pass', accent: 'emerald', icon: 'coupon', color: '#34D399', noun: 'pass' },
  'agent-session': { productLabel: `${BRAND} Agents`, eyebrow: 'Shared chat', accent: 'violet', icon: 'agent', color: '#818CF8', noun: 'chat' },
  'agent-chat': { productLabel: `${BRAND} Agents`, eyebrow: 'Shared message', accent: 'violet', icon: 'chat', color: '#818CF8', noun: 'message' },
  profile: { productLabel: `${BRAND} Profile`, eyebrow: 'Profile', accent: 'indigo', icon: 'logo', color: '#6366F1', noun: 'profile' },
};

const PRIVATE_DESCRIPTION =
  `This link is private, so its details stay hidden. Ask the owner to share it, or sign in to ${BRAND} to view it.`;

/** Branded fallback used whenever a resource is missing, unshared, or fails to load. */
export function fallbackOgCard(
  kind: OgKind,
  opts: { title?: string; description?: string; eyebrow?: string } = {},
): OgCardData {
  const meta = KIND_META[kind] ?? KIND_META.idea;
  const isProfile = kind === 'profile';
  return {
    kind,
    shared: false,
    title: opts.title || (isProfile ? getProductName() : `Private ${meta.noun}`),
    description: opts.description || PRIVATE_DESCRIPTION,
    eyebrow: opts.eyebrow || (isProfile ? 'Profile' : 'Private link'),
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: isProfile ? 'logo' : meta.icon,
    objectColor: meta.color,
    chips: isProfile ? [] : ['Private', 'Owner approval needed'],
    cardType: isProfile ? 'profile' : 'object',
    version: 'private',
  };
}

export function ogImagePath(kind: OgKind, id: string, version?: string | null): string {
  const base = `/og/${kind}/${encodeURIComponent(id)}`;
  return version ? `${base}?v=${encodeURIComponent(version)}` : base;
}

/** Shared metadata builder: real object details when shared, branded lock card otherwise. */
export async function buildShareOgMetadata(
  kind: OgKind,
  id: string,
  opts: { temp?: boolean } = {},
): Promise<Metadata> {
  const card = await resolveOgCard(kind, id, opts).catch(() => fallbackOgCard(kind));
  const basePath = ogImagePath(kind, id, card.version);
  return buildOgMetadata({
    title: card.title,
    description: card.description,
    imageUrl: opts.temp ? `${basePath}&temp=1` : basePath,
    type: kind === 'profile' ? 'profile' : 'article',
  });
}

export async function resolveOgCard(
  kind: OgKind,
  id: string,
  opts: { includeOwner?: boolean; temp?: boolean } = {},
): Promise<OgCardData> {
  const cleanId = String(id || '').trim();
  if (!cleanId) return fallbackOgCard(kind);

  switch (kind) {
    case 'idea':
      return resolveIdea(cleanId, opts);
    case 'goal':
      return resolveGoal(cleanId, opts);
    case 'form':
      return resolveForm(cleanId, opts);
    case 'event':
      return resolveEvent(cleanId, opts);
    case 'vault':
      return resolveVault(cleanId, opts);
    case 'totp':
      return resolveTotp(cleanId, opts);
    case 'flow':
      return resolveFlow(cleanId, opts);
    case 'workspace':
      return resolveWorkspace(cleanId, opts);
    case 'coupon':
      return resolveCoupon(cleanId, opts);
    case 'agent-session':
      return resolveAgentSession(cleanId, opts);
    case 'agent-chat':
      return resolveAgentChat(cleanId, opts);
    case 'profile':
      return resolveProfile(cleanId, opts);
    default:
      return fallbackOgCard(kind);
  }
}

async function withOwner(
  card: OgCardData,
  ownerId: string | null | undefined,
  includeOwner: boolean | undefined,
): Promise<OgCardData> {
  if (!includeOwner || !ownerId) return card;
  try {
    const owner = await resolveOwnerForOg(ownerId);
    return {
      ...card,
      ownerName: owner.ownerName,
      ownerAvatarDataUrl: owner.ownerAvatarDataUrl,
      userId: ownerId,
    };
  } catch {
    return { ...card, userId: ownerId };
  }
}

function parseJson(value: unknown): Record<string, any> {
  if (value && typeof value === 'object') return value as Record<string, any>;
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isFlag(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === '1';
}

function clamp(value: string, limit: number): string {
  const clean = String(value || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length <= limit ? clean : `${clean.slice(0, limit - 1).trimEnd()}…`;
}

function stripMarkdown(value: string): string {
  return String(value || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^[#>\-*+]{1,}\s?/gm, ' ')
    .replace(/[*_~#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordCount(value: string): number {
  const clean = stripMarkdown(value);
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

function titleCase(value: string): string {
  return String(value || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((t) => String(t || '').trim().replace(/^#/, '')).filter(Boolean);
  }
  const raw = String(value || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((t) => String(t || '').trim().replace(/^#/, '')).filter(Boolean);
      }
    } catch {}
  }
  return raw.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatEventDate(value: string | null | undefined, isAllDay?: boolean | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (isAllDay) {
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function uniqueChips(chips: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const chip of chips) {
    const value = String(chip || '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out.slice(0, 4);
}

function goalStatusLabel(status: string | null | undefined): string {
  switch (String(status || '').toLowerCase()) {
    case 'in_progress':
    case 'in-progress':
    case 'doing':
      return 'In progress';
    case 'done':
    case 'completed':
      return 'Completed';
    case 'blocked':
      return 'Blocked';
    case 'todo':
    case 'pending':
      return 'To do';
    default:
      return status ? titleCase(status) : 'Open';
  }
}

function vaultTypeLabel(type: string | null | undefined): string {
  switch (String(type || '').toLowerCase()) {
    case 'password':
    case 'login':
    case 'credential':
      return 'Password';
    case 'api_key':
    case 'apikey':
    case 'key':
      return 'API key';
    case 'card':
    case 'credit_card':
      return 'Card';
    case 'identity':
    case 'personal':
      return 'Identity';
    case 'note':
    case 'secure_note':
      return 'Secure note';
    default:
      return type ? titleCase(type) : 'Credential';
  }
}

async function firstRow<T>(query: Promise<T[]>): Promise<T | null> {
  try {
    const rows = await query;
    return rows?.[0] ?? null;
  } catch {
    return null;
  }
}

async function resolveIdea(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.idea;
  const row = await firstRow(
    db.select().from(schema.ideas).where(eq(schema.ideas.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('idea', {
      title: 'Idea not found',
      description: 'This idea does not exist or was removed by its owner.',
    });
  }

  const rawMeta = parseJson(row.metadata);
  const shared =
    row.isPublic === true ||
    row.isPublished === true ||
    isFlag(rawMeta.isPublic) ||
    isFlag(rawMeta.isGuest) ||
    String(row.status || '').toLowerCase() === 'published';
  if (!shared || row.isTrashed === true) return fallbackOgCard('idea');

  const encrypted = Boolean(row.dek) || row.isEncrypted === true || isFlag(rawMeta.isEncrypted);
  const title = clamp(row.title || 'Untitled idea', 60);
  const summary = row.summary?.trim() || '';
  const words = wordCount(row.content || '');
  const description = encrypted
    ? 'This idea is protected. Open the link to unlock it and read the full note.'
    : clamp(summary || stripMarkdown(row.content || '') || `A note shared from ${BRAND} Ideas.`, 170);

  const tags = parseTags(row.tags).slice(0, 2);

  const card: OgCardData = {
    kind: 'idea',
    shared: true,
    title,
    description,
    eyebrow: encrypted ? 'Protected idea' : 'Shared idea',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: encrypted ? 'vault' : 'idea',
    objectColor: encrypted ? '#F59E0B' : meta.color,
    chips: uniqueChips([
      encrypted ? 'Protected' : words > 0 ? `${words} words` : 'Note',
      row.category ? titleCase(row.category) : '',
      row.format ? titleCase(row.format) : '',
      ...tags,
      formatDate(row.createdAt),
    ]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.userId, opts.includeOwner);
}

async function resolveGoal(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.goal;
  const row = await firstRow(
    db.select().from(schema.goals).where(eq(schema.goals.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('goal', {
      title: 'Goal not found',
      description: 'This goal does not exist or was removed by its owner.',
    });
  }

  const rawMeta = parseJson(row.metadata);
  const shared = isFlag(rawMeta.isPublic) || isFlag(rawMeta.isGuest) || isFlag(rawMeta.isShared);
  if (!shared || row.isTrashed === true) return fallbackOgCard('goal');

  const status = goalStatusLabel(row.status);
  const priority = row.priority ? `${titleCase(row.priority)} priority` : '';
  const due = row.dueDate ? `Due ${formatDate(row.dueDate)}` : '';
  const card: OgCardData = {
    kind: 'goal',
    shared: true,
    title: clamp(row.title || 'Shared goal', 60),
    description: clamp(
      row.description || `${status}${priority ? ` · ${priority}` : ''}. Track progress with ${BRAND} Flow.`,
      170,
    ),
    eyebrow: 'Shared goal',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'goal',
    objectColor: meta.color,
    chips: uniqueChips([status, priority, due, formatDate(row.createdAt)]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.userId, opts.includeOwner);
}

async function resolveForm(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.form;
  const row = await firstRow(
    db.select().from(schema.forms).where(eq(schema.forms.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('form', {
      title: 'Form not found',
      description: 'This form does not exist or was removed by its owner.',
    });
  }

  const status = String(row.status || '').toLowerCase();
  const shared =
    row.isPublic === true ||
    row.isPublished === true ||
    status === 'published' ||
    status === 'active' ||
    String(row.visibility || '').toLowerCase() === 'public';
  if (!shared || row.isTrash === true) return fallbackOgCard('form');

  let fieldLabels: string[] = [];
  try {
    const parsed = JSON.parse(row.schema || '[]');
    if (Array.isArray(parsed)) {
      fieldLabels = parsed
        .map((field: any) => String(field?.label || '').trim())
        .filter(Boolean)
        .slice(0, 3);
    }
  } catch {}

  const fieldCount = fieldLabels.length;
  const closed = row.isClosed === true || status === 'closed';
  const card: OgCardData = {
    kind: 'form',
    shared: true,
    title: clamp(row.title || 'Shared form', 60),
    description: clamp(
      row.description?.trim() ||
        (fieldLabels.length
          ? `Collecting: ${fieldLabels.join(' · ')}.`
          : `Open this form to share your response securely through ${BRAND}.`),
      170,
    ),
    eyebrow: closed ? 'Closed form' : 'Shared form',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'form',
    objectColor: meta.color,
    chips: uniqueChips([
      fieldCount ? `${fieldCount} fields` : 'Form',
      closed ? 'Closed' : 'Open for responses',
      row.isMultiple === true ? 'Multiple entries' : 'One response each',
      formatDate(row.updatedAt || row.createdAt),
    ]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.userId || row.creatorId, opts.includeOwner);
}

async function resolveEvent(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.event;
  const row = await firstRow(
    db.select().from(schema.events).where(eq(schema.events.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('event', {
      title: 'Event not found',
      description: 'This event does not exist or was removed by its owner.',
    });
  }

  const rawMeta = parseJson(row.metadata);
  const shared =
    row.isPublic === true ||
    String(row.visibility || '').toLowerCase() === 'public' ||
    isFlag(rawMeta.isPublic) ||
    isFlag(rawMeta.isGuest);
  if (!shared || row.isDeleted === true || row.isTrash === true) return fallbackOgCard('event');

  const when = formatEventDate(row.startTime, row.isAllDay);
  const attendees = Number(row.attendeeCount || 0);
  const card: OgCardData = {
    kind: 'event',
    shared: true,
    title: clamp(row.title || 'Scheduled event', 60),
    description: clamp(
      row.description?.trim() || `Join this event on ${BRAND}${when ? ` — ${when}` : ''}.`,
      170,
    ),
    eyebrow: when ? 'Scheduled event' : 'Shared event',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'event',
    objectColor: meta.color,
    chips: uniqueChips([
      when,
      row.location?.trim() || '',
      attendees > 0 ? `${attendees} attending` : '',
      row.isAllDay === true ? 'All day' : '',
    ]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.userId || row.creatorId, opts.includeOwner);
}

async function resolveVault(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const row = await firstRow(
    db.select().from(schema.vaultItems).where(eq(schema.vaultItems.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('vault', {
      title: 'Credential not found',
      description: 'This credential does not exist or was removed by its owner.',
    });
  }

  const rawMeta = parseJson(row.metadata);
  const shared = isFlag(rawMeta.isPublic) || isFlag(rawMeta.isGuest) || isFlag(rawMeta.isShared);
  if (!shared || row.isTrashed === true) return fallbackOgCard('vault');

  const typeLabel = vaultTypeLabel(row.type);
  // Item names are stored in plaintext (only secret fields are encrypted), so
  // the shared card can say what was shared without touching any secret.
  const itemTitle = String(row.title || '').trim();
  const card: OgCardData = {
    kind: 'vault',
    shared: true,
    title: itemTitle ? clamp(itemTitle, 60) : `A ${typeLabel.toLowerCase()} was shared with you`,
    description:
      `Open the ${BRAND} Vault viewer to reveal it. Decryption happens in your browser — the server never sees the secret.`,
    eyebrow: 'Shared credential',
    productLabel: KIND_META.vault.productLabel,
    accent: 'amber',
    objectIcon: 'vault',
    objectColor: '#10B981',
    chips: uniqueChips([typeLabel, 'End-to-end encrypted', 'Zero-knowledge', formatDate(row.createdAt)]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.userId, opts.includeOwner);
}

async function resolveTotp(
  id: string,
  opts: { includeOwner?: boolean; temp?: boolean },
): Promise<OgCardData> {
  if (opts.temp) {
    return {
      ...fallbackOgCard('totp', {
        title: 'One-time authenticator code',
        description: `A temporary code was shared through ${BRAND} Vault. It expires in moments — open the link now.`,
        eyebrow: 'Temporary code',
      }),
      shared: true,
      accent: 'rose',
      chips: ['Expires soon', 'Time-based code', 'Single use'],
      version: 'temp',
    };
  }

  const row = await firstRow(
    db.select().from(schema.totpSecrets).where(eq(schema.totpSecrets.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('totp', {
      title: 'Authenticator not found',
      description: 'This authenticator does not exist or was removed by its owner.',
    });
  }

  const rawMeta = parseJson(row.metadata);
  const shared = isFlag(rawMeta.isPublic) || isFlag(rawMeta.isGuest) || isFlag(rawMeta.isShared);
  if (!shared) return fallbackOgCard('totp');

  // Never expose the issuer or account on a public card: a shared link only
  // proves that an auth code was shared, not which service it belongs to.
  const card: OgCardData = {
    kind: 'totp',
    shared: true,
    title: 'An auth code was shared with you',
    description:
      'Open the shared viewer for a live, rotating one-time code. Secrets stay encrypted end to end.',
    eyebrow: 'Shared auth code',
    productLabel: KIND_META.totp.productLabel,
    accent: 'rose',
    objectIcon: 'totp',
    objectColor: '#14B8A6',
    chips: uniqueChips(['Auth code', 'Rotating codes', 'Encrypted']),
    cardType: 'object',
    version: row.createdAt || id,
  };
  return withOwner(card, row.userId, opts.includeOwner);
}

async function resolveFlow(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.flow;
  const row = await firstRow(
    db
      .select()
      .from(schema.workflows)
      .where(or(eq(schema.workflows.workflowId, id), eq(schema.workflows.id, id)))
      .limit(1),
  );

  if (row) {
    if (row.isPublic !== true && row.isGuest !== true) return fallbackOgCard('flow');
    let steps: any[] = [];
    try {
      const parsed = JSON.parse(row.steps || '[]');
      steps = Array.isArray(parsed) ? parsed : [];
    } catch {}
    const installs = Number(row.installCount || 0);
    const card: OgCardData = {
      kind: 'flow',
      shared: true,
      title: clamp(row.name || 'Shared flow', 60),
      description: clamp(
        row.description || `A ready-to-install automation for ${BRAND}. Open the link to see every step.`,
        170,
      ),
      eyebrow: 'Shared flow',
      productLabel: meta.productLabel,
      accent: meta.accent,
      objectIcon: 'flow',
      objectColor: meta.color,
      chips: uniqueChips([
        steps.length ? `${steps.length} steps` : 'Automation',
        row.niche ? titleCase(row.niche) : '',
        installs > 0 ? `${installs} installs` : '',
        row.version ? `v${row.version}` : '',
      ]),
      cardType: 'object',
      // Flow share toggles do not bump updatedAt, so include the flags in the
      // cache-busting token or a stale private card can survive an unshare.
      version: `${row.updatedAt || row.createdAt || id}-${row.isPublic ? 'p' : 'x'}${row.isGuest ? 'g' : 'x'}`,
    };
    return withOwner(card, row.ownerId, opts.includeOwner);
  }

  const builtin = await import('@/lib/flows/builtins')
    .then((mod) => mod.getBuiltinFlow(id))
    .catch(() => null);
  if (!builtin) {
    return fallbackOgCard('flow', {
      title: 'Flow not found',
      description: 'This flow does not exist or is no longer published.',
    });
  }

  const steps = Array.isArray(builtin.steps) ? builtin.steps : [];
  return {
    kind: 'flow',
    shared: true,
    title: clamp(builtin.name || `${BRAND} flow`, 60),
    description: clamp(builtin.description || `A built-in ${BRAND} flow.`, 170),
    eyebrow: `${BRAND} flow`,
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'flow',
    objectColor: meta.color,
    chips: uniqueChips([
      steps.length ? `${steps.length} steps` : 'Automation',
      builtin.niche ? titleCase(builtin.niche) : '',
      'Built in',
    ]),
    cardType: 'object',
    ownerName: getProductName(),
    version: builtin.createdAt || id,
  };
}

async function resolveWorkspace(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.workspace;
  const row = await firstRow(
    db.select().from(schema.workspaces).where(eq(schema.workspaces.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('workspace', {
      title: 'Workspace not found',
      description: 'This workspace does not exist or was removed by its owner.',
    });
  }

  const rawMeta = parseJson(row.metadata);
  const shared =
    row.isPublic === true ||
    String(row.visibility || '').toLowerCase() === 'public' ||
    isFlag(rawMeta.isPublic) ||
    isFlag(rawMeta.isGuest);
  if (!shared) return fallbackOgCard('workspace');

  let itemCount = 0;
  let memberCount = 0;
  try {
    const [objects, members] = await Promise.all([
      db
        .select({ value: count() })
        .from(schema.workspaceObjects)
        .where(eq(schema.workspaceObjects.workspaceId, id)),
      db
        .select({ value: count() })
        .from(schema.workspaceMembers)
        .where(eq(schema.workspaceMembers.workspaceId, id)),
    ]);
    itemCount = Number(objects?.[0]?.value || 0);
    memberCount = Number(members?.[0]?.value || 0);
  } catch {}

  const card: OgCardData = {
    kind: 'workspace',
    shared: true,
    title: clamp(row.name || row.title || 'Shared workspace', 60),
    description: clamp(
      row.description?.trim() ||
        row.summary?.trim() ||
        `A ${BRAND} workspace with notes, goals, forms, events and more, all in one place.`,
      170,
    ),
    eyebrow: row.isAgentic === true ? 'Agent workspace' : 'Shared workspace',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'workspace',
    objectColor: meta.color,
    chips: uniqueChips([
      row.isAgentic === true ? 'Agentic' : 'Team workspace',
      itemCount ? `${itemCount} items` : '',
      memberCount ? `${memberCount} members` : '',
      formatDate(row.createdAt),
    ]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.ownerId || row.creatorId, opts.includeOwner);
}

async function resolveCoupon(id: string, opts: { includeOwner?: boolean }): Promise<OgCardData> {
  const meta = KIND_META.coupon;
  const row = await firstRow(
    db.select().from(schema.coupons).where(eq(schema.coupons.id, id)).limit(1),
  );
  if (!row) {
    return fallbackOgCard('coupon', {
      title: 'Pass not found',
      description: 'This pass code could not be found. Check the link or ask for a new one.',
    });
  }

  const status = String(row.status || 'active').toLowerCase();
  const expiresAt = row.expiresAt ? new Date(row.expiresAt) : null;
  const expired = Boolean(expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() < Date.now());
  const limit = Number(row.redemptionLimit ?? 1);
  const redeemed = Number(row.redemptionCount ?? 0);
  const depleted = limit > 0 && redeemed >= limit;
  const revoked = ['revoked', 'cancelled', 'canceled', 'expired', 'inactive'].includes(status);
  if (revoked || expired || (depleted && status !== 'applied')) {
    return fallbackOgCard('coupon', {
      title: 'This pass is no longer active',
      description: 'The pass has expired or reached its redemption limit. Ask the sender for a fresh one.',
      eyebrow: 'Pass unavailable',
    });
  }

  const discount = Number(row.discountPercent || row.discountPercentage || 0);
  const seatCount = Number(row.seats || 1);
  const remaining = limit > 0 ? Math.max(limit - redeemed, 0) : null;
  const card: OgCardData = {
    kind: 'coupon',
    shared: true,
    title: clamp(
      row.title?.trim() || (discount > 0 ? `${discount}% off ${BRAND}` : `A ${BRAND} pass for you`),
      60,
    ),
    description: clamp(
      row.note?.trim() ||
        `You have been invited to claim a${discount > 0 ? ` ${discount}%` : ''} discount pass for ${BRAND}. Sign in and redeem it at checkout.`,
      170,
    ),
    eyebrow: 'Shared pass',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'coupon',
    objectColor: meta.color,
    chips: uniqueChips([
      discount > 0 ? `${discount}% off` : 'Discount pass',
      seatCount > 1 ? `${seatCount} seats` : 'Single use',
      remaining !== null && remaining > 1 ? `${remaining} left` : '',
      expiresAt && !Number.isNaN(expiresAt.getTime()) ? `Expires ${formatDate(row.expiresAt)}` : '',
    ]),
    cardType: 'object',
    version: row.updatedAt || row.createdAt || id,
  };
  return withOwner(card, row.createdBy, opts.includeOwner);
}

async function resolveAgentSession(
  id: string,
  opts: { includeOwner?: boolean },
): Promise<OgCardData> {
  const meta = KIND_META['agent-session'];
  const session = await import('@/lib/actions/agentic')
    .then((mod) => mod.getPublicAgentSessionSecure(id))
    .catch(() => null);
  if (!session) return fallbackOgCard('agent-session');

  const messageCount = Array.isArray(session.messages) ? session.messages.length : 0;
  const card: OgCardData = {
    kind: 'agent-session',
    shared: true,
    title: clamp(session.title || 'Shared chat with Kylie', 60),
    description:
      `A shared conversation with Kylie, your ${BRAND} agent. Open the link to read the full thread.`,
    eyebrow: 'Shared chat',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'agent',
    objectColor: meta.color,
    chips: uniqueChips([
      messageCount ? `${messageCount} messages` : 'Conversation',
      'Kylie agent',
      formatDate(session.updatedAt),
    ]),
    cardType: 'object',
    version: session.updatedAt || id,
  };
  return withOwner(card, session.userId, opts.includeOwner);
}

async function resolveAgentChat(
  id: string,
  opts: { includeOwner?: boolean },
): Promise<OgCardData> {
  const meta = KIND_META['agent-chat'];
  const payload = await import('@/lib/actions/agentic')
    .then((mod) => mod.getPublicAgentConversationSecure(id))
    .catch(() => null);
  if (!payload?.message) return fallbackOgCard('agent-chat');

  const isAssistant = payload.message.role === 'assistant';
  const snippet = clamp(String(payload.message.content || ''), 170);
  const card: OgCardData = {
    kind: 'agent-chat',
    shared: true,
    title: isAssistant ? 'A shared reply from Kylie' : 'A shared prompt',
    description: snippet || `A shared message from a conversation with Kylie on ${BRAND}.`,
    eyebrow: isAssistant ? 'Agent reply' : 'Shared message',
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'chat',
    objectColor: meta.color,
    chips: uniqueChips([isAssistant ? 'Kylie reply' : 'User prompt', 'Shared message', formatDate(payload.updatedAt)]),
    cardType: 'object',
    version: payload.updatedAt || id,
  };
  return withOwner(card, payload.userId, opts.includeOwner);
}

async function resolveProfile(
  username: string,
  opts: { includeOwner?: boolean },
): Promise<OgCardData> {
  const meta = KIND_META.profile;
  const clean = username.replace(/^@/, '').trim();
  const profile = await import('@/lib/services/users')
    .then((mod) => mod.UsersService.getProfile(clean))
    .catch(() => null);
  if (!profile) {
    return fallbackOgCard('profile', {
      title: `@${clean || 'user'}`,
      description: `This profile could not be found on ${BRAND}.`,
      eyebrow: 'Profile',
    });
  }

  const handle = profile.username || clean;
  const displayName = profile.displayName || profile.name || handle;
  const tags = Array.isArray(profile.tags) ? profile.tags : [];
  const card: OgCardData = {
    kind: 'profile',
    shared: true,
    title: clamp(displayName, 60),
    description: clamp(profile.bio || `View @${handle}'s profile, links and shared work on ${BRAND}.`, 170),
    eyebrow: `@${handle}`,
    productLabel: meta.productLabel,
    accent: meta.accent,
    objectIcon: 'logo',
    objectColor: meta.color,
    chips: uniqueChips([`@${handle}`, ...tags.slice(0, 2), `${BRAND} profile`]),
    cardType: 'profile',
    ownerName: displayName,
    userId: profile.userId || profile.id || handle,
    version: profile.updatedAt || profile.avatar || handle,
  };
  if (opts.includeOwner) {
    try {
      const { resolveProfileAvatarDataUrl } = await import('./resolve-avatar');
      card.ownerAvatarDataUrl = await resolveProfileAvatarDataUrl(
        profile.avatar || profile.profilePicId || null,
      );
    } catch {}
  }
  return card;
}
