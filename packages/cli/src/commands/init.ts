import * as clack from '@clack/prompts';
import * as fs from 'node:fs';
import * as path from 'node:path';
import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { resolveEnvironment } from '../config';
import { getVaultSession } from '../crypto/session';
import { printError, printInfo, printJson, printSuccess } from '../formatter';
import { resolveProjectName, resolveSecretsId } from './envs';
import {
  isEnvItem,
  matchEnvSyncTarget,
  resolveRepoIdentity,
} from './env-sync';
import {
  DEFAULT_PROJECT_ENV,
  DEFAULT_PROJECT_ENVS,
  normalizeSecretIdInputs,
  PROJECT_MANIFEST_FILENAME,
  readProjectManifestFile,
  resolveProjectRoot,
  writeProjectManifest,
  type ProjectManifest,
  type ProjectMemory,
} from '../project';
import type { WorkspaceRecord } from '../sdk/contracts';

export interface InitCommandOptions {
  url?: string;
  token?: string;
  workspace?: string;
  json?: boolean;
  env?: string;
  secret?: string[];
  secretId?: string[];
  secrets?: string;
  force?: boolean;
  directory?: string;
  memoryTag?: string[];
  memoryCategory?: string[];
  session?: string;
  disableMemory?: boolean;
  enableMemory?: boolean;
}

function workspaceTitle(workspace: Partial<WorkspaceRecord>): string {
  return String(workspace.title || workspace.name || '').trim();
}

function isNotFoundError(err: any): boolean {
  return err?.status === 404;
}

function looksLikeWorkspaceId(value: string): boolean {
  return /^[0-9a-f]{24}$/i.test(value) || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value);
}

function sameWorkspaceName(left: string, right: string): boolean {
  const normalize = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  return normalize(left) === normalize(right) && Boolean(normalize(left));
}

