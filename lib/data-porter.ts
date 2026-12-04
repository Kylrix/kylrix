'use client';

/**
 * Compatibility adapter for the Porter UI.
 * Canonical export lives in the `exportUserDataAction` server action; import lives in
 * `lib/data-transfer/import.ts`. No server-side porter function exists anymore.
 */
import { exportUserDataAction } from '@/lib/actions/data-transfer';
import { DEFAULT_EXPORT_CATEGORIES } from '@/lib/data-transfer/format';

export interface PorterImportResult {
  success: boolean;
  summary: {
    foldersCreated?: number;
    credentialsCreated?: number;
    totpSecretsCreated?: number;
    errors?: number;
    skipped?: number;
    skippedExisting?: number;
    vaultFolders?: { created: number; reused: number; errors: number };
    vaultCredentials?: { created: number; reused: number; errors: number };
    vaultTotpSecrets?: { created: number; reused: number; errors: number };
    tags?: { created: number; reused: number; errors: number };
    notes?: { created: number; reused: number; errors: number };
    forms?: { created: number; reused: number; errors: number };
    tasks?: { created: number; reused: number; errors: number };
    events?: { created: number; reused: number; errors: number };
  };
  errors: string[];
}

export interface PorterExportResult {
  success: boolean;
  data: {
    version: number;
    format: string;
    exportedAt: string;
    userId: string;
    folders?: any[];
    credentials?: any[];
    totpSecrets?: any[];
    data?: {
      vault: { folders: any[]; credentials: any[]; totpSecrets: any[] };
      notes: { rows: any[]; tags: any[] };
      flow: { forms: any[]; tasks: any[]; events: any[] };
    };
  };
}

export async function porterImport(
  _userId: string,
  _format: 'bitwarden' | 'kylrixvault' | 'kylrixworkspace',
  _data: any,
): Promise<PorterImportResult> {
  throw new Error('Server-side import is unavailable; use the local importer.');
}

export async function porterExport(_userId: string): Promise<PorterExportResult> {
  const { bundle } = await exportUserDataAction({ categories: [...DEFAULT_EXPORT_CATEGORIES] });
  const vault = bundle.data.vault;
  return {
    success: true,
    data: {
      version: bundle.version,
      format: bundle.format,
      exportedAt: bundle.exportedAt,
      userId: bundle.userId,
      folders: vault.workspaces,
      credentials: vault.credentials,
      totpSecrets: vault.totpSecrets,
      data: {
        vault: {
          folders: vault.workspaces,
          credentials: vault.credentials,
          totpSecrets: vault.totpSecrets,
        },
        notes: { rows: bundle.data.notes, tags: [] },
        flow: { forms: bundle.data.forms, tasks: bundle.data.goals, events: bundle.data.events },
      },
    },
  };
}
