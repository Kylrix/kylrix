export const EXPORT_CATEGORIES = [
  'notes',
  'goals',
  'forms',
  'events',
  'secrets',
  'codes',
  'workspaces',
  'profile',
] as const;

export type ExportCategory = (typeof EXPORT_CATEGORIES)[number];

export const EXPORT_CATEGORY_META: Record<ExportCategory, { label: string; description: string }> = {
  notes: { label: 'Ideas', description: 'Every idea you have written.' },
  goals: { label: 'Goals & Tasks', description: 'Goals, tasks, priorities, and due dates.' },
  forms: { label: 'Forms', description: 'Form definitions and their settings.' },
  events: { label: 'Events', description: 'Calendar events and schedules.' },
  secrets: { label: 'Secrets', description: 'Saved logins, cards, and secure notes.' },
  codes: { label: 'Access Codes', description: 'Two-factor (TOTP) authenticator codes.' },
  workspaces: { label: 'Workspaces', description: 'Workspace names and descriptions.' },
  profile: { label: 'Profile', description: 'Your account name, email, and username.' },
};

export const DEFAULT_EXPORT_CATEGORIES: ExportCategory[] = [...EXPORT_CATEGORIES];

export const KYLRIX_EXPORT_FORMAT = 'kylrix-export';
export const KYLRIX_EXPORT_VERSION = 1;

export type ExportRow = Record<string, unknown>;

export type VaultExportBlock = {
  workspaces: ExportRow[];
  credentials: ExportRow[];
  totpSecrets: ExportRow[];
};

export type KylrixExportBundle = {
  format: typeof KYLRIX_EXPORT_FORMAT;
  version: number;
  exportedAt: string;
  userId: string;
  plaintext: boolean;
  encrypted: boolean;
  categories: ExportCategory[];
  counts: Record<ExportCategory, number>;
  data: {
    notes: ExportRow[];
    goals: ExportRow[];
    forms: ExportRow[];
    events: ExportRow[];
    vault: VaultExportBlock;
    profile: ExportRow | null;
  };
};

export function normalizeExportCategories(input: unknown): ExportCategory[] {
  if (!Array.isArray(input) || input.length === 0) return [...DEFAULT_EXPORT_CATEGORIES];
  const allowed = new Set<string>(EXPORT_CATEGORIES);
  const picked = input
    .map((value) => String(value || '').trim().toLowerCase())
    .map((value) => (value === 'ideas' ? 'notes' : value))
    .filter((value): value is ExportCategory => allowed.has(value));
  return picked.length > 0 ? Array.from(new Set(picked)) : [...DEFAULT_EXPORT_CATEGORIES];
}

function isCipherLike(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 24) return false;
  return /^[A-Za-z0-9+/_=-]+$/.test(trimmed);
}

export function bundleHasEncryptedContent(bundle: Pick<KylrixExportBundle, 'data'>): boolean {
  const credentials = bundle.data?.vault?.credentials || [];
  const codes = bundle.data?.vault?.totpSecrets || [];
  for (const row of [...credentials, ...codes]) {
    if (row && typeof row === 'object' && typeof (row as ExportRow).dek === 'string' && String((row as ExportRow).dek).trim()) {
      return true;
    }
  }
  return (
    credentials.some((row) => isCipherLike((row as ExportRow)?.password) || isCipherLike((row as ExportRow)?.name)) ||
    codes.some((row) => isCipherLike((row as ExportRow)?.secretKey))
  );
}

export function exportFileName(bundle: KylrixExportBundle, options: { encrypted: boolean; date?: Date }): string {
  const date = options.date || new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const suffix = options.encrypted ? '_encrypted' : '';
  const scope = bundle.categories.length === EXPORT_CATEGORIES.length ? 'all' : bundle.categories.join('-');
  return `kylrix_export_${scope}_${stamp}${suffix}.json`;
}

export function isKylrixExportBundle(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const bundle = value as Record<string, unknown>;
  if (bundle.format === KYLRIX_EXPORT_FORMAT) return true;
  if (bundle.format === 'kylrix-vault') return true;
  return Boolean(bundle.data && typeof bundle.data === 'object' && (bundle.data as any).vault);
}

export function emptyExportCounts(): Record<ExportCategory, number> {
  return {
    notes: 0,
    goals: 0,
    forms: 0,
    events: 0,
    secrets: 0,
    codes: 0,
    workspaces: 0,
    profile: 0,
  };
}
