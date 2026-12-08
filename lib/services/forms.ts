import { ulid } from '@/lib/utils/ulid';
import { getEcosystemUrl } from '../constants';

export const FormsService = {
  async createForm(userId: string, data: any) {
    let createdForm: any = null;
    if (typeof window !== 'undefined') {
      const { createForm } = await import('@/lib/actions/client-ops');
      createdForm = await createForm(data);
    } else {
      const { createFormSecure } = await import('@/lib/actions/secure-ops');
      createdForm = await createFormSecure(data);
    }

    if (typeof window !== 'undefined' && (createdForm?.$id || createdForm?.id)) {
      try {
        const { LocalEngine } = await import('@/lib/services/LocalEngine');
        const createdId = createdForm.$id || createdForm.id;
        const workspaceId = createdForm.projectId || createdForm.workspaceId || data.projectId;
        const cacheKeys = [
          `f_forms_list_${userId}`,
          `f_forms_${userId}`,
          'f_forms_list',
          ...(workspaceId ? [`f_forms_list_${userId}_${workspaceId}`] : []),
        ];
        // Bolt: Concurrently update relevant form cache stores via Promise.all
        // to reduce cache update latency from O(K * T) to O(T) (~3x speedup).
        await Promise.all(
          cacheKeys.map(async (key) => {
            try {
              const existing = (await LocalEngine.cacheGet<any[]>(key)) || [];
              const updated = [
                createdForm,
              ...existing.filter((f: any) => (f.$id || f.id) !== createdId),
              ];
              await LocalEngine.cacheSet(key, updated);
            } catch {}
          })
        );
      } catch {}
    }

    return createdForm;
  },

  async getForm(formId: string) {
    const isDefaultFeedback = formId === '6aae3dab003a7247b90a' || (process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID && formId === process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID);
    if (isDefaultFeedback) {
      const { DEFAULT_FEEDBACK_FORM_ROW } = await import('@/constants/forms');
      return DEFAULT_FEEDBACK_FORM_ROW as any;
    }

    if (typeof window !== 'undefined') {
      const { getPublicFormDataSecure } = await import('@/lib/actions/secure-ops/projects');
      const doc = await getPublicFormDataSecure(formId).catch(() => null);
      if (doc) return doc as any;
      // Never touch the server db client from the browser (no credentials → hang).
      try {
        const { LocalEngine } = await import('@/lib/services/LocalEngine');
        const { getCurrentUserSnapshot } = await import('@/lib/data');
        const cached = (await LocalEngine.cacheGet<any>(`shared_resource:form:${formId}`).catch(() => null))
          || (await LocalEngine.cacheGet<any>(`f_form_schema_${formId}`).catch(() => null))
          || (await LocalEngine.cacheGet<any>(`f_form_${formId}_${getCurrentUserSnapshot()?.$id || 'guest'}`).catch(() => null));
        if (cached && !cached.isTrash) return cached;
      } catch {}
      throw new Error(`Form [${formId}] not found or inaccessible.`);
    }

    try {
      const { db } = await import('@/lib/db');
      const schema = await import('@/lib/db/schema');
      const { eq } = await import('drizzle-orm');
      const rows = await db.select().from(schema.forms).where(eq(schema.forms.id, formId)).limit(1);
      if (rows.length > 0) return { ...rows[0], $id: rows[0].id };
    } catch {}

    throw new Error(`Form [${formId}] not found or inaccessible.`);
  },

  async listUserForms(userId: string) {
    const { listFormsTurso } = await import('@/lib/actions/turso-ops');
    return await listFormsTurso(userId);
  },

  async togglePin(formId: string) {
    const form = await this.getForm(formId);
    const newPinned = !form.isPinned;
    return await this.updateForm(formId, { isPinned: newPinned } as any);
  },

  async updateForm(formId: string, data: any) {
    let updatedForm: any = null;
    if (typeof window !== 'undefined') {
      const { updateForm } = await import('@/lib/actions/client-ops');
      updatedForm = await updateForm(formId, data);
    } else {
      const { updateFormSecure } = await import('@/lib/actions/secure-ops');
      updatedForm = await updateFormSecure(formId, data);
    }

    if (typeof window !== 'undefined' && updatedForm) {
      try {
        const { LocalEngine } = await import('@/lib/services/LocalEngine');
        const { getCurrentUserSnapshot } = await import('@/lib/data');
        const userId = getCurrentUserSnapshot()?.$id || getCurrentUserSnapshot()?.id || 'guest';
        const shaped = { ...updatedForm, $id: updatedForm.$id || updatedForm.id || formId };
        const workspaceId = shaped.projectId || shaped.workspaceId;
        const keys = [
          `f_forms_list_${userId}`,
          `f_forms_${userId}`,
          'f_forms_list',
          ...(workspaceId ? [`f_forms_list_${userId}_${workspaceId}`] : []),
        ];
        await Promise.all(keys.map(async (key) => {
          const existing = (await LocalEngine.cacheGet<any[]>(key).catch(() => null)) || [];
          const next = existing.map((form: any) =>
            (form.$id || form.id) === formId ? { ...form, ...shaped } : form
          );
          await LocalEngine.cacheSet(key, next);
        }));
      } catch {}
    }

    return updatedForm;
  },

  async deleteForm(formId: string) {
    if (typeof window !== 'undefined') {
      const { LocalEngine } = await import('@/lib/services/LocalEngine');
      const { getCurrentUserSnapshot } = await import('@/lib/data');
      const userId = getCurrentUserSnapshot()?.$id || getCurrentUserSnapshot()?.id || 'guest';
      void LocalEngine.markDeleted(formId, userId);
      try {
        const keys = [
          `f_forms_list_${userId}`,
          `f_forms_${userId}`,
          'f_forms_list',
        ];
        await Promise.all(keys.map(async (key) => {
          const existing = (await LocalEngine.cacheGet<any[]>(key).catch(() => null)) || [];
          await LocalEngine.cacheSet(
            key,
            existing.filter((form: any) => (form.$id || form.id) !== formId),
          );
        }));
      } catch {}

      const { deleteForm } = await import('@/lib/actions/client-ops');
      return await deleteForm(formId);
    }
    const { deleteFormSecure } = await import('@/lib/actions/secure-ops');
    return await deleteFormSecure(formId);
  },

  async submitForm(formId: string, payload: string, userId?: string) {
    if (typeof window !== 'undefined') {
      // One roundtrip, full stop. The secure action validates the form is live
      // and schedules the owner notification after responding, so the submit
      // button resolves as soon as the row is written.
      const { submitPublicFormDataSecure } = await import('@/lib/actions/secure-ops/projects');
      return await submitPublicFormDataSecure({
        formId,
        payload,
        submitterId: userId || null,
        status: 'unread',
      });
    }

    const form = await FormsService.getForm(formId);
    if (form.status !== 'published' && !form.isPublic && !form.isGuest) {
      throw new Error('This form is not accepting submissions.');
    }

    const submissionId = ulid();
    const nowIso = new Date().toISOString();

    const { db } = await import('@/lib/db');
    const schema = await import('@/lib/db/schema');
    await db.insert(schema.formSubmissions).values({
      id: submissionId,
      formId,
      submitterId: userId || null,
      payload,
      status: 'unread',
      isPublic: Boolean(form.isPublic),
      isGuest: Boolean(form.isGuest),
      isTrash: false,
      createdAt: nowIso,
    });

    if (form.userId) {
      const { sendKylrixEmailNotification } = await import('../email-notifications');
      void sendKylrixEmailNotification({
        eventType: 'form_response_submitted',
        sourceApp: 'flow',
        actorName: userId || 'Anonymous',
        recipientIds: [form.userId],
        resourceId: formId,
        resourceTitle: form.title || 'Form',
        resourceType: 'form',
        templateKey: 'flow:form-response-submitted',
        ctaUrl: `${getEcosystemUrl('flow')}/form/${formId}?submissionId=${submissionId}`,
        ctaText: 'View submission detail',
        metadata: {
          submissionId,
        },
      }).catch((e) => console.error('[Forms] Failed to queue submission email', e));
    }

    return { $id: submissionId, id: submissionId, formId, submitterId: userId || null, payload };
  },

  async listSubmissions(formId: string) {
    if (typeof window !== 'undefined') {
      // Plain authenticated GET instead of a server action: this tab previously
      // hung forever when action wiring drifted. The timeout guarantees the UI
      // can show an error + retry instead of an endless spinner.
      const res = await fetch(`/api/forms/${encodeURIComponent(formId)}/submissions`, {
        credentials: 'include',
        cache: 'no-store',
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Failed to load responses (${res.status})`);
      }
      return await res.json();
    }

    const { db } = await import('@/lib/db');
    const schema = await import('@/lib/db/schema');
    const { eq, and } = await import('drizzle-orm');
    const rows = await db
      .select()
      .from(schema.formSubmissions)
      .where(and(eq(schema.formSubmissions.formId, formId), eq(schema.formSubmissions.isTrash, false)));

    return {
      rows: rows.map((row) => ({
        ...row,
        $id: row.id,
        submitterName: row.submitterId ? row.submitterId : 'Anonymous',
      })),
      total: rows.length,
    };
  },

  /** Local-first Responses cache: render instantly, revalidate in the background. */
  async getCachedSubmissions(formId: string): Promise<{ rows: any[]; fresh: boolean } | null> {
    if (typeof window === 'undefined') return null;
    try {
      const { LocalEngine } = await import('@/lib/services/LocalEngine');
      const { getCurrentUserSnapshot } = await import('@/lib/data');
      const snap = getCurrentUserSnapshot();
      const uid = snap?.$id || snap?.id || 'guest';
      const key = `f_form_submissions_${uid}_${formId}`;
      const rows = await LocalEngine.cacheGet<any[]>(key);
      if (!Array.isArray(rows)) return null;
      // Within a minute the local copy is current; skip the database entirely.
      const freshRows = await LocalEngine.cacheGet<any[]>(key, 60_000);
      return { rows, fresh: Array.isArray(freshRows) };
    } catch {
      return null;
    }
  },

  async cacheSubmissions(formId: string, rows: any[]) {
    if (typeof window === 'undefined') return;
    try {
      const { LocalEngine } = await import('@/lib/services/LocalEngine');
      const { getCurrentUserSnapshot } = await import('@/lib/data');
      const snap = getCurrentUserSnapshot();
      const uid = snap?.$id || snap?.id || 'guest';
      await LocalEngine.cacheSet(`f_form_submissions_${uid}_${formId}`, rows);
    } catch {}
  },

  async updateSubmission(submissionId: string, data: any) {
    if (typeof window !== 'undefined') {
      const { updateFormSubmissionSecure } = await import('@/lib/actions/secure-ops/projects');
      return await updateFormSubmissionSecure(submissionId, data);
    }
    const { db } = await import('@/lib/db');
    const schema = await import('@/lib/db/schema');
    const { eq } = await import('drizzle-orm');
    await db
      .update(schema.formSubmissions)
      .set(data)
      .where(eq(schema.formSubmissions.id, submissionId));
    return { $id: submissionId, id: submissionId, ...data };
  },

  async deleteSubmission(submissionId: string) {
    if (typeof window !== 'undefined') {
      const { deleteFormSubmissionSecure } = await import('@/lib/actions/secure-ops/projects');
      return await deleteFormSubmissionSecure(submissionId);
    }
    const { db } = await import('@/lib/db');
    const schema = await import('@/lib/db/schema');
    const { eq } = await import('drizzle-orm');
    await db.delete(schema.formSubmissions).where(eq(schema.formSubmissions.id, submissionId));
    return { success: true };
  },

  async getCurrentUser() {
    const { getCurrentUser } = await import('@/lib/data');
    return getCurrentUser();
  },

  async batchTrashSubmissions(formId: string, submissionIds: string[]) {
    if (!submissionIds.length) return { success: true, count: 0 };
    const { batchTrashFormSubmissionsSecure } = await import('@/lib/actions/secure-ops/misc');
    return await batchTrashFormSubmissionsSecure(formId, submissionIds);
  },
};
