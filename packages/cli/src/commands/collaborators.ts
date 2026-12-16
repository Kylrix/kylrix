import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printInfo, printJson, printSuccess, printTable, printWarning } from '../formatter';

interface CollabOpts {
  url?: string;
  token?: string;
  json?: boolean;
}

export async function listCollaboratorsCommand(opts: CollabOpts & { resourceType?: string; resourceId?: string }) {
  try {
    const client = requireAuthClient(opts);

    if (!opts.resourceType || !opts.resourceId) {
      const res = await client.collaborators.sharedWithMe();
      if (opts.json) {
        printJson(res);
        return;
      }
      const rows = (res.items || []).map((c: any) => ({
        id: c.id || c.resourceId || '',
        resourceType: c.resourceType || c.type || '',
        resourceId: c.resourceId || '',
        ownerId: c.ownerId || c.inviterId || '',
        permission: c.permission || c.role || '',
        status: c.status || '',
      }));
      printTable(rows, ['id', 'resourceType', 'resourceId', 'ownerId', 'permission', 'status']);
      return;
    }

    const res = await client.collaborators.list(opts.resourceType, opts.resourceId);
    if (opts.json) {
      printJson(res);
      return;
    }
    const rows = (res.items || []).map((c: any) => ({
      id: c.id || '',
      userId: c.userId || c.targetUserId || '',
      permission: c.permission || c.role || '',
      status: c.status || '',
      invitedAt: (c.invitedAt || c.createdAt || '').substring(0, 10),
    }));
    printTable(rows, ['id', 'userId', 'permission', 'status', 'invitedAt']);
  } catch (err: any) {
    printError('Failed to list collaborators', err);
    process.exit(1);
  }
}

export async function inviteCollaboratorCommand(
  resourceType: string,
  resourceId: string,
  targetUserId: string,
  opts: CollabOpts & { permission?: string }
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.collaborators.invite({
      resourceType,
      resourceId,
      targetUserId,
      permission: opts.permission,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Invited ${pc.bold(targetUserId)} to ${resourceType} ${resourceId} as ${opts.permission || 'write'}`);
  } catch (err: any) {
    printError('Failed to invite collaborator', err);
    process.exit(1);
  }
}

export async function respondCollaboratorCommand(
  resourceType: string,
  resourceId: string,
  opts: CollabOpts & { decline?: boolean; accept?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const accept = opts.decline ? false : opts.accept !== false;
    const res = await client.collaborators.respond({ resourceType, resourceId, accept });

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`${accept ? 'Accepted' : 'Declined'} invitation for ${resourceType} ${resourceId}`);
  } catch (err: any) {
    printError('Failed to respond to invitation', err);
    process.exit(1);
  }
}

export async function removeCollaboratorCommand(
  resourceType: string,
  resourceId: string,
  targetUserId: string,
  opts: CollabOpts
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.collaborators.remove({ resourceType, resourceId, targetUserId });

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Removed ${pc.bold(targetUserId)} from ${resourceType} ${resourceId}`);
  } catch (err: any) {
    printError('Failed to remove collaborator', err);
    process.exit(1);
  }
}


function keyAccessLabel(value?: string): string {
  const key = String(value || '').trim().toLowerCase();
  if (key === 'viewer' || key === 'read') return 'read';
  if (key === 'editor' || key === 'write') return 'write';
  return key;
}

function normalizeKeyPermission(value?: string): string {
  const key = String(value || 'read').trim().toLowerCase();
  if (key === 'viewer' || key === 'view' || key === 'readonly') return 'read';
  if (key === 'editor' || key === 'edit' || key === 'readwrite') return 'write';
  if (key === 'owner' || key === 'manage') return 'admin';
  if (key === 'read' || key === 'write' || key === 'admin') return key;
  throw new Error('Permission must be read, write, or admin');
}

export async function createCollaboratorKeyCommand(
  itemId: string,
  opts: CollabOpts & {
    type?: string;
    permission?: string;
    name?: string;
    expires?: string | number;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const permission = normalizeKeyPermission(opts.permission);
    const res = await client.collaborators.createToken({
      resourceId: itemId,
      resourceType: opts.type || undefined,
      permission,
      name: opts.name || undefined,
      expiresInDays: Number(opts.expires) || 0,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    const view = res.view || {};
    const grant = view.grant || {};
    printSuccess(`Created collaborator key ${pc.bold(view.name || itemId)}`);
    printInfo(`Item: ${grant.resourceType || opts.type || 'auto'} ${grant.resourceId || itemId}`);
    printInfo(`Access: ${keyAccessLabel(grant.permission || permission)}`);
    if (view.id) printInfo(`Key ID: ${view.id}`);
    if (view.expiresAt) printInfo(`Expires: ${view.expiresAt}`);
    console.log(`\n${res.token}\n`);
    printWarning('Copy this key now. It will not be shown again.');
  } catch (err: any) {
    printError('Failed to create collaborator key', err);
    process.exit(1);
  }
}

export async function listCollaboratorKeysCommand(
  opts: CollabOpts & { type?: string; item?: string }
) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.collaborators.listTokens({
      resourceType: opts.type || undefined,
      resourceId: opts.item || undefined,
    });

    if (opts.json) {
      printJson(res);
      return;
    }

    const rows = (res.items || []).map((token: any) => ({
      id: token.id || '',
      name: token.name || '',
      type: token.grant?.resourceType || '',
      itemId: token.grant?.resourceId || '',
      access: keyAccessLabel(token.grant?.permission),
      status: token.status || '',
      expiresAt: (token.expiresAt || '').substring(0, 10),
    }));
    printTable(rows, ['id', 'name', 'type', 'itemId', 'access', 'status', 'expiresAt']);
  } catch (err: any) {
    printError('Failed to list collaborator keys', err);
    process.exit(1);
  }
}

export async function updateCollaboratorKeyCommand(
  tokenId: string,
  opts: CollabOpts & { permission?: string }
) {
  try {
    const client = requireAuthClient(opts);
    const permission = normalizeKeyPermission(opts.permission);
    const res = await client.collaborators.updateToken(tokenId, { permission });

    if (opts.json) {
      printJson(res);
      return;
    }

    const view = res?.view || res || {};
    const grant = view.grant || {};
    printSuccess(`Updated collaborator key ${pc.bold(tokenId)}`);
    printInfo(`Access: ${keyAccessLabel(grant.permission || permission)}`);
    if (view.name) printInfo(`Name: ${view.name}`);
  } catch (err: any) {
    printError('Failed to update collaborator key', err);
    process.exit(1);
  }
}

export async function revokeCollaboratorKeyCommand(tokenId: string, opts: CollabOpts) {
  try {
    const client = requireAuthClient(opts);
    const res = await client.collaborators.revokeToken(tokenId);

    if (opts.json) {
      printJson(res);
      return;
    }

    printSuccess(`Revoked collaborator key ${pc.bold(tokenId)}`);
  } catch (err: any) {
    printError('Failed to revoke collaborator key', err);
    process.exit(1);
  }
}
