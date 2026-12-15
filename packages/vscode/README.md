# Kylrix VS Code Extension

A thin VS Code shell around **`@kylrix/cli`**. The CLI is the single source of truth — this extension mirrors its commands and MCP setup instead of duplicating API, storage, or crypto logic.

## How it works

- Resolves the `kylrix` binary from `kylrix.cliPath`, then `PATH`, then extension global storage.
- If the CLI is missing and `kylrix.autoInstallCli` is enabled (default), installs `@kylrix/cli@latest` into extension storage using `pnpm` or `npm`.
- Login, agent setup, MCP inspection, sync, and arbitrary CLI commands are executed through the CLI itself.
- No direct API calls, no shared database code, no token storage in the extension.

## Commands

- **Kylrix: Login** — `kylrix login` (browser pairing / MCP auth) in a terminal.
- **Kylrix: Setup Agent (MCP)** — `kylrix setup agent [tool]` writes MCP configs and instructions.
- **Kylrix: MCP Info** — `kylrix mcp info --json`.
- **Kylrix: List MCP Tools** — `kylrix mcp tools --json`.
- **Kylrix: Who Am I** — `kylrix whoami --json`.
- **Kylrix: Sync** — `kylrix sync`.
- **Kylrix: Run CLI Command...** — run any CLI command with arguments.
- **Kylrix: Install / Update CLI** — force-install `@kylrix/cli@latest` into extension storage.
- **Kylrix: Refresh Status** — reload the sidebar and status bar.

## Settings

- `kylrix.cliPath` — optional explicit path to a `kylrix` binary.
- `kylrix.autoInstallCli` — install `@kylrix/cli` into extension storage when missing (default: `true`).

The extension bundle is emitted as CommonJS (`dist/extension.cjs`) as required by the VS Code extension host.
