import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import { parseJsonObject } from './_helpers';

type BaseOpts = { url?: string; token?: string; workspace?: string; json?: boolean };

export async function listAgentIdentitiesCommand(opts: BaseOpts & { includeDetached?: boolean; limit?: string }) {
  try {
    const res = await requireAuthClient(opts).agents.list({
      includeDetached: opts.includeDetached,
      limit: opts.limit ? parseInt(opts.limit, 10) : undefined,
    });
    if (opts.json) return printJson(res);
    printTable(res.items.map((a: any) => ({
      id: a.id || a.agentId || '',
      name: a.name || '',
      status: a.status || (a.detachedAt ? 'detached' : ''),
      harness: a.harnessId || a.harness || '',
      updatedAt: a.updatedAt || a.createdAt || '',
    })), ['id', 'name', 'status', 'harness', 'updatedAt']);
  } catch (err: any) {
    printError('Failed to list agent identities', err);
    process.exit(1);
  }
}

export async function getAgentIdentityCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.get(agentId);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to get agent identity "${agentId}"`, err);
    process.exit(1);
  }
}

export async function mintAgentCommand(jsonArg: string | undefined, opts: BaseOpts & { name?: string; harness?: string }) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'agent') : {};
    if (opts.name) data.name = opts.name;
    if (opts.harness) data.harness = opts.harness;
    const res = await requireAuthClient(opts).agents.mint(data);
    if (opts.json) return printJson(res);
    printSuccess(`Minted agent identity ${(res as any)?.id || (res as any)?.agentId || ''}`);
  } catch (err: any) {
    printError('Failed to mint agent identity', err);
    process.exit(1);
  }
}

export async function updateAgentCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.update(agentId, parseJsonObject(jsonArg, 'agent'));
    if (opts.json) return printJson(res);
    printSuccess(`Updated agent identity ${agentId}`);
  } catch (err: any) {
    printError(`Failed to update agent identity "${agentId}"`, err);
    process.exit(1);
  }
}

export async function deleteAgentCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.delete(agentId);
    if (opts.json) return printJson(res);
    printSuccess(`Deleted agent identity ${agentId}`);
  } catch (err: any) {
    printError(`Failed to delete agent identity "${agentId}"`, err);
    process.exit(1);
  }
}

export async function agentInitIdentityCommand(name: string, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.initIdentity(
      name,
      jsonArg ? parseJsonObject(jsonArg, 'identity') : {},
    );
    if (opts.json) return printJson(res);
    printSuccess(`Initialized agent identity "${name}"`);
  } catch (err: any) {
    printError('Failed to initialize agent identity', err);
    process.exit(1);
  }
}

export async function listAgentMemoriesCommand(agentId: string, opts: BaseOpts & { key?: string; limit?: string }) {
  try {
    const res = await requireAuthClient(opts).agents.listMemories(agentId, {
      key: opts.key,
      limit: opts.limit ? parseInt(opts.limit, 10) : undefined,
    });
    if (opts.json) return printJson(res);
    printTable((Array.isArray(res) ? res : (res as any)?.items || []).map((m: any) => ({
      key: m.key || m.memoryKey || '',
      value: typeof m.value === 'string' ? m.value.slice(0, 80) : JSON.stringify(m.value ?? ''),
      updatedAt: m.updatedAt || m.createdAt || '',
    })), ['key', 'value', 'updatedAt']);
  } catch (err: any) {
    printError('Failed to list agent memories', err);
    process.exit(1);
  }
}

export async function setAgentMemoryCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.setMemory(agentId, parseJsonObject(jsonArg, 'memory'));
    if (opts.json) return printJson(res);
    printSuccess('Agent memory saved');
  } catch (err: any) {
    printError('Failed to save agent memory', err);
    process.exit(1);
  }
}

export async function deleteAgentMemoryCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.deleteMemory(agentId, parseJsonObject(jsonArg, 'memory'));
    if (opts.json) return printJson(res);
    printSuccess('Agent memory deleted');
  } catch (err: any) {
    printError('Failed to delete agent memory', err);
    process.exit(1);
  }
}

export async function listAgentContextsCommand(agentId: string, opts: BaseOpts & { key?: string; limit?: string }) {
  try {
    const res = await requireAuthClient(opts).agents.listContexts(agentId, {
      key: opts.key,
      limit: opts.limit ? parseInt(opts.limit, 10) : undefined,
    });
    if (opts.json) return printJson(res);
    printTable((Array.isArray(res) ? res : (res as any)?.items || []).map((c: any) => ({
      key: c.key || c.contextKey || '',
      value: typeof c.value === 'string' ? c.value.slice(0, 80) : JSON.stringify(c.value ?? ''),
      updatedAt: c.updatedAt || c.createdAt || '',
    })), ['key', 'value', 'updatedAt']);
  } catch (err: any) {
    printError('Failed to list agent contexts', err);
    process.exit(1);
  }
}

export async function setAgentContextCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.setContext(agentId, parseJsonObject(jsonArg, 'context'));
    if (opts.json) return printJson(res);
    printSuccess('Agent context saved');
  } catch (err: any) {
    printError('Failed to save agent context', err);
    process.exit(1);
  }
}

export async function deleteAgentContextCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.deleteContext(agentId, parseJsonObject(jsonArg, 'context'));
    if (opts.json) return printJson(res);
    printSuccess('Agent context deleted');
  } catch (err: any) {
    printError('Failed to delete agent context', err);
    process.exit(1);
  }
}

export async function listAgentPermissionsCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.listPermissions(agentId);
    if (opts.json) return printJson(res);
    printTable((Array.isArray(res) ? res : (res as any)?.items || []).map((p: any) => ({
      id: p.id,
      permission: p.permission || p.scope || '',
      resource: p.resourceId || p.resourceType || '',
      grantedAt: p.createdAt || p.grantedAt || '',
    })), ['id', 'permission', 'resource', 'grantedAt']);
  } catch (err: any) {
    printError('Failed to list agent permissions', err);
    process.exit(1);
  }
}

export async function grantAgentPermissionCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.grantPermission(agentId, parseJsonObject(jsonArg, 'permission'));
    if (opts.json) return printJson(res);
    printSuccess('Agent permission granted');
  } catch (err: any) {
    printError('Failed to grant agent permission', err);
    process.exit(1);
  }
}

export async function revokeAgentPermissionCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.revokePermission(agentId, parseJsonObject(jsonArg, 'permission'));
    if (opts.json) return printJson(res);
    printSuccess('Agent permission revoked');
  } catch (err: any) {
    printError('Failed to revoke agent permission', err);
    process.exit(1);
  }
}

export async function listAgentOwnershipCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.listOwnership(agentId);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to list agent ownership', err);
    process.exit(1);
  }
}

export async function changeAgentOwnershipCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.changeOwnership(agentId, parseJsonObject(jsonArg, 'ownership'));
    if (opts.json) return printJson(res);
    printSuccess('Agent ownership updated');
  } catch (err: any) {
    printError('Failed to change agent ownership', err);
    process.exit(1);
  }
}

export async function unlockAgentKeychainCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.unlockKeychain(agentId);
    if (opts.json) return printJson(res);
    printSuccess(`Unlocked keychain for agent ${agentId}`);
  } catch (err: any) {
    printError('Failed to unlock agent keychain', err);
    process.exit(1);
  }
}

export async function rotateAgentKeychainCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.rotateKeychain(agentId);
    if (opts.json) return printJson(res);
    printSuccess(`Rotated keychain for agent ${agentId}`);
  } catch (err: any) {
    printError('Failed to rotate agent keychain', err);
    process.exit(1);
  }
}

export async function upgradeAgentStandaloneCommand(agentId: string, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.upgradeStandalone(
      agentId,
      jsonArg ? parseJsonObject(jsonArg, 'standalone') : {},
    );
    if (opts.json) return printJson(res);
    printSuccess(`Upgraded agent ${agentId} to standalone`);
  } catch (err: any) {
    printError('Failed to upgrade agent to standalone', err);
    process.exit(1);
  }
}

export async function updateAgentSessionCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.updateSession(agentId, parseJsonObject(jsonArg, 'session'));
    if (opts.json) return printJson(res);
    printSuccess(`Updated agent session ${agentId}`);
  } catch (err: any) {
    printError(`Failed to update agent session "${agentId}"`, err);
    process.exit(1);
  }
}

export async function listAgentSessionMessagesCommand(agentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.listMessages(agentId);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to list agent session messages', err);
    process.exit(1);
  }
}

export async function postAgentSessionMessageCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.postMessage(agentId, parseJsonObject(jsonArg, 'message'));
    if (opts.json) return printJson(res);
    printSuccess('Agent session message posted');
  } catch (err: any) {
    printError('Failed to post agent session message', err);
    process.exit(1);
  }
}

export async function mirrorAgentSessionCommand(agentId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).agents.appendHarnessMirror(agentId, parseJsonObject(jsonArg, 'mirror'));
    if (opts.json) return printJson(res);
    printSuccess('Agent session mirror appended');
  } catch (err: any) {
    printError('Failed to append agent session mirror', err);
    process.exit(1);
  }
}

export async function createAgentKeyCommand(jsonArg: string | undefined, opts: BaseOpts & { agentId?: string; scopes?: string }) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'key') : {};
    if (opts.agentId) data.agentId = opts.agentId;
    if (opts.scopes) data.scopes = opts.scopes.split(',').map((s) => s.trim()).filter(Boolean);
    const res = await requireAuthClient(opts).agents.createKey(data as any);
    if (opts.json) return printJson(res);
    printSuccess(`Created agent key${(res as any)?.id ? ` ${(res as any).id}` : ''}`);
    if ((res as any)?.token || (res as any)?.key) console.log((res as any).token || (res as any).key);
  } catch (err: any) {
    printError('Failed to create agent key', err);
    process.exit(1);
  }
}

export async function provisionAgentCommand(jsonArg: string | undefined, opts: BaseOpts & { name?: string }) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'provision') : {};
    if (opts.name) data.name = opts.name;
    const res = await requireAuthClient(opts).agents.provision(data);
    if (opts.json) return printJson(res);
    printSuccess(`Provisioned agent${(res as any)?.id ? ` ${(res as any).id}` : ''}`);
  } catch (err: any) {
    printError('Failed to provision agent', err);
    process.exit(1);
  }
}
