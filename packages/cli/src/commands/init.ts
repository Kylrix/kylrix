import * as fs from 'node:fs';
import * as path from 'node:path';
import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { resolveEnvironment } from '../config';
import { printError, printInfo, printJson, printSuccess } from '../formatter';
import { resolveProjectName, resolveSecretsId } from './envs';
import { resolveRepoIdentity } from './env-sync';
import {
  DEFAULT_PROJECT_ENV,
  normalizeSecretIdInputs,
  PROJECT_MANIFEST_FILENAME,
  readProjectManifestFile,
  resolveProjectRoot,
  writeProjectManifest,
  type ProjectManifest,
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

async function tryGetWorkspace(client: any, id: string): Promise<WorkspaceRecord | null> {
  try {
    return await client.workspaces.get(id);
  } catch (err: any) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

async function resolveWorkspace(
  client: any,
  opts: {
    selector?: string;
    existing?: ProjectManifest | null;
    explicitName?: string;
    projectNames: string[];
    activeWorkspaceId?: string;
  },
): Promise<{ workspace: WorkspaceRecord; created: boolean }> {
  const selector = (opts.selector || '').trim();
  const explicitName = (opts.explicitName || '').trim();
  const createName = explicitName || opts.projectNames[0] || 'default';

  const listWorkspaces = async () => {
    const res = await client.workspaces.list(100);
    return (res.items || []) as WorkspaceRecord[];
  };

  if (selector) {
    if (looksLikeWorkspaceId(selector)) {
      const byId = await tryGetWorkspace(client, selector);
      if (byId) return { workspace: byId, created: false };
    }
    const items = await listWorkspaces();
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

  if (opts.existing?.workspaceId) {
    const byId = await tryGetWorkspace(client, opts.existing.workspaceId);
    if (byId) return { workspace: byId, created: false };
  }

  const items = await listWorkspaces();
  const nameMatch = items.find((item) =>
    opts.projectNames.some(
      (name) =>
        sameWorkspaceName(workspaceTitle(item), name) ||
        workspaceTitle(item) === name,
    ),
  );
  if (nameMatch) return { workspace: nameMatch, created: false };

  if (opts.activeWorkspaceId) {
    const active = items.find((item) => item.id === opts.activeWorkspaceId);
    if (active) return { workspace: active, created: false };
  }

  const created = await client.workspaces.create({ title: createName });
  return { workspace: created, created: true };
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
    });

    let selectedWorkspace = workspace;
    if (explicitName && workspaceTitle(selectedWorkspace) !== explicitName) {
      selectedWorkspace = await client.workspaces.update(workspace.id, { title: explicitName });
    }

    const workspaceName =
      workspaceTitle(selectedWorkspace) || explicitName || workspaceTitle(workspace) || projectName;

    const manifest: ProjectManifest = existing
      ? {
          ...existing,
          workspaceId: selectedWorkspace.id,
          workspaceName,
          env: { ...existing.env },
        }
      : {
          workspaceId: selectedWorkspace.id,
          workspaceName,
          env: {},
        };

    const envName = (opts.env || '').trim() || DEFAULT_PROJECT_ENV;
    const providedSecretIds = normalizeSecretIdInputs(
      opts.secret,
      opts.secretId,
      opts.secrets,
    );
    const discoveredSecretId =
      providedSecretIds.length === 0
        ? resolveSecretsId(cwd) || resolveSecretsId(root)
        : null;

    if (providedSecretIds.length > 0) {
      manifest.env[envName] = {
        ...(manifest.env[envName] || {}),
        secretIds: providedSecretIds,
      };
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
      });
      return;
    }

    printSuccess(
      `${created ? 'Created' : 'Using existing'} workspace "${pc.bold(workspaceName)}" (ID: ${pc.cyan(selectedWorkspace.id)})`,
    );
    printSuccess(`Initialized ${pc.cyan(relativeFile)}`);
    if (configuredSecretIds.length > 0) {
      printInfo(
        `Environment ${pc.bold(envName)}: ${configuredSecretIds.length} secret(s) → ${configuredSecretIds.join(', ')}`,
      );
    } else if (Object.keys(manifest.env).length === 0) {
      printInfo('No environment secrets configured yet. Add one with `kylrix init --secret <id>` or edit kylrix.json.');
    }
    console.log(
      pc.dim(
        `Load these secrets with \`kylrix env run --env ${envName} -- <command>\` or \`kylrix exec --env ${envName} -- <command>\`.`,
      ),
    );
  } catch (err: any) {
    printError('Failed to initialize project manifest', err);
    process.exit(1);
  }
}
