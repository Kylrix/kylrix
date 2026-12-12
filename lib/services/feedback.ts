import { feedbackFormId, submitFormResponse } from '@/lib/services/form-responses';

export const FEEDBACK_CATEGORIES = [
  'Bug Report',
  'Feature Request',
  'General Feedback',
  'Performance Issue',
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

function normalizeCategory(value: unknown): FeedbackCategory {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'bug' || raw === 'bug report' || raw === 'issue') return 'Bug Report';
  if (raw === 'feature' || raw === 'feature request') return 'Feature Request';
  if (raw === 'performance' || raw === 'performance issue') return 'Performance Issue';
  return 'General Feedback';
}

function normalizeModules(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean).slice(0, 10);
  if (typeof value === 'string') {
    return value.split(',').map((v) => v.trim()).filter(Boolean).slice(0, 10);
  }
  return [];
}

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (count >= 20) break;
    const key = rawKey.trim().slice(0, 64);
    if (!key) continue;
    let val: string | number | boolean | null = null;
    if (typeof rawVal === 'string') val = rawVal.slice(0, 500);
    else if (typeof rawVal === 'number' || typeof rawVal === 'boolean') val = rawVal;
    if (val === null) continue;
    out[key] = val;
    count += 1;
  }
  return out;
}

/**
 * Single entry point for agent- and surface-originated reports. Reports land in
 * the same feedback form the General settings page opens, so triage happens in
 * one place — there is no separate bug table or inbox.
 */
export async function submitFeedback(input: {
  title?: string;
  details?: string;
  message?: string;
  category?: string;
  modules?: string | string[];
  metadata?: Record<string, unknown> | null;
  submitterId?: string | null;
  source?: string;
}): Promise<{ id: string; formId: string }> {
  const formId = feedbackFormId();
  const details = String(input.details || input.message || '').trim();
  if (!details) throw new Error('A summary or details field is required');

  const title =
    String(input.title || '').trim() ||
    details.split('\n')[0].replace(/\s+/g, ' ').slice(0, 120) ||
    'Agent report';
  const category = normalizeCategory(input.category);
  const modules = normalizeModules(input.modules);

  const payload: Record<string, unknown> = {
    f_category: category,
    f_title: title.slice(0, 200),
    f_details: details.slice(0, 20_000),
    _ghost: {
      ...normalizeMetadata(input.metadata),
      identity_id: input.submitterId || 'Anonymous',
      submission_source: input.source || 'api',
    },
  };
  if (modules.length) payload.f_module = modules;

  const result = await submitFormResponse({
    formId,
    payload,
    submitterId: input.submitterId || null,
    status: 'unread',
    metadata: { source: input.source || 'api' },
  });

  return { id: result.id, formId };
}
