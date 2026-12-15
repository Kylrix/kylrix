import * as vscode from 'vscode';
import {
  CLI_PACKAGE,
  parseCliArgs,
  parseCliJson,
  resolveCliBinary,
  installCli,
  runCliCapture,
  type CliLocation,
  type InstallResult,
  type RunResult,
} from './cli';

interface StatusState {
  cli: CliLocation | null;
  error?: string;
  authenticated: boolean;
  displayName?: string;
  email?: string;
  apiUrl?: string;
  workspaceId?: string;
  mcpEndpoint?: string;
}

function workspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function terminalLaunch(cli: CliLocation, args: string[]): { shellPath: string; shellArgs: string[] } {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli.command)) {
    return {
      shellPath: process.env.ComSpec || 'cmd.exe',
      shellArgs: ['/d', '/c', cli.command, ...args],
    };
  }
  return { shellPath: cli.command, shellArgs: args };
}

function statusTreeItem(
  label: string,
  description: string,
  icon: string,
  command?: string,
  tooltip?: string,
): vscode.TreeItem {
  const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
  item.description = description;
  item.iconPath = new vscode.ThemeIcon(icon);
  if (tooltip) item.tooltip = tooltip;
  if (command) item.command = { title: label, command };
  return item;
}

function buildStatusItems(state: StatusState): vscode.TreeItem[] {
  const cliItem = statusTreeItem(
    'CLI',
    state.cli
      ? `${state.cli.source} · ${state.cli.command}`
      : state.error || 'Not installed',
    'terminal',
    'kylrix.installCli',
    state.cli ? `Kylrix CLI (${state.cli.source}): ${state.cli.command}` : state.error,
  );
  const accountItem = statusTreeItem(
    'Account',
    state.authenticated ? state.displayName || state.email || 'Signed in' : 'Not signed in',
    'account',
    'kylrix.login',
  );
  const serverItem = statusTreeItem('Server', state.apiUrl || '—', 'cloud');
  const workspaceItem = statusTreeItem(
    'Workspace',
    state.workspaceId || 'Personal',
    'folder',
  );
  const mcpItem = statusTreeItem(
    'MCP',
    state.mcpEndpoint || 'Run MCP Info',
    'plug',
    'kylrix.mcpInfo',
  );

  const actions = [
    statusTreeItem('Setup Agent (MCP)', 'Write MCP configs + instructions', 'rocket', 'kylrix.setupAgent'),
    statusTreeItem('Run CLI Command...', 'Mirror any kylrix command', 'terminal', 'kylrix.runCli'),
    statusTreeItem('Sync', 'Synchronize local-first data', 'sync', 'kylrix.sync'),
    statusTreeItem('Refresh', 'Reload CLI status', 'refresh', 'kylrix.refreshStatus'),
  ];

  return [cliItem, accountItem, serverItem, workspaceItem, mcpItem, ...actions];
}

