# VS Code Extension (`packages/vscode`)

Feature-parity rules and build/package workflow for the Kylrix VS Code extension.

## Command surface

Views (activity bar **Kylrix**): Home, Ideas, Workspaces, Goals, Vault, Authenticator, Activity (events/forms/flows), Conversations, Assistant, Archive (tags/trash).

Local-first commands (work signed-out):
- notes: `createNote`, `openNote`, `editNote`, `deleteNote`
- goals: `createGoal`, `updateGoalProgress`
- vault: `unlockVault`, `lockVault`, `createSecret`, `pullEnv`, `pushEnv`
- totp: `addTotp`, `copyTotpCode`
- events/forms/flows: `events.create|delete`, `forms.create|delete`, `flows.create|delete`
- tags/trash: `tags.create|delete`, `trash.restore|purge`, `data.export`
- search/sync: `search`, `sync`, `connectWorkspace`

Cloud-only commands (require auth):
- workspaces: `workspaces.create|update|delete|switch|switchById|invite|collaborators`
- collaboration: `collaborators.list|invite|respond|remove`
- graph: `objects.list`, `identities.list`
- billing: `billing.status|coins|checkout|coupon`
- chats: `chats.open|send|channels`
- agents: `agents.list|start|delete`
- share: `share`

## Non-obvious rules

- `package.json` must declare every command that `extension.ts` registers; a contributed-but-unregistered command (e.g. old `createEvent`) throws at invocation. `extension.ts` registers `kylrix.createEvent` and `kylrix.events.create` to the same handler.
- Tree command arguments are the **TreeItem object**, not a string. Every command that is also a `view/item/context` entry must resolve `arg.workspaceId / arg.itemId / arg.chatId` and fall back to a QuickPick when invoked from the palette.
- Ideas: pass `category` on cloud create (`ideas.create({title, content, category})`); category does not ride on tags here. Deleting a synced note must call `ideas.delete(note.cloudId)` first and abort local delete on cloud failure.
- Goals: cloud contract (`sdk/contracts/goals.ts`) only accepts `title/description/status/priority/dueDate/tags` — **no `targetValue`/`currentValue`/`unit`/`progress`**. Keep numeric progress local; send `{ status }` on update (`todo|in_progress|done|blocked`).
- TOTP must use `generateTotp` from `packages/cli/src/crypto/totp` (real RFC 6238 HMAC-SHA1). Never hand-roll a generator.
- Cloud vault/TOTP writes require the CLI vault session (`x-mek`); the extension currently keeps secrets local-only. Do not pretend a cloud write happened.
- Workspaces view item click calls `kylrix.workspaces.switchById`; the personal node invokes it with no args to clear `workspaceId`.
- `.vscodeignore` must exclude `src`, `tsconfig.json`, `tsup.config.ts`, maps, lockfiles, and `*.vsix`; `dist/extension.cjs` and `assets/` are the runtime payload.
- The activity bar container uses `assets/kylrix.svg`, a monochrome `currentColor` version of the Kylrix mark. Do not use a built-in codicon such as `$(shield)` for `viewsContainers.activitybar[].icon` — it renders an unrelated generic icon.

## Build & package (never publish)

```bash
pnpm --filter kylrix-vscode lint      # tsc --noEmit
pnpm --filter kylrix-vscode build     # tsup -> dist/extension.cjs
cd packages/vscode && pnpm exec vsce package --no-dependencies --allow-star-activation
```

The human owner logs in and publishes the resulting `.vsix`; agents must not run `vsce publish`/`ovsx publish`.
