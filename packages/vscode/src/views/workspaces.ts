import * as vscode from 'vscode';
import { getClient, hasAuth } from '@/packages/cli/src/client';
import { loadConfig } from '@/packages/cli/src/config';

export class WorkspaceTreeItem extends vscode.TreeItem {
  constructor(
    public readonly workspaceId: string,
    public readonly title: string,
    public readonly subtitle: string,
    public readonly isActive: boolean,
    public readonly isPersonal: boolean = false,
  ) {
    super(title, vscode.TreeItemCollapsibleState.None);
    this.description = subtitle;
    this.tooltip = `${title}\n${subtitle}${isActive ? '\nActive workspace' : ''}`;
    this.iconPath = new vscode.ThemeIcon(
      isActive ? 'check' : isPersonal ? 'account' : 'briefcase',
    );
    this.contextValue = isPersonal ? 'workspacePersonal' : 'workspaceItem';
    this.command = isPersonal
      ? { command: 'kylrix.workspaces.switchById', title: 'Use personal workspace', arguments: [] }
      : { command: 'kylrix.workspaces.switchById', title: 'Switch workspace', arguments: [workspaceId] };
  }
}

export class WorkspacesTreeProvider implements vscode.TreeDataProvider<WorkspaceTreeItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<WorkspaceTreeItem | undefined | void> =
    new vscode.EventEmitter<WorkspaceTreeItem | undefined | void>();
  readonly onDidChangeTreeData: vscode.Event<WorkspaceTreeItem | undefined | void> =
    this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: WorkspaceTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: WorkspaceTreeItem): Promise<WorkspaceTreeItem[]> {
    if (element) return [];

    if (!hasAuth()) {
      return [
        new WorkspaceTreeItem('auth', 'Login to load workspaces', 'Run "Kylrix: Login / Pair Device"', false),
      ];
    }

    try {
      const client = getClient();
      const res = await client.workspaces.list(100);
      const activeId = loadConfig().workspaceId;
      const items: WorkspaceTreeItem[] = [
        new WorkspaceTreeItem('__personal__', 'Personal workspace', 'No workspace filter', !activeId, true),
      ];
      for (const w of res.items || []) {
        const isActive = activeId === w.id;
        items.push(
          new WorkspaceTreeItem(
            w.id,
            w.title || w.name || w.id,
            [w.isAgentic ? 'agentic' : '', w.summary || w.description || ''].filter(Boolean).join(' · ') || w.id,
            isActive,
          ),
        );
      }
      return items;
    } catch (err: any) {
      return [new WorkspaceTreeItem('err', 'Unable to load workspaces', err?.message || String(err), false)];
    }
  }
}
