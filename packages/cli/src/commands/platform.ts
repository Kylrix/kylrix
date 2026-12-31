import { requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import { parseJsonObject, parseNumber } from './_helpers';

type BaseOpts = { url?: string; token?: string; workspace?: string; json?: boolean };

// ── Harnesses ──
export async function harnessListCommand(opts: BaseOpts & { limit?: string }) {
  try {
    const items = await requireAuthClient(opts).harnesses.list(opts.limit ? parseInt(opts.limit, 10) : undefined);
    if (opts.json) return printJson(items);
    printTable((items || []).map((h: any) => ({
      id: h.id,
      name: h.name || '',
      version: h.version || '',
      machine: h.machineLabel || h.machineId || '',
      lastSeen: h.lastSeenAt || '',
    })), ['id', 'name', 'version', 'machine', 'lastSeen']);
  } catch (err: any) {
    printError('Failed to list harnesses', err);
    process.exit(1);
  }
}

export async function harnessOverviewCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).harnesses.overview();
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch harness overview', err);
    process.exit(1);
  }
}

export async function harnessGetCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).harnesses.get(id);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to get harness "${id}"`, err);
    process.exit(1);
  }
}

export async function harnessRegisterCommand(jsonArg: string | undefined, opts: BaseOpts & {
  name?: string;
  version?: string;
  instanceId?: string;
  machineId?: string;
  machineLabel?: string;
  platform?: string;
}) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'harness') : {};
    for (const key of ['name', 'version', 'instanceId', 'machineId', 'machineLabel', 'platform'] as const) {
      if (opts[key] !== undefined) data[key] = opts[key];
    }
    const res = await requireAuthClient(opts).harnesses.register(data);
    if (opts.json) return printJson(res);
    printSuccess(`Registered harness ${(res as any)?.name || ''}`);
  } catch (err: any) {
    printError('Failed to register harness', err);
    process.exit(1);
  }
}

export async function harnessClaimsListCommand(opts: BaseOpts & {
  targetType?: string;
  targetId?: string;
  harnessId?: string;
  agentId?: string;
  sessionId?: string;
  includeInactive?: boolean;
}) {
  try {
    const res = await requireAuthClient(opts).harnesses.listClaims({
      targetType: opts.targetType,
      targetId: opts.targetId,
      harnessId: opts.harnessId,
      agentId: opts.agentId,
      sessionId: opts.sessionId,
      includeInactive: opts.includeInactive,
    });
    if (opts.json) return printJson(res);
    const claims = res?.claims || [];
    printTable(claims.map((c: any) => ({
      id: c.id,
      target: `${c.targetType || ''}:${c.targetId || ''}`,
      harness: c.harnessId || '',
      mode: c.mode || '',
      status: c.status || c.releasedAt || '',
      expiresAt: c.expiresAt || '',
    })), ['id', 'target', 'harness', 'mode', 'status', 'expiresAt']);
  } catch (err: any) {
    printError('Failed to list driver claims', err);
    process.exit(1);
  }
}

export async function harnessClaimCommand(jsonArg: string | undefined, opts: BaseOpts & {
  targetType?: string;
  targetId?: string;
  agentId?: string;
  sessionId?: string;
  mode?: string;
  leaseSeconds?: string;
}) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'claim') : {};
    if (opts.targetType) data.targetType = opts.targetType;
    if (opts.targetId) data.targetId = opts.targetId;
    if (opts.agentId) data.agentId = opts.agentId;
    if (opts.sessionId) data.sessionId = opts.sessionId;
    if (opts.mode) data.mode = opts.mode;
    if (opts.leaseSeconds) data.leaseSeconds = parseNumber(opts.leaseSeconds);
    const res = await requireAuthClient(opts).harnesses.claim(data);
    if (opts.json) return printJson(res);
    printSuccess(`Claimed driver ${(res as any)?.id || ''}`);
  } catch (err: any) {
    printError('Failed to claim driver', err);
    process.exit(1);
  }
}

export async function harnessHeartbeatCommand(claimId: string, jsonArg: string | undefined, opts: BaseOpts & { leaseSeconds?: string }) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'heartbeat') : {};
    if (opts.leaseSeconds) data.leaseSeconds = parseNumber(opts.leaseSeconds);
    const res = await requireAuthClient(opts).harnesses.heartbeat(claimId, data);
    if (opts.json) return printJson(res);
    printSuccess(`Heartbeat sent for claim ${claimId}`);
  } catch (err: any) {
    printError('Failed to heartbeat claim', err);
    process.exit(1);
  }
}

export async function harnessReleaseCommand(claimId: string, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const data = jsonArg ? parseJsonObject(jsonArg, 'release') : {};
    const res = await requireAuthClient(opts).harnesses.release(claimId, data);
    if (opts.json) return printJson(res);
    printSuccess(`Released claim ${claimId}`);
  } catch (err: any) {
    printError('Failed to release claim', err);
    process.exit(1);
  }
}

export async function harnessInstructorsListCommand(opts: BaseOpts & {
  targetType?: string;
  targetId?: string;
  includeRevoked?: boolean;
}) {
  try {
    const res = await requireAuthClient(opts).harnesses.listInstructors({
      targetType: opts.targetType,
      targetId: opts.targetId,
      includeRevoked: opts.includeRevoked,
    });
    if (opts.json) return printJson(res);
    const rows = (res?.instructors || []).map((i: any) => ({
      id: i.id,
      target: `${i.targetType || ''}:${i.targetId || ''}`,
      instructor: i.instructorUserId || i.instructorAgentId || i.instructorHarnessId || '',
      permission: i.permission || '',
      revokedAt: i.revokedAt || '',
    }));
    printTable(rows, ['id', 'target', 'instructor', 'permission', 'revokedAt']);
  } catch (err: any) {
    printError('Failed to list instructors', err);
    process.exit(1);
  }
}

export async function harnessGrantInstructorCommand(jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).harnesses.grantInstructor(parseJsonObject(jsonArg, 'instructor'));
    if (opts.json) return printJson(res);
    printSuccess('Instructor access granted');
  } catch (err: any) {
    printError('Failed to grant instructor access', err);
    process.exit(1);
  }
}

export async function harnessRevokeInstructorCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).harnesses.revokeInstructor(id);
    if (opts.json) return printJson(res);
    printSuccess(`Revoked instructor ${id}`);
  } catch (err: any) {
    printError('Failed to revoke instructor access', err);
    process.exit(1);
  }
}

// ── Scheduler ──
export async function schedulerJobsCommand(opts: BaseOpts & { limit?: string }) {
  try {
    const jobs = await requireAuthClient(opts).scheduler.jobs(opts.limit ? parseInt(opts.limit, 10) : undefined);
    if (opts.json) return printJson(jobs);
    printTable((jobs || []).map((j: any) => ({
      id: j.id,
      toolId: j.toolId || '',
      status: j.status || '',
      runAt: j.runAt || j.nextRunAt || '',
      interval: j.intervalSeconds ?? '',
    })), ['id', 'toolId', 'status', 'runAt', 'interval']);
  } catch (err: any) {
    printError('Failed to list scheduled jobs', err);
    process.exit(1);
  }
}

export async function schedulerScheduleCommand(jsonArg: string | undefined, opts: BaseOpts & {
  toolId?: string;
  params?: string;
  runAt?: string;
  intervalSeconds?: string;
  maxAttempts?: string;
}) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'job') : {};
    if (opts.toolId) data.toolId = opts.toolId;
    if (opts.params) {
      try {
        data.params = JSON.parse(opts.params);
      } catch {
        throw new Error('params must be valid JSON');
      }
    }
    if (opts.runAt) data.runAt = opts.runAt;
    if (opts.intervalSeconds) data.intervalSeconds = parseNumber(opts.intervalSeconds);
    if (opts.maxAttempts) data.maxAttempts = parseNumber(opts.maxAttempts);
    const res = await requireAuthClient(opts).scheduler.schedule(data as any);
    if (opts.json) return printJson(res);
    printSuccess(`Scheduled job ${(res as any)?.id || ''}`);
  } catch (err: any) {
    printError('Failed to schedule job', err);
    process.exit(1);
  }
}

export async function schedulerRescheduleCommand(id: string, runAt: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).scheduler.reschedule(id, runAt);
    if (opts.json) return printJson(res);
    printSuccess(`Rescheduled job ${id}`);
  } catch (err: any) {
    printError('Failed to reschedule job', err);
    process.exit(1);
  }
}

export async function schedulerCancelCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).scheduler.cancel(id);
    if (opts.json) return printJson(res);
    printSuccess(`Cancelled job ${id}`);
  } catch (err: any) {
    printError('Failed to cancel job', err);
    process.exit(1);
  }
}

// ── Security Manager ──
export async function securityStatusCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).security.status();
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to fetch security manager status', err);
    process.exit(1);
  }
}

export async function securityScanCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).security.scan();
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to scan key activity', err);
    process.exit(1);
  }
}

export async function securityRevokeCommand(tokenId: string, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const data = jsonArg ? parseJsonObject(jsonArg, 'revoke') : {};
    const res = await requireAuthClient(opts).security.revokeRemote(tokenId, data);
    if (opts.json) return printJson(res);
    printSuccess(`Revoked token ${tokenId}`);
  } catch (err: any) {
    printError('Failed to revoke token remotely', err);
    process.exit(1);
  }
}

export async function securityReportLeakCommand(tokenId: string, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const data = jsonArg ? parseJsonObject(jsonArg, 'report') : {};
    const res = await requireAuthClient(opts).security.reportLeak(tokenId, data);
    if (opts.json) return printJson(res);
    printSuccess(`Reported token ${tokenId} as leaked`);
  } catch (err: any) {
    printError('Failed to report leaked key', err);
    process.exit(1);
  }
}

export async function securityRestrictCommand(tokenId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).security.restrict(tokenId, parseJsonObject(jsonArg, 'restrict'));
    if (opts.json) return printJson(res);
    printSuccess(`Restricted scopes for token ${tokenId}`);
  } catch (err: any) {
    printError('Failed to restrict key scopes', err);
    process.exit(1);
  }
}

// ── Generic raw API escape hatch ──
export async function apiCommand(
  methodArg: string,
  path: string,
  opts: BaseOpts & { body?: string; query?: string[] },
) {
  try {
    const method = methodArg.toUpperCase() as 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      throw new Error(`Unsupported method "${methodArg}"`);
    }
    const query: Record<string, string> = {};
    for (const pair of opts.query || []) {
      const idx = pair.indexOf('=');
      if (idx < 0) query[pair] = '';
      else query[pair.slice(0, idx)] = pair.slice(idx + 1);
    }
    const body = opts.body !== undefined ? parseJsonObject(opts.body, 'body') : undefined;
    const client = requireAuthClient(opts);
    const res = await client.request(method, path, {
      query: Object.keys(query).length ? query : undefined,
      body,
    });
    printJson(res);
  } catch (err: any) {
    printError('API request failed', err);
    process.exit(1);
  }
}
