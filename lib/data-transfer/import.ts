'use client';

import type { ExportRow, KylrixExportBundle } from '@/lib/data-transfer/format';
import { bundleHasEncryptedContent, emptyExportCounts } from '@/lib/data-transfer/format';
import { stripTaskMarkers, type MarkdownSection } from '@/lib/data-transfer/markdown';

export type ImportProgress = (message: string, done: number, total: number) => void;

export type ImportSummary = {
  notes: number;
  goals: number;
  forms: number;
  events: number;
  secrets: number;
  codes: number;
  failed: number;
  errors: string[];
};

/**
 * Accepts both the universal export bundle and the older `kylrix-vault`
 * payloads (top-level arrays or nested `data.vault`).
 */
export function normalizeImportBundle(input: unknown): KylrixExportBundle | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, any>;
  const nested = raw.data && typeof raw.data === 'object' ? raw.data : null;
  const vault =
    nested?.vault ||
    (Array.isArray(raw.credentials) || Array.isArray(raw.totpSecrets) || Array.isArray(raw.workspaces)
      ? { credentials: raw.credentials, totpSecrets: raw.totpSecrets, workspaces: raw.workspaces }
      : null);
  if (!vault) return null;

  const counts = emptyExportCounts();
  const notes = Array.isArray(nested?.notes) ? nested.notes : Array.isArray(raw.notes) ? raw.notes : [];
  const goals = Array.isArray(nested?.goals) ? nested.goals : Array.isArray(raw.goals) ? raw.goals : [];
  const forms = Array.isArray(nested?.forms) ? nested.forms : Array.isArray(raw.forms) ? raw.forms : [];
  const events = Array.isArray(nested?.events) ? nested.events : Array.isArray(raw.events) ? raw.events : [];
  const credentials = Array.isArray(vault.credentials) ? vault.credentials : [];
  const totpSecrets = Array.isArray(vault.totpSecrets) ? vault.totpSecrets : [];
  const workspaces = Array.isArray(vault.workspaces) ? vault.workspaces : [];
  counts.notes = notes.length;
  counts.goals = goals.length;
  counts.forms = forms.length;
  counts.events = events.length;
  counts.secrets = credentials.length;
  counts.codes = totpSecrets.length;
  counts.workspaces = workspaces.length;

  return {
    format: 'kylrix-export',
    version: Number(raw.version) || 1,
    exportedAt: String(raw.exportedAt || new Date().toISOString()),
    userId: String(raw.userId || ''),
    plaintext: Boolean(raw.plaintext),
    encrypted: Boolean(raw.encrypted),
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    counts,
    data: {
      notes,
      goals,
      forms,
      events,
      vault: { credentials, totpSecrets, workspaces },
      profile: nested?.profile || raw.profile || null,
    },
  };
}

export function bundleNeedsSealing(bundle: KylrixExportBundle): boolean {
  const rows = [...bundle.data.vault.credentials, ...bundle.data.vault.totpSecrets];
  if (rows.length === 0) return false;
  return !bundleHasEncryptedContent(bundle);
}

function createId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return `${prefix}_${random.replace(/-/g, '').slice(0, 24)}`;
}

function emptySummary(): ImportSummary {
  return { notes: 0, goals: 0, forms: 0, events: 0, secrets: 0, codes: 0, failed: 0, errors: [] };
}

function cleanText(value: unknown, max = 20_000): string {
  if (value === undefined || value === null) return '';
  return String(value).slice(0, max);
}