function isInteractive(json?: boolean): boolean {
  return !json && !process.env.CI && Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

async function tryGetWorkspace(client: any, id: string): Promise<WorkspaceRecord | null> {
  try {
    return await client.workspaces.get(id);
  } catch (err: any) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

async function listWorkspaces(client: any): Promise<WorkspaceRecord[]> {
  const res = await client.workspaces.list(100);
  return (res.items || []) as WorkspaceRecord[];
}

function findMatchingWorkspace(
  items: WorkspaceRecord[],
  names: string[],
): WorkspaceRecord | undefined {
  return items.find((item) =>
    names.some(
      (name) =>
        sameWorkspaceName(workspaceTitle(item), name) ||
        workspaceTitle(item) === name,
    ),
  );
}

async function promptWorkspaceName(defaultName: string, message: string): Promise<string> {
  const answer = await clack.text({
    message,
    placeholder: defaultName,
    defaultValue: defaultName,
    validate: (value) => (!String(value || '').trim() ? 'Workspace name cannot be empty' : undefined),
  });
  if (clack.isCancel(answer)) {
    clack.cancel('Init cancelled.');
    process.exit(0);
  }
  return String(answer || defaultName).trim() || defaultName;
}

async function resolveWorkspace(
  client: any,
  opts: {
    selector?: string;
    existing?: ProjectManifest | null;
    explicitName?: string;
    projectNames: string[];
    activeWorkspaceId?: string;
    interactive: boolean;
  },
): Promise<{ workspace: WorkspaceRecord; created: boolean }> {
  const selector = (opts.selector || '').trim();
  const explicitName = (opts.explicitName || '').trim();
  const createName = explicitName || opts.projectNames[0] || 'default';

  if (selector) {
    if (looksLikeWorkspaceId(selector)) {
      const byId = await tryGetWorkspace(client, selector);
      if (byId) return { workspace: byId, created: false };
    }
    const items = await listWorkspaces(client);
    const matched = items.find(
      (item) =>
        item.id === selector ||
        sameWorkspaceName(workspaceTitle(item), selector) ||
        workspaceTitle(item) === selector,
    );
    if (matched) return { workspace: matched, created: false };
    if (looksLikeWorkspaceId(selector)) {
      throw new Error(`Workspace "${selector}" was not found.`);
    }
    const created = await client.workspaces.create({ title: explicitName || selector });
    return { workspace: created, created: true };
  }

  let existingWorkspace: WorkspaceRecord | null = null;
  if (opts.existing?.workspaceId) {
    existingWorkspace = await tryGetWorkspace(client, opts.existing.workspaceId);
  }

  if (opts.interactive) {
    const items = await listWorkspaces(client);
    if (items.length === 0) {
      const name = await promptWorkspaceName(createName, 'Workspace name for this project:');
      const created = await client.workspaces.create({ title: name });
      return { workspace: created, created: true };
    }

    const matched =
      existingWorkspace ||
      findMatchingWorkspace(items, opts.projectNames) ||
      (opts.activeWorkspaceId
        ? items.find((item) => item.id === opts.activeWorkspaceId)
        : undefined);
    const preferred = matched || items[0];

    const answer = await clack.select({
      message: 'Select the Kylrix workspace for this project:',
      options: [
        ...items.map((item) => ({
          value: item.id,
          label: workspaceTitle(item) || item.id,
          hint: item.id,
        })),
        { value: '__create__', label: 'Create a new workspace', hint: createName },
      ],
      initialValue: preferred?.id || '__create__',
    });
    if (clack.isCancel(answer)) {
      clack.cancel('Init cancelled.');
      process.exit(0);
    }

    const selectedId = String(answer);
    if (selectedId === '__create__') {
      const name = await promptWorkspaceName(createName, 'New workspace name:');
      const created = await client.workspaces.create({ title: name });
      return { workspace: created, created: true };
    }
    const picked = items.find((item) => item.id === selectedId);
    if (!picked) throw new Error('Selected workspace was not found.');
    return { workspace: picked, created: false };
  }

  if (existingWorkspace) return { workspace: existingWorkspace, created: false };

  const items = await listWorkspaces(client);
  const nameMatch = findMatchingWorkspace(items, opts.projectNames);
  if (nameMatch) return { workspace: nameMatch, created: false };

  if (opts.activeWorkspaceId) {
    const active = items.find((item) => item.id === opts.activeWorkspaceId);
    if (active) return { workspace: active, created: false };
  }

  const created = await client.workspaces.create({ title: createName });
  return { workspace: created, created: true };
}

interface WorkspaceEnvSecret {
  id: string;
  title: string;
  item: any;
}

function envSecretTitle(item: any): string {
  const raw = String(item?.name || item?.title || '').trim();
  if (raw && raw !== 'Protected Secret') return raw;
  return 'Untitled env secret';
}

async function listWorkspaceEnvSecrets(
  client: any,
  workspaceId: string,
): Promise<WorkspaceEnvSecret[]> {
  const session = getVaultSession();
  const listed = await client.vault.list({
    limit: 200,
    workspaceId,
    mek: session?.mekHex,
  });
  const items = Array.isArray(listed) ? listed : listed?.items || [];
  return items
    .filter(isEnvItem)
    .map((item: any) => ({
      id: String(item.id),
      title: envSecretTitle(item),
      item,
    }));
}

async function chooseWorkspaceEnvSecrets(
  client: any,
  workspace: WorkspaceRecord,
  root: string,
  projectName: string,
  existingSecretIds: string[] = [],
): Promise<string[]> {
  let secrets: WorkspaceEnvSecret[] = [];
  try {
    secrets = await listWorkspaceEnvSecrets(client, workspace.id);
  } catch (err: any) {
    printInfo(`Could not list environment secrets in this workspace: ${err?.message || String(err)}`);
  }

  if (secrets.length === 0) {
    const answer = await clack.text({
      message: 'No env-category secrets were found in this workspace. Enter a secret ID to link (optional):',
      placeholder: '<secret-id>',
      defaultValue: '',
    });
    if (clack.isCancel(answer)) {
      clack.cancel('Init cancelled.');
      process.exit(0);
    }
    return normalizeSecretIdInputs(String(answer || '').trim());
  }

  if (secrets.some((secret) => secret.title === 'Untitled env secret')) {
    printInfo('Some vault titles are encrypted. Run `kylrix vault unlock` to load them.');
  }

  const identity = resolveRepoIdentity(root);
  const match = matchEnvSyncTarget(
    secrets.map((secret) => secret.item),
    identity,
    projectName,
  );
  const existing = new Set(existingSecretIds);
  const existingSelections = secrets
    .filter((secret) => existing.has(secret.id))
    .map((secret) => secret.id);
  const initialValues =
    existingSelections.length > 0
      ? existingSelections
      : match
        ? [String(match.item.id)]
        : secrets.length === 1
          ? [secrets[0].id]
          : [];

  const answer = await clack.multiselect({
    message: 'Select the environment secret(s) for this workspace:',
    options: secrets.map((secret) => ({
      value: secret.id,
      label: secret.title,
      hint: secret.id,
    })),
    initialValues,
    required: false,
  });
  if (clack.isCancel(answer)) {
    clack.cancel('Init cancelled.');
    process.exit(0);
  }
  return Array.isArray(answer) ? answer.map(String) : [];
}

async function chooseMemorySession(
  client: any,
  workspaceId: string,
  existingSessionId?: string,
): Promise<string | undefined> {
  let sessions: any[] = [];
  try {
    const listed = await client.agents.listSessions({ limit: 10, workspaceId });
    sessions = Array.isArray(listed) ? listed : listed?.items || [];
  } catch {
    return existingSessionId;
  }

  const seen = new Set<string>();
  const options: Array<{ value: string; label: string; hint?: string }> = [
    { value: '', label: 'Auto — resume the latest memory session by repo/workspace' },
  ];
  if (existingSessionId) {
    seen.add(existingSessionId);
    const existing = sessions.find((session) => String(session.id) === existingSessionId);
    options.push({
      value: existingSessionId,
      label: existing?.title || existingSessionId,
      hint: 'Currently linked session',
    });
  }
  for (const session of sessions) {
    const id = String(session?.id || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    options.push({
      value: id,
      label: session?.title || '(Untitled Session)',
      hint: [session?.harness, session?.status].filter(Boolean).join(' · ') || id,
    });
  }

  if (options.length === 1) return existingSessionId;

  const answer = await clack.select({
    message: 'Link persistent memory to an agent session:',
    options,
    initialValue: existingSessionId || '',
  });
  if (clack.isCancel(answer)) {
    clack.cancel('Init cancelled.');
    process.exit(0);
  }
  return String(answer || '').trim() || undefined;
}

function normalizeMetadataValues(...inputs: unknown[]): string[] {
  return normalizeSecretIdInputs(...inputs);
}

function setEnvironmentSecretIds(
  manifest: ProjectManifest,
  environments: string[],
  secretIds: string[],
): void {
  for (const envName of environments) {
    manifest.env[envName] = {
      ...(manifest.env[envName] || {}),
      secretIds,
    };
  }
}

export async function initCommand(
  workspaceNameArg: string | undefined,
  opts: InitCommandOptions,
): Promise<void> {
  try {
    const cwd = opts.directory ? path.resolve(opts.directory) : process.cwd();
    const root = resolveProjectRoot(cwd);
    const manifestPath = path.join(root, PROJECT_MANIFEST_FILENAME);
    const explicitName = (workspaceNameArg || '').trim();
    const interactive = isInteractive(opts.json);

    let existing: ProjectManifest | null = null;
    if (fs.existsSync(manifestPath)) {
      try {
        existing = readProjectManifestFile(manifestPath).manifest;
      } catch (err: any) {
        if (!opts.force) {
          throw new Error(
            `${err?.message || String(err)} Pass --force to replace the existing manifest.`,
          );
        }
        existing = null;
      }
    }

    const client = requireAuthClient({
      url: opts.url,
      token: opts.token,
      workspace: opts.workspace,
    });
    const env = resolveEnvironment({
      url: opts.url,
      token: opts.token,
      workspace: opts.workspace,
    });
    const projectName = resolveProjectName(root);
    const projectNames = Array.from(
      new Set(
        [
          projectName,
          resolveRepoIdentity(root).repoUri?.split('/').pop() || '',
          path.basename(root),
        ].filter(Boolean),
      ),
    );

    const { workspace, created } = await resolveWorkspace(client, {
      selector: opts.workspace,
      existing,
      explicitName,
      projectNames,
      activeWorkspaceId: env.workspaceId,
      interactive: interactive && !opts.workspace && !explicitName,
    });

    let selectedWorkspace = workspace;
    if (explicitName && workspaceTitle(selectedWorkspace) !== explicitName) {
      selectedWorkspace = await client.workspaces.update(workspace.id, { title: explicitName });
    }

    const workspaceName =
      workspaceTitle(selectedWorkspace) || explicitName || workspaceTitle(workspace) || projectName;

    const providedSecretIds = normalizeSecretIdInputs(
      opts.secret,
      opts.secretId,
      opts.secrets,
    );
    const selectedSecretIds =
      providedSecretIds.length === 0 && interactive
        ? await chooseWorkspaceEnvSecrets(
            client,
            selectedWorkspace,
            root,
            projectName,
            existing
              ? Array.from(
                  new Set(
                    Object.values(existing.env).flatMap((config) => config.secretIds),
                  ),
                )
              : [],
          )
        : [];

    const identity = resolveRepoIdentity(root);
    const memorySessionId =
      opts.session !== undefined
        ? opts.session.trim() || undefined
        : interactive && !opts.disableMemory
          ? await chooseMemorySession(client, selectedWorkspace.id, existing?.memory?.sessionId)
          : existing?.memory?.sessionId;

    const memoryTags =
      opts.memoryTag && opts.memoryTag.length > 0
        ? normalizeMetadataValues(opts.memoryTag)
        : existing?.memory?.tags && existing.memory.tags.length > 0
          ? existing.memory.tags
          : normalizeMetadataValues(projectName);
    const memoryCategories =
      opts.memoryCategory && opts.memoryCategory.length > 0
        ? normalizeMetadataValues(opts.memoryCategory)
        : existing?.memory?.categories || [];
    const memoryEnabled = opts.disableMemory
      ? false
      : opts.enableMemory
        ? true
        : (existing?.memory?.enabled ?? true);
    const memory: ProjectMemory = {
      ...(existing?.memory || {}),
      enabled: memoryEnabled,
      ...(identity.repoUri || existing?.memory?.repo
        ? { repo: identity.repoUri || existing?.memory?.repo }
        : {}),
      ...(identity.repoUri
        ? identity.repoPath
          ? { repoPath: identity.repoPath }
          : {}
        : existing?.memory?.repoPath
          ? { repoPath: existing.memory.repoPath }
          : {}),
      tags: memoryTags,
      categories: memoryCategories,
      ...(memorySessionId ? { sessionId: memorySessionId } : {}),
    };
    delete memory.sessionId;
    if (memorySessionId) memory.sessionId = memorySessionId;

    const manifest: ProjectManifest = existing
      ? {
          ...existing,
          workspaceId: selectedWorkspace.id,
          workspaceName,
          env: { ...existing.env },
          memory,
        }
      : {
          workspaceId: selectedWorkspace.id,
          workspaceName,
          env: {},
          memory,
        };

    const requestedEnv = (opts.env || '').trim();
    const envName = requestedEnv || DEFAULT_PROJECT_ENV;
    const discoveredSecretId =
      providedSecretIds.length === 0 && selectedSecretIds.length === 0
        ? resolveSecretsId(cwd) || resolveSecretsId(root)
        : null;

    const chosenSecretIds =
      providedSecretIds.length > 0 ? providedSecretIds : selectedSecretIds;
    if (chosenSecretIds.length > 0) {
      const targetEnvironments = requestedEnv ? [requestedEnv] : [...DEFAULT_PROJECT_ENVS];
      setEnvironmentSecretIds(manifest, targetEnvironments, chosenSecretIds);
    } else if (!manifest.env[envName] && discoveredSecretId) {
      manifest.env[envName] = { secretIds: [discoveredSecretId] };
    }

    fs.mkdirSync(root, { recursive: true });
    writeProjectManifest(manifestPath, manifest);

    const relativeFile = path.relative(process.cwd(), manifestPath) || manifestPath;
    const configuredEnv = manifest.env[envName];
    const configuredSecretIds = configuredEnv?.secretIds || [];
    const environments = Object.fromEntries(
      Object.entries(manifest.env).map(([name, config]) => [name, config.secretIds]),
    );

    if (opts.json) {
      printJson({
        file: relativeFile,
        manifestPath,
        workspaceId: selectedWorkspace.id,
        workspaceName,
        workspaceCreated: created,
        env: envName,
        secretIds: configuredSecretIds,
        environments,
        memory,
      });
      return;
    }

    printSuccess(
      `${created ? 'Created' : 'Using existing'} workspace "${pc.bold(workspaceName)}" (ID: ${pc.cyan(selectedWorkspace.id)})`,
    );
    printSuccess(`Initialized ${pc.cyan(relativeFile)}`);
    if (configuredSecretIds.length > 0) {
      const targetLabel = requestedEnv
        ? requestedEnv
        : chosenSecretIds.length > 0
          ? DEFAULT_PROJECT_ENVS.join(' + ')
          : envName;
      printInfo(
        `Environment ${pc.bold(targetLabel)}: ${configuredSecretIds.length} secret(s) → ${configuredSecretIds.join(', ')}`,
      );
    } else if (Object.keys(manifest.env).length === 0) {
      printInfo('No environment secrets configured yet. Add one with `kylrix init --secret <id>` or edit kylrix.json.');
    }
    printInfo(
      memory.enabled
        ? `Persistent memory enabled${memory.tags.length ? ` (tags: ${memory.tags.join(', ')})` : ''}${memory.sessionId ? `, session ${memory.sessionId}` : ''}.`
        : 'Persistent memory disabled in kylrix.json.',
    );
    console.log(
      pc.dim(
        `Load secrets with \`kylrix env run --env ${envName} -- <command>\` or \`kylrix exec --env ${envName} -- <command>\`.`,
      ),
    );
  } catch (err: any) {
    printError('Failed to initialize project manifest', err);
    process.exit(1);
  }
}
