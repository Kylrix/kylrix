// Suppress Node.js ExperimentalWarning for node:sqlite
const origEmit = process.emit;
(process as any).emit = function (name: string, data: any, ...args: any[]) {
  if (
    name === 'warning' &&
    typeof data === 'object' &&
    (data?.name === 'ExperimentalWarning' || String(data?.message || '').includes('SQLite'))
  ) {
    return false;
  }
  return origEmit.apply(process, [name, data, ...args]);
};

import { Command } from 'commander';
import { loginCommand, logoutCommand, pairCommand, whoamiCommand } from './commands/auth';
import {
  listAccountsCommand,
  switchAccountCommand,
  currentAccountCommand,
  removeAccountCommand,
  syncSourceAccountCommand,
  syncOfflineAccountCommand,
} from './commands/accounts';
import {
  listServersCommand,
  switchServerCommand,
  currentServerCommand,
  addServerCommand,
  removeServerCommand,
} from './commands/server';
import { selfhostCommand } from './commands/selfhost';
import {
  listWorkspacesCommand,
  getWorkspaceCommand,
  createWorkspaceCommand,
  updateWorkspaceCommand,
  deleteWorkspaceCommand,
  switchWorkspaceCommand,
  currentWorkspaceCommand,
  clearWorkspaceCommand,
  listWorkspaceCollaboratorsCommand,
  addWorkspaceCollaboratorCommand,
  updateWorkspaceCollaboratorCommand,
  listWorkspaceInvitesCommand,
  createWorkspaceInviteCommand,
  updateWorkspaceInviteCommand,
  revokeWorkspaceInviteCommand,
} from './commands/workspaces';
import { connectCommand, connectStatusCommand } from './commands/connect';
import { setupAgentCommand } from './commands/setup';
import {
  listIdeasCommand,
  getIdeaCommand,
  createIdeaCommand,
  updateIdeaCommand,
  deleteIdeaCommand,
  listArticlesCommand,
} from './commands/ideas';
import {
  listGoalsCommand,
  getGoalCommand,
  createGoalCommand,
  updateGoalCommand,
  deleteGoalCommand,
} from './commands/goals';
import { listEventsCommand, createEventCommand, deleteEventCommand } from './commands/events';
import { listFormsCommand, getFormCommand, createFormCommand, deleteFormCommand } from './commands/forms';
import {
  listFlowsCommand,
  getFlowCommand,
  createFlowCommand,
  updateFlowCommand,
  deleteFlowCommand,
  listFlowTemplatesCommand,
  listFlowPrimitivesCommand,
  draftFlowCommand,
  runFlowCommand,
  listFlowRunsCommand,
  installFlowCommand,
  uninstallFlowCommand,
} from './commands/flows';
import {
  listChatsCommand,
  getChatCommand,
  listChatMessagesCommand,
  sendChatMessageCommand,
  listChatChannelsCommand,
  createChatChannelCommand,
  renameChatChannelCommand,
  deleteChatChannelCommand,
} from './commands/chats';
import {
  listCollaboratorsCommand,
  inviteCollaboratorCommand,
  respondCollaboratorCommand,
  removeCollaboratorCommand,
  createCollaboratorKeyCommand,
  listCollaboratorKeysCommand,
  revokeCollaboratorKeyCommand,
  updateCollaboratorKeyCommand,
} from './commands/collaborators';
import { listObjectsCommand, listIdentitiesCommand } from './commands/graph';
import { listThreadsCommand, listThreadMessagesCommand, sendThreadMessageCommand } from './commands/threads';
import {
  unlockVaultCommand,
  lockVaultCommand,
  statusVaultCommand,
  listVaultCommand,
  getVaultCommand,
  createVaultCommand,
  deleteVaultCommand,
} from './commands/vault';
import {
  getEnvCommand,
  pullEnvCommand,
  runEnvCommand,
  pushEnvCommand,
  listEnvsCommand,
  pruneEnvCommand,
  resolveEnvRunArgs,
} from './commands/envs';
import { initCommand } from './commands/init';
import { execCommand, resolveExecArgs } from './commands/exec';
import {
  listTotpCommand,
  getTotpCodeCommand,
  createTotpCommand,
  deleteTotpCommand,
} from './commands/totp';
import {
  listAgentSessionsCommand,
  getAgentSessionCommand,
  startAgentSessionCommand,
  deleteAgentSessionCommand,
  connectAgentCommand,
  checkpointAgentSessionCommand,
  listAgentSessionCheckpointsCommand,
  resumeAgentSessionCommand,
  getAgentSessionBriefCommand,
} from './commands/agents';
import { submitFeedbackCommand } from './commands/feedback';
import { searchCommand } from './commands/search';
import { shareCommand } from './commands/share';
import {
  billingStatusCommand,
  listBillingCoinsCommand,
  checkoutBillingCommand,
  claimCouponCommand,
} from './commands/billing';
import {
  adminStatusCommand,
  adminStatsCommand,
  adminUsersCommand,
  adminCouponsListCommand,
  adminCouponCreateCommand,
  adminCouponRevokeCommand,
  adminCouponDeleteCommand,
  adminEmailsCommand,
  adminEmailTemplatesCommand,
  adminEmailTemplateCreateCommand,
  adminEmailTemplateUpdateCommand,
  adminEmailTemplateDeleteCommand,
  adminEmailRecipientsCommand,
  adminEmailLoopsCommand,
  adminEmailListCreateCommand,
  adminEmailContactsSyncCommand,
  adminEmailCampaignPrepareCommand,
  adminEmailCampaignSyncCommand,
  adminEmailCampaignRenderCommand,
  adminEmailCampaignPreviewCommand,
  adminBillingCommand,
  adminSealCommand,
  adminExportCommand,
  adminDocumentCommand,
  adminAiCommand,
  adminAuditCommand,
} from './commands/admin';
import { listTagsCommand, createTagCommand, deleteTagCommand } from './commands/tags';
import { listTrashCommand, restoreTrashCommand, purgeTrashCommand } from './commands/trash';
import { exportDataCommand } from './commands/export';
import { updateCommand } from './commands/update';
import { syncCommand, verifySyncCommand } from './commands/sync';
import { runStdioMcpServer } from './mcp/stdio';
import { CURRENT_VERSION, scheduleBackgroundUpdateCheck } from './updater';
import { shouldUseAetMode } from './aet/token';
import { stripCliOptions } from './lib/utils/args';
import {
  authStatusCommand,
  authSigninCommand,
  authOtpSendCommand,
  authOtpVerifyCommand,
  authTelegramSendCommand,
  authTelegramVerifyCommand,
  authEmailSendCommand,
  authEmailVerifyCommand,
  authUsernameCommand,
  authPasswordCommand,
  profileGetCommand,
  profileUpdateCommand,
  preferencesGetCommand,
  preferencesUpdateCommand,
  notificationsListCommand,
  notificationsCountCommand,
  notificationsReadAllCommand,
  notificationsReadCommand,
  tokenInfoCommand,
  tokenEnclaveCommand,
  tokenScopesCommand,
  tokenScopesUpdateCommand,
  tokenRevokeCurrentCommand,
  patListCommand,
  patCreateCommand,
  patRevokeCommand,
  agentGuideCommand,
} from './commands/account';
import {
  feedListCommand,
  feedGetCommand,
  feedPublishCommand,
  feedUnpublishCommand,
  feedPublishableCommand,
  feedCreateCommand,
  feedUpdateCommand,
  feedDeleteCommand,
  feedLikeCommand,
  feedRepostCommand,
  feedSaveCommand,
  feedCommentsCommand,
  feedAddCommentCommand,
  feedDeleteCommentCommand,
  feedObjectCommand,
  articlesListCommand,
  articleGetCommand,
  articleCreateCommand,
  articleUpdateCommand,
  articleDeleteCommand,
  articleChaptersCommand,
  articleAddChapterCommand,
  articleUpdateChapterCommand,
  articleRemoveChapterCommand,
  articleReorderCommand,
  publicGetCommand,
  publicFeedCommand,
  publicReportVaultCommand,
} from './commands/feed';
import {
  harnessListCommand,
  harnessOverviewCommand,
  harnessGetCommand,
  harnessRegisterCommand,
  harnessClaimsListCommand,
  harnessClaimCommand,
  harnessHeartbeatCommand,
  harnessReleaseCommand,
  harnessInstructorsListCommand,
  harnessGrantInstructorCommand,
  harnessRevokeInstructorCommand,
  schedulerJobsCommand,
  schedulerScheduleCommand,
  schedulerRescheduleCommand,
  schedulerCancelCommand,
  securityStatusCommand,
  securityScanCommand,
  securityRevokeCommand,
  securityReportLeakCommand,
  securityRestrictCommand,
  apiCommand,
} from './commands/platform';
import {
  listAgentIdentitiesCommand,
  getAgentIdentityCommand,
  mintAgentCommand,
  updateAgentCommand,
  deleteAgentCommand,
  agentInitIdentityCommand,
  listAgentMemoriesCommand,
  setAgentMemoryCommand,
  deleteAgentMemoryCommand,
  listAgentContextsCommand,
  setAgentContextCommand,
  deleteAgentContextCommand,
  listAgentPermissionsCommand,
  grantAgentPermissionCommand,
  revokeAgentPermissionCommand,
  listAgentOwnershipCommand,
  changeAgentOwnershipCommand,
  unlockAgentKeychainCommand,
  rotateAgentKeychainCommand,
  upgradeAgentStandaloneCommand,
  updateAgentSessionCommand,
  listAgentSessionMessagesCommand,
  postAgentSessionMessageCommand,
  mirrorAgentSessionCommand,
  createAgentKeyCommand,
  provisionAgentCommand,
} from './commands/agent-identities';
import { mcpToolsCommand, mcpCallCommand } from './commands/mcp';
import {
  updateFormCommand,
  listFormResponsesCommand,
  submitFormResponseCommand,
  formSubmissionCommand,
  publicFormCommand,
  publicFormSubmissionCommand,
  submitPublicFormCommand,
} from './commands/forms';
import {
  listSharedFlowsCommand,
  installSharedFlowCommand,
  uninstallSharedFlowCommand,
  listFlowInstallationsCommand,
  listFlowBindingsCommand,
  setFlowBindingCommand,
  removeFlowBindingCommand,
  getFlowActivationCommand,
  updateFlowActivationCommand,
  shareFlowCommand,
  publishFlowCommand,
  getObjectFlowsCommand,
  setObjectFlowCommand,
  getPublicFlowCommand,
} from './commands/flows';
import {
  listBillingPaymentsCommand,
  getBillingPaymentCommand,
  refreshBillingPaymentCommand,
  cancelBillingPaymentCommand,
  resumeBillingPaymentCommand,
} from './commands/billing';
import {
  createChatCommand,
  ensureWorkspaceInboxCommand,
  deleteChatCommand,
  markChatReadCommand,
  listInboxThreadsCommand,
  createInboxThreadCommand,
  getInboxThreadCommand,
  listInboxThreadMessagesCommand,
  sendInboxThreadMessageCommand,
} from './commands/chats';
import {
  getThreadCommand,
  ensureThreadCommand,
  listCommentsCommand,
  addCommentCommand,
} from './commands/threads';
import { moveObjectCommand, attachWorkspaceObjectCommand } from './commands/graph';

// Run non-blocking background update check
scheduleBackgroundUpdateCheck();

