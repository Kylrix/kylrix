import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';

// Sandbox every test run: CLI config/silos resolve under KYLRIX_HOME, so tests
// must never read or delete the developer's real ~/.kylrix (login, silos).
if (!process.env.KYLRIX_HOME) {
  const sandbox = mkdtempSync(join(tmpdir(), 'kylrix-tests-'));
  process.env.KYLRIX_HOME = sandbox;
  process.once('exit', () => {
    try {
      rmSync(sandbox, { recursive: true, force: true });
    } catch {}
  });
}

function createMockDb() {
  const chain: any = {};
  const methods = [
    'select',
    'from',
    'where',
    'limit',
    'orderBy',
    'insert',
    'values',
    'update',
    'set',
    'delete',
    'onConflictDoNothing',
    'onConflictDoUpdate',
    'returning',
  ];

  methods.forEach((m) => {
    chain[m] = vi.fn().mockImplementation(() => chain);
  });

  chain.then = (resolve: Function) => Promise.resolve([]).then(resolve as any);
  chain.catch = (reject: Function) => Promise.resolve([]).catch(reject as any);

  return chain;
}

vi.mock('@/lib/db', async () => {
  const actualSchema = await vi.importActual<object>('@/lib/db/schema');
  return {
    ...actualSchema,
    db: createMockDb(),
    client: {
      execute: vi.fn().mockResolvedValue({ rows: [] }),
    },
  };
});
