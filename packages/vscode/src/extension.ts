import * as vscode from 'vscode';
import { StatusTreeProvider } from './views/status';
import { IdeasTreeProvider } from './views/ideas';
import { GoalsTreeProvider } from './views/goals';
import { VaultTreeProvider } from './views/vault';
import { TotpTreeProvider } from './views/totp';
import { EventsTreeProvider } from './views/events';
import { ChatsTreeProvider } from './views/chats';
import { AgentsTreeProvider } from './views/agents';
import { TrashTreeProvider } from './views/trash';
import { WorkspacesTreeProvider } from './views/workspaces';

import {
  loginCommand,
  loginWithApiKey,
  loginWithBrowser,
  logoutCommand,
  whoamiCommand,
  switchAccountCommand,
  switchServerCommand,
  switchWorkspaceCommand,
} from './commands/auth';
import { createNoteCommand, openNoteCommand, editNoteCommand, deleteNoteCommand } from './commands/notes';
import { createGoalCommand, updateGoalProgressCommand } from './commands/goals';
import {
  unlockVaultCommand,
  lockVaultCommand,
  createSecretCommand,
  pullEnvCommand,
  pushEnvCommand,
} from './commands/vault';
import { copyTotpCodeCommand, addTotpCommand } from './commands/totp';
import { globalSearchCommand } from './commands/search';
import {
  listWorkspacesCommand,
  createWorkspaceCommand,
  updateWorkspaceCommand,
  deleteWorkspaceCommand,
  pickAndSwitchWorkspaceCommand,
  switchWorkspaceById,
  listWorkspaceCollaboratorsCommand,
  inviteWorkspaceCollaboratorCommand,
} from './commands/workspaces';
import {
  listSharedWithMeCommand,
  inviteCollaboratorCommand,
  respondCollaboratorCommand,
  removeCollaboratorCommand,
} from './commands/collaborators';
import { listObjectsCommand, listIdentitiesCommand } from './commands/graph';
import {
  billingStatusCommand,
  listBillingCoinsCommand,
  checkoutBillingCommand,
  claimCouponCommand,
} from './commands/billing';
import {
  listTagsCommand,
  createTagCommand,
  deleteTagCommand,
  listTrashCommand,
  restoreTrashCommand,
  purgeTrashCommand,
  exportDataCommand,
} from './commands/data';
import { createEventCommand, listEventsCommand, deleteEventCommand } from './commands/events';
import {
  createFormCommand,
  deleteFormCommand,
  createFlowCommand,
  deleteFlowCommand,
  shareResourceCommand,
} from './commands/forms-flows';
import { openChatCommand, sendChatMessageCommand, manageChatChannelsCommand } from './commands/chats';
import {
  listAgentSessionsCommand,
  startAgentSessionCommand,
  deleteAgentSessionCommand,
} from './commands/agents';
import { syncCommand, connectWorkspaceCommand, autoSyncOnStartup } from './commands/sync';
import { resolveEnvironment } from '@/packages/cli/src/config';
import { hasAuth } from '@/packages/cli/src/client';
import { validateAgentTokenInput } from '@/lib/security/zero-knowledge';

let statusBarItem: vscode.StatusBarItem;