function readSettings() {
  const config = vscode.workspace.getConfiguration('kylrix');
  return {
    cliPath: config.get<string>('cliPath', ''),
    autoInstallCli: config.get<boolean>('autoInstallCli', true),
  };
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('Kylrix');
  context.subscriptions.push(output);

  const logger = (line: string) => output.appendLine(`[kylrix] ${line}`);
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = 'kylrix.mcpInfo';
  statusBar.text = '$(shield) Kylrix';
  statusBar.tooltip = 'Kylrix CLI + MCP';
  statusBar.show();
  context.subscriptions.push(statusBar);

  let state: StatusState = { cli: null, authenticated: false };
  let pendingCli: Promise<CliLocation | null> | null = null;

  const getCli = async (autoInstall = true): Promise<CliLocation | null> => {
    const settings = readSettings();
    if (!autoInstall) {
      return resolveCliBinary({
        configuredPath: settings.cliPath,
        storageDir: context.globalStorageUri.fsPath,
        autoInstall: false,
        logger,
      });
    }
    if (!pendingCli) {
      pendingCli = resolveCliBinary({
        configuredPath: settings.cliPath,
        storageDir: context.globalStorageUri.fsPath,
        autoInstall: settings.autoInstallCli,
        logger,
      }).finally(() => {
        pendingCli = null;
      });
    }
    return pendingCli;
  };

  const loadStatus = async (): Promise<StatusState> => {
    let cli: CliLocation | null = null;
    try {
      cli = await getCli(true);
    } catch (err: any) {
      const message = err?.message || String(err);
      logger(`CLI resolution failed: ${message}`);
      return { cli: null, authenticated: false, error: message };
    }
    if (!cli) {
      return { cli: null, authenticated: false, error: 'Not installed' };
    }

    try {
      const res = await runCliCapture(cli, ['whoami', '--json'], {
        cwd: workspaceRoot(),
        timeoutMs: 12_000,
      });
      const parsed = parseCliJson<any>(res.stdout);
      if (res.code !== 0 || !parsed) {
        const message = (res.stderr || res.stdout).trim().slice(0, 300) || `whoami exited with ${res.code}`;
        return { cli, authenticated: false, error: message };
      }
      const authenticated =
        parsed.authenticated !== false &&
        Boolean(parsed.id || parsed.userId || parsed.email || parsed.username);
      const username = parsed.username ? `@${String(parsed.username).replace(/^@/, '')}` : undefined;
      return {
        cli,
        authenticated,
        displayName: parsed.name || username || parsed.email || parsed.id,
        email: parsed.email,
        apiUrl: parsed.apiUrl || parsed.server,
        workspaceId: parsed.workspaceId,
        mcpEndpoint: parsed.mcpEndpoint,
      };
    } catch (err: any) {
      const message = err?.message || String(err);
      logger(`Status probe failed: ${message}`);
      return { cli, authenticated: false, error: message };
    }
  };

  const updateStatusBar = () => {
    if (state.authenticated) {
      statusBar.text = `$(shield) Kylrix${state.workspaceId ? ' • ws' : ''}`;
      statusBar.tooltip = [
        `Account: ${state.displayName || state.email || 'Signed in'}`,
        `Server: ${state.apiUrl || '—'}`,
        `MCP: ${state.mcpEndpoint || '—'}`,
        'Click for MCP info',
      ].join('\n');
    } else {
      statusBar.text = '$(shield) Kylrix (Local)';
      statusBar.tooltip = state.error
        ? `Kylrix: ${state.error}`
        : 'Kylrix CLI is not signed in. Click for MCP info or run Login.';
    }
  };

  const emitter = new vscode.EventEmitter<vscode.TreeItem | undefined | void>();
  const provider: vscode.TreeDataProvider<vscode.TreeItem> = {
    onDidChangeTreeData: emitter.event,
    getTreeItem: (item) => item,
    getChildren: () => buildStatusItems(state),
  };
  context.subscriptions.push(
    emitter,
    vscode.window.registerTreeDataProvider('kylrix.view.status', provider),
  );

  const refreshStatus = async (announceError = false) => {
    state = await loadStatus();
    updateStatusBar();
    emitter.fire();
    if (announceError && state.error) {
      vscode.window.showWarningMessage(`Kylrix status: ${state.error}`);
    }
  };

  const getCliOrNotify = async (): Promise<CliLocation | null> => {
    try {
      const cli = await getCli(true);
      if (cli) return cli;
    } catch (err: any) {
      logger(`CLI install/resolve failed: ${err?.message || String(err)}`);
    }
    const message = await vscode.window.showErrorMessage(
      `Kylrix CLI is not installed and could not be installed automatically. Install Node.js/pnpm or set kylrix.cliPath, then run "${CLI_PACKAGE}" installation.`,
      'Install CLI',
    );
    if (message === 'Install CLI') {
      await vscode.commands.executeCommand('kylrix.installCli');
    }
    return null;
  };

  const runInTerminal = async (args: string[], label: string) => {
    const cli = await getCliOrNotify();
    if (!cli) return;
    const launch = terminalLaunch(cli, args);
    const terminal = vscode.window.createTerminal({
      name: `Kylrix ${label}`,
      cwd: workspaceRoot(),
      ...launch,
    });
    terminal.show();
  };

  const captureCli = async (
    args: string[],
    timeoutMs = 15_000,
  ): Promise<RunResult | null> => {
    const cli = await getCliOrNotify();
    if (!cli) return null;
    return runCliCapture(cli, args, { cwd: workspaceRoot(), timeoutMs });
  };

  const showCaptureError = (action: string, res: RunResult) => {
    const detail = (res.stderr || res.stdout).trim().slice(0, 500) || `exit code ${res.code}`;
    output.appendLine(`[kylrix] ${action} failed: ${detail}`);
    vscode.window.showErrorMessage(`Kylrix ${action} failed: ${detail}`);
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('kylrix.login', () => runInTerminal(['login'], 'Login')),
    vscode.commands.registerCommand('kylrix.logout', () => runInTerminal(['logout'], 'Logout')),
    vscode.commands.registerCommand('kylrix.setupAgent', async () => {
      const targets = [
        { label: 'Auto-detect', description: 'Detect installed coding tools in this workspace', target: 'auto' },
        { label: 'Claude', description: 'CLAUDE.md + .mcp.json', target: 'claude' },
        { label: 'Cursor', description: '.cursor/mcp.json', target: 'cursor' },
        { label: 'Gemini CLI', description: '.gemini/settings.json', target: 'gemini' },
        { label: 'Antigravity', description: '.gemini/settings.json', target: 'antigravity' },
        { label: 'VS Code', description: '.vscode/mcp.json', target: 'vscode' },
        { label: 'Windsurf', description: 'Codeium Windsurf MCP config', target: 'windsurf' },
      ];
      const choice = await vscode.window.showQuickPick(targets, {
        placeHolder: 'Select where to configure the Kylrix MCP server',
      });
      if (!choice) return;
      const args = ['setup', 'agent'];
      if (choice.target !== 'auto') args.push(choice.target);
      await runInTerminal(args, `Setup ${choice.label}`);
    }),
    vscode.commands.registerCommand('kylrix.mcpInfo', async () => {
      const res = await captureCli(['mcp', 'info', '--json']);
      if (!res) return;
      if (res.code !== 0) {
        showCaptureError('MCP info', res);
        return;
      }
      const parsed = parseCliJson<any>(res.stdout);
      output.appendLine('=== Kylrix MCP Info ===');
      output.appendLine(parsed ? JSON.stringify(parsed, null, 2) : res.stdout);
      output.show(true);
      if (parsed) {
        const authState = parsed.auth?.authenticated ? 'authenticated' : 'not signed in';
        vscode.window.showInformationMessage(
          `Kylrix MCP: ${parsed.endpoint || '—'} (${authState})`,
        );
      }
    }),
    vscode.commands.registerCommand('kylrix.mcpTools', async () => {
      const res = await captureCli(['mcp', 'tools', '--json'], 20_000);
      if (!res) return;
      if (res.code !== 0) {
        showCaptureError('MCP tools', res);
        return;
      }
      const parsed = parseCliJson<any>(res.stdout);
      const tools: any[] = Array.isArray(parsed?.tools) ? parsed.tools : [];
      output.appendLine(`=== Kylrix MCP Tools (${tools.length}) ===`);
      output.appendLine(parsed ? JSON.stringify(parsed, null, 2) : res.stdout);
      output.show(true);
      if (!tools.length) {
        vscode.window.showInformationMessage('No Kylrix MCP tools returned.');
        return;
      }
      const picked = await vscode.window.showQuickPick(
        tools.map((tool) => ({
          label: String(tool?.name || ''),
          description: String(tool?.description || '').slice(0, 120),
        })),
        { placeHolder: 'Select a tool to copy its name' },
      );
      if (picked) {
        await vscode.env.clipboard.writeText(picked.label);
        vscode.window.showInformationMessage(`Copied MCP tool name: ${picked.label}`);
      }
    }),
    vscode.commands.registerCommand('kylrix.whoami', async () => {
      const res = await captureCli(['whoami', '--json']);
      if (!res) return;
      if (res.code !== 0) {
        showCaptureError('whoami', res);
        return;
      }
      const parsed = parseCliJson<any>(res.stdout);
      output.appendLine('=== Kylrix Session ===');
      output.appendLine(parsed ? JSON.stringify(parsed, null, 2) : res.stdout);
      output.show(true);
      const label =
        parsed?.authenticated === false
          ? 'Not signed in'
          : parsed?.name || parsed?.email || parsed?.username || parsed?.id || 'Unknown';
      vscode.window.showInformationMessage(`Kylrix: ${label}`);
      await refreshStatus();
    }),
    vscode.commands.registerCommand('kylrix.sync', () => runInTerminal(['sync'], 'Sync')),
    vscode.commands.registerCommand('kylrix.runCli', async () => {
      const input = await vscode.window.showInputBox({
        prompt: 'Kylrix CLI arguments',
        placeHolder: 'ideas list --limit 10',
        ignoreFocusOut: true,
      });
      if (!input?.trim()) return;
      const normalized = input.trim().replace(/^kylrix\s+/i, '');
      let args: string[];
      try {
        args = parseCliArgs(normalized);
      } catch (err: any) {
        vscode.window.showErrorMessage(err?.message || String(err));
        return;
      }
      if (!args.length) return;
      await runInTerminal(args, args[0]);
    }),
    vscode.commands.registerCommand('kylrix.installCli', async () => {
      try {
        const result: InstallResult = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Installing ${CLI_PACKAGE}@latest...`,
            cancellable: false,
          },
          () =>
            installCli(context.globalStorageUri.fsPath, {
              logger,
            }),
        );
        output.appendLine(
          `Installed ${CLI_PACKAGE} via ${result.packageManager}: ${result.command}`,
        );
        if (result.output) output.appendLine(result.output.slice(0, 2000));
        vscode.window.showInformationMessage(`Kylrix CLI installed: ${result.command}`);
      } catch (err: any) {
        const message = err?.message || String(err);
        output.appendLine(`CLI install failed: ${message}`);
        vscode.window.showErrorMessage(`Failed to install Kylrix CLI: ${message}`);
      }
      await refreshStatus();
    }),
    vscode.commands.registerCommand('kylrix.refreshStatus', () => refreshStatus(true)),
  );

  let lastFocusRefresh = 0;
  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((windowState) => {
      if (!windowState.focused) return;
      const now = Date.now();
      if (now - lastFocusRefresh < 1500) return;
      lastFocusRefresh = now;
      void refreshStatus();
    }),
  );

  updateStatusBar();
  void refreshStatus();
}

export function deactivate(): void {}