async function importVaultRows(bundle: KylrixExportBundle, summary: ImportSummary, onProgress?: ImportProgress) {
  const { createCredential, createTotpSecret } = await import('@/lib/data');
  const credentials = bundle.data.vault.credentials || [];
  const codes = bundle.data.vault.totpSecrets || [];
  const total = credentials.length + codes.length;
  let done = 0;

  for (const row of credentials) {
    done += 1;
    onProgress?.('Importing secrets…', done, total);
    try {
      const id = createId('cred');
      await createCredential({ ...(row as ExportRow), id, $id: id });
      summary.secrets += 1;
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`Secret "${cleanText(row.name, 60) || 'Untitled'}": ${(error as Error).message}`);
    }
  }

  for (const row of codes) {
    done += 1;
    onProgress?.('Importing access codes…', done, total);
    try {
      const id = createId('totp');
      await createTotpSecret({ ...(row as ExportRow), id, $id: id });
      summary.codes += 1;
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`Access code "${cleanText(row.issuer, 60) || 'Untitled'}": ${(error as Error).message}`);
    }
  }
}

export async function importExportBundle(
  bundle: KylrixExportBundle,
  onProgress?: ImportProgress,
): Promise<ImportSummary> {
  const summary = emptySummary();
  const { createNote, createGoal, createForm, createEvent } = await import('@/lib/actions/client-ops');
  const rows = bundle.data;

  const total =
    (rows.notes?.length || 0) +
    (rows.goals?.length || 0) +
    (rows.forms?.length || 0) +
    (rows.events?.length || 0) +
    (rows.vault?.credentials?.length || 0) +
    (rows.vault?.totpSecrets?.length || 0);
  let done = 0;

  const step = (label: string) => {
    done += 1;
    onProgress?.(label, done, total);
  };

  for (const row of rows.notes || []) {
    step('Importing ideas…');
    try {
      const id = createId('note');
      await createNote({ ...(row as ExportRow), id, $id: id });
      summary.notes += 1;
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`Note "${cleanText(row.title, 60) || 'Untitled'}": ${(error as Error).message}`);
    }
  }

  for (const row of rows.goals || []) {
    step('Importing goals…');
    try {
      const id = createId('goal');
      await createGoal({ ...(row as ExportRow), id, $id: id });
      summary.goals += 1;
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`Goal "${cleanText(row.title, 60) || 'Untitled'}": ${(error as Error).message}`);
    }
  }

  for (const row of rows.forms || []) {
    step('Importing forms…');
    try {
      const id = createId('form');
      await createForm({ ...(row as ExportRow), id, $id: id });
      summary.forms += 1;
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`Form "${cleanText(row.title, 60) || 'Untitled'}": ${(error as Error).message}`);
    }
  }

  for (const row of rows.events || []) {
    step('Importing events…');
    try {
      const id = createId('event');
      await createEvent({ ...(row as ExportRow), id, $id: id });
      summary.events += 1;
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`Event "${cleanText(row.title, 60) || 'Untitled'}": ${(error as Error).message}`);
    }
  }

  // Vault import touches the network per row, so it reports its own progress.
  await importVaultRows(bundle, summary, onProgress);

  return summary;
}

export async function importMarkdownSections(
  sections: MarkdownSection[],
  onProgress?: ImportProgress,
): Promise<ImportSummary> {
  const summary = emptySummary();
  const { createNote, createGoal } = await import('@/lib/actions/client-ops');
  const selected = sections.filter((section) => section.suggestedKind !== 'skip');
  let done = 0;

  for (const section of selected) {
    done += 1;
    const kind = section.suggestedKind;
    onProgress?.(kind === 'goal' ? 'Importing goals…' : 'Importing notes…', done, selected.length);
    const title = (section.title || 'Imported note').trim().slice(0, 180);
    try {
      if (kind === 'goal') {
        const id = createId('goal');
        await createGoal({
          id,
          $id: id,
          title,
          description: stripTaskMarkers(section.body).slice(0, 20_000),
          status: 'todo',
          priority: 'medium',
          tags: ['imported'],
        });
        summary.goals += 1;
      } else {
        const id = createId('note');
        await createNote({
          id,
          $id: id,
          title,
          content: section.body,
          tags: ['imported'],
        });
        summary.notes += 1;
      }
    } catch (error) {
      summary.failed += 1;
      summary.errors.push(`"${cleanText(title, 60)}": ${(error as Error).message}`);
    }
  }

  return summary;
}
