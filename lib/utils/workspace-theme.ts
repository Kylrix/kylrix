export interface WorkspaceTheme {
  accentColor?: string;
  icon?: string;
}

export const WORKSPACE_ACCENT_PRESETS = [
  '#6366F1',
  '#EC4899',
  '#10B981',
  '#F59E0B',
  '#3B82F6',
  '#8B5CF6',
  '#EF4444',
  '#14B8A6',
];

export const WORKSPACE_ICON_PRESETS = [
  'sparkles',
  'briefcase',
  'home',
  'heart',
  'rocket',
  'code',
  'leaf',
  'zap',
];

const ACCENT_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Theme lives in the existing workspaces.metadata JSON column — no schema change needed. */
export function getWorkspaceTheme(workspace: any): WorkspaceTheme {
  try {
    const raw = workspace?.metadata;
    if (!raw) return {};
    const meta = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
    const accentColor =
      typeof meta?.accentColor === 'string' && ACCENT_RE.test(meta.accentColor)
        ? meta.accentColor
        : undefined;
    const icon = typeof meta?.icon === 'string' ? meta.icon : undefined;
    return { accentColor, icon };
  } catch {
    return {};
  }
}
