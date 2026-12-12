'use server';

import { submitFormResponse } from '@/lib/services/form-responses';

// Server-action boundary so client-reachable service modules never pull the
// `after` import from form-responses into a client bundle.
export async function submitFormResponseAction(input: {
  formId: string;
  payload: string | Record<string, unknown>;
  submitterId?: string | null;
  status?: string;
  metadata?: string | Record<string, unknown> | null;
}) {
  return submitFormResponse(input);
}
