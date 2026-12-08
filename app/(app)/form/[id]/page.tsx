import React from 'react';
import { getPublicFormDataSecure } from '@/lib/actions/secure-ops/projects';
import PublicFormClient from './PublicFormClient';

/**
 * Server-rendered like the shared idea page: fetch the published form on the
 * server so the share link shows its content immediately, with no client-only
 * "inaccessible" race. Owners still revalidate drafts client-side with a JWT.
 */
export const dynamic = 'force-dynamic';

export default async function PublicFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialForm = await getPublicFormDataSecure(id).catch(() => null);
  return <PublicFormClient formId={id} initialForm={initialForm} />;
}
