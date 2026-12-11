import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';

const rawUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const selfHosted = process.env.SELFHOSTED === 'true';
// Self-hosted installs run against a local SQLite/libSQL file. The node build of
// @libsql/client accepts file: URLs; the browser never receives this module.
const url = rawUrl
  ? rawUrl
  : selfHosted
    ? 'file:kylrix.db'
    : 'libsql://kylrix-nathfavour.aws-eu-west-1.turso.io';

const authToken = url.startsWith('file:') || url.startsWith('sqlite:')
  ? undefined
  : (process.env.TURSO_AUTH_TOKEN || '').trim() || undefined;

/**
 * The Turso client is server-only: the browser bundle has no auth token and
 * libsql:// cannot be reached from a web page. Any accidental client call used
 * to hang for minutes before failing — fail fast instead so it is caught by the
 * surrounding try/catch. Browser writes must go through a secure server action.
 */
function createBrowserGuardClient(): any {
  const fail = () => {
    throw new Error(
      '[lib/db] Turso is server-only. Use a secure server action instead of the db client.',
    );
  };
  return {
    execute: fail,
    executeMultiple: fail,
    batch: fail,
    transaction: fail,
    sync: fail,
    migrate: fail,
    close: fail,
  };
}

const isBrowser = typeof window !== 'undefined';

export const client = isBrowser
  ? createBrowserGuardClient()
  : createClient({
      url,
      authToken,
    });

export const db = drizzle(client, { schema });

if (!isBrowser) {
  if (url.startsWith('file:') || url.startsWith('sqlite:')) {
    // WAL mode persists in the file, but busy_timeout and synchronous are
    // per-connection. sqld manages its own server-side pragmas, so only apply
    // these for a local file database.
    void (async () => {
      for (const pragma of ['PRAGMA busy_timeout=5000', 'PRAGMA synchronous=NORMAL']) {
        await client.execute(pragma).catch((err: any) => {
          console.warn('[lib/db] local pragma apply failed:', err?.message || err);
        });
      }
    })();
  }

  // Additive vault v2 columns must exist before Drizzle selects the table.
  // Dynamic import keeps this module free of a static cycle with vault-schema.
  void import('./vault-schema')
    .then(({ ensureVaultV2Columns }) => ensureVaultV2Columns())
    .catch((err) => {
      console.warn('[lib/db] vault v2 schema ensure failed:', err?.message || err);
    });
}

export * from './schema';
export * from './queries';
export * from './repository';