function collectRepeatable(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

const program = new Command();

program
  .name('kylrix')
  .description('Official CLI and native MCP bridge for zero-exposure agent secrets and persistent memory for agents')
  .version(CURRENT_VERSION);

// Global flags
program
  .option('-u, --url <url>', 'Kylrix API base URL (default: https://kylrix.tech)')
  .option('-t, --token <token>', 'Personal Access Token (PAT) or Agent Key')
  .option('-w, --workspace <id>', 'Active workspace ID filter')
  .option('--no-auto-update', 'Disable silent automatic updates')
  .option('--json', 'Output raw JSON for machine parsing');

program.hook('preAction', (_thisCommand, actionCommand) => {
  if (actionCommand.name() === 'mcp' || program.opts().json) return;
  try {
    const { loadConfig } = require('./config');
    const config = loadConfig();
    if (config.pendingWarning) {
      const pc = require('picocolors');
      console.warn(pc.yellow(`\n⚠ Warning: ${config.pendingWarning}\n`));
    }
  } catch {}
});

// ── 1. Authentication ──
program
  .command('login')
  .description('1-Click Web Login / Device Pairing (opens browser and pairs automatically)')
  .option('-u, --url <url>', 'Custom backend base URL (e.g. http://localhost:3005 or https://my-selfhost.example.com)')
  .option('-t, --token <token>', 'Personal Access Token (PAT) or Agent Key')
  .option('-w, --workspace <id>', 'Target workspace ID to bind immediately')
  .option('--workspace-key <key>', 'Login directly using a workspace key / PAT')
  .option('--agent-key <key>', 'Login using an Agent Provisioning Key (kyl_apk_...)')
  .action((cmdOpts) => loginCommand({ ...program.opts(), ...cmdOpts }));

program
  .command('pair')
  .description('Authenticate using RFC 8628 browser device pairing code')
  .option('-u, --url <url>', 'Custom backend base URL')
  .action((cmdOpts) => pairCommand({ ...program.opts(), ...cmdOpts }));

program
  .command('whoami')
  .alias('me')
  .description('Display currently authenticated identity, scopes, and session status')
  .option('--refresh', 'Force a fresh profile fetch instead of using the cached profile')
  .action((cmdOpts) => whoamiCommand({ ...program.opts(), ...cmdOpts }));

program
  .command('logout')
  .description('Log out and remove stored local authentication credentials')
  .option('--all', 'Log out all accounts on the current server base URI')
  .option('--purge', 'Purge all server base URIs, account profiles, and local sessions')
  .option('-u, --url <url>', 'Target server base URL')
  .action(async (cmdOpts) => await logoutCommand({ ...program.opts(), ...cmdOpts }));

// ── Multi-Account Profiles & Switching ──
const accounts = program
  .command('accounts')
  .alias('account')
  .description('Manage multi-account profiles and switch active identities under base URI silos');

accounts
  .command('list')
  .alias('ls')
  .description('List all accounts under the current base URI partition')
  .option('--all', 'List accounts across all configured server base URIs')
  .action((cmdOpts) => listAccountsCommand({ ...program.opts(), ...cmdOpts }));

accounts
  .command('switch <idOrEmail>')
  .alias('use')
  .description('Switch active account profile for the current base URI')
  .action((idOrEmail, cmdOpts) => switchAccountCommand(idOrEmail, { ...program.opts(), ...cmdOpts }));

accounts
  .command('current')
  .description('Show currently active account on the active base URI')
  .action((cmdOpts) => currentAccountCommand({ ...program.opts(), ...cmdOpts }));

accounts
  .command('remove <idOrEmail>')
  .alias('rm')
  .description('Remove an account profile from local config')
  .action((idOrEmail, cmdOpts) => removeAccountCommand(idOrEmail, { ...program.opts(), ...cmdOpts }));

accounts
  .command('sync-source [container]')
  .description('View or set default offline container used for automatic sync upon login')
  .action((container, cmdOpts) => syncSourceAccountCommand(container, { ...program.opts(), ...cmdOpts }));

accounts
  .command('sync-offline [container]')
  .description('Manually migrate and sync an offline container into currently active account')
  .action((container, cmdOpts) => syncOfflineAccountCommand(container, { ...program.opts(), ...cmdOpts }));

// ── Server Base URIs & Silo Partitions ──
const server = program
  .command('server')
  .alias('servers')
  .description('Manage backend base URIs, partitions, and self-hosted instances');

server
  .command('list')
  .alias('ls')
  .description('List configured server base URIs and partitions')
  .action((cmdOpts) => listServersCommand({ ...program.opts(), ...cmdOpts }));

server
  .command('switch <url>')
  .alias('use')
  .description('Switch active server base URI')
  .action((url, cmdOpts) => switchServerCommand(url, { ...program.opts(), ...cmdOpts }));

server
  .command('current')
  .description('Show currently active server base URI and partition')
  .action((cmdOpts) => currentServerCommand({ ...program.opts(), ...cmdOpts }));

server
  .command('add <url>')
  .description('Register a server base URI')
  .action((url) => addServerCommand(url));

server
  .command('remove <url>')
  .alias('rm')
  .description('Remove a server base URI and its accounts')
  .action((url) => removeServerCommand(url));

// ── Self-host (local single-container instance) ──
program
  .command('selfhost')
  .description('Start a local self-hosted instance on port 5003 and point the CLI at it')
  .option('-p, --port <port>', 'Host port for the local instance', '5003')
  .option('--name <name>', 'Custom product name (requires --build from a repository checkout)')
  .option('--build', 'Build a local image from the current repository checkout')
  .option('--image <image>', 'Override the container image')
  .option('--no-start', 'Only persist the base URI and secrets without starting Docker')
  .action(async (cmdOpts) =>
    selfhostCommand({
      ...program.opts(),
      ...cmdOpts,
      noStart: cmdOpts.start === false,
    }),
  );

// ── 2. Workspaces ──
const workspaces = program.command('workspaces').alias('ws').description('Manage Kylrix workspaces');

workspaces
  .command('list')
  .description('List all accessible workspaces')
  .option('-l, --limit <number>', 'Number of records to return', '25')
  .option('-a, --all', 'List all records without limit')
  .option('--page <number>', 'Page number (default: 1)', '1')
  .action((cmdOpts) => listWorkspacesCommand({ ...program.opts(), ...cmdOpts }));

workspaces
  .command('get <id>')
  .description('Get workspace details by ID')
  .action((id, cmdOpts) => getWorkspaceCommand(id, { ...program.opts(), ...cmdOpts }));

workspaces
  .command('create <name>')
  .description('Create a new workspace')
  .option('-d, --description <text>', 'Workspace description')
  .option('--agentic', 'Flag workspace as agentic environment')
  .action((name, cmdOpts) => createWorkspaceCommand(name, { ...program.opts(), ...cmdOpts }));

workspaces
  .command('update <id>')
  .description('Update workspace title, description, or visibility')
  .option('--title <title>', 'New workspace title')
  .option('--name <name>', 'Alias for --title')
  .option('-d, --description <text>', 'New workspace description')
  .option('--summary <text>', 'Alias for --description')
  .option('--visibility <level>', 'Visibility (private, public, team)')
  .action((id, cmdOpts) => updateWorkspaceCommand(id, { ...program.opts(), ...cmdOpts }));

workspaces
  .command('collaborators <id>')
  .alias('members')
  .description('List workspace collaborators')
  .action((id, cmdOpts) => listWorkspaceCollaboratorsCommand(id, { ...program.opts(), ...cmdOpts }));

workspaces
  .command('invite <id> <userId>')
  .description('Add a collaborator to a workspace')
  .option('-p, --permission <level>', 'Permission (read, write, admin)', 'write')
  .option('-r, --role <role>', 'Alias for --permission (editor, viewer, admin)')
  .action((id, userId, cmdOpts) =>
    addWorkspaceCollaboratorCommand(id, userId, { ...program.opts(), ...cmdOpts })
  );

workspaces
  .command('update-collaborator <id> <userId>')
  .aliases(['edit-collaborator', 'collaborator-update'])
  .description('Update an existing workspace collaborator’s permissions')
  .option('-p, --permission <level>', 'Permission (read, write, admin)')
  .option('-r, --role <role>', 'Alias for --permission (editor, viewer, admin)')
  .option('--keychain', 'Include managed keychain access')
  .option('--no-keychain', 'Exclude managed keychain access')
  .action((id, userId, cmdOpts) =>
    updateWorkspaceCollaboratorCommand(id, userId, { ...program.opts(), ...cmdOpts })
  );

const workspaceInvites = workspaces
  .command('invites')
  .aliases(['invite-links', 'invite-link', 'links'])
  .description('Manage workspace invite links, validity, and tracked viewers/joins');

workspaceInvites
  .command('list <id>')
  .alias('ls')
  .description('List the default and scoped invite links for a workspace with their uses')
  .action((id, cmdOpts) =>
    listWorkspaceInvitesCommand(id, { ...program.opts(), ...cmdOpts })
  );

workspaceInvites
  .command('create <id>')
  .alias('new')
  .description('Get an invite link for a permission/keychain combo (reuses an exact active match unless --no-reuse)')
  .option('-s, --scope <scope>', 'Access scope (read, write, admin)')
  .option('--keychain', 'Include managed keychain access')
  .option('--no-keychain', 'Exclude managed keychain access')
  .option('-l, --label <label>', 'Optional label for a scoped link')
  .option('--expires-at <iso>', 'Expiry timestamp (ISO-8601, or "never" for forever)')
  .option('--expires-in-days <days>', 'Validity in days from now')
  .option('--forever', 'Valid forever until revoked (default)')
  .option('--no-reuse', 'Force a new link even if a matching active link exists')
  .action((id, cmdOpts) =>
    createWorkspaceInviteCommand(id, { ...program.opts(), ...cmdOpts })
  );

workspaceInvites
  .command('update <id> <inviteId>')
  .description('Update an invite link by id (or "default") — scope, keychain, label, or validity')
  .option('-s, --scope <scope>', 'Access scope (read, write, admin)')
  .option('--keychain', 'Include managed keychain access')
  .option('--no-keychain', 'Exclude managed keychain access')
  .option('-l, --label <label>', 'Label for a scoped link (empty clears it)')
  .option('--expires-at <iso>', 'Expiry timestamp (ISO-8601, or "never" for forever)')
  .option('--expires-in-days <days>', 'Validity in days from now')
  .option('--forever', 'Valid forever (clears expiry)')
  .action((id, inviteId, cmdOpts) =>
    updateWorkspaceInviteCommand(id, inviteId, { ...program.opts(), ...cmdOpts })
  );

workspaceInvites
  .command('revoke <id> <inviteId>')
  .aliases(['delete', 'rm', 'remove'])
  .description('Revoke a scoped invite link immediately')
  .action((id, inviteId, cmdOpts) =>
    revokeWorkspaceInviteCommand(id, inviteId, { ...program.opts(), ...cmdOpts })
  );

workspaces
  .command('delete <id>')
  .description('Delete a workspace by ID')
  .action((id, cmdOpts) => deleteWorkspaceCommand(id, { ...program.opts(), ...cmdOpts }));

workspaces
  .command('switch <id>')
  .alias('use')
  .description('Set the default active workspace for all subsequent CLI commands')
  .action((id, cmdOpts) => switchWorkspaceCommand(id, { ...program.opts(), ...cmdOpts }));

workspaces
  .command('current')
  .alias('context')
  .description('Show the currently active workspace and session context')
  .action((cmdOpts) => currentWorkspaceCommand(cmdOpts));

workspaces
  .command('clear')
  .alias('unuse')
  .description('Reset active workspace back to Personal Virtual Workspace')
  .action((cmdOpts) => clearWorkspaceCommand(cmdOpts));

// ── Connect External Coding Tools & Cross-Tool Context ──
program
  .command('connect')
  .description('Autonomously detect or connect external coding tools (Claude, Cursor, Antigravity, Windsurf, Codex, Kiro)')
  .option('-c, --client <name>', 'Tool client name (claude, cursor, antigravity, windsurf, codex, kiro, vscode)')
  .option('-d, --directory <dir>', 'Target project directory (defaults to current working directory)')
  .option('-w, --workspace <id>', 'Optionally link connected tool to a specific workspace ID')
  .option('-p, --project <id>', 'Alias for --workspace')
  .option('--context <text>', 'Initial contextual memory or ideas to seed for this directory')
  .option('--detect', 'Force scan and display installed coding tools')
  .action((cmdOpts) => connectCommand({ ...program.opts(), ...cmdOpts }));

program
  .command('connect-status')
  .alias('tools')
  .description('Inspect connected coding tools, directory contexts, and cross-tool synthesized knowledge')
  .option('-d, --directory <dir>', 'Target directory filter')
  .action((cmdOpts) => connectStatusCommand({ ...program.opts(), ...cmdOpts }));

// ── One-Command Agent Setup ──
const setup = program
  .command('setup')
  .description('One-command setup for Kylrix agent and IDE integrations')
  .argument('[tool]', 'Agent target when using --agent')
  .option('-a, --agent', 'Shorthand for `kylrix setup agent` (auto-detect tools)')
  .action((tool, cmdOpts) => {
    if (!cmdOpts.agent) {
      setup.outputHelp();
      return;
    }
    return setupAgentCommand(tool, { ...program.opts(), ...cmdOpts });
  });

setup
  .command('agent [tool]')
  .alias('agents')
  .description(
    'Configure MCP, agent instructions, and the local skill for Claude, Cursor, Gemini, VS Code, Windsurf, or auto-detected tools'
  )
  .option('-d, --directory <dir>', 'Project directory (defaults to the current working directory)')
  .option('-g, --global', 'Write to user-level config paths where supported (Cursor, Gemini)')
  .option('--no-skill', 'Skip installing the local kylrix-mcp skill')
  .option('--no-block', 'Skip the managed AGENTS.md/CLAUDE.md/GEMINI.md instruction block')
  .action((tool, cmdOpts) => setupAgentCommand(tool, { ...program.opts(), ...cmdOpts }));

// ── Project Manifest (kylrix.json) ──
program
  .command('init [workspaceName]')
  .description('Initialize kylrix.json for this project, linking or creating its workspace, environment secrets, and persistent memory')
  .option('-w, --workspace <idOrName>', 'Use or create a specific workspace instead of matching the project')
  .option('-e, --env <name>', 'Environment name to configure (default: development + prod)')
  .option('-s, --secret <id>', 'Secret ID to load for the environment (repeatable)', collectRepeatable, [])
  .option('--secret-id <id>', 'Alias for --secret (repeatable)', collectRepeatable, [])
  .option('--secrets <ids>', 'Comma-separated secret IDs to load for the environment')
  .option('--memory-tag <tag>', 'Persistent memory tag (repeatable)', collectRepeatable, [])
  .option('--memory-category <category>', 'Persistent memory category (repeatable)', collectRepeatable, [])
  .option('--session <id>', 'Agent session ID to link for persistent memory')
  .option('--disable-memory', 'Disable persistent memory defaults in kylrix.json')
  .option('--enable-memory', 'Enable persistent memory defaults in kylrix.json')
  .option('-d, --directory <dir>', 'Project directory (defaults to the current directory)')
  .option('--force', 'Replace an invalid existing kylrix.json')
  .action((workspaceName, cmdOpts) =>
    initCommand(workspaceName, { ...program.opts(), ...cmdOpts }),
  );

// ── 3. Ideas ──
const ideas = program.command('ideas').aliases(['idea']).description('Manage your ideas');

ideas
  .command('list')
  .description('List ideas in active workspace or personal store')
  .option('-w, --workspace <id>', 'Only list ideas linked to this workspace')
  .option('-l, --limit <number>', 'Number of records (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .option('--page <number>', 'Page number (default: 1)', '1')
  .action((cmdOpts) => listIdeasCommand({ ...program.opts(), ...cmdOpts, workspace: cmdOpts.workspace || program.opts().workspace }));

ideas
  .command('get <id>')
  .description('Get full idea content and metadata')
  .action((id, cmdOpts) => getIdeaCommand(id, { ...program.opts(), ...cmdOpts }));

ideas
  .command('create [title]')
  .description('Create a new idea (title, or a markdown/text file path)')
  .option('-c, --content <text>', 'Idea body content')
  .option('-f, --file <path>', 'Import an idea from a markdown or text file')
  .option('--category <category>', 'Idea category')
  .option('--tags <tags>', 'Comma-separated tag list')
  .action((title, cmdOpts) => createIdeaCommand(title, { ...program.opts(), ...cmdOpts }));

ideas
  .command('update <id>')
  .description('Update an existing idea')
  .option('--title <title>', 'New idea title')
  .option('-c, --content <text>', 'New content')
  .option('--category <category>', 'New category')
  .option('--tags <tags>', 'Comma-separated tag list')
  .action((id, cmdOpts) => updateIdeaCommand(id, { ...program.opts(), ...cmdOpts }));

ideas
  .command('delete <id>')
  .description('Delete an idea by ID')
  .action((id, cmdOpts) => deleteIdeaCommand(id, { ...program.opts(), ...cmdOpts }));

ideas
  .command('articles')
  .description('List long-form articles')
  .action((cmdOpts) => listArticlesCommand({ ...program.opts(), ...cmdOpts }));

// ── 4. Goals ──
const goals = program.command('goals').aliases(['g', 'goal']).description('Track goals, objectives, and habits');

goals
  .command('list')
  .description('List goals')
  .option('-w, --workspace <id>', 'Only list goals linked to this workspace')
  .option('-s, --status <status>', 'Filter by status (not_started, in_progress, completed, paused)')
  .option('-l, --limit <number>', 'Limit count (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .option('--page <number>', 'Page number (default: 1)', '1')
  .action((cmdOpts) => listGoalsCommand({ ...program.opts(), ...cmdOpts, workspace: cmdOpts.workspace || program.opts().workspace }));

goals
  .command('get <id>')
  .description('Get goal details')
  .action((id, cmdOpts) => getGoalCommand(id, { ...program.opts(), ...cmdOpts }));

goals
  .command('create <title>')
  .description('Create a new goal')
  .option('-d, --description <text>', 'Description')
  .option('--summary <text>', 'Alias for --description')
  .option('--target <value>', 'Target numeric value', '100')
  .option('--unit <unit>', 'Unit (%, days, hours, etc.)', '%')
  .option('--status <status>', 'Status (todo, in_progress, done, blocked)', 'todo')
  .option('-p, --priority <level>', 'Priority (low, medium, high, urgent)', 'medium')
  .option('--due-date <date>', 'Due date (ISO 8601)')
  .option('--tags <tags>', 'Comma-separated tag list')
  .action((title, cmdOpts) =>
    createGoalCommand(title, { ...program.opts(), ...cmdOpts, targetValue: cmdOpts.target })
  );

goals
  .command('update <id>')
  .description('Update goal status, metadata, or numeric progress')
  .option('--title <title>', 'New goal title')
  .option('-d, --description <text>', 'New description')
  .option('--status <status>', 'New status (todo, in_progress, done, blocked)')
  .option('-p, --priority <level>', 'New priority (low, medium, high, urgent)')
  .option('--due-date <date>', 'New due date (ISO 8601)')
  .option('--tags <tags>', 'Comma-separated tag list')
  .option('--progress <currentValue>', 'Current numeric progress')
  .action((id, cmdOpts) =>
    updateGoalCommand(id, { ...program.opts(), ...cmdOpts, currentValue: cmdOpts.progress })
  );

goals
  .command('delete <id>')
  .description('Delete a goal')
  .action((id, cmdOpts) => deleteGoalCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 5. Vault & Secrets (Bitwarden-style Security) ──
const vault = program.command('vault').alias('secrets').description('Secure encrypted credentials and project envs');

vault
  .command('unlock')
  .description('Unlock vault Master Encryption Key (MEK) for temporary session')
  .option('--expiry <minutes>', 'Session expiry in minutes', '60')
  .action((cmdOpts) => unlockVaultCommand({ ...program.opts(), ...cmdOpts }));

vault
  .command('lock')
  .description('Lock vault and immediately purge in-memory / session encryption keys')
  .action((cmdOpts) => lockVaultCommand({ ...program.opts(), ...cmdOpts }));

vault
  .command('status')
  .description('Check whether the vault is locked or unlocked')
  .action((cmdOpts) => statusVaultCommand({ ...program.opts(), ...cmdOpts }));

vault
  .command('list')
  .description('List credentials and project environment variables')
  .option('-l, --limit <number>', 'Number of records (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .option('--page <number>', 'Page number (default: 1)', '1')
  .option('--decrypt', 'Decrypt items using unlocked vault session')
  .action((cmdOpts) => listVaultCommand({ ...program.opts(), ...cmdOpts }));

vault
  .command('get <id>')
  .description('Get a secret or environment variable set')
  .option('--decrypt', 'Decrypt payload')
  .option('--format <format>', 'Output format (json, env, names)')
  .option('--names-only', 'Return environment variable names only (no values)')
  .option('--pure', 'Output pure dotenv plaintext without headers')
  .action((id, cmdOpts) => getVaultCommand(id, { ...program.opts(), ...cmdOpts }));

vault
  .command('create <name>')
  .description('Create an encrypted secret or project .env')
  .option('-u, --username <username>', 'Username / login identifier')
  .option('-p, --password <password>', 'Password or secret token')
  .option('--service-url <url>', 'Service URL')
  .option('--env-file <filepath>', 'Import environment variables directly from a file')
  .option('--is-env', 'Mark as project environment variables set')
  .option('--notes <notes>', 'Secret notes')
  .action((name, cmdOpts) => createVaultCommand(name, { ...program.opts(), ...cmdOpts }));

vault
  .command('delete <id>')
  .description('Delete a secret by ID')
  .action((id, cmdOpts) => deleteVaultCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 6. Environment Variables (Sovereign Project Envs) ──
const envCmd = program.command('env').description('Manage and inject project environment variables');

envCmd
  .command('get <idOrUrl>')
  .description('Fetch and display environment variables from a secret ID or public share link')
  .option('--pure', 'Output pure KEY=VALUE lines without headers')
  .option('--json', 'Output parsed variables as JSON')
  .option('--names-only', 'Return environment variable names only (KEY= placeholders, no values)')
  .option('--share-key <key>', 'Decryption share key for public link')
  .action((idOrUrl, cmdOpts) => getEnvCommand(idOrUrl, { ...program.opts(), ...cmdOpts }));

envCmd
  .command('prune [idOrUrl]')
  .description('Prune variables in an env secret that are absent from a sample env list (dry run unless --apply)')
  .option('-s, --sample <filepath>', 'Sample env file or names list', 'env.example')
  .option('--apply', 'Apply the prune (default is a dry-run preview)')
  .option('--dry-run', 'Preview only (default)')
  .option('--json', 'Output summary as JSON')
  .action((idOrUrl, cmdOpts) => pruneEnvCommand(idOrUrl, { ...program.opts(), ...cmdOpts }));

envCmd
  .command('pull [idOrUrl]')
  .description('Pull environment variables directly into a local .env file')
  .option('-f, --file <filepath>', 'Target output file path', '.env')
  .option('--append', 'Append new variables without overwriting existing entries')
  .option('--names-only', 'Write KEY= placeholders without values')
  .option('--share-key <key>', 'Decryption share key for public link')
  .action((idOrUrl, cmdOpts) => pullEnvCommand(idOrUrl, { ...program.opts(), ...cmdOpts }));

envCmd
  .command('run [idOrUrl] [command...]')
  .description('Inject environment variables from kylrix.json, a secret, or a public link and execute a command')
  .option('-e, --env <name>', 'Environment name from kylrix.json (default: development)')
  .option('--share-key <key>', 'Decryption share key for public link')
  .option('--agent-token <token>', 'Agent key for local client-side decryption (prefer KYLRIX_AGENT_KEY)')
  .allowUnknownOption()
  .action((idOrUrl, commandArgs, cmdOpts) => {
    // Include the token after `run` verbatim: when it is `--`, the separator
    // must survive so argv resolution can tell the secret from the command.
    const rawArgs = process.argv.slice(process.argv.indexOf('run') + 1);
    const resolved = resolveEnvRunArgs(idOrUrl, commandArgs, rawArgs);
    return runEnvCommand(resolved.idOrUrl, resolved.command, { ...program.opts(), ...cmdOpts });
  });

envCmd
  .command('push [name]')
  .description('Push a local .env file into an encrypted vault secret (name defaults to the project name)')
  .option('-f, --file <filepath>', 'Source .env file path', '.env')
  .option('--names-only', 'After pushing, rewrite the file to KEY= placeholders plus SECRETS_ID=<id>')
  .option('--public', 'Mark secret as publicly accessible via share link')
  .option('--new', 'Create a new bundle even when this repository already has one')
  .option('--prune', 'Delete remote keys that are no longer in the local file (otherwise they are kept)')
  .action((name, cmdOpts) => pushEnvCommand(name, { ...program.opts(), ...cmdOpts, isPublic: cmdOpts.public }));

envCmd
  .command('list')
  .description('List all project environment variable bundles in the active workspace')
  .option('-l, --limit <number>', 'Number of records (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .option('--page <number>', 'Page number (default: 1)', '1')
  .action((cmdOpts) => listEnvsCommand({ ...program.opts(), ...cmdOpts }));

// ── POSIX Process Wrapper (kylrix exec) ──
program
  .command('exec [idOrUrl] [command...]')
  .description('Zero-leak POSIX process wrapper: inject secrets from kylrix.json or a secret ID into transient child env and purge RAM on exit')
  .option('-e, --env <name>', 'Environment name from kylrix.json (default: development)')
  .option('--share-key <key>', 'Decryption share key for public vault link')
  .option('--agent-token <token>', 'Agent key for local client-side decryption (prefer KYLRIX_AGENT_KEY)')
  .option('--token <token>', 'Agent key (KYLRIX_AGENT_KEY) for agent-key unlock mode')
  .option('--json', 'Print loaded item names as JSON')
  .allowUnknownOption()
  .action((idOrUrl, commandArgs, cmdOpts) => {
    // Include the token after `exec` verbatim: when it is `--`, the separator
    // must survive so argv resolution can tell the secret from the command.
    const execIdx = process.argv.indexOf('exec');
    const rawArgs = execIdx >= 0 ? process.argv.slice(execIdx + 1) : [];
    const merged = { ...program.opts(), ...cmdOpts };
    const resolved = resolveExecArgs(idOrUrl, commandArgs, rawArgs, shouldUseAetMode(merged));
    return execCommand(resolved.idOrUrl, resolved.command, merged);
  });

// ── 6. TOTP 2FA Authenticator ──
const totp = program.command('totp').alias('2fa').description('Client-encrypted 2FA authenticator for one-time codes');

totp
  .command('list')
  .description('List 2FA TOTP accounts and live verification codes')
  .action((cmdOpts) => listTotpCommand({ ...program.opts(), ...cmdOpts }));

totp
  .command('code <id>')
  .description('Generate the current 6-digit 2FA code for an account')
  .option('--pure', 'Output raw 6-digit number only (for pipes/scripts)')
  .action((id, cmdOpts) => getTotpCodeCommand(id, { ...program.opts(), ...cmdOpts }));

totp
  .command('create <name>')
  .description('Add a new TOTP 2FA secret key')
  .requiredOption('-s, --secret <secret>', 'Base32 TOTP secret seed')
  .option('--issuer <issuer>', 'Service issuer (e.g. GitHub, Google)')
  .option('--account <account>', 'Account email or username')
  .action((name, cmdOpts) => createTotpCommand(name, { ...program.opts(), ...cmdOpts }));

totp
  .command('delete <id>')
  .description('Delete a TOTP seed')
  .action((id, cmdOpts) => deleteTotpCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 7. Agentic Sessions ──
const agents = program.command('agents').alias('agent').description('Autonomous AI agents and execution sessions');

agents
  .command('list')
  .alias('sessions')
  .description('List agent execution sessions')
  .option('--harness <runner>', 'Filter by harness type')
  .action((cmdOpts) => listAgentSessionsCommand({ ...program.opts(), ...cmdOpts }));

agents
  .command('get <id>')
  .description('Get agent session execution logs and status')
  .action((id, cmdOpts) => getAgentSessionCommand(id, { ...program.opts(), ...cmdOpts }));

agents
  .command('start <title>')
  .description('Start a new autonomous agent session')
  .option('-p, --prompt <prompt>', 'Initial task prompt')
  .option('--harness <harness>', 'Harness runner', 'gemini')
  .action((title, cmdOpts) => startAgentSessionCommand(title, { ...program.opts(), ...cmdOpts }));

agents
  .command('delete <id>')
  .description('Delete an agent session')
  .action((id, cmdOpts) => deleteAgentSessionCommand(id, { ...program.opts(), ...cmdOpts }));

agents
  .command('checkpoint <id> [summary]')
  .description('Write a portable progress checkpoint into a session')
  .option('-m, --message <text>', 'Checkpoint summary (alternative to the positional argument)')
  .option('-f, --file <path>', 'Read the summary from a file')
  .option('-k, --kind <kind>', 'progress | decision | handoff | milestone | blocker | note')
  .option('--title <title>', 'Short label')
  .option('--status <status>', 'Current status (in_progress, blocked, done...)')
  .option('--next <step>', 'The single next step a fresh agent should take')
  .option('--decisions <items>', 'Comma-separated decisions made')
  .option('--open <items>', 'Comma-separated open threads')
  .option('--blockers <items>', 'Comma-separated blockers')
  .option('--files <items>', 'Comma-separated files or paths touched')
  .option('--tests <state>', 'Test or verification state')
  .option('--repo <repo>', 'Repo URL/slug (auto-detected from git origin when omitted)')
  .option('--branch <branch>', 'Current git branch')
  .option('--commit <sha>', 'Current commit')
  .option('--harness <name>', 'Who wrote it (claude-code, codex, cursor, kylrix...)')
  .option('--dedupe-key <key>', 'Idempotency key; retries return the existing checkpoint')
  .option('--refs <json>', 'JSON object of related note/goal/idea ids')
  .option('--json', 'Output raw JSON')
  .action((id, summary, cmdOpts) =>
    checkpointAgentSessionCommand(id, summary, { ...program.opts(), ...cmdOpts }));

agents
  .command('checkpoints <id>')
  .description('List checkpoints for a session')
  .option('--since-seq <number>', 'Only checkpoints after this sequence')
  .option('-l, --limit <number>', 'Max checkpoints (default: 100)')
  .option('--json', 'Output raw JSON')
  .action((id, cmdOpts) =>
    listAgentSessionCheckpointsCommand(id, { ...program.opts(), ...cmdOpts }));

agents
  .command('resume')
  .description('Resume a session by id or repo and print a handoff prompt')
  .option('--session <id>', 'Explicit session id')
  .option('--repo <repo>', 'Repo URL/slug (auto-detected from git origin when omitted)')
  .option('--since-seq <number>', 'Return checkpoints after this sequence')
  .option('--json', 'Output raw JSON')
  .action((cmdOpts) => resumeAgentSessionCommand({ ...program.opts(), ...cmdOpts }));

agents
  .command('brief <id>')
  .description('Show the current compact brief (session memory)')
  .option('--json', 'Output raw JSON')
  .action((id, cmdOpts) => getAgentSessionBriefCommand(id, { ...program.opts(), ...cmdOpts }));

agents
  .command('connect [command...]')
  .description('Check an agent key and start Claude Code, Cursor, or any command with it loaded')
  .option('--claude-code', 'Start Claude Code (claude) with the agent key')
  .option('--cursor', 'Start Cursor Agent (cursor-agent) with the agent key')
  .option('--check', 'Only check the agent key and show what it can open')
  .option('--agent-token <token>', 'Agent key (prefer KYLRIX_AGENT_KEY)')
  .option('--json', 'Output agent key metadata as JSON')
  .allowUnknownOption()
  .action((command, cmdOpts) => {
    const connectIdx = process.argv.indexOf('connect');
    const rawArgs = connectIdx >= 0 ? process.argv.slice(connectIdx + 1) : [];
    const sep = rawArgs.indexOf('--');
    const cmd =
      sep >= 0
        ? rawArgs.slice(sep + 1)
        : (() => {
            const operands = stripCliOptions(rawArgs, [
              '--agent-token',
              '-u',
              '--url',
              '-t',
              '--token',
              '-w',
              '--workspace',
            ]);
            return operands.length > 0 ? operands : Array.isArray(command) ? command : [];
          })();
    return connectAgentCommand(cmd, { ...program.opts(), ...cmdOpts });
  });

// ── 7b. Feedback & Bug Reports ──
const feedback = program
  .command('feedback')
  .description('Report a bug or send feedback to the Kylrix team (works without login)');

feedback
  .command('submit [message]')
  .alias('report')
  .description('Submit a bug report, feature request, or general feedback')
  .option('--title <title>', 'Short one-line summary')
  .option('--details <details>', 'Full details (alternative to the positional message)')
  .option('--category <category>', 'Bug Report | Feature Request | General Feedback | Performance Issue')
  .option('--module <module>', 'Affected area, e.g. Vault, Sync, CLI, Agents, Forms')
  .option('--json', 'Output raw JSON')
  .action((message, cmdOpts) => submitFeedbackCommand(message, { ...program.opts(), ...cmdOpts }));

// ── 8. Global Search ──
program
  .command('search <query>')
  .alias('s')
  .description('Unified search across ideas, goals, events, forms, flows, and secrets')
  .option('-l, --limit <number>', 'Number of results (default: 50, 0 for all)', '50')
  .option('-a, --all', 'Return all results without limit')
  .option('--remote', 'Query the server-side unified search index instead of local-first search')
  .action((query, cmdOpts) => searchCommand(query, { ...program.opts(), ...cmdOpts }));

// ── 9. Share Links ──
program
  .command('share <kind> <id>')
  .description('Generate a share link for a resource (idea, goal, vault, form, flow)')
  .action((kind, id, cmdOpts) => shareCommand(kind, id, { ...program.opts(), ...cmdOpts }));

// ── 10. Events ──
const events = program.command('events').description('Manage calendar events and schedules');

events
  .command('list')
  .description('List calendar events')
  .option('-l, --limit <number>', 'Number of records (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .action((cmdOpts) => listEventsCommand({ ...program.opts(), ...cmdOpts }));

events
  .command('create [title]')
  .description('Create a calendar event (title, or a .ics calendar file path)')
  .option('--start <time>', 'ISO start time (e.g. 2026-09-25T14:00:00Z)')
  .option('--end <time>', 'ISO end time')
  .option('-d, --description <text>', 'Event description')
  .option('--location <text>', 'Event location')
  .option('-f, --file <path>', 'Import events from an .ics calendar file')
  .action((title, cmdOpts) =>
    createEventCommand(title, {
      ...program.opts(),
      ...cmdOpts,
      startTime: cmdOpts.start,
      endTime: cmdOpts.end,
    })
  );

events
  .command('delete <id>')
  .description('Delete an event')
  .action((id, cmdOpts) => deleteEventCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 11. Forms ──
const forms = program.command('forms').description('Manage interactive forms');

forms
  .command('list')
  .description('List forms')
  .option('-l, --limit <number>', 'Number of records (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .action((cmdOpts) => listFormsCommand({ ...program.opts(), ...cmdOpts }));

forms
  .command('get <id>')
  .description('Get form details and schema')
  .action((id, cmdOpts) => getFormCommand(id, { ...program.opts(), ...cmdOpts }));

forms
  .command('create <title>')
  .description('Create a form')
  .option('-d, --description <text>', 'Form description')
  .action((title, cmdOpts) => createFormCommand(title, { ...program.opts(), ...cmdOpts }));

forms
  .command('delete <id>')
  .description('Delete a form')
  .action((id, cmdOpts) => deleteFormCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 12. Flows ──
const flows = program.command('flows').description('Manage automations and workflow pipelines');

flows
  .command('list')
  .description('List workflow automations')
  .option('-l, --limit <number>', 'Number of records (default: 50, 0 for all)', '50')
  .option('-a, --all', 'List all records without limit')
  .action((cmdOpts) => listFlowsCommand({ ...program.opts(), ...cmdOpts }));

flows
  .command('get <id>')
  .description('Get flow specification')
  .action((id, cmdOpts) => getFlowCommand(id, { ...program.opts(), ...cmdOpts }));

flows
  .command('create [title]')
  .description('Create a workflow automation')
  .option('-d, --description <text>', 'Workflow description')
  .option('-t, --template <id>', 'Start from a flow template')
  .option('-k, --kind <kind>', 'automation | agent | template')
  .option('-w, --workspace <id>', 'Workspace id (or "none" for personal)')
  .option('--steps <json>', 'Steps as JSON or @file.json')
  .option('--triggers <json>', 'Triggers as JSON or @file.json')
  .action((title, cmdOpts) => createFlowCommand(title, { ...program.opts(), ...cmdOpts }));

flows
  .command('update <id>')
  .description('Update a workflow')
  .option('-n, --name <text>', 'Flow name')
  .option('-d, --description <text>', 'Workflow description')
  .option('-k, --kind <kind>', 'automation | agent | template')
  .option('-w, --workspace <id>', 'Workspace id (or "none" for personal)')
  .option('--steps <json>', 'Steps as JSON or @file.json')
  .option('--triggers <json>', 'Triggers as JSON or @file.json')
  .option('--status <status>', 'Local status label')
  .action((id, cmdOpts) => updateFlowCommand(id, { ...program.opts(), ...cmdOpts }));

flows
  .command('delete <id>')
  .description('Delete a workflow')
  .action((id, cmdOpts) => deleteFlowCommand(id, { ...program.opts(), ...cmdOpts }));

flows
  .command('templates')
  .description('List built-in flow templates')
  .action((cmdOpts) => listFlowTemplatesCommand({ ...program.opts(), ...cmdOpts }));

flows
  .command('primitives')
  .description('List available trigger and action primitives')
  .action((cmdOpts) => listFlowPrimitivesCommand({ ...program.opts(), ...cmdOpts }));

flows
  .command('draft <prompt>')
  .description('Draft a flow from a plain-language request')
  .option('-w, --workspace <id>', 'Workspace id')
  .option('--save', 'Create the draft immediately')
  .action((prompt, cmdOpts) => draftFlowCommand(prompt, { ...program.opts(), ...cmdOpts }));

flows
  .command('run <id>')
  .description('Run a flow now')
  .option('-p, --payload <json>', 'Trigger payload as JSON or @file.json')
  .action((id, cmdOpts) => runFlowCommand(id, { ...program.opts(), ...cmdOpts }));

flows
  .command('runs <id>')
  .description('List recent flow runs')
  .option('-l, --limit <number>', 'Maximum runs (default 25)')
  .action((id, cmdOpts) => listFlowRunsCommand(id, { ...program.opts(), ...cmdOpts }));

flows
  .command('install <id>')
  .description('Install a flow for the current account')
  .option('--scope <scope>', 'Installation scope (personal or workspace)')
  .action((id, cmdOpts) => installFlowCommand(id, { ...program.opts(), ...cmdOpts }));

flows
  .command('uninstall <id>')
  .description('Remove a flow installation')
  .action((id, cmdOpts) => uninstallFlowCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 13. Chats & Hangouts ──
const chats = program.command('hangouts').alias('chats').description('Discussions and real-time hangouts');

chats
  .command('list')
  .description('List chat conversations')
  .option('-l, --limit <number>', 'Number of conversations', '25')
  .action((cmdOpts) => listChatsCommand({ ...program.opts(), ...cmdOpts }));

chats
  .command('get <conversationId>')
  .description('Get chat conversation details')
  .action((conversationId, cmdOpts) => getChatCommand(conversationId, { ...program.opts(), ...cmdOpts }));

chats
  .command('messages <conversationId>')
  .description('Read recent messages from a conversation')
  .option('-l, --limit <number>', 'Number of messages', '50')
  .option('--channel <nameOrId>', 'Filter by channel (name, slug, id, or "general")')
  .action((conversationId, cmdOpts) =>
    listChatMessagesCommand(conversationId, { ...program.opts(), ...cmdOpts })
  );

chats
  .command('send <message>')
  .description('Send a message')
  .option('-c, --conversation <id>', 'Target conversation ID')
  .option('-p, --participant <userId>', 'Target participant user ID (for direct chat)')
  .option('--channel <nameOrId>', 'Target channel (name, slug, id, or "general")')
  .option('--reply-to <messageId>', 'Reply directly to a message (keeps its channel)')
  .action((message, cmdOpts) =>
    sendChatMessageCommand(message, {
      ...program.opts(),
      ...cmdOpts,
      conversationId: cmdOpts.conversation,
      participantId: cmdOpts.participant,
    })
  );

chats
  .command('channels <conversationId>')
  .description('List channels in a conversation')
  .action((conversationId, cmdOpts) =>
    listChatChannelsCommand(conversationId, { ...program.opts(), ...cmdOpts })
  );

chats
  .command('channel-create <conversationId> <name>')
  .description('Create a channel in a conversation')
  .action((conversationId, name, cmdOpts) =>
    createChatChannelCommand(conversationId, name, { ...program.opts(), ...cmdOpts })
  );

chats
  .command('channel-rename <conversationId> <channelId> <name>')
  .description('Rename a channel')
  .action((conversationId, channelId, name, cmdOpts) =>
    renameChatChannelCommand(conversationId, channelId, name, { ...program.opts(), ...cmdOpts })
  );

chats
  .command('channel-delete <conversationId> <channelId>')
  .description('Delete a channel (messages move to general)')
  .action((conversationId, channelId, cmdOpts) =>
    deleteChatChannelCommand(conversationId, channelId, { ...program.opts(), ...cmdOpts })
  );

// ── 14. Threads ──
const threads = program.command('threads').description('Unified comment and discussion threads');

threads
  .command('list')
  .description('List threads')
  .option('--parent-kind <kind>', 'Filter by parent resource kind (idea, goal, workspace, etc.)')
  .option('--parent-id <id>', 'Filter by parent resource ID')
  .action((cmdOpts) => listThreadsCommand({ ...program.opts(), ...cmdOpts }));

threads
  .command('messages <threadId>')
  .description('Read messages in a thread')
  .action((threadId, cmdOpts) => listThreadMessagesCommand(threadId, { ...program.opts(), ...cmdOpts }));

threads
  .command('send <threadId> <message>')
  .description('Post a message into a thread')
  .action((threadId, message, cmdOpts) =>
    sendThreadMessageCommand(threadId, message, { ...program.opts(), ...cmdOpts })
  );

// ── 14b. Universal Collaboration ──
const collaborators = program
  .command('collaborators')
  .alias('collab')
  .description('Share and manage access across any resource (ideas, goals, workspaces)');

collaborators
  .command('list [resourceType] [resourceId]')
  .alias('ls')
  .description('List shared-with-me resources, or collaborators of a specific resource')
  .action((resourceType, resourceId, cmdOpts) =>
    listCollaboratorsCommand({
      ...program.opts(),
      ...cmdOpts,
      resourceType,
      resourceId,
    })
  );

collaborators
  .command('invite <resourceType> <resourceId> <targetUserId>')
  .description('Invite a user to a resource')
  .option('-p, --permission <level>', 'Permission (read, write, admin)', 'write')
  .action((resourceType, resourceId, targetUserId, cmdOpts) =>
    inviteCollaboratorCommand(resourceType, resourceId, targetUserId, { ...program.opts(), ...cmdOpts })
  );

collaborators
  .command('respond <resourceType> <resourceId>')
  .description('Accept or decline a collaboration invitation')
  .option('--accept', 'Accept the invitation (default)')
  .option('--decline', 'Decline the invitation')
  .action((resourceType, resourceId, cmdOpts) =>
    respondCollaboratorCommand(resourceType, resourceId, { ...program.opts(), ...cmdOpts })
  );

collaborators
  .command('remove <resourceType> <resourceId> <targetUserId>')
  .alias('rm')
  .description('Remove a collaborator from a resource')
  .action((resourceType, resourceId, targetUserId, cmdOpts) =>
    removeCollaboratorCommand(resourceType, resourceId, targetUserId, { ...program.opts(), ...cmdOpts })
  );

collaborators
  .command('key <itemId> [access]')
  .alias('token')
  .description('Create a scoped key for one or more object ids (read, write, or admin)')
  .option('-t, --type <resourceType>', 'Object type (auto-detected from the item id when omitted)')
  .option('-o, --objects <ids>', 'Comma-separated additional object ids to include in the same scoped key')
  .option('-p, --permission <level>', 'Access level: read, write, or admin')
  .option('--scope <level>', 'Alias for --permission')
  .option('-n, --name <label>', 'Key label')
  .option('--expires <days>', 'Days until expiry (0 for never)', '0')
  .action((itemId, access, cmdOpts) => {
    const extraItems = String(cmdOpts.objects || '')
      .split(',')
      .map((id: string) => id.trim())
      .filter(Boolean);
    return createCollaboratorKeyCommand([itemId, ...extraItems], {
      ...program.opts(),
      ...cmdOpts,
      permission: access || cmdOpts.scope || cmdOpts.permission,
    });
  });

collaborators
  .command('keys')
  .alias('tokens')
  .description('List scoped keys')
  .option('-t, --type <resourceType>', 'Filter by object type')
  .option('-i, --item <itemId>', 'Filter by item id')
  .action((cmdOpts) => listCollaboratorKeysCommand({ ...program.opts(), ...cmdOpts }));

collaborators
  .command('update-key <tokenId> [access]')
  .alias('update-token')
  .description('Change a scoped key permission (read, write, or admin)')
  .option('-p, --permission <level>', 'Access level: read, write, or admin')
  .option('--scope <level>', 'Alias for --permission')
  .action((tokenId, access, cmdOpts) =>
    updateCollaboratorKeyCommand(tokenId, {
      ...program.opts(),
      ...cmdOpts,
      permission: access || cmdOpts.scope || cmdOpts.permission,
    })
  );

collaborators
  .command('revoke-key <tokenId>')
  .alias('revoke-token')
  .description('Revoke a scoped key')
  .action((tokenId, cmdOpts) =>
    revokeCollaboratorKeyCommand(tokenId, { ...program.opts(), ...cmdOpts })
  );

// ── 14c. Graph Objects & Identities ──
const objects = program.command('objects').description('Inspect unified graph objects across workspaces');

objects
  .command('list')
  .alias('ls')
  .description('List unified graph objects')
  .option('-l, --limit <number>', 'Number of records', '50')
  .action((cmdOpts) => listObjectsCommand({ ...program.opts(), ...cmdOpts }));

const identities = program.command('identities').alias('identity').description('Inspect account, workspace, and agent identities');

identities
  .command('list')
  .alias('ls')
  .description('List identities for the current account')
  .action((cmdOpts) => listIdentitiesCommand({ ...program.opts(), ...cmdOpts }));

// ── 15. Billing & Settings ──
const billing = program.command('billing').description('Manage subscription, Pro upgrades, and crypto checkout');

billing
  .command('status')
  .description('View account subscription status and tier')
  .action((cmdOpts) => billingStatusCommand({ ...program.opts(), ...cmdOpts }));

billing
  .command('coins')
  .description('List supported cryptocurrency payment tickers')
  .action((cmdOpts) => listBillingCoinsCommand({ ...program.opts(), ...cmdOpts }));

billing
  .command('checkout <planId>')
  .description('Create an upgrade checkout session or direct on-chain crypto payment address')
  .option('-m, --months <count>', 'Number of months to purchase', '1')
  .option('--method <method>', 'Payment method: card or crypto')
  .option('--seats <count>', 'Seat count for Teams plans')
  .option('--country <code>', 'Billing country code (default US)')
  .option('--ticker <coin>', 'Direct crypto coin ticker (e.g. polygon/usdt, btc, solana/usdt)')
  .option('--coupon <couponId>', 'Discount coupon code')
  .option('--gift-recipient-id <userId>', 'Gift the subscription to a user ID')
  .option('--gift-recipient-name <name>', 'Gift recipient name')
  .option('--gift-message <message>', 'Gift message')
  .action((planId, cmdOpts) => checkoutBillingCommand(planId, { ...program.opts(), ...cmdOpts }));

billing
  .command('coupon <couponId>')
  .description('Redeem a gift or promotional discount coupon')
  .action((couponId, cmdOpts) => claimCouponCommand(couponId, { ...program.opts(), ...cmdOpts }));

program
  .command('settings')
  .description('Inspect account settings and configuration')
  .action((cmdOpts) => whoamiCommand({ ...program.opts(), ...cmdOpts }));

// ── 16. Admin & Health Check ──
const admin = program
  .command('admin')
  .description('Admin operations (ADMINS allowlist + personal security:write token)')
  .action((cmdOpts) => adminStatusCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('status')
  .description('Verify admin access, token scopes, and Edge Shield health')
  .action((cmdOpts) => adminStatusCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('stats')
  .description('Platform stats (users, content, revenue, health)')
  .action((cmdOpts) => adminStatsCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('users')
  .description('List platform users')
  .option('-s, --search <text>', 'Search id, name, email, or username')
  .option('--verified', 'Only verified emails')
  .option('-l, --limit <number>', 'Maximum rows (default 100, max 200)')
  .action((cmdOpts) => adminUsersCommand({ ...program.opts(), ...cmdOpts }));

const adminCoupons = admin
  .command('coupons')
  .description('List coupons')
  .action((cmdOpts) => adminCouponsListCommand({ ...program.opts(), ...cmdOpts }));

adminCoupons
  .command('create')
  .description('Create a coupon (open or targeted)')
  .option('-d, --discount <percent>', 'Discount percent (required)')
  .option('-u, --users <ids>', 'Comma-separated user ids for targeted coupons')
  .option('--title <text>', 'Coupon title')
  .option('--note <text>', 'Internal note')
  .option('-l, --limit <number>', 'Redemption limit (default 1)')
  .option('-m, --months <number>', 'Prepaid months (default 1)')
  .option('--plan <id>', 'Plan id (default PRO_MONTH)')
  .option('--expires <iso>', 'Expiry timestamp')
  .action((cmdOpts) => adminCouponCreateCommand({ ...program.opts(), ...cmdOpts }));

adminCoupons
  .command('revoke <id>')
  .description('Revoke a coupon')
  .action((id, cmdOpts) => adminCouponRevokeCommand(id, { ...program.opts(), ...cmdOpts }));

adminCoupons
  .command('delete <id>')
  .description('Delete a coupon')
  .action((id, cmdOpts) => adminCouponDeleteCommand(id, { ...program.opts(), ...cmdOpts }));

admin
  .command('emails')
  .description('Send a templated admin email to verified users')
  .option('-i, --ids <ids>', 'Comma-separated user ids (required)')
  .option('-t, --template <id>', 'welcome | security-alert | maintenance | subscription-update')
  .action((cmdOpts) => adminEmailsCommand({ ...program.opts(), ...cmdOpts }));

const adminEmail = admin
  .command('email')
  .description('Email templates, recipients, contacts, and Loops campaign drafts')
  .action((cmdOpts) => adminEmailTemplatesCommand({ ...program.opts(), ...cmdOpts }));

adminEmail
  .command('create')
  .description('Create an email template')
  .option('--name <name>', 'Template name (required)')
  .option('--subject <subject>', 'Subject line (required)')
  .option('--body <markdown>', 'Template body in markdown-lite')
  .option('--file <path>', 'Read template body from a file')
  .option('--description <text>', 'Internal description')
  .option('--preview <text>', 'Preview text')
  .option('--from-name <name>', 'Sender name')
  .option('--from-email <email>', 'Sender email')
  .option('--reply-to <email>', 'Reply-to email')
  .option('--category <category>', 'Category label')
  .action((cmdOpts) => adminEmailTemplateCreateCommand({ ...program.opts(), ...cmdOpts }));

adminEmail
  .command('update <id>')
  .description('Update an email template')
  .option('--name <name>', 'Template name')
  .option('--subject <subject>', 'Subject line')
  .option('--body <markdown>', 'Template body in markdown-lite')
  .option('--file <path>', 'Read template body from a file')
  .option('--description <text>', 'Internal description')
  .option('--preview <text>', 'Preview text')
  .option('--from-name <name>', 'Sender name')
  .option('--from-email <email>', 'Sender email')
  .option('--reply-to <email>', 'Reply-to email')
  .option('--category <category>', 'Category label')
  .action((id, cmdOpts) => adminEmailTemplateUpdateCommand(id, { ...program.opts(), ...cmdOpts }));

adminEmail
  .command('delete <id>')
  .description('Delete an email template and its linked Loops state')
  .action((id, cmdOpts) => adminEmailTemplateDeleteCommand(id, { ...program.opts(), ...cmdOpts }));

adminEmail
  .command('recipients')
  .description('List users with resolved usernames for email')
  .option('-s, --search <text>', 'Search name, email, username, or id')
  .option('-l, --limit <number>', 'Maximum rows (default 100, max 200)')
  .option('--offset <number>', 'Row offset for pagination')
  .option('--include-unverified', 'Include unverified emails')
  .action((cmdOpts) => adminEmailRecipientsCommand({ ...program.opts(), ...cmdOpts }));

adminEmail
  .command('loops')
  .description('Show Loops API status, mailing lists, and custom properties')
  .action((cmdOpts) => adminEmailLoopsCommand({ ...program.opts(), ...cmdOpts }));

adminEmail
  .command('list-create <name>')
  .description('Create a Loops mailing list')
  .option('--description <text>', 'List description')
  .option('--public', 'Allow public signup in Loops')
  .action((name, cmdOpts) => adminEmailListCreateCommand(name, { ...program.opts(), ...cmdOpts }));

adminEmail
  .command('prepare-campaign <templateId>')
  .description('Sync selected recipients to a Loops list and prepare a draft campaign (never sends)')
  .option('-i, --ids <ids>', 'Comma-separated user ids')
  .option('--all', 'Select every recipient matching the filter (not just the loaded page)')
  .option('--exclude <ids>', 'With --all, exclude these user ids')
  .option('--list <id>', 'Mailing list id for the campaign audience (required)')
  .option('--name <name>', 'Campaign name in Loops')
  .option('-s, --search <text>', 'Select recipients matching search')
  .option('-l, --limit <number>', 'Maximum recipients (default 100, max 500)')
  .option('--include-unverified', 'Include unverified emails')
  .action((templateId, cmdOpts) => adminEmailCampaignPrepareCommand(templateId, { ...program.opts(), ...cmdOpts }));

adminEmail
  .command('sync-contacts')
  .description('Upsert selected recipients as Loops contacts without sending')
  .option('-i, --ids <ids>', 'Comma-separated user ids')
  .option('--all', 'Select every recipient matching the filter (not just the loaded page)')
  .option('--exclude <ids>', 'With --all, exclude these user ids')
  .option('--list <id>', 'Mailing list id to add contacts to')
  .option('-s, --search <text>', 'Select recipients matching search')
  .option('-l, --limit <number>', 'Maximum recipients (default 100, max 200)')
  .option('--include-unverified', 'Include unverified emails')
  .action((cmdOpts) => adminEmailContactsSyncCommand({ ...program.opts(), ...cmdOpts }));

adminEmail
  .command('sync-campaign <templateId>')
  .description('Create or update a Loops Draft campaign from a template (never sends)')
  .option('--list <id>', 'Mailing list id for the campaign')
  .option('--name <name>', 'Campaign name in Loops')
  .action((templateId, cmdOpts) => adminEmailCampaignSyncCommand(templateId, { ...program.opts(), ...cmdOpts }));

adminEmail
  .command('render-campaign <templateId>')
  .description('Render the synced Loops draft to final fixed-theme HTML')
  .option('--username <name>', 'Sample contact username (default "there")')
  .action((templateId, cmdOpts) => adminEmailCampaignRenderCommand(templateId, { ...program.opts(), ...cmdOpts }));

adminEmail
  .command('preview-campaign <templateId>')
  .description('Send a Loops test preview (up to 5 addresses) of a synced draft')
  .option('--emails <emails>', 'Comma-separated test addresses (required)')
  .option('--username <name>', 'Sample contact username (default "there")')
  .action((templateId, cmdOpts) => adminEmailCampaignPreviewCommand(templateId, { ...program.opts(), ...cmdOpts }));

admin
  .command('billing')
  .description('Billing overview and recent transactions')
  .option('-s, --search <text>', 'Search transactions or users')
  .option('--provider <provider>', 'Filter by payment provider')
  .option('--status <status>', 'Filter by transaction status')
  .option('-l, --limit <number>', 'Maximum transactions')
  .action((cmdOpts) => adminBillingCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('seal')
  .description('Seal key status and managed-user counts')
  .action((cmdOpts) => adminSealCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('export')
  .description('Generate a platform export')
  .option('-k, --kind <kind>', 'platform | users | transactions | webhooks | coupons | audit | subscriptions | sponsorships')
  .option('-f, --format <format>', 'csv | json')
  .option('-o, --out <path>', 'Write the export to a file (mode 0600)')
  .action((cmdOpts) => adminExportCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('document')
  .description('Generate a compliance document')
  .option('-k, --kind <kind>', 'platform | transaction')
  .option('-t, --transaction <id>', 'Transaction id (for kind=transaction)')
  .option('-o, --out <path>', 'Write the document to a file (mode 0600)')
  .action((cmdOpts) => adminDocumentCommand({ ...program.opts(), ...cmdOpts }));

admin
  .command('ai [question]')
  .description('Run an aggregate-only AI operations briefing')
  .action((question, cmdOpts) => adminAiCommand(question, { ...program.opts(), ...cmdOpts }));

admin
  .command('audit')
  .description('Read platform audit logs')
  .option('--action <action>', 'Exact audit action')
  .option('--prefix <prefix>', 'Audit action prefix')
  .option('--status <status>', 'success | error | denied')
  .option('--source <source>', 'web | api | mcp | system')
  .option('--actor <userId>', 'Filter by actor user id')
  .option('--resource <type>', 'Filter by resource type')
  .option('-l, --limit <number>', 'Maximum entries')
  .option('--before <iso>', 'Only entries before this timestamp')
  .action((cmdOpts) => adminAuditCommand({ ...program.opts(), ...cmdOpts }));

// ── 17. Tags & Trash ──
const tags = program.command('tags').description('Organize resources with tags');

tags
  .command('list')
  .description('List tags')
  .action((cmdOpts) => listTagsCommand({ ...program.opts(), ...cmdOpts }));

tags
  .command('create <name>')
  .description('Create a tag')
  .option('--color <color>', 'Tag color hex or theme name')
  .action((name, cmdOpts) => createTagCommand(name, { ...program.opts(), ...cmdOpts }));

tags
  .command('delete <id>')
  .description('Delete a tag')
  .action((id, cmdOpts) => deleteTagCommand(id, { ...program.opts(), ...cmdOpts }));

const trash = program.command('trash').description('Inspect and restore soft-deleted items');

trash
  .command('list')
  .description('List deleted items in trash')
  .action((cmdOpts) => listTrashCommand({ ...program.opts(), ...cmdOpts }));

trash
  .command('restore <kind> <id>')
  .description('Restore a soft-deleted item')
  .action((kind, id, cmdOpts) => restoreTrashCommand(kind, id, { ...program.opts(), ...cmdOpts }));

trash
  .command('purge <kind> <id>')
  .description('Permanently purge a deleted item')
  .action((kind, id, cmdOpts) => purgeTrashCommand(kind, id, { ...program.opts(), ...cmdOpts }));

// ── 18a. Portable Data Export ──
program
  .command('export')
  .description('Export your Kylrix data as a portable kylrix-export JSON bundle')
  .option('-c, --categories <list>', 'Comma-separated categories (ideas,goals,forms,events,secrets,codes,workspaces,profile)')
  .option('-o, --out <file>', 'Write to this file, or "-" for stdout')
  .action((cmdOpts) => exportDataCommand({ ...program.opts(), ...cmdOpts }));

// ── 18. Sync Local to Cloud ──
program
  .command('sync')
  .description('Synchronize local-first memory and workspace records to your Kylrix cloud workspace')
  .option('--verify', 'Verify the sync handshake with the cloud without pushing or pulling')
  .action((cmdOpts) =>
    cmdOpts.verify
      ? verifySyncCommand({ ...program.opts(), ...cmdOpts })
      : syncCommand({ ...program.opts(), ...cmdOpts })
  );

// ── 19. Self-Update / Upgrade ──
program
  .command('update')
  .alias('upgrade')
  .description('Check for updates and automatically upgrade the CLI to the latest version')
  .option('--force', 'Force re-installation even if already on latest version')
  .action((cmdOpts) => updateCommand({ ...program.opts(), ...cmdOpts }));

// ── 20. MCP Stdio Server Bridge ──
const mcp = program
  .command('mcp')
  .description('Start the Model Context Protocol (MCP) server over stdio, or discover/call MCP tools directly')
  .option('--agent-token <token>', 'Agent key for local client-side secret reads (prefer KYLRIX_AGENT_KEY)')
  .action((cmdOpts) => runStdioMcpServer({ ...program.opts(), ...cmdOpts }));

mcp
  .command('tools [query]')
  .description('List live MCP tools exposed by the server')
  .option('--full', 'Show full tool descriptions')
  .action((query, cmdOpts) => mcpToolsCommand(query, { ...program.opts(), ...cmdOpts }));

mcp
  .command('call <toolName> [json]')
  .description('Call an MCP tool directly with a JSON arguments object or @file.json')
  .action((toolName, json, cmdOpts) => mcpCallCommand(toolName, json, { ...program.opts(), ...cmdOpts }));


// ── 21. Extended Auth, Profile, Tokens & Notifications ──
const auth = program.command('auth').description('Authentication methods, OTP sign-in, and account credential management');

auth
  .command('status [email]')
  .description('Discover available signup/signin methods and per-email account status')
  .action((email, cmdOpts) => authStatusCommand(email, { ...program.opts(), ...cmdOpts }));

auth
  .command('signin')
  .description('Sign in with existing account credentials')
  .option('--email <email>', 'Account email')
  .option('--password <password>', 'Account password')
  .option('--identifier <value>', 'Email or username')
  .action((cmdOpts) => authSigninCommand({ ...program.opts(), ...cmdOpts }));

const otp = auth.command('otp').description('Email OTP signup and sign-in');
otp
  .command('send <email>')
  .description('Send an email one-time code (creates a verified account if unknown)')
  .action((email, cmdOpts) => authOtpSendCommand(email, { ...program.opts(), ...cmdOpts }));
otp
  .command('verify <email> <code>')
  .description('Verify an email OTP code and save the session token')
  .option('--name <name>', 'Display name for new accounts')
  .action((email, code, cmdOpts) => authOtpVerifyCommand(email, code, { ...program.opts(), ...cmdOpts }));

const telegram = auth.command('telegram').description('Telegram OTP sign-in');
telegram
  .command('send <email>')
  .description('Send a Telegram sign-in code')
  .action((email, cmdOpts) => authTelegramSendCommand(email, { ...program.opts(), ...cmdOpts }));
telegram
  .command('verify <email> <code>')
  .description('Verify a Telegram sign-in code')
  .action((email, code, cmdOpts) => authTelegramVerifyCommand(email, code, { ...program.opts(), ...cmdOpts }));

const authEmail = auth.command('email').description('Authenticated email verification');
authEmail
  .command('send <email>')
  .description('Send an email verification code for the signed-in account')
  .action((email, cmdOpts) => authEmailSendCommand(email, { ...program.opts(), ...cmdOpts }));
authEmail
  .command('verify <code>')
  .description('Verify the signed-in account email with a code')
  .action((code, cmdOpts) => authEmailVerifyCommand(code, { ...program.opts(), ...cmdOpts }));

auth
  .command('username <username>')
  .description('Claim or update the account username')
  .action((username, cmdOpts) => authUsernameCommand(username, { ...program.opts(), ...cmdOpts }));

auth
  .command('password')
  .alias('master-password')
  .description('Configure the vault keychain master passphrase')
  .option('--master-pass <pass>', 'New master passphrase (or set KYLRIX_MASTER_PASSWORD)')
  .option('--current-master-pass <pass>', 'Current master passphrase when rotating')
  .option('--disable-managed', 'Remove managed escrow unlock after configuring a personal passphrase')
  .action((cmdOpts) => authPasswordCommand({ ...program.opts(), ...cmdOpts }));

auth
  .command('guide')
  .description('Fetch the canonical Kylrix agent guide/instructions block')
  .option('--repo <repo>', 'Repository URL or slug')
  .option('--existing-version <version>', 'Current AGENTS.md guide version')
  .action((cmdOpts) => agentGuideCommand({ ...program.opts(), ...cmdOpts }));

const profile = program.command('profile').description('View and update account profile');
profile
  .command('get')
  .alias('show')
  .description('Show the signed-in profile')
  .action((cmdOpts) => profileGetCommand({ ...program.opts(), ...cmdOpts }));
profile
  .command('update [json]')
  .description('Update profile fields (JSON payload or flags)')
  .option('--display-name <name>', 'Display name')
  .option('--bio <text>', 'Short bio')
  .option('--website <url>', 'Website URL')
  .action((json, cmdOpts) => profileUpdateCommand(json, { ...program.opts(), ...cmdOpts }));

const preferences = program.command('preferences').alias('prefs').description('View and update account preferences');
preferences
  .command('get')
  .description('Show current preferences')
  .action((cmdOpts) => preferencesGetCommand({ ...program.opts(), ...cmdOpts }));
preferences
  .command('update <json>')
  .description('Update preferences from a JSON object or @file.json')
  .action((json, cmdOpts) => preferencesUpdateCommand(json, { ...program.opts(), ...cmdOpts }));

const notifications = program.command('notifications').alias('notifs').description('Inspect and mark account notifications');
notifications
  .command('list')
  .alias('ls')
  .description('List notifications')
  .action((cmdOpts) => notificationsListCommand({ ...program.opts(), ...cmdOpts }));
notifications
  .command('count')
  .description('Show unread notification count')
  .action((cmdOpts) => notificationsCountCommand({ ...program.opts(), ...cmdOpts }));
notifications
  .command('read-all')
  .description('Mark all notifications as read')
  .action((cmdOpts) => notificationsReadAllCommand({ ...program.opts(), ...cmdOpts }));
notifications
  .command('read <id>')
  .description('Mark one notification as read')
  .action((id, cmdOpts) => notificationsReadCommand(id, { ...program.opts(), ...cmdOpts }));

const tokens = program.command('tokens').alias('token').description('Inspect current token capabilities, scopes, and PATs');
tokens
  .command('info')
  .description('Show current token info')
  .action((cmdOpts) => tokenInfoCommand({ ...program.opts(), ...cmdOpts }));
tokens
  .command('enclave')
  .description('Show the current token enclave')
  .action((cmdOpts) => tokenEnclaveCommand({ ...program.opts(), ...cmdOpts }));
tokens
  .command('scopes')
  .description('List current token scopes')
  .action((cmdOpts) => tokenScopesCommand({ ...program.opts(), ...cmdOpts }));
tokens
  .command('scopes-update <scopes>')
  .description('Grant or replace token scopes (JSON array or comma-separated list)')
  .option('--mode <mode>', 'grant (default) or replace')
  .action((scopes, cmdOpts) => tokenScopesUpdateCommand(scopes, { ...program.opts(), ...cmdOpts }));
tokens
  .command('revoke')
  .description('Revoke the current token')
  .action((cmdOpts) => tokenRevokeCurrentCommand({ ...program.opts(), ...cmdOpts }));

const pats = program.command('pats').alias('pat').description('Manage personal access tokens');
pats
  .command('list')
  .alias('ls')
  .description('List personal access tokens')
  .action((cmdOpts) => patListCommand({ ...program.opts(), ...cmdOpts }));
pats
  .command('create <name>')
  .description('Create a new personal access token')
  .option('-s, --scopes <list>', 'Comma-separated scopes')
  .option('--expires-in-days <days>', 'Days until expiry')
  .action((name, cmdOpts) => patCreateCommand(name, { ...program.opts(), ...cmdOpts }));
pats
  .command('revoke <patId>')
  .description('Revoke a personal access token')
  .action((patId, cmdOpts) => patRevokeCommand(patId, { ...program.opts(), ...cmdOpts }));

// ── 22. Form Update, Responses & Public Forms ──
forms
  .command('update <id> [json]')
  .description('Update a form title, description, status, or schema')
  .option('--title <title>', 'Form title')
  .option('--description <text>', 'Form description')
  .option('--status <status>', 'Form status')
  .action((id, json, cmdOpts) => updateFormCommand(id, json, { ...program.opts(), ...cmdOpts }));

forms
  .command('responses <id>')
  .description('List responses for a form')
  .action((id, cmdOpts) => listFormResponsesCommand(id, { ...program.opts(), ...cmdOpts }));

forms
  .command('submit <id> [json]')
  .description('Submit a response to a form (authenticated)')
  .option('--answers <json>', 'Answers object as JSON')
  .option('--visitor-id <id>', 'Visitor identifier')
  .option('--response-id <id>', 'Idempotent response identifier')
  .action((id, json, cmdOpts) => submitFormResponseCommand(id, json, { ...program.opts(), ...cmdOpts }));

forms
  .command('submission <id>')
  .description('Get a saved submission for the form')
  .option('--visitor-id <id>', 'Visitor identifier')
  .action((id, cmdOpts) => formSubmissionCommand(id, { ...program.opts(), ...cmdOpts }));

forms
  .command('public <id>')
  .description('Fetch a public form definition without auth')
  .action((id, cmdOpts) => publicFormCommand(id, { ...program.opts(), ...cmdOpts }));

forms
  .command('public-submission <id>')
  .description('Fetch a public form submission without auth')
  .option('--visitor-id <id>', 'Visitor identifier')
  .action((id, cmdOpts) => publicFormSubmissionCommand(id, { ...program.opts(), ...cmdOpts }));

forms
  .command('submit-public <id> [json]')
  .description('Submit a response to a public form without auth')
  .option('--answers <json>', 'Answers object as JSON')
  .option('--visitor-id <id>', 'Visitor identifier')
  .option('--response-id <id>', 'Idempotent response identifier')
  .action((id, json, cmdOpts) => submitPublicFormCommand(id, json, { ...program.opts(), ...cmdOpts }));

// ── 23. Extended Flow Controls ──
flows
  .command('shared')
  .description('List shared flow templates available to install')
  .action((cmdOpts) => listSharedFlowsCommand({ ...program.opts(), ...cmdOpts }));
flows
  .command('install-shared <id>')
  .description('Install a shared flow template')
  .action((id, cmdOpts) => installSharedFlowCommand(id, { ...program.opts(), ...cmdOpts }));
flows
  .command('uninstall-shared <id>')
  .description('Uninstall a shared flow template')
  .action((id, cmdOpts) => uninstallSharedFlowCommand(id, { ...program.opts(), ...cmdOpts }));
flows
  .command('installations')
  .description('List flow installations for the current account')
  .action((cmdOpts) => listFlowInstallationsCommand({ ...program.opts(), ...cmdOpts }));
flows
  .command('bindings <id>')
  .description('List entity/workspace bindings for a flow')
  .action((id, cmdOpts) => listFlowBindingsCommand(id, { ...program.opts(), ...cmdOpts }));
flows
  .command('bind <id> [json]')
  .alias('binding-set')
  .description('Create or update a flow binding')
  .option('--entity-kind <kind>', 'Entity kind')
  .option('--entity-id <id>', 'Entity ID')
  .option('--workspace-id <id>', 'Workspace ID')
  .option('--enabled <bool>', 'Enable or disable the binding')
  .option('--surfaces <list>', 'Comma-separated surfaces')
  .option('--config <json>', 'Binding config JSON')
  .action((id, json, cmdOpts) => setFlowBindingCommand(id, json, { ...program.opts(), ...cmdOpts }));
flows
  .command('unbind <id> [json]')
  .alias('binding-remove')
  .description('Remove a flow binding')
  .option('--entity-kind <kind>', 'Entity kind')
  .option('--entity-id <id>', 'Entity ID')
  .option('--workspace-id <id>', 'Workspace ID')
  .action((id, json, cmdOpts) => removeFlowBindingCommand(id, json, { ...program.opts(), ...cmdOpts }));
flows
  .command('activation <id>')
  .description('Get flow activation state')
  .action((id, cmdOpts) => getFlowActivationCommand(id, { ...program.opts(), ...cmdOpts }));
flows
  .command('activate <id>')
  .alias('activation-update')
  .description('Update flow activation state')
  .option('--enabled <bool>', 'Enable or disable')
  .option('--surfaces <list>', 'Comma-separated surfaces')
  .action((id, cmdOpts) => updateFlowActivationCommand(id, { ...program.opts(), ...cmdOpts }));
flows
  .command('share <id>')
  .description('Publish or unpublish a flow share link')
  .option('--public', 'Make the flow publicly shareable')
  .option('--guest', 'Make the flow available to guests')
  .option('--unshare', 'Disable sharing')
  .option('--expected-updated-at <iso>', 'Optimistic concurrency timestamp')
  .action((id, cmdOpts) =>
    shareFlowCommand(id, {
      ...program.opts(),
      ...cmdOpts,
      public: Boolean(cmdOpts.public && !cmdOpts.unshare),
      guest: Boolean(cmdOpts.guest && !cmdOpts.unshare),
    })
  );
flows
  .command('publish <id> [json]')
  .description('Publish a flow into the shared catalog')
  .action((id, json, cmdOpts) => publishFlowCommand(id, json, { ...program.opts(), ...cmdOpts }));
flows
  .command('object-flows')
  .alias('object')
  .description('List flows attached to an object')
  .option('--kind <kind>', 'Object kind')
  .option('--id <id>', 'Object ID')
  .option('--workspace-id <id>', 'Workspace ID')
  .action((cmdOpts) => getObjectFlowsCommand({ ...program.opts(), ...cmdOpts }));
flows
  .command('set-object-flow')
  .description('Enable or disable a flow on an object')
  .option('--kind <kind>', 'Object kind')
  .option('--id <id>', 'Object ID')
  .option('--flow <flowId>', 'Flow ID')
  .option('--enabled <bool>', 'Enable or disable')
  .option('--workspace-id <id>', 'Workspace ID')
  .action((cmdOpts) => setObjectFlowCommand({ ...program.opts(), ...cmdOpts }));
flows
  .command('public <id>')
  .description('Fetch a public flow definition without auth')
  .action((id, cmdOpts) => getPublicFlowCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 24. Billing Payment Lifecycle ──
billing
  .command('payments')
  .alias('list-payments')
  .description('List recent billing payments')
  .option('--status <status>', 'Filter by normalized payment status')
  .option('-l, --limit <number>', 'Max payments')
  .action((cmdOpts) => listBillingPaymentsCommand({ ...program.opts(), ...cmdOpts }));
billing
  .command('payment <id>')
  .description('Get a billing payment with lifecycle guidance')
  .action((id, cmdOpts) => getBillingPaymentCommand(id, { ...program.opts(), ...cmdOpts }));
billing
  .command('refresh-payment <id>')
  .description('Ask the provider for an out-of-band payment status check')
  .action((id, cmdOpts) => refreshBillingPaymentCommand(id, { ...program.opts(), ...cmdOpts }));
billing
  .command('cancel-payment <id>')
  .description('Cancel a payment locally')
  .action((id, cmdOpts) => cancelBillingPaymentCommand(id, { ...program.opts(), ...cmdOpts }));
billing
  .command('resume-payment <id>')
  .description('Reopen or restart a payment checkout')
  .action((id, cmdOpts) => resumeBillingPaymentCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 25. Chat & Inbox Extensions ──
chats
  .command('create')
  .description('Create or ensure a chat conversation')
  .option('-n, --name <name>', 'Conversation name')
  .option('--participants <ids>', 'Comma-separated participant IDs')
  .option('--participant-id <id>', 'Single participant ID for direct chat')
  .option('--inbox-type <type>', 'Inbox type')
  .option('--workspace-id <id>', 'Workspace ID')
  .option('--workspace-name <name>', 'Workspace name')
  .option('--initial-message <text>', 'Initial message')
  .option('--json-data <json>', 'Additional JSON payload')
  .action((cmdOpts) => createChatCommand({ ...program.opts(), ...cmdOpts }));
chats
  .command('ensure-inbox')
  .description('Ensure the workspace or personal inbox conversation exists')
  .option('--workspace-id <id>', 'Workspace ID')
  .option('--workspace-name <name>', 'Workspace name')
  .option('--inbox-type <type>', 'Inbox type')
  .option('--personal', 'Use the personal inbox')
  .action((cmdOpts) => ensureWorkspaceInboxCommand({ ...program.opts(), ...cmdOpts }));
chats
  .command('delete <conversationId>')
  .description('Delete a conversation')
  .action((id, cmdOpts) => deleteChatCommand(id, { ...program.opts(), ...cmdOpts }));
chats
  .command('read <conversationId>')
  .description('Mark a conversation as read')
  .action((id, cmdOpts) => markChatReadCommand(id, { ...program.opts(), ...cmdOpts }));
chats
  .command('inbox-threads <conversationId>')
  .description('List inbox threads in a conversation')
  .action((id, cmdOpts) => listInboxThreadsCommand(id, { ...program.opts(), ...cmdOpts }));
chats
  .command('create-inbox-thread <conversationId>')
  .description('Create an inbox thread')
  .option('--message-id <id>', 'Root message ID')
  .option('--title <title>', 'Thread title')
  .option('--json-data <json>', 'Additional JSON payload')
  .action((id, cmdOpts) => createInboxThreadCommand(id, { ...program.opts(), ...cmdOpts }));
chats
  .command('inbox-thread <threadId>')
  .description('Get an inbox thread')
  .action((id, cmdOpts) => getInboxThreadCommand(id, { ...program.opts(), ...cmdOpts }));
chats
  .command('inbox-thread-messages <threadId>')
  .description('List messages in an inbox thread')
  .option('-l, --limit <number>', 'Max messages')
  .action((id, cmdOpts) => listInboxThreadMessagesCommand(id, { ...program.opts(), ...cmdOpts }));
chats
  .command('send-inbox-thread-message <threadId> <content>')
  .description('Send a message to an inbox thread')
  .option('--id <messageId>', 'Idempotent message ID')
  .action((id, content, cmdOpts) => sendInboxThreadMessageCommand(id, content, { ...program.opts(), ...cmdOpts }));

// ── 26. Thread & Comment Extensions ──
threads
  .command('get <id>')
  .description('Get a thread by ID')
  .action((id, cmdOpts) => getThreadCommand(id, { ...program.opts(), ...cmdOpts }));
threads
  .command('ensure')
  .alias('create')
  .description('Ensure a thread exists for a parent entity')
  .option('--parent-kind <kind>', 'Parent resource kind')
  .option('--parent-id <id>', 'Parent resource ID')
  .option('--json-data <json>', 'Additional JSON payload')
  .action((cmdOpts) => ensureThreadCommand({ ...program.opts(), ...cmdOpts }));

const comments = program.command('comments').description('List and add comments on any target');
comments
  .command('list <targetType> <targetId>')
  .alias('ls')
  .description('List comments for a target')
  .action((targetType, targetId, cmdOpts) =>
    listCommentsCommand(targetType, targetId, { ...program.opts(), ...cmdOpts })
  );
comments
  .command('add <targetType> <targetId> <content>')
  .description('Add a comment to a target')
  .action((targetType, targetId, content, cmdOpts) =>
    addCommentCommand(targetType, targetId, content, { ...program.opts(), ...cmdOpts })
  );

// ── 27. Agent Identity, Memory, Context & Permission Commands ──
agents
  .command('identities')
  .alias('agents-list')
  .description('List minted agent identities')
  .option('--include-detached', 'Include detached agent identities')
  .option('-l, --limit <number>', 'Max identities')
  .action((cmdOpts) => listAgentIdentitiesCommand({ ...program.opts(), ...cmdOpts }));
agents
  .command('identity <agentId>')
  .description('Get an agent identity')
  .action((id, cmdOpts) => getAgentIdentityCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('mint [json]')
  .description('Mint a new agent identity')
  .option('--name <name>', 'Agent name')
  .option('--harness <harness>', 'Harness name')
  .action((json, cmdOpts) => mintAgentCommand(json, { ...program.opts(), ...cmdOpts }));
agents
  .command('update-identity <agentId> <json>')
  .description('Update an agent identity')
  .action((id, json, cmdOpts) => updateAgentCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('delete-identity <agentId>')
  .description('Delete an agent identity')
  .action((id, cmdOpts) => deleteAgentCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('init-identity <name> [json]')
  .description('Initialize a harness-named agent identity')
  .action((name, json, cmdOpts) => agentInitIdentityCommand(name, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('memories <agentId>')
  .description('List agent memories')
  .option('--key <key>', 'Filter by key')
  .option('-l, --limit <number>', 'Max memories')
  .action((id, cmdOpts) => listAgentMemoriesCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('set-memory <agentId> <json>')
  .description('Set an agent memory')
  .action((id, json, cmdOpts) => setAgentMemoryCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('delete-memory <agentId> <json>')
  .description('Delete an agent memory')
  .action((id, json, cmdOpts) => deleteAgentMemoryCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('contexts <agentId>')
  .description('List agent contexts')
  .option('--key <key>', 'Filter by key')
  .option('-l, --limit <number>', 'Max contexts')
  .action((id, cmdOpts) => listAgentContextsCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('set-context <agentId> <json>')
  .description('Set an agent context')
  .action((id, json, cmdOpts) => setAgentContextCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('delete-context <agentId> <json>')
  .description('Delete an agent context')
  .action((id, json, cmdOpts) => deleteAgentContextCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('permissions <agentId>')
  .description('List agent permissions')
  .action((id, cmdOpts) => listAgentPermissionsCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('grant-permission <agentId> <json>')
  .description('Grant an agent permission')
  .action((id, json, cmdOpts) => grantAgentPermissionCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('revoke-permission <agentId> <json>')
  .description('Revoke an agent permission')
  .action((id, json, cmdOpts) => revokeAgentPermissionCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('ownership <agentId>')
  .description('List agent ownership records')
  .action((id, cmdOpts) => listAgentOwnershipCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('change-ownership <agentId> <json>')
  .description('Change agent ownership')
  .action((id, json, cmdOpts) => changeAgentOwnershipCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('unlock-keychain <agentId>')
  .description('Unlock an agent keychain')
  .action((id, cmdOpts) => unlockAgentKeychainCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('rotate-keychain <agentId>')
  .description('Rotate an agent keychain')
  .action((id, cmdOpts) => rotateAgentKeychainCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('upgrade-standalone <agentId> [json]')
  .description('Upgrade an agent to a standalone identity')
  .action((id, json, cmdOpts) => upgradeAgentStandaloneCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('update-session <sessionId> <json>')
  .description('Update an agent session')
  .action((id, json, cmdOpts) => updateAgentSessionCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('messages <sessionId>')
  .description('List messages in an agent session')
  .action((id, cmdOpts) => listAgentSessionMessagesCommand(id, { ...program.opts(), ...cmdOpts }));
agents
  .command('post-message <sessionId> <json>')
  .description('Post a message to an agent session')
  .action((id, json, cmdOpts) => postAgentSessionMessageCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('mirror <sessionId> <json>')
  .description('Append a harness mirror transcript to an agent session')
  .action((id, json, cmdOpts) => mirrorAgentSessionCommand(id, json, { ...program.opts(), ...cmdOpts }));
agents
  .command('create-key [json]')
  .description('Create an agent key')
  .option('--agent-id <id>', 'Agent ID')
  .option('-s, --scopes <list>', 'Comma-separated scopes')
  .action((json, cmdOpts) => createAgentKeyCommand(json, { ...program.opts(), ...cmdOpts }));
agents
  .command('provision [json]')
  .description('Provision an agent via the provisioning endpoint')
  .option('--name <name>', 'Agent name')
  .action((json, cmdOpts) => provisionAgentCommand(json, { ...program.opts(), ...cmdOpts }));

// ── 28. Harnesses, Driver Claims & Instructor Permissions ──
const harnesses = program.command('harnesses').alias('harness').description('Register harnesses, coordinate driver claims, and grant instructor access');
harnesses
  .command('list')
  .alias('ls')
  .description('List registered harnesses')
  .option('-l, --limit <number>', 'Max harnesses')
  .action((cmdOpts) => harnessListCommand({ ...program.opts(), ...cmdOpts }));
harnesses
  .command('overview')
  .description('Get combined harness, agent, session, and driver overview')
  .action((cmdOpts) => harnessOverviewCommand({ ...program.opts(), ...cmdOpts }));
harnesses
  .command('get <id>')
  .description('Get a harness by ID')
  .action((id, cmdOpts) => harnessGetCommand(id, { ...program.opts(), ...cmdOpts }));
harnesses
  .command('register [json]')
  .description('Register or refresh this harness instance')
  .option('--name <name>', 'Harness name')
  .option('--version <version>', 'Harness version')
  .option('--instance-id <id>', 'Per-process instance ID')
  .option('--machine-id <id>', 'Stable per-machine ID')
  .option('--machine-label <label>', 'Human machine label')
  .option('--platform <platform>', 'Platform identifier')
  .action((json, cmdOpts) => harnessRegisterCommand(json, { ...program.opts(), ...cmdOpts }));
harnesses
  .command('claims')
  .description('List driver claims')
  .option('--target-type <type>', 'Target type')
  .option('--target-id <id>', 'Target ID')
  .option('--harness-id <id>', 'Harness ID')
  .option('--agent-id <id>', 'Agent ID')
  .option('--session-id <id>', 'Session ID')
  .option('--include-inactive', 'Include released/expired claims')
  .action((cmdOpts) => harnessClaimsListCommand({ ...program.opts(), ...cmdOpts }));
harnesses
  .command('claim [json]')
  .description('Claim a driver target')
  .option('--target-type <type>', 'Target type')
  .option('--target-id <id>', 'Target ID')
  .option('--agent-id <id>', 'Agent ID')
  .option('--session-id <id>', 'Session ID')
  .option('--mode <mode>', 'shared or exclusive')
  .option('--lease-seconds <seconds>', 'Lease duration (30-3600)')
  .action((json, cmdOpts) => harnessClaimCommand(json, { ...program.opts(), ...cmdOpts }));
harnesses
  .command('heartbeat <claimId> [json]')
  .description('Refresh a driver claim lease')
  .option('--lease-seconds <seconds>', 'Lease duration (30-3600)')
  .action((id, json, cmdOpts) => harnessHeartbeatCommand(id, json, { ...program.opts(), ...cmdOpts }));
harnesses
  .command('release <claimId> [json]')
  .description('Release a driver claim')
  .action((id, json, cmdOpts) => harnessReleaseCommand(id, json, { ...program.opts(), ...cmdOpts }));
harnesses
  .command('instructors')
  .description('List driving instructors')
  .option('--target-type <type>', 'Target type')
  .option('--target-id <id>', 'Target ID')
  .option('--include-revoked', 'Include revoked instructors')
  .action((cmdOpts) => harnessInstructorsListCommand({ ...program.opts(), ...cmdOpts }));
harnesses
  .command('grant-instructor <json>')
  .description('Grant instructor access to an agent, session, or harness')
  .action((json, cmdOpts) => harnessGrantInstructorCommand(json, { ...program.opts(), ...cmdOpts }));
harnesses
  .command('revoke-instructor <id>')
  .description('Revoke instructor access')
  .action((id, cmdOpts) => harnessRevokeInstructorCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 29. Scheduler & Security Manager ──
const scheduler = program.command('scheduler').alias('schedule').description('Schedule and manage background tool jobs');
scheduler
  .command('jobs')
  .alias('list')
  .description('List scheduled jobs')
  .option('-l, --limit <number>', 'Max jobs')
  .action((cmdOpts) => schedulerJobsCommand({ ...program.opts(), ...cmdOpts }));
scheduler
  .command('schedule [json]')
  .description('Schedule a tool job')
  .option('--tool-id <id>', 'Tool ID to execute')
  .option('--params <json>', 'Tool parameters as JSON')
  .option('--run-at <iso>', 'ISO timestamp for one-shot execution')
  .option('--interval-seconds <seconds>', 'Repeat interval in seconds')
  .option('--max-attempts <count>', 'Maximum attempts')
  .action((json, cmdOpts) => schedulerScheduleCommand(json, { ...program.opts(), ...cmdOpts }));
scheduler
  .command('reschedule <id> <runAt>')
  .description('Change a scheduled job run time')
  .action((id, runAt, cmdOpts) => schedulerRescheduleCommand(id, runAt, { ...program.opts(), ...cmdOpts }));
scheduler
  .command('cancel <id>')
  .description('Cancel a scheduled job')
  .action((id, cmdOpts) => schedulerCancelCommand(id, { ...program.opts(), ...cmdOpts }));

const security = program.command('security').description('Security Manager status, key scanning, leak reports, and remote revocation');
security
  .command('status')
  .description('Show security manager status and key inventory')
  .action((cmdOpts) => securityStatusCommand({ ...program.opts(), ...cmdOpts }));
security
  .command('scan')
  .description('Scan key activity for risky usage')
  .action((cmdOpts) => securityScanCommand({ ...program.opts(), ...cmdOpts }));
security
  .command('revoke <tokenId> [json]')
  .description('Revoke a key remotely')
  .action((id, json, cmdOpts) => securityRevokeCommand(id, json, { ...program.opts(), ...cmdOpts }));
security
  .command('report-leak <tokenId> [json]')
  .description('Report a leaked key')
  .action((id, json, cmdOpts) => securityReportLeakCommand(id, json, { ...program.opts(), ...cmdOpts }));
security
  .command('restrict <tokenId> <json>')
  .description('Restrict key scopes')
  .action((id, json, cmdOpts) => securityRestrictCommand(id, json, { ...program.opts(), ...cmdOpts }));

// ── 30. Feed, Articles & Public Reads ──
const feed = program.command('feed').description('Publish and interact with feed items');
feed
  .command('list')
  .alias('ls')
  .description('List feed items')
  .option('-l, --limit <number>', 'Max items')
  .option('--category <category>', 'Filter by category')
  .option('--source-kind <kind>', 'Filter by source kind')
  .option('--author <id>', 'Filter by author')
  .option('--handle <handle>', 'Filter by author handle')
  .action((cmdOpts) => feedListCommand({ ...program.opts(), ...cmdOpts }));
feed
  .command('get <id>')
  .description('Get a feed item')
  .action((id, cmdOpts) => feedGetCommand(id, { ...program.opts(), ...cmdOpts }));
feed
  .command('publish [json]')
  .description('Publish content to the public feed')
  .option('--source-kind <kind>', 'Source object kind (idea, goal, article, etc.)')
  .option('--source-id <id>', 'Source object ID')
  .option('--id <id>', 'Source object ID alias')
  .option('--category <category>', 'Feed category')
  .option('--title <title>', 'Title override')
  .option('--content <content>', 'Content override')
  .option('--kind <kind>', 'Feed item kind')
  .action((json, cmdOpts) => feedPublishCommand(json, { ...program.opts(), ...cmdOpts }));
feed
  .command('unpublish [json]')
  .description('Remove content from the public feed')
  .option('--id <feedItemId>', 'Feed item ID')
  .option('--feed-item-id <id>', 'Feed item ID')
  .option('--source-kind <kind>', 'Source object kind')
  .option('--source-id <id>', 'Source object ID')
  .action((json, cmdOpts) => feedUnpublishCommand(json, { ...program.opts(), ...cmdOpts }));
feed
  .command('publishable')
  .description('List items eligible to be published to the feed')
  .action((cmdOpts) => feedPublishableCommand({ ...program.opts(), ...cmdOpts }));
feed
  .command('create <json>')
  .description('Create a feed item from JSON')
  .action((json, cmdOpts) => feedCreateCommand(json, { ...program.opts(), ...cmdOpts }));
feed
  .command('update <id> <json>')
  .description('Update a feed item from JSON')
  .action((id, json, cmdOpts) => feedUpdateCommand(id, json, { ...program.opts(), ...cmdOpts }));
feed
  .command('delete <id>')
  .description('Delete a feed item')
  .action((id, cmdOpts) => feedDeleteCommand(id, { ...program.opts(), ...cmdOpts }));
feed
  .command('like <id>')
  .description('Like a feed item')
  .action((id, cmdOpts) => feedLikeCommand(id, { ...program.opts(), ...cmdOpts }));
feed
  .command('repost <id> [json]')
  .description('Repost a feed item')
  .action((id, json, cmdOpts) => feedRepostCommand(id, json, { ...program.opts(), ...cmdOpts }));
feed
  .command('save <id>')
  .description('Save a feed item')
  .action((id, cmdOpts) => feedSaveCommand(id, { ...program.opts(), ...cmdOpts }));
feed
  .command('comments <id>')
  .description('List comments on a feed item')
  .action((id, cmdOpts) => feedCommentsCommand(id, { ...program.opts(), ...cmdOpts }));
feed
  .command('comment <id> [content] [json]')
  .description('Add a comment to a feed item')
  .action((id, content, json, cmdOpts) => feedAddCommentCommand(id, content, json, { ...program.opts(), ...cmdOpts }));
feed
  .command('delete-comment <id> <commentId>')
  .description('Delete a comment from a feed item')
  .action((id, commentId, cmdOpts) => feedDeleteCommentCommand(id, commentId, { ...program.opts(), ...cmdOpts }));
feed
  .command('attach-object <id> <json>')
  .description('Attach an object to a feed item')
  .action((id, json, cmdOpts) => feedObjectCommand('attach', id, json, { ...program.opts(), ...cmdOpts }));
feed
  .command('detach-object <id> <json>')
  .description('Detach an object from a feed item')
  .action((id, json, cmdOpts) => feedObjectCommand('detach', id, json, { ...program.opts(), ...cmdOpts }));

const articles = program.command('articles').alias('article').description('Create and manage long-form articles');
articles
  .command('list')
  .alias('ls')
  .description('List articles')
  .option('-l, --limit <number>', 'Max articles')
  .option('--author <id>', 'Filter by author')
  .option('--handle <handle>', 'Filter by author handle')
  .action((cmdOpts) => articlesListCommand({ ...program.opts(), ...cmdOpts }));
articles
  .command('get <id>')
  .description('Get an article')
  .action((id, cmdOpts) => articleGetCommand(id, { ...program.opts(), ...cmdOpts }));
articles
  .command('create <json>')
  .description('Create an article from JSON')
  .action((json, cmdOpts) => articleCreateCommand(json, { ...program.opts(), ...cmdOpts }));
articles
  .command('update <id> <json>')
  .description('Update an article from JSON')
  .action((id, json, cmdOpts) => articleUpdateCommand(id, json, { ...program.opts(), ...cmdOpts }));
articles
  .command('delete <id>')
  .description('Delete an article')
  .action((id, cmdOpts) => articleDeleteCommand(id, { ...program.opts(), ...cmdOpts }));
articles
  .command('chapters <id>')
  .description('List article chapters')
  .action((id, cmdOpts) => articleChaptersCommand(id, { ...program.opts(), ...cmdOpts }));
articles
  .command('add-chapter <id> <json>')
  .description('Add a chapter to an article')
  .action((id, json, cmdOpts) => articleAddChapterCommand(id, json, { ...program.opts(), ...cmdOpts }));
articles
  .command('update-chapter <id> <chapterId> <json>')
  .description('Update an article chapter')
  .action((id, chapterId, json, cmdOpts) => articleUpdateChapterCommand(id, chapterId, json, { ...program.opts(), ...cmdOpts }));
articles
  .command('remove-chapter <id> <chapterId>')
  .description('Remove a chapter from an article')
  .action((id, chapterId, cmdOpts) => articleRemoveChapterCommand(id, chapterId, { ...program.opts(), ...cmdOpts }));
articles
  .command('reorder <id> <json>')
  .description('Reorder article chapters')
  .action((id, json, cmdOpts) => articleReorderCommand(id, json, { ...program.opts(), ...cmdOpts }));

const publicApi = program.command('public').description('Read public Kylrix resources without authentication');
publicApi
  .command('get <kind> <id>')
  .description('Fetch a public resource (feed, article, article-chapters, goal, event, flow, idea, form, vault)')
  .option('--format <format>', 'Vault export format')
  .option('--pure', 'Return raw secret payload where supported')
  .option('--share-key <key>', 'Share key for protected public resources')
  .action((kind, id, cmdOpts) => publicGetCommand(kind, id, { ...program.opts(), ...cmdOpts }));
publicApi
  .command('feed')
  .description('Read the public feed')
  .option('-l, --limit <number>', 'Max items')
  .option('--category <category>', 'Filter by category')
  .option('--source-kind <kind>', 'Filter by source kind')
  .option('--author <id>', 'Filter by author')
  .action((cmdOpts) => publicFeedCommand({ ...program.opts(), ...cmdOpts }));
publicApi
  .command('report-vault <id>')
  .description('Report a public vault item')
  .option('--reason <reason>', 'Report reason')
  .option('--details <text>', 'Additional details')
  .action((id, cmdOpts) => publicReportVaultCommand(id, { ...program.opts(), ...cmdOpts }));

// ── 31. Object Moves & Workspace Attach ──
objects
  .command('move')
  .description('Move an object between workspaces or to personal scope')
  .option('--kind <kind>', 'Object kind')
  .option('--id <id>', 'Object ID')
  .option('--target-workspace <id>', 'Target workspace ID (omit for personal)')
  .option('--source-workspace <id>', 'Source workspace ID')
  .option('--personal', 'Move to personal scope')
  .option('--json-data <json>', 'Additional JSON payload')
  .action((cmdOpts) => moveObjectCommand({ ...program.opts(), ...cmdOpts }));

workspaces
  .command('attach <workspaceId> [json]')
  .description('Attach an existing object to a workspace')
  .option('--kind <kind>', 'Object kind')
  .option('--id <id>', 'Object ID')
  .action((id, json, cmdOpts) =>
    attachWorkspaceObjectCommand(id, json, { ...program.opts(), ...cmdOpts })
  );

// ── 32. Generic Raw API Escape Hatch ──
program
  .command('api <method> <path>')
  .description('Call any Kylrix HTTP API endpoint directly (path is relative to /api/v1)')
  .option('--body <json>', 'JSON request body or @file.json')
  .option('--query <kv>', 'Repeatable key=value query parameter', collectRepeatable, [])
  .action((method, path, cmdOpts) => apiCommand(method, path, { ...program.opts(), ...cmdOpts }));

async function main() {
  await program.parseAsync(process.argv);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
