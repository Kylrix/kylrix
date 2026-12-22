import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { loadConfig, saveConfig, resolveEnvironment } from '../config';
import { printError, printJson, printSuccess, printTable } from '../formatter';

export async function listWorkspacesCommand(opts: {
  url?: string;
  token?: string;
  json?: boolean;
  limit?: string;
  all?: boolean;
  page?: string;
}) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 25);
    const page = opts.page ? Math.max(1, parseInt(opts.page, 10)) : 1;
    const fetchLimit = limit > 0 ? Math.max(100, limit * page) : 100;
    const res = await client.workspaces.list(fetchLimit);
    const activeWs = loadConfig().workspaceId;

    const allItems = res.items || [];
    const total = allItems.length;

    let sliced = allItems;
    if (limit > 0) {
      const offset = (page - 1) * limit;
      sliced = allItems.slice(offset, offset + limit);
    }

    if (opts.json) {
      printJson({ items: sliced, total, page, limit });
      return;
    }

    const rows = sliced.map((w) => ({
      active: w.id === activeWs ? pc.green('✔') : '',
      id: w.id,
      name: w.name,
      description: w.description || '',
      isAgentic: w.isAgentic ? 'yes' : 'no',
      createdAt: w.createdAt?.substring(0, 10) || '',
    }));

    printTable(rows, ['active', 'id', 'name', 'isAgentic', 'description', 'createdAt']);

    if (total > sliced.length) {
      const start = limit > 0 ? (page - 1) * limit + 1 : 1;
      const end = limit > 0 ? Math.min(page * limit, total) : total;
      console.log(pc.dim(`\nShowing ${start}–${end} of ${total} workspaces. Use --page <N> or --all to view more.`));
    }
  } catch (err: any) {
    printError('Failed to list workspaces', err);
    process.exit(1);
  }
}

