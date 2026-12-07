import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';

const rawUrl = (process.env.TURSO_DATABASE_URL || '').trim();
// The web standard client supports libsql:, wss:, ws:, https:, http:. Never pass file: which throws URL_SCHEME_NOT_SUPPORTED
const url = rawUrl && !rawUrl.startsWith('file:')
  ? rawUrl
  : 'libsql://kylrix-nathfavour.aws-eu-west-1.turso.io';

const authToken = (process.env.TURSO_AUTH_TOKEN || '').trim() || undefined;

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

export * from './schema';
export * from './queries';
export * from './repository';