export function activate(context: vscode.ExtensionContext) {
  console.log('[Kylrix] Activating Kylrix VS Code Extension...');

  // 1. Initialize Tree Data Providers
  const statusProvider = new StatusTreeProvider();
  const ideasProvider = new IdeasTreeProvider();
  const goalsProvider = new GoalsTreeProvider();
  const vaultProvider = new VaultTreeProvider();
  const totpProvider = new TotpTreeProvider();
  const eventsProvider = new EventsTreeProvider();
  const chatsProvider = new ChatsTreeProvider();
  const agentsProvider = new AgentsTreeProvider();
  const trashProvider = new TrashTreeProvider();
  const workspacesProvider = new WorkspacesTreeProvider();

  const refreshAllViews = () => {
    statusProvider.refresh();
    ideasProvider.refresh();
    goalsProvider.refresh();
    vaultProvider.refresh();
    totpProvider.refresh();
    eventsProvider.refresh();
    chatsProvider.refresh();
    agentsProvider.refresh();
    trashProvider.refresh();
    workspacesProvider.refresh();
    updateStatusBar();
  };

  // 2. Register Views
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('kylrix.view.status', statusProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.ideas', ideasProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.goals', goalsProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.vault', vaultProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.totp', totpProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.events', eventsProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.chats', chatsProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.agents', agentsProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.trash', trashProvider),
    vscode.window.registerTreeDataProvider('kylrix.view.workspaces', workspacesProvider)
  );

  // 3. Register Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('kylrix.refreshViews', refreshAllViews),
    vscode.commands.registerCommand('kylrix.login', () => loginCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.loginWithApiKey', () =>
      loginWithApiKey(refreshAllViews).catch((err: any) =>
        vscode.window.showErrorMessage(`API key login failed: ${err?.message || String(err)}`)
      )
    ),
    vscode.commands.registerCommand('kylrix.loginWithBrowser', () =>
      loginWithBrowser(refreshAllViews).catch((err: any) =>
        vscode.window.showErrorMessage(`Browser login failed: ${err?.message || String(err)}`)
      )
    ),
    vscode.commands.registerCommand('kylrix.logout', () => logoutCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.whoami', whoamiCommand),
    vscode.commands.registerCommand('kylrix.switchAccount', () => switchAccountCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.switchServer', () => switchServerCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.switchWorkspace', () => switchWorkspaceCommand(refreshAllViews)),

    vscode.commands.registerCommand('kylrix.createNote', () => createNoteCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.openNote', (id?: string) => openNoteCommand(id)),
    vscode.commands.registerCommand('kylrix.editNote', (id?: string) => editNoteCommand(id, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.deleteNote', (id?: string) => deleteNoteCommand(id, refreshAllViews)),

    vscode.commands.registerCommand('kylrix.createGoal', () => createGoalCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.updateGoalProgress', (id?: string) => updateGoalProgressCommand(id, refreshAllViews)),

    vscode.commands.registerCommand('kylrix.unlockVault', unlockVaultCommand),
    vscode.commands.registerCommand('kylrix.lockVault', lockVaultCommand),
    vscode.commands.registerCommand('kylrix.createSecret', () => createSecretCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.pullEnv', (id?: string) => pullEnvCommand(id)),
    vscode.commands.registerCommand('kylrix.pushEnv', () => pushEnvCommand(refreshAllViews)),

    vscode.commands.registerCommand('kylrix.copyTotpCode', (id?: string) => copyTotpCodeCommand(id)),
    vscode.commands.registerCommand('kylrix.addTotp', () => addTotpCommand(refreshAllViews)),

    vscode.commands.registerCommand('kylrix.search', globalSearchCommand),
    vscode.commands.registerCommand('kylrix.sync', () => syncCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.connectWorkspace', () => connectWorkspaceCommand(refreshAllViews)),

    vscode.commands.registerCommand('kylrix.copyAgentKey', () => copyAgentKeyCommand()),
    vscode.commands.registerCommand('kylrix.injectTerminalSecrets', () => injectTerminalSecretsCommand()),

    vscode.commands.registerCommand('kylrix.workspaces.list', () => listWorkspacesCommand()),
    vscode.commands.registerCommand('kylrix.workspaces.create', () => createWorkspaceCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.workspaces.update', (arg?: any) => updateWorkspaceCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.workspaces.delete', (arg?: any) => deleteWorkspaceCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.workspaces.switch', () => pickAndSwitchWorkspaceCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.workspaces.switchById', (id?: any) => switchWorkspaceById(id, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.workspaces.invite', (arg?: any) => inviteWorkspaceCollaboratorCommand(arg)),
    vscode.commands.registerCommand('kylrix.workspaces.collaborators', (arg?: any) => listWorkspaceCollaboratorsCommand(arg)),

    vscode.commands.registerCommand('kylrix.collaborators.list', () => listSharedWithMeCommand()),
    vscode.commands.registerCommand('kylrix.collaborators.invite', () => inviteCollaboratorCommand()),
    vscode.commands.registerCommand('kylrix.collaborators.respond', () => respondCollaboratorCommand()),
    vscode.commands.registerCommand('kylrix.collaborators.remove', () => removeCollaboratorCommand()),

    vscode.commands.registerCommand('kylrix.objects.list', () => listObjectsCommand()),
    vscode.commands.registerCommand('kylrix.identities.list', () => listIdentitiesCommand()),

    vscode.commands.registerCommand('kylrix.billing.status', () => billingStatusCommand()),
    vscode.commands.registerCommand('kylrix.billing.coins', () => listBillingCoinsCommand()),
    vscode.commands.registerCommand('kylrix.billing.checkout', () => checkoutBillingCommand()),
    vscode.commands.registerCommand('kylrix.billing.coupon', () => claimCouponCommand()),

    vscode.commands.registerCommand('kylrix.tags.list', () => listTagsCommand()),
    vscode.commands.registerCommand('kylrix.tags.create', () => createTagCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.tags.delete', (arg?: any) => deleteTagCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.trash.list', () => listTrashCommand()),
    vscode.commands.registerCommand('kylrix.trash.restore', (arg?: any) => restoreTrashCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.trash.purge', (arg?: any) => purgeTrashCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.data.export', () => exportDataCommand()),

    vscode.commands.registerCommand('kylrix.events.list', () => listEventsCommand()),
    vscode.commands.registerCommand('kylrix.events.create', () => createEventCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.createEvent', () => createEventCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.events.delete', (arg?: any) => deleteEventCommand(arg, refreshAllViews)),

    vscode.commands.registerCommand('kylrix.forms.create', () => createFormCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.forms.delete', (arg?: any) => deleteFormCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.flows.create', () => createFlowCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.flows.delete', (arg?: any) => deleteFlowCommand(arg, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.share', () => shareResourceCommand()),

    vscode.commands.registerCommand('kylrix.chats.open', (id?: any) => openChatCommand(typeof id === 'string' ? id : id?.chatId, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.chats.send', (id?: any) => sendChatMessageCommand(typeof id === 'string' ? id : id?.chatId, refreshAllViews)),
    vscode.commands.registerCommand('kylrix.chats.channels', (id?: any) => manageChatChannelsCommand(typeof id === 'string' ? id : id?.chatId)),

    vscode.commands.registerCommand('kylrix.agents.list', () => listAgentSessionsCommand()),
    vscode.commands.registerCommand('kylrix.agents.start', () => startAgentSessionCommand(refreshAllViews)),
    vscode.commands.registerCommand('kylrix.agents.delete', (arg?: any) => deleteAgentSessionCommand(typeof arg === 'string' ? arg : arg?.itemId, refreshAllViews))
  );

  // 4. Register Status Bar Item
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'kylrix.whoami';
  context.subscriptions.push(statusBarItem);
  updateStatusBar();

  // 5. Connect Workspace context automatically if folder opened
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    connectWorkspaceCommand(refreshAllViews);
  }
  autoSyncOnStartup(refreshAllViews);

  console.log('[Kylrix] Kylrix Extension successfully activated.');
}

function updateStatusBar() {
  if (!statusBarItem) return;
  try {
    const env = resolveEnvironment();
    const isAuthed = hasAuth();
    const ws = env.workspaceId ? ` [ws:${env.workspaceId}]` : '';
    statusBarItem.text = `$(shield) Kylrix${ws}`;
    statusBarItem.tooltip = `Server: ${env.apiUrl}\nStatus: ${isAuthed ? 'Logged In' : 'Local Mode'}\nClick to view identity`;
    statusBarItem.show();
  } catch {
    statusBarItem.hide();
  }
}

export function deactivate() {
  console.log('[Kylrix] Kylrix Extension deactivated.');
}

export async function copyAgentKeyCommand() {
  const key = await vscode.window.showInputBox({
    prompt: 'Paste your Kylrix agent key to copy it',
    placeHolder: 'kyl_aet_…',
    password: true,
    ignoreFocusOut: true,
    validateInput: validateAgentTokenInput,
  });
  if (!key) return;
  await vscode.env.clipboard.writeText(key.trim());
  vscode.window.showInformationMessage('Agent key copied.');
}

export async function injectTerminalSecretsCommand() {
  const token = await vscode.window.showInputBox({
    prompt: 'Paste your Kylrix agent key',
    placeHolder: 'kyl_aet_…',
    password: true,
    ignoreFocusOut: true,
    validateInput: validateAgentTokenInput,
  });
  if (!token) return;
  // Always create a new transient terminal: env cannot be added to an existing
  // terminal without typing the secret into scrollback and shell history.
  const terminal = vscode.window.createTerminal({
    name: 'Kylrix Agent',
    env: { KYLRIX_AGENT_KEY: token.trim() },
    isTransient: true,
  });
  terminal.show();
  vscode.window.showInformationMessage(
    'Opened a new Kylrix terminal with your agent key loaded. The key is not shown in the terminal.'
  );
}
