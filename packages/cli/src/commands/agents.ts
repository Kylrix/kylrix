import { readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import pc from 'picocolors';
import { zeroClearBytes, type AetResourceKey } from '@/lib/security/zero-exposure';
import { buildChildEnv } from '@/lib/security/child-env';
import {
  resolveAetToken,
  warnIfAetFromFlag,
  noAgentKeyMessage,
} from '../aet/token';
import { openEnclave, type OpenEnclave } from '../enclave';
import { requireAuthClient } from '../client';
import { printError, printInfo, printJson, printSuccess, printTable } from '../formatter';
import { readProjectManifest, type ProjectMemory } from '../project';

export async function listAgentSessionsCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  harness?: string;
  json?: boolean;
  limit?: string;
}) {
  try {
    const client = requireAuthClient(opts);
    const limit = opts.limit ? parseInt(opts.limit, 10) : 25;
    const items = await client.agents.listSessions({
      limit,
      harness: opts.harness,
      workspaceId: opts.workspace,
    });

    if (opts.json) {
      printJson(items);
      return;
    }

    const rows = (items || []).map((s: any) => ({
      id: s.id,
      title: s.title || '(Untitled Session)',
      harness: s.harness || 'gemini',
      status: s.status || 'idle',
      workspace: s.workspaceId || s.projectId || 'personal',
      createdAt: s.createdAt?.substring(0, 10) || '',
    }));

    printTable(rows, ['id', 'title', 'harness', 'status', 'workspace', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list agent sessions', err);
    process.exit(1);
  }
}

function agentKeyMeta(enclave: OpenEnclave, keys: AetResourceKey[]) {
  const counts: Record<string, number> = {};
  for (const k of keys) {
    const kind = k.split(':')[0];
    counts[kind] = (counts[kind] || 0) + 1;
  }
  return {
    valid: true,
    expiresAt: enclave.expiresAt ?? null,
    scopes: enclave.scopes,
    resources: keys,
    counts,
  };
}

function printAgentKeySummary(enclave: OpenEnclave, keys: AetResourceKey[]) {
  const counts: Record<string, number> = {};
  for (const k of keys) {
    const kind = k.split(':')[0];
    counts[kind] = (counts[kind] || 0) + 1;
  }
  printSuccess(
    `Agent key verified${enclave.expiresAt ? ` — expires ${enclave.expiresAt.slice(0, 10)}` : ' — no expiry'}`
  );
  const labels: Record<string, string> = {
    credential: 'vault item(s)',
    totp: '2FA code(s)',
    note: 'note(s)',
  };
  for (const [kind, n] of Object.entries(counts)) {
    printInfo(`  ${n} ${labels[kind] || `${kind}(s)`} can be opened`);
  }
  if (keys.length === 0) {
    printInfo('  This agent key cannot open any items yet.');
  }
  if (enclave.scopes.length) {
    printInfo(`  Permissions: ${enclave.scopes.join(', ')}`);
  }
}

export async function connectAgentCommand(
  command: string[],
  opts: {
    url?: string;
    token?: string;
    agentToken?: string;
    workspace?: string;
    claudeCode?: boolean;
    cursor?: boolean;
    check?: boolean;
    json?: boolean;
  }
) {
  let resolved: ReturnType<typeof resolveAetToken> = null;
  try {
    resolved = resolveAetToken(opts);
  } catch (err: any) {
    printError('Invalid agent key', err);
    process.exit(1);
  }
  if (!resolved) {
    printError(noAgentKeyMessage());
    process.exit(1);
  }
  warnIfAetFromFlag(resolved);
  const raw = resolved.token;

  let enclave: OpenEnclave | null = null;
  try {
    enclave = await openEnclave(raw, { url: opts.url });
    const keys = Object.keys(enclave.envelope.deks) as AetResourceKey[];
    const probe = keys[0] ? await enclave.unlockDek(keys[0]) : null; // proves the unlock part is right
    zeroClearBytes(probe);

    const bin = opts.claudeCode ? ['claude'] : opts.cursor ? ['cursor-agent'] : command;
    if (opts.json) {
      printJson(agentKeyMeta(enclave, keys));
      if (opts.check || bin.length === 0) return;
    } else {
      printAgentKeySummary(enclave, keys);
      if (opts.check || bin.length === 0) return;
    }

    // The child signs in with the agent key only.
    const childEnv = buildChildEnv(process.env, { KYLRIX_AGENT_KEY: raw }, ['KYLRIX_AGENT_KEY']);
    enclave.close(); // the parent no longer needs the unlock bytes
    const child = spawn(bin[0], bin.slice(1), { stdio: 'inherit', env: childEnv });
    child.on('error', (e) => {
      printError(`Could not start ${bin[0]}`, e);
      process.exit(127);
    });
    child.on('exit', (code, signal) => {
      if (signal) process.kill(process.pid, signal);
      else process.exit(code ?? 0);
    });
  } catch (err: any) {
    printError('Could not connect agent key', err);
    process.exit(1);
  } finally {
    enclave?.close();
  }
}

export async function getAgentSessionCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    const item = await client.agents.getSession(id);

    if (opts.json) {
      printJson(item);
      return;
    }

    console.log('\n' + pc.bold(item.title || '(Untitled Agent Session)'));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`ID:        ${item.id}`);
    console.log(`Harness:   ${item.harness || 'gemini'}`);
    console.log(`Status:    ${item.status || 'idle'}`);
    console.log(`Workspace: ${item.workspaceId || item.projectId || 'personal'}`);
    console.log(`Updated:   ${item.updatedAt || item.createdAt || 'N/A'}`);
    if (item.prompt) {
      console.log(pc.dim('─'.repeat(40)));
      console.log(pc.bold('Prompt:'));
      console.log(item.prompt);
    }
    if (item.transcript) {
      console.log(pc.dim('─'.repeat(40)));
      console.log(pc.bold('Transcript:'));
      console.log(typeof item.transcript === 'string' ? item.transcript : JSON.stringify(item.transcript, null, 2));
    }
    console.log();
  } catch (err: any) {
    printError(`Failed to get agent session "${id}"`, err);
    process.exit(1);
  }
}