export async function getWorkspaceCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const item = await client.workspaces.get(id);

    if (opts.json) {
      printJson(item);
      return;
    }

    console.log('\n' + pc.bold('Workspace Details:'));
    console.log(`  ${pc.dim('ID:')}          ${item.id}`);
    console.log(`  ${pc.dim('Name:')}        ${pc.bold(item.name)}`);
    console.log(`  ${pc.dim('Description:')} ${item.description || 'N/A'}`);
    console.log(`  ${pc.dim('Agentic:')}     ${item.isAgentic ? pc.cyan('yes') : 'no'}`);
    console.log(`  ${pc.dim('Created At:')}  ${item.createdAt || 'N/A'}\n`);
  } catch (err: any) {
    printError(`Failed to get workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function createWorkspaceCommand(
  name: string,
  opts: { url?: string; token?: string; json?: boolean; description?: string; agentic?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const item = await client.workspaces.create({
      title: name,
      summary: opts.description,
      isAgentic: opts.agentic,
    });

    if (opts.json) {
      printJson(item);
      return;
    }

    printSuccess(`Created workspace "${pc.bold(item.title || item.name || item.id)}" (ID: ${item.id})`);
  } catch (err: any) {
    printError('Failed to create workspace', err);
    process.exit(1);
  }
}

export async function updateWorkspaceCommand(
  id: string,
  opts: {
    url?: string;
    token?: string;
    json?: boolean;
    title?: string;
    name?: string;
    description?: string;
    summary?: string;
    visibility?: string;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const item = await client.workspaces.update(id, {
      title: opts.title || opts.name,
      summary: opts.summary ?? opts.description,
      visibility: opts.visibility as any,
    });

    if (opts.json) {
      printJson(item);
      return;
    }

    printSuccess(`Updated workspace "${pc.bold(item.title || item.name || id)}"`);
  } catch (err: any) {
    printError(`Failed to update workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function listWorkspaceCollaboratorsCommand(
  id: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.workspaces.listCollaborators(id);

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = (res.items || []).map((c: any) => ({
      id: c.id,
      userId: c.userId,
      role: c.role || c.permission || '',
      status: c.status || '',
      invitedAt: (c.invitedAt || '').substring(0, 10),
    }));
    printTable(rows, ['id', 'userId', 'role', 'status', 'invitedAt']);
  } catch (err: any) {
    printError(`Failed to list collaborators for workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function addWorkspaceCollaboratorCommand(
  id: string,
  userId: string,
  opts: { url?: string; token?: string; json?: boolean; permission?: string; role?: string }
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.workspaces.addCollaborator(id, {
      userId,
      permission: opts.permission || opts.role,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Added ${pc.bold(userId)} to workspace "${id}" as ${opts.permission || opts.role || 'write'}`);
  } catch (err: any) {
    printError(`Failed to add collaborator to workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function updateWorkspaceCollaboratorCommand(
  id: string,
  userId: string,
  opts: {
    url?: string;
    token?: string;
    json?: boolean;
    permission?: string;
    role?: string;
    keychain?: boolean;
    keychainScope?: boolean;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const permission = opts.permission || opts.role;
    const keychainScope =
      typeof opts.keychainScope === 'boolean'
        ? opts.keychainScope
        : typeof opts.keychain === 'boolean'
          ? opts.keychain
          : undefined;
    const res = await client.workspaces.updateCollaborator(id, userId, {
      ...(permission ? { permission } : {}),
      ...(keychainScope !== undefined ? { keychainScope } : {}),
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Updated ${pc.bold(userId)} in workspace "${id}"`);
  } catch (err: any) {
    printError(`Failed to update collaborator in workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function deleteWorkspaceCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    await client.workspaces.delete(id);

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted workspace "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function switchWorkspaceCommand(idOrName: string, opts: { url?: string; token?: string; json?: boolean }) {
  const target = idOrName?.trim();
  if (!target || ['clear', 'personal', 'default', 'none', 'reset', '0', 'account'].includes(target.toLowerCase())) {
    const env = resolveEnvironment(opts);
    if (env.token?.startsWith('kyl_wpat_')) {
      printError('Cannot switch to account-level context: current session is authenticated with a workspace-jailed token.');
      process.exit(1);
    }
    clearWorkspaceCommand(opts);
    return;
  }

  try {
    let matchedWs: any = null;
    let client: any = null;

    try {
      client = requireAuthClient(opts);
    } catch {
      // Offline / unauthenticated mode fallback
    }

    if (client) {
      // 1. Try direct ID lookup first if it looks like an Appwrite ID (hex/alphanumeric ~20 chars)
      if (/^[a-zA-Z0-9_-]{15,36}$/.test(target)) {
        try {
          matchedWs = await client.workspaces.get(target);
        } catch {}
      }

      // 2. If not found by ID, search across all accessible workspaces by name or title
      if (!matchedWs) {
        try {
          const listRes = await client.workspaces.list(100);
          const items = listRes.items || [];
          const query = target.toLowerCase();

          // Exact title/name match
          matchedWs = items.find(
            (w: any) =>
              (w.name && w.name.toLowerCase() === query) ||
              (w.title && w.title.toLowerCase() === query) ||
              w.id.toLowerCase() === query
          );

          // Substring match if exact match not found
          if (!matchedWs) {
            matchedWs = items.find(
              (w: any) =>
                (w.name && w.name.toLowerCase().includes(query)) ||
                (w.title && w.title.toLowerCase().includes(query))
            );
          }

          if (!matchedWs && items.length > 0) {
            const available = items.map((w: any) => `  • ${pc.bold(w.name || w.title || w.id)} (${pc.cyan(w.id)})`).join('\n');
            throw new Error(
              `No workspace found matching "${target}".\n\nAvailable workspaces:\n${available}\n\nTip: Run \`kylrix ws switch <id|name>\` or \`kylrix ws clear\``
            );
          }
        } catch (err: any) {
          if (!/^[a-zA-Z0-9_-]{10,36}$/.test(target)) {
            throw err;
          }
        }
      }
    }

    // If still not matched from API, but target is an ID or alias, save directly to local config
    const finalId = matchedWs ? matchedWs.id : target;
    const wsName = matchedWs?.name || matchedWs?.title || finalId;
    saveConfig({ workspaceId: finalId });

    if (opts.json) {
      printJson({ activeWorkspaceId: finalId, name: wsName, summary: matchedWs?.description || matchedWs?.summary });
      return;
    }

    if (matchedWs) {
      printSuccess(`Switched active workspace to "${pc.bold(wsName)}" (${pc.cyan(matchedWs.id)})`);
    } else {
      printSuccess(`Switched active workspace to "${pc.bold(finalId)}" ${pc.dim('(local config)')}`);
    }
  } catch (err: any) {
    printError(`Failed to switch to workspace "${idOrName}"`, err);
    process.exit(1);
  }
}

