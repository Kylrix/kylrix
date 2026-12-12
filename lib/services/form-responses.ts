import { after } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import { DEFAULT_FEEDBACK_FORM_ID, DEFAULT_FEEDBACK_FORM_ROW } from '@/constants/forms';
import { getEcosystemUrl } from '@/lib/constants';
import { dispatchEmail } from '@/lib/services/internal/emailDispatch';
import { isFormGuestOpen, isFormLive, parseFormSettings } from '@/lib/forms/access';

export function feedbackFormId(): string {
  return (
    process.env.FEEDBACK_FORM_ID ||
    process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID ||
    DEFAULT_FEEDBACK_FORM_ID
  );
}

async function resolveFormForSubmission(formId: string) {
  const isDefault =
    formId === DEFAULT_FEEDBACK_FORM_ID ||
    formId === process.env.FEEDBACK_FORM_ID ||
    formId === process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID;

  const rows = await db
    .select()
    .from(schema.forms)
    .where(eq(schema.forms.id, formId))
    .limit(1);

  if (rows[0]) {
    return { form: rows[0] as any, isDefault };
  }
  if (isDefault) {
    return { form: { ...DEFAULT_FEEDBACK_FORM_ROW, $id: formId, id: formId } as any, isDefault };
  }
  return { form: null, isDefault };
}

/**
 * One write path for every form response, whether it comes from the web
 * renderer, the public API, an MCP tool, or the CLI. Enforces liveness, guest
 * access, and expiry so a surface cannot bypass the form owner's settings.
 */
export async function submitFormResponse(input: {
  formId: string;
  payload: string | Record<string, unknown>;
  submitterId?: string | null;
  status?: string;
  metadata?: string | Record<string, unknown> | null;
}): Promise<{ id: string; formId: string; submitterId: string | null }> {
  const formId = String(input.formId || '').trim();
  if (!formId) throw new Error('formId is required');

  const { form, isDefault } = await resolveFormForSubmission(formId);
  if (!form) throw new Error('Form not found');
  // The built-in feedback form is the product's own inbox: it must accept
  // reports from every surface even if someone edits its row into a draft.
  if (!isDefault && !isFormLive(form)) throw new Error('This form is not accepting submissions.');

  const settings = parseFormSettings(form.settings);
  if (!isDefault && settings.expiresAt && new Date(settings.expiresAt) < new Date()) {
    throw new Error('This form is no longer accepting responses.');
  }

  const submitterId = input.submitterId || null;
  if (!submitterId && !isDefault && !isFormGuestOpen(form)) {
    throw new Error('Sign in to submit this form.');
  }

  const payloadStr =
    typeof input.payload === 'object' && input.payload !== null
      ? JSON.stringify(input.payload)
      : String(input.payload || '{}');
  const metadataStr =
    typeof input.metadata === 'object' && input.metadata !== null
      ? JSON.stringify(input.metadata)
      : input.metadata || null;

  const submissionId = ulid();
  const nowIso = new Date().toISOString();

  await db.insert(schema.formSubmissions).values({
    id: submissionId,
    formId,
    submitterId,
    payload: payloadStr,
    status: input.status || 'unread',
    metadata: metadataStr,
    isPublic: true,
    isGuest: true,
    isTrash: false,
    createdAt: nowIso,
  });

  const ownerId = form.userId || form.creatorId || null;
  if (ownerId && ownerId !== 'system') {
    try {
      after(() =>
        dispatchEmail({
          eventType: 'form_response_submitted',
          sourceApp: 'flow',
          actorName: submitterId || 'Anonymous',
          actorId: submitterId || null,
          recipientIds: [ownerId],
          resourceId: formId,
          resourceTitle: form.title || 'Form',
          resourceType: 'form',
          templateKey: 'flow:form-response-submitted',
          ctaUrl: `${getEcosystemUrl('flow')}/form/${formId}?submissionId=${submissionId}`,
          ctaText: 'View submission detail',
          metadata: { submissionId },
        }).catch(() => {}),
      );
    } catch {}
  }

  return { id: submissionId, formId, submitterId };
}
