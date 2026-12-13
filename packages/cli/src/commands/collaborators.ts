import pc from 'picocolors';
import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';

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