export async function currentWorkspaceCommand(opts: { url?: string; token?: string; json?: boolean } = {}) {
  const config = loadConfig();
  const wsId = config.workspaceId;

  if (opts.json) {
    printJson({ workspaceId: wsId || null, mode: wsId ? 'workspace' : 'personal' });
    return;
  }

  if (wsId) {
    try {
      const client = requireAuthClient(opts);
      const ws = await client.workspaces.get(wsId).catch(() => null);
      if (ws) {
        const name = ws.name || ws.title || wsId;
        console.log(`Active Workspace: ${pc.bold(pc.green(name))} (${pc.cyan(wsId)})`);
        if (ws.description || ws.summary) {
          console.log(`     Description: ${pc.dim(ws.description || ws.summary)}`);
        }
        return;
      }
    } catch {}
    console.log(`Active Workspace: ${pc.bold(pc.cyan(wsId))}`);
  } else {
    console.log(`Active Workspace: ${pc.bold('Personal Virtual Workspace')} (no project filter)`);
  }
}

export function clearWorkspaceCommand(opts: { json?: boolean } = {}) {
  saveConfig({ workspaceId: undefined });
  if (opts.json) {
    printJson({ workspaceId: null });
    return;
  }
  printSuccess('Reset active workspace to Personal Virtual Workspace.');
}


type InviteCliOptions = {
  url?: string;
  token?: string;
  json?: boolean;
  scope?: string;
  keychain?: boolean;
  keychainScope?: boolean;
  label?: string;
  expiresAt?: string;
  expiresInDays?: string;
  forever?: boolean;
  noReuse?: boolean;
  reuse?: boolean;
};

function inviteKeychainInput(opts: InviteCliOptions): { keychainScope?: boolean } {
  if (typeof opts.keychainScope === 'boolean') return { keychainScope: opts.keychainScope };
  if (typeof opts.keychain === 'boolean') return { keychainScope: opts.keychain };
  return {};
}

function inviteExpiryInput(opts: InviteCliOptions): {
  expiresAt?: string | null;
  expiresInDays?: number;
} {
  if (opts.forever) return { expiresAt: null };
  if (opts.expiresAt !== undefined) {
    return { expiresAt: opts.expiresAt === 'never' ? null : opts.expiresAt };
  }
  if (opts.expiresInDays !== undefined) {
    const days = Number(opts.expiresInDays);
    if (!Number.isFinite(days) || days <= 0) {
      throw new Error('--expires-in-days must be a positive number');
    }
    return { expiresInDays: days };
  }
  return {};
}

function inviteScopeInput(opts: InviteCliOptions): { scope?: 'read' | 'write' | 'admin' } {
  if (opts.scope === undefined) return {};
  const scope = opts.scope.trim().toLowerCase();
  if (scope !== 'read' && scope !== 'write' && scope !== 'admin') {
    throw new Error('Scope must be read, write, or admin');
  }
  return { scope };
}

function inviteLinkUrl(workspaceId: string, code: string, opts: { url?: string }): string {
  const env = resolveEnvironment(opts);
  const base = env.apiUrl.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
  return `${base}/workspace/${encodeURIComponent(workspaceId)}/${code}`;
}

function formatInviteExpiry(link: { expiresAt: string | null; expired: boolean }): string {
  if (!link.expiresAt) return 'never';
  return `${link.expiresAt}${link.expired ? ' (expired)' : ''}`;
}

