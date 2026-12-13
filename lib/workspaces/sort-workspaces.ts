export interface SortableWorkspaceItem {
  id: string;
  isPersonal?: boolean;
  title?: string | null;
  name?: string | null;
  [key: string]: any;
}

function workspaceLabel(workspace: SortableWorkspaceItem): string {
  return String(workspace.title || workspace.name || workspace.id || '');
}

/** Case-insensitive A→Z, stable on ties. */
function compareWorkspaces(a: SortableWorkspaceItem, b: SortableWorkspaceItem): number {
  const byLabel = workspaceLabel(a).localeCompare(workspaceLabel(b), undefined, {
    sensitivity: 'base',
    numeric: true,
  });
  if (byLabel !== 0) return byLabel;
  return a.id.localeCompare(b.id);
}

/**
 * Sorts workspaces so that:
 * 1. The active workspace displays at the very top (index 0).
 * 2. The personal workspace is pinned second, unless it is already active.
 * 3. Everything else is alphabetical (case-insensitive) by title, then id.
 */
export function sortWorkspacesByActive<T extends SortableWorkspaceItem>(
  workspaces: T[],
  activeWorkspaceId: string,
  personalWorkspaceId: string
): T[] {
  if (!workspaces || workspaces.length === 0) return [];

  const activeItem = workspaces.find(
    (w) =>
      w.id === activeWorkspaceId ||
      (Boolean(w.isPersonal) && (activeWorkspaceId === personalWorkspaceId || activeWorkspaceId === 'personal' || activeWorkspaceId === 'guest'))
  );

  const personalItem = workspaces.find(
    (w) => Boolean(w.isPersonal) || w.id === personalWorkspaceId
  );

  const rest = workspaces
    .filter((w) => {
      if (activeItem && w.id === activeItem.id) return false;
      if (personalItem && w.id === personalItem.id) return false;
      return true;
    })
    .sort(compareWorkspaces);

  const sorted: T[] = [];

  if (activeItem) {
    sorted.push(activeItem);
  }

  if (personalItem && (!activeItem || personalItem.id !== activeItem.id)) {
    sorted.push(personalItem);
  }

  sorted.push(...rest);
  return sorted;
}
