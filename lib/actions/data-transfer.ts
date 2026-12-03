'use server';

import { getActor } from '@/lib/actions/secure-ops/shared';
import { buildUserExport } from '@/lib/data-transfer/export';
import { normalizeExportCategories, type KylrixExportBundle } from '@/lib/data-transfer/format';

export type ExportUserDataInput = {
  jwt?: string;
  categories?: string[];
  workspaceId?: string | null;
};

export async function exportUserDataAction(
  input: ExportUserDataInput = {},
): Promise<{ success: true; bundle: KylrixExportBundle }> {
  const actor = await getActor(input.jwt);
  if (!actor?.$id) throw new Error('Unauthorized');

  const bundle = await buildUserExport({
    userId: actor.$id,
    categories: normalizeExportCategories(input.categories),
    workspaceId: input.workspaceId || null,
  });

  return { success: true, bundle };
}