function printInviteLine(link: any, workspaceId: string, opts: { url?: string }) {
  const label = link.kind === 'default' ? 'default' : link.id;
  const visibility = `${link.scope}${link.keychainScope ? ' + keychain' : ''}`;
  console.log(
    `${pc.bold(label)} ${pc.dim(`(${link.kind})`)} · ${pc.cyan(visibility)} · expires ${formatInviteExpiry(link)}`
  );
  if (link.label) console.log(`  Label: ${link.label}`);
  console.log(`  Link:  ${inviteLinkUrl(workspaceId, link.code, opts)}`);
  const uses = Array.isArray(link.uses) ? link.uses : [];
  if (uses.length === 0) {
    console.log(pc.dim('  No views or joins yet.'));
    return;
  }
  const rows = uses.map((use: any) => ({
    who: use.anonymous ? 'anonymous' : use.name || use.email || use.username || use.userId || 'unknown',
    username: use.username || '',
    email: use.email || '',
    views: String(use.viewCount ?? 1),
    firstViewed: (use.firstViewedAt || '').substring(0, 19),
    lastViewed: (use.lastViewedAt || '').substring(0, 19),
    joined: use.joinedAt ? use.joinedAt.substring(0, 19) : '',
  }));
  printTable(rows, ['who', 'username', 'email', 'views', 'firstViewed', 'lastViewed', 'joined']);
}

export async function listWorkspaceInvitesCommand(
  id: string,
  opts: InviteCliOptions,
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.workspaces.listInvites(id);
    if (opts.json) {
      printJson(res);
      return;
    }
    console.log('\n' + pc.bold(`Workspace invite links (${id})`));
    printInviteLine(res.defaultInvite, id, opts);
    for (const invite of res.invites || []) {
      console.log();
      printInviteLine(invite, id, opts);
    }
    console.log();
  } catch (err: any) {
    printError(`Failed to list invite links for workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function createWorkspaceInviteCommand(
  id: string,
  opts: InviteCliOptions,
) {
  try {
    const client = requireAuthClient(opts);
    const payload = {
      ...inviteScopeInput(opts),
      ...inviteKeychainInput(opts),
      ...(opts.label !== undefined ? { label: opts.label } : {}),
      ...inviteExpiryInput(opts),
      ...(opts.noReuse || opts.reuse === false ? { noReuse: true } : {}),
    };
    const res = await client.workspaces.createInvite(id, payload);
    if (opts.json) {
      printJson(res);
      return;
    }
    const invite = res.invite;
    printSuccess(`${res.reused ? 'Reused existing' : 'Created'} invite link for workspace "${id}"`);
    printInviteLine(invite, id, opts);
  } catch (err: any) {
    printError(`Failed to create invite link for workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function updateWorkspaceInviteCommand(
  id: string,
  inviteId: string,
  opts: InviteCliOptions,
) {
  try {
    const client = requireAuthClient(opts);
    const payload = {
      ...inviteScopeInput(opts),
      ...inviteKeychainInput(opts),
      ...(opts.label !== undefined ? { label: opts.label } : {}),
      ...inviteExpiryInput(opts),
    };
    const invite = await client.workspaces.updateInvite(id, inviteId, payload);
    if (opts.json) {
      printJson(invite);
      return;
    }
    printSuccess(`Updated invite link "${inviteId}" for workspace "${id}"`);
    printInviteLine(invite, id, opts);
  } catch (err: any) {
    printError(`Failed to update invite link "${inviteId}" for workspace "${id}"`, err);
    process.exit(1);
  }
}

export async function revokeWorkspaceInviteCommand(
  id: string,
  inviteId: string,
  opts: InviteCliOptions,
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.workspaces.revokeInvite(id, inviteId);
    if (opts.json) {
      printJson(res);
      return;
    }
    printSuccess(`Revoked invite link "${inviteId}" for workspace "${id}"`);
  } catch (err: any) {
    printError(`Failed to revoke invite link "${inviteId}" for workspace "${id}"`, err);
    process.exit(1);
  }
}
