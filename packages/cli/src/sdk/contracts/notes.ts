/**
 * Canonical Idea contract — single source of truth for REST, MCP, and agent tools.
 */
import { z } from 'zod';

export const noteCreateInputZod = z.object({
  id: z.string().min(1).optional(),
  title: z.string().min(1),
  content: z.string().optional(),
  workspaceId: z.string().optional(),
  projectId: z.string().optional(),
  isPublic: z.boolean().optional(),
  isGuest: z.boolean().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const noteUpdateInputZod = z.object({
  id: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  content: z.string().optional(),
  isPublic: z.boolean().optional(),
  isGuest: z.boolean().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const noteListQueryZod = z.object({
  workspaceId: z.string().optional(),
  projectId: z.string().optional(),
  limit: z.number().int().positive().max(100).optional(),
});

export type NoteCreateInput = z.infer<typeof noteCreateInputZod>;
export type NoteUpdateInput = z.infer<typeof noteUpdateInputZod>;
export type NoteListQuery = z.infer<typeof noteListQueryZod>;

export interface NoteRecord {
  id: string;
  title: string;
  content: string | null;
  updatedAt: string | null;
  createdAt: string | null;
  isPublic: boolean;
  isGuest: boolean;
  workspaceId?: string;
  projectId?: string;
  tags?: string[];
  category?: string;
}

export function normalizeNoteTags(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch {
    // Legacy rows occasionally stored comma-separated tags.
  }
  return trimmed.split(',').map((t) => t.trim()).filter(Boolean);
}

export function deriveNoteCategory(category: unknown, tags: string[] | undefined): string | undefined {
  const explicit = category != null ? String(category).trim() : '';
  if (explicit) return explicit;
  const tagged = tags?.find((t) => t.toLowerCase().startsWith('category:'));
  const derived = tagged ? tagged.slice('category:'.length).trim() : '';
  return derived || undefined;
}

export function shapeNote(row: Record<string, unknown>): NoteRecord {
  const r = row as any;
  const tags = normalizeNoteTags(r.tags);
  const category = deriveNoteCategory(r.category, tags);
  return {
    id: String(r.$id || r.id),
    title: r.title || r.name || 'Untitled',
    content: r.content ?? r.body ?? null,
    updatedAt: r.$updatedAt || r.updatedAt || null,
    createdAt: r.$createdAt || r.createdAt || null,
    isPublic: r.isPublic !== undefined ? Boolean(r.isPublic) : true,
    isGuest: r.isGuest !== undefined ? Boolean(r.isGuest) : true,
    ...(r.workspaceId || r.projectId ? { workspaceId: r.workspaceId || r.projectId, projectId: r.projectId || r.workspaceId } : {}),
    ...(tags ? { tags } : {}),
    ...(category ? { category } : {}),
  };
}

export const NOTE_RECORD_JSON_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    content: { type: 'string', nullable: true },
    updatedAt: { type: 'string', nullable: true },
    createdAt: { type: 'string', nullable: true },
    isPublic: { type: 'boolean' },
    isGuest: { type: 'boolean' },
  },
} as const;

export const MCP_NOTE_LIST_INPUT = {
  type: 'object',
  properties: {
    workspaceId: { type: 'string', description: 'Optional workspace ID filter' },
    limit: { type: 'number', description: 'Maximum number of ideas to return (default: 25)' },
  },
} as const;

export const MCP_NOTE_GET_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Idea ID to retrieve' },
  },
  required: ['id'],
} as const;

export const MCP_NOTE_CREATE_INPUT = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Title of the idea' },
    content: { type: 'string', description: 'Markdown body content' },
    workspaceId: { type: 'string', description: 'Optional workspace ID to bind this idea to' },
    isPublic: { type: 'boolean', description: 'Whether the idea is accessible via public share link' },
    tags: { type: 'array', items: { type: 'string' }, description: 'Optional list of tag names' },
  },
  required: ['title'],
} as const;

export const MCP_NOTE_UPDATE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'ID of the idea to update' },
    title: { type: 'string', description: 'Updated idea title' },
    content: { type: 'string', description: 'Updated markdown content' },
    isPublic: { type: 'boolean', description: 'Public share status' },
    tags: { type: 'array', items: { type: 'string' }, description: 'Updated list of tag names' },
  },
  required: ['id'],
} as const;

export const MCP_NOTE_DELETE_INPUT = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'ID of the idea to delete' },
  },
  required: ['id'],
} as const;

export const MCP_NOTE_LIST_OUTPUT = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: NOTE_RECORD_JSON_SCHEMA,
    },
  },
} as const;