export async function startAgentSessionCommand(
  title: string,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    prompt?: string;
    harness?: string;
    json?: boolean;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const item = await client.agents.createHarnessSession({
      title,
      prompt: opts.prompt,
      harness: opts.harness || 'gemini',
      workspaceId: opts.workspace,
    });

    if (opts.json) {
      printJson(item);
      return;
    }

    printSuccess(`Started agent session "${pc.bold(item.title || item.id)}" (ID: ${item.id})`);
  } catch (err: any) {
    printError('Failed to start agent session', err);
    process.exit(1);
  }
}

function detectGitRepo(): string | null {
  try {
    const out = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' });
    return out.status === 0 ? out.stdout.trim() || null : null;
  } catch {
    return null;
  }
}

function projectMemory(): ProjectMemory | undefined {
  try {
    return readProjectManifest(process.cwd())?.manifest.memory;
  } catch {
    return undefined;
  }
}

function csv(value?: string): string[] | undefined {
  if (!value) return undefined;
  const items = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  return items.length ? items : undefined;
}

export async function checkpointAgentSessionCommand(
  id: string,
  summaryArg: string | undefined,
  opts: {
    url?: string;
    token?: string;
    message?: string;
    file?: string;
    kind?: string;
    title?: string;
    status?: string;
    next?: string;
    decisions?: string;
    open?: string;
    blockers?: string;
    files?: string;
    tests?: string;
    repo?: string;
    branch?: string;
    commit?: string;
    harness?: string;
    dedupeKey?: string;
    refs?: string;
    json?: boolean;
  }
) {
  try {
    const client = requireAuthClient(opts);
    const summary = (summaryArg || opts.message || (opts.file ? readFileSync(opts.file, 'utf8') : '')).trim();
    if (!summary) {
      printError('A checkpoint summary is required (positional text, --message, or --file).');
      process.exit(1);
    }
    const refs = opts.refs ? JSON.parse(opts.refs) : undefined;
    const memory = projectMemory();
    const memoryRepo = memory && memory.enabled !== false ? memory.repo : undefined;
    const result = await client.agents.createCheckpoint(id, {
      summary,
      kind: opts.kind,
      title: opts.title,
      status: opts.status,
      next: opts.next,
      decisions: csv(opts.decisions),
      open: csv(opts.open),
      blockers: csv(opts.blockers),
      files: csv(opts.files),
      tests: opts.tests,
      repo: opts.repo || memoryRepo || detectGitRepo() || undefined,
      branch: opts.branch,
      commit: opts.commit,
      harness: opts.harness,
      dedupeKey: opts.dedupeKey,
      refs,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    const checkpoint = result?.checkpoint || result;
    printSuccess(`Checkpoint #${checkpoint.seq} saved for session ${id}`);
  } catch (err: any) {
    printError('Failed to write checkpoint', err);
    process.exit(1);
  }
}

export async function listAgentSessionCheckpointsCommand(
  id: string,
  opts: { url?: string; token?: string; sinceSeq?: string; limit?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const items = await client.agents.listCheckpoints(id, {
      sinceSeq: opts.sinceSeq ? parseInt(opts.sinceSeq, 10) : undefined,
      limit: opts.limit ? parseInt(opts.limit, 10) : 100,
    });
    if (opts.json) {
      printJson(items);
      return;
    }
    const rows = (items || []).map((checkpoint: any) => ({
      seq: checkpoint.seq,
      kind: checkpoint.kind,
      title: checkpoint.title || '',
      summary: String(checkpoint.summary || '').replace(/\s+/g, ' ').slice(0, 80),
      createdAt: checkpoint.createdAt || '',
    }));
    printTable(rows, ['seq', 'kind', 'title', 'summary', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list checkpoints', err);
    process.exit(1);
  }
}

export async function resumeAgentSessionCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  session?: string;
  repo?: string;
  sinceSeq?: string;
  json?: boolean;
}) {
  try {
    const client = requireAuthClient(opts);
    const memory = projectMemory();
    const useMemory = memory && memory.enabled !== false;
    const sessionId = opts.session || (useMemory ? memory?.sessionId : undefined);
    const repo =
      opts.repo ||
      (useMemory ? memory?.repo : undefined) ||
      detectGitRepo() ||
      undefined;
    const result = await client.agents.resume({
      sessionId,
      repo,
      workspaceId: opts.workspace,
      sinceSeq: opts.sinceSeq ? parseInt(opts.sinceSeq, 10) : undefined,
    });
    if (opts.json) {
      printJson(result);
      return;
    }
    console.log(result.handoff);
  } catch (err: any) {
    printError('Failed to resume agent session', err);
    process.exit(1);
  }
}

export async function getAgentSessionBriefCommand(
  id: string,
  opts: { url?: string; token?: string; json?: boolean }
) {
  try {
    const client = requireAuthClient(opts);
    const result = await client.agents.getBrief(id);
    if (opts.json) {
      printJson(result);
      return;
    }
    const brief = result?.brief;
    if (!brief) {
      printInfo('No brief yet. Checkpoints fold into a brief automatically the next time this session is resumed.');
      return;
    }
    console.log(pc.bold(`Brief v${brief.version} — through checkpoint #${brief.throughSeq}`));
    console.log(`Status: ${brief.status || 'unknown'}`);
    if (brief.next) console.log(`Next:   ${brief.next}`);
    if (brief.summary) {
      console.log(pc.dim('─'.repeat(40)));
      console.log(brief.summary);
    }
  } catch (err: any) {
    printError('Failed to read session brief', err);
    process.exit(1);
  }
}

export async function deleteAgentSessionCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const client = requireAuthClient(opts);
    await client.agents.deleteSession(id);

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted agent session "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete agent session "${id}"`, err);
    process.exit(1);
  }
}
