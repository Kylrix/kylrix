"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode = __toESM(require("vscode"), 1);

// src/cli.ts
var fs = __toESM(require("fs"), 1);
var os = __toESM(require("os"), 1);
var path = __toESM(require("path"), 1);
var import_node_child_process = require("child_process");
var CLI_PACKAGE = "@kylrix/cli";
function commandCandidates(name, platform) {
  if (platform !== "win32") return [name];
  const pathext = (process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").map((ext) => ext.trim()).filter(Boolean);
  const lower = name.toLowerCase();
  const names = pathext.some((ext) => lower.endsWith(ext.toLowerCase())) ? [name] : [name, ...pathext.map((ext) => `${name}${ext.toLowerCase()}`)];
  return [...new Set(names)];
}
function findExecutableOnPath(name, envPath = process.env.PATH || "", platform = process.platform) {
  if (!name.trim()) return null;
  if (name.includes("/") || name.includes("\\")) {
    try {
      if (fs.statSync(name).isFile()) return name;
    } catch {
    }
    return null;
  }
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  const names = commandCandidates(name, platform);
  for (const dir of dirs) {
    for (const candidateName of names) {
      const candidate = path.join(dir, candidateName);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
      }
    }
  }
  return null;
}
function managedCliDir(storageDir) {
  return path.join(storageDir, "cli");
}
function managedCliCommand(storageDir, platform = process.platform) {
  const binName = platform === "win32" ? "kylrix.cmd" : "kylrix";
  return path.join(managedCliDir(storageDir), "node_modules", ".bin", binName);
}
function resolveExecutable(command, envPath, platform) {
  if (command.includes("/") || command.includes("\\")) return command;
  const resolved = findExecutableOnPath(command, envPath, platform);
  if (resolved) return resolved;
  return platform === "win32" && !/\.(exe|cmd|bat)$/i.test(command) ? `${command}.cmd` : command;
}
function needsShell(command, platform) {
  return platform === "win32" && /\.(cmd|bat)$/i.test(command);
}
function runProcess(file, args, options = {}) {
  return new Promise((resolve) => {
    (0, import_node_child_process.execFile)(
      file,
      args,
      {
        cwd: options.cwd,
        env: options.env ?? process.env,
        timeout: options.timeoutMs ?? 3e4,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        shell: needsShell(file, process.platform)
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ code: 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
          return;
        }
        const rawCode = error.code;
        resolve({
          code: typeof rawCode === "number" ? rawCode : 1,
          stdout: String(stdout ?? ""),
          stderr: String(stderr ?? (error.message || error))
        });
      }
    );
  });
}
function installArgsFor(pm, cliDir) {
  if (pm === "pnpm") {
    const packageJson = path.join(cliDir, "package.json");
    if (!fs.existsSync(packageJson)) {
      fs.writeFileSync(packageJson, JSON.stringify({ private: true }, null, 2) + "\n", "utf-8");
    }
    return ["--dir", cliDir, "add", `${CLI_PACKAGE}@latest`];
  }
  return ["install", "--prefix", cliDir, "--no-fund", "--no-audit", `${CLI_PACKAGE}@latest`];
}
async function installCli(storageDir, opts = {}) {
  const platform = opts.platform ?? process.platform;
  const envPath = opts.envPath ?? process.env.PATH ?? "";
  const cliDir = managedCliDir(storageDir);
  fs.mkdirSync(cliDir, { recursive: true });
  const pnpmPath = findExecutableOnPath("pnpm", envPath, platform);
  const npmPath = findExecutableOnPath("npm", envPath, platform);
  const order = opts.prefer === "npm" ? ["npm", "pnpm"] : opts.prefer === "pnpm" ? ["pnpm", "npm"] : ["pnpm", "npm"];
  const available = order.filter((pm) => pm === "pnpm" ? pnpmPath : npmPath);
  if (!available.length) {
    throw new Error("Neither pnpm nor npm was found on PATH. Install Node.js or set kylrix.cliPath.");
  }
  const failures = [];
  for (const pm of available) {
    const executable = resolveExecutable(pm, envPath, platform);
    const args = installArgsFor(pm, cliDir);
    opts.logger?.(`Installing ${CLI_PACKAGE}@latest via ${pm}...`);
    const result = await runProcess(executable, args, {
      env: { ...process.env, PATH: envPath },
      timeoutMs: 18e4
    });
    if (result.code === 0) {
      const command = managedCliCommand(storageDir, platform);
      if (!fs.existsSync(command)) {
        throw new Error(`Installed ${CLI_PACKAGE} but did not find the managed binary at ${command}`);
      }
      return {
        command,
        packageManager: pm,
        output: `${result.stdout}${result.stderr}`.trim()
      };
    }
    const message = `${pm} exited with code ${result.code}: ${(result.stderr || result.stdout).trim()}`;
    failures.push(message);
    opts.logger?.(message);
  }
  throw new Error(`Failed to install ${CLI_PACKAGE}: ${failures.join(" | ")}`);
}
function expandConfiguredPath(raw) {
  if (raw === "~") return os.homedir();
  if (raw.startsWith("~/") || raw.startsWith("~\\")) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return raw;
}
async function resolveCliBinary(opts) {
  const platform = opts.platform ?? process.platform;
  const envPath = opts.envPath ?? process.env.PATH ?? "";
  const configured = opts.configuredPath?.trim();
  if (configured) {
    const expanded = expandConfiguredPath(configured);
    if (expanded.includes("/") || expanded.includes("\\") || path.isAbsolute(expanded)) {
      if (fs.existsSync(expanded)) {
        return { command: expanded, source: "config" };
      }
      opts.logger?.(`Configured kylrix.cliPath does not exist: ${expanded}`);
    } else {
      const onPath = findExecutableOnPath(expanded, envPath, platform);
      if (onPath) return { command: onPath, source: "config" };
      opts.logger?.(`Configured kylrix.cliPath was not found on PATH: ${configured}`);
    }
  }
  const pathBinary = findExecutableOnPath("kylrix", envPath, platform);
  if (pathBinary) return { command: pathBinary, source: "path" };
  const managed = managedCliCommand(opts.storageDir, platform);
  if (fs.existsSync(managed)) return { command: managed, source: "managed" };
  if (opts.autoInstall === false) return null;
  opts.logger?.(`Kylrix CLI not found; installing ${CLI_PACKAGE}@latest into extension storage...`);
  const install = opts.install ?? ((dir) => installCli(dir, { envPath, platform, logger: opts.logger }));
  const result = await install(opts.storageDir);
  const installed = fs.existsSync(result.command) ? result.command : managedCliCommand(opts.storageDir, platform);
  return { command: installed, source: "managed" };
}
async function runCliCapture(cli, args, options = {}) {
  const env2 = {
    ...options.env ?? process.env,
    KYLRIX_NO_AUTO_UPDATE: "1"
  };
  return runProcess(cli.command, args, {
    cwd: options.cwd,
    env: env2,
    timeoutMs: options.timeoutMs ?? 15e3
  });
}
function parseCliArgs(input) {
  const args = [];
  let current = "";
  let quote = null;
  let started = false;
  const flush = () => {
    if (started) {
      args.push(current);
      current = "";
      started = false;
    }
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && i + 1 < input.length) {
        current += input[++i];
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
      continue;
    }
    if (/\s/.test(ch)) {
      flush();
      continue;
    }
    if (ch === "\\" && i + 1 < input.length) {
      current += input[++i];
      started = true;
      continue;
    }
    current += ch;
    started = true;
  }
  if (quote) throw new Error("Unterminated quote in CLI arguments");
  flush();
  return args;
}
function parseCliJson(stdout) {
  const text = stdout.trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// src/extension.ts
function workspaceRoot() {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}
function terminalLaunch(cli, args) {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(cli.command)) {
    return {
      shellPath: process.env.ComSpec || "cmd.exe",
      shellArgs: ["/d", "/c", cli.command, ...args]
    };
  }
  return { shellPath: cli.command, shellArgs: args };
}
function statusTreeItem(label, description, icon, command, tooltip) {
  const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
  item.description = description;
  item.iconPath = new vscode.ThemeIcon(icon);
  if (tooltip) item.tooltip = tooltip;
  if (command) item.command = { title: label, command };
  return item;
}
function buildStatusItems(state) {
  const cliItem = statusTreeItem(
    "CLI",
    state.cli ? `${state.cli.source} \xB7 ${state.cli.command}` : state.error || "Not installed",
    "terminal",
    "kylrix.installCli",
    state.cli ? `Kylrix CLI (${state.cli.source}): ${state.cli.command}` : state.error
  );
  const accountItem = statusTreeItem(
    "Account",
    state.authenticated ? state.displayName || state.email || "Signed in" : "Not signed in",
    "account",
    "kylrix.login"
  );
  const serverItem = statusTreeItem("Server", state.apiUrl || "\u2014", "cloud");
  const workspaceItem = statusTreeItem(
    "Workspace",
    state.workspaceId || "Personal",
    "folder"
  );
  const mcpItem = statusTreeItem(
    "MCP",
    state.mcpEndpoint || "Run MCP Info",
    "plug",
    "kylrix.mcpInfo"
  );
  const actions = [
    statusTreeItem("Setup Agent (MCP)", "Write MCP configs + instructions", "rocket", "kylrix.setupAgent"),
    statusTreeItem("Run CLI Command...", "Mirror any kylrix command", "terminal", "kylrix.runCli"),
    statusTreeItem("Sync", "Synchronize local-first data", "sync", "kylrix.sync"),
    statusTreeItem("Refresh", "Reload CLI status", "refresh", "kylrix.refreshStatus")
  ];
  return [cliItem, accountItem, serverItem, workspaceItem, mcpItem, ...actions];
}
function readSettings() {
  const config = vscode.workspace.getConfiguration("kylrix");
  return {
    cliPath: config.get("cliPath", ""),
    autoInstallCli: config.get("autoInstallCli", true)
  };
}
function activate(context) {
  const output = vscode.window.createOutputChannel("Kylrix");
  context.subscriptions.push(output);
  const logger = (line) => output.appendLine(`[kylrix] ${line}`);
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "kylrix.mcpInfo";
  statusBar.text = "$(shield) Kylrix";
  statusBar.tooltip = "Kylrix CLI + MCP";
  statusBar.show();
  context.subscriptions.push(statusBar);
  let state = { cli: null, authenticated: false };
  let pendingCli = null;
  const getCli = async (autoInstall = true) => {
    const settings = readSettings();
    if (!autoInstall) {
      return resolveCliBinary({
        configuredPath: settings.cliPath,
        storageDir: context.globalStorageUri.fsPath,
        autoInstall: false,
        logger
      });
    }
    if (!pendingCli) {
      pendingCli = resolveCliBinary({
        configuredPath: settings.cliPath,
        storageDir: context.globalStorageUri.fsPath,
        autoInstall: settings.autoInstallCli,
        logger
      }).finally(() => {
        pendingCli = null;
      });
    }
    return pendingCli;
  };
  const loadStatus = async () => {
    let cli = null;
    try {
      cli = await getCli(true);
    } catch (err) {
      const message = err?.message || String(err);
      logger(`CLI resolution failed: ${message}`);
      return { cli: null, authenticated: false, error: message };
    }
    if (!cli) {
      return { cli: null, authenticated: false, error: "Not installed" };
    }
    try {
      const res = await runCliCapture(cli, ["whoami", "--json"], {
        cwd: workspaceRoot(),
        timeoutMs: 12e3
      });
      const parsed = parseCliJson(res.stdout);
      if (res.code !== 0 || !parsed) {
        const message = (res.stderr || res.stdout).trim().slice(0, 300) || `whoami exited with ${res.code}`;
        return { cli, authenticated: false, error: message };
      }
      const authenticated = parsed.authenticated !== false && Boolean(parsed.id || parsed.userId || parsed.email || parsed.username);
      const username = parsed.username ? `@${String(parsed.username).replace(/^@/, "")}` : void 0;
      return {
        cli,
        authenticated,
        displayName: parsed.name || username || parsed.email || parsed.id,
        email: parsed.email,
        apiUrl: parsed.apiUrl || parsed.server,
        workspaceId: parsed.workspaceId,
        mcpEndpoint: parsed.mcpEndpoint
      };
    } catch (err) {
      const message = err?.message || String(err);
      logger(`Status probe failed: ${message}`);
      return { cli, authenticated: false, error: message };
    }
  };
  const updateStatusBar = () => {
    if (state.authenticated) {
      statusBar.text = `$(shield) Kylrix${state.workspaceId ? " \u2022 ws" : ""}`;
      statusBar.tooltip = [
        `Account: ${state.displayName || state.email || "Signed in"}`,
        `Server: ${state.apiUrl || "\u2014"}`,
        `MCP: ${state.mcpEndpoint || "\u2014"}`,
        "Click for MCP info"
      ].join("\n");
    } else {
      statusBar.text = "$(shield) Kylrix (Local)";
      statusBar.tooltip = state.error ? `Kylrix: ${state.error}` : "Kylrix CLI is not signed in. Click for MCP info or run Login.";
    }
  };
  const emitter = new vscode.EventEmitter();
  const provider = {
    onDidChangeTreeData: emitter.event,
    getTreeItem: (item) => item,
    getChildren: () => buildStatusItems(state)
  };
  context.subscriptions.push(
    emitter,
    vscode.window.registerTreeDataProvider("kylrix.view.status", provider)
  );
  const refreshStatus = async (announceError = false) => {
    state = await loadStatus();
    updateStatusBar();
    emitter.fire();
    if (announceError && state.error) {
      vscode.window.showWarningMessage(`Kylrix status: ${state.error}`);
    }
  };
  const getCliOrNotify = async () => {
    try {
      const cli = await getCli(true);
      if (cli) return cli;
    } catch (err) {
      logger(`CLI install/resolve failed: ${err?.message || String(err)}`);
    }
    const message = await vscode.window.showErrorMessage(
      `Kylrix CLI is not installed and could not be installed automatically. Install Node.js/pnpm or set kylrix.cliPath, then run "${CLI_PACKAGE}" installation.`,
      "Install CLI"
    );
    if (message === "Install CLI") {
      await vscode.commands.executeCommand("kylrix.installCli");
    }
    return null;
  };
  const runInTerminal = async (args, label) => {
    const cli = await getCliOrNotify();
    if (!cli) return;
    const launch = terminalLaunch(cli, args);
    const terminal = vscode.window.createTerminal({
      name: `Kylrix ${label}`,
      cwd: workspaceRoot(),
      ...launch
    });
    terminal.show();
  };
  const captureCli = async (args, timeoutMs = 15e3) => {
    const cli = await getCliOrNotify();
    if (!cli) return null;
    return runCliCapture(cli, args, { cwd: workspaceRoot(), timeoutMs });
  };
  const showCaptureError = (action, res) => {
    const detail = (res.stderr || res.stdout).trim().slice(0, 500) || `exit code ${res.code}`;
    output.appendLine(`[kylrix] ${action} failed: ${detail}`);
    vscode.window.showErrorMessage(`Kylrix ${action} failed: ${detail}`);
  };
  context.subscriptions.push(
    vscode.commands.registerCommand("kylrix.login", () => runInTerminal(["login"], "Login")),
    vscode.commands.registerCommand("kylrix.logout", () => runInTerminal(["logout"], "Logout")),
    vscode.commands.registerCommand("kylrix.setupAgent", async () => {
      const targets = [
        { label: "Auto-detect", description: "Detect installed coding tools in this workspace", target: "auto" },
        { label: "Claude", description: "CLAUDE.md + .mcp.json", target: "claude" },
        { label: "Cursor", description: ".cursor/mcp.json", target: "cursor" },
        { label: "Gemini CLI", description: ".gemini/settings.json", target: "gemini" },
        { label: "Antigravity", description: ".gemini/settings.json", target: "antigravity" },
        { label: "VS Code", description: ".vscode/mcp.json", target: "vscode" },
        { label: "Windsurf", description: "Codeium Windsurf MCP config", target: "windsurf" }
      ];
      const choice = await vscode.window.showQuickPick(targets, {
        placeHolder: "Select where to configure the Kylrix MCP server"
      });
      if (!choice) return;
      const args = ["setup", "agent"];
      if (choice.target !== "auto") args.push(choice.target);
      await runInTerminal(args, `Setup ${choice.label}`);
    }),
    vscode.commands.registerCommand("kylrix.mcpInfo", async () => {
      const res = await captureCli(["mcp", "info", "--json"]);
      if (!res) return;
      if (res.code !== 0) {
        showCaptureError("MCP info", res);
        return;
      }
      const parsed = parseCliJson(res.stdout);
      output.appendLine("=== Kylrix MCP Info ===");
      output.appendLine(parsed ? JSON.stringify(parsed, null, 2) : res.stdout);
      output.show(true);
      if (parsed) {
        const authState = parsed.auth?.authenticated ? "authenticated" : "not signed in";
        vscode.window.showInformationMessage(
          `Kylrix MCP: ${parsed.endpoint || "\u2014"} (${authState})`
        );
      }
    }),
    vscode.commands.registerCommand("kylrix.mcpTools", async () => {
      const res = await captureCli(["mcp", "tools", "--json"], 2e4);
      if (!res) return;
      if (res.code !== 0) {
        showCaptureError("MCP tools", res);
        return;
      }
      const parsed = parseCliJson(res.stdout);
      const tools = Array.isArray(parsed?.tools) ? parsed.tools : [];
      output.appendLine(`=== Kylrix MCP Tools (${tools.length}) ===`);
      output.appendLine(parsed ? JSON.stringify(parsed, null, 2) : res.stdout);
      output.show(true);
      if (!tools.length) {
        vscode.window.showInformationMessage("No Kylrix MCP tools returned.");
        return;
      }
      const picked = await vscode.window.showQuickPick(
        tools.map((tool) => ({
          label: String(tool?.name || ""),
          description: String(tool?.description || "").slice(0, 120)
        })),
        { placeHolder: "Select a tool to copy its name" }
      );
      if (picked) {
        await vscode.env.clipboard.writeText(picked.label);
        vscode.window.showInformationMessage(`Copied MCP tool name: ${picked.label}`);
      }
    }),
    vscode.commands.registerCommand("kylrix.whoami", async () => {
      const res = await captureCli(["whoami", "--json"]);
      if (!res) return;
      if (res.code !== 0) {
        showCaptureError("whoami", res);
        return;
      }
      const parsed = parseCliJson(res.stdout);
      output.appendLine("=== Kylrix Session ===");
      output.appendLine(parsed ? JSON.stringify(parsed, null, 2) : res.stdout);
      output.show(true);
      const label = parsed?.authenticated === false ? "Not signed in" : parsed?.name || parsed?.email || parsed?.username || parsed?.id || "Unknown";
      vscode.window.showInformationMessage(`Kylrix: ${label}`);
      await refreshStatus();
    }),
    vscode.commands.registerCommand("kylrix.sync", () => runInTerminal(["sync"], "Sync")),
    vscode.commands.registerCommand("kylrix.runCli", async () => {
      const input = await vscode.window.showInputBox({
        prompt: "Kylrix CLI arguments",
        placeHolder: "ideas list --limit 10",
        ignoreFocusOut: true
      });
      if (!input?.trim()) return;
      const normalized = input.trim().replace(/^kylrix\s+/i, "");
      let args;
      try {
        args = parseCliArgs(normalized);
      } catch (err) {
        vscode.window.showErrorMessage(err?.message || String(err));
        return;
      }
      if (!args.length) return;
      await runInTerminal(args, args[0]);
    }),
    vscode.commands.registerCommand("kylrix.installCli", async () => {
      try {
        const result = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Installing ${CLI_PACKAGE}@latest...`,
            cancellable: false
          },
          () => installCli(context.globalStorageUri.fsPath, {
            logger
          })
        );
        output.appendLine(
          `Installed ${CLI_PACKAGE} via ${result.packageManager}: ${result.command}`
        );
        if (result.output) output.appendLine(result.output.slice(0, 2e3));
        vscode.window.showInformationMessage(`Kylrix CLI installed: ${result.command}`);
      } catch (err) {
        const message = err?.message || String(err);
        output.appendLine(`CLI install failed: ${message}`);
        vscode.window.showErrorMessage(`Failed to install Kylrix CLI: ${message}`);
      }
      await refreshStatus();
    }),
    vscode.commands.registerCommand("kylrix.refreshStatus", () => refreshStatus(true))
  );
  let lastFocusRefresh = 0;
  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((windowState) => {
      if (!windowState.focused) return;
      const now = Date.now();
      if (now - lastFocusRefresh < 1500) return;
      lastFocusRefresh = now;
      void refreshStatus();
    })
  );
  updateStatusBar();
  void refreshStatus();
}
function deactivate() {
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
//# sourceMappingURL=extension.cjs.map