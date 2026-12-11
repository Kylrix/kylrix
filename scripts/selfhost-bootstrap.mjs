#!/usr/bin/env node
/**
 * Self-host schema bootstrap.
 *
 * Applies turso-schema.sql to the local SQLite/libSQL file on every boot.
 * Statements are idempotent by tolerance: "already exists" and
 * "duplicate column" errors are expected on upgraded installs and ignored.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createClient } from '@libsql/client';

const url = (process.env.TURSO_DATABASE_URL || '').trim();
const selfHosted = process.env.SELFHOSTED === 'true' || process.env.SELFHOST_MODE === 'true';
const isRemote = Boolean(url) && !url.startsWith('file:') && !url.startsWith('sqlite:');

// Cloud deployments apply schema out-of-band. Self-hosted nodes own their
// database, whether that is a local file or a bundled libSQL server.
if (isRemote && !selfHosted) {
  console.log('[selfhost] Remote database configured outside SELFHOSTED mode; skipping schema bootstrap.');
  process.exit(0);
}

const targetUrl = url || 'file:/app/data/kylrix.db';
const here = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(here, '..', 'turso-schema.sql');

function splitStatements(source) {
  const statements = [];
  let current = '';
  let quote = null;
  let lineComment = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) {
      current += ch;
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (!quote && ch === '-' && next === '-') {
      lineComment = true;
      current += ch;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) {
        if (next === quote) {
          current += next;
          i++;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) statements.push(current.trim());
  return statements.filter((statement) => {
    const stripped = statement.replace(/--[^\n]*/g, '').trim();
    return stripped.length > 0;
  });
}

const client = createClient({ url: targetUrl });

async function waitForServer(attempts = 30, delayMs = 2000) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await client.execute('SELECT 1');
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      console.log(`[selfhost] Waiting for libSQL server (${attempt}/${attempts})…`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

try {
  if (isRemote) {
    await waitForServer();
  } else {
    await client.execute('PRAGMA journal_mode=WAL');
    await client.execute('PRAGMA busy_timeout=5000');
  }
  const source = readFileSync(schemaPath, 'utf8');
  const statements = splitStatements(source);
  let applied = 0;
  let skipped = 0;
  for (const statement of statements) {
    try {
      await client.execute(statement);
      applied++;
    } catch (error) {
      const message = String(error?.message || error);
      if (/already exists|duplicate column|duplicate key/i.test(message)) {
        skipped++;
        continue;
      }
      console.error('[selfhost] Schema statement failed:', message);
      console.error(statement.slice(0, 180));
      process.exit(1);
    }
  }
  console.log(`[selfhost] Schema ready at ${targetUrl} (${applied} applied, ${skipped} already present).`);
} catch (error) {
  console.error('[selfhost] Fatal schema bootstrap error:', error?.message || error);
  process.exit(1);
} finally {
  try {
    client.close();
  } catch {}
}
