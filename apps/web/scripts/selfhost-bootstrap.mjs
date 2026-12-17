#!/usr/bin/env node
/**
 * Self-host schema bootstrap.
 *
 * Applies turso-schema.sql to the local SQLite/libSQL database on every boot.
 * Statements are idempotent by tolerance: "already exists" and
 * "duplicate column" errors are expected on upgraded installs and ignored.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createClient } from '@libsql/client'
import {
  defaultDatabaseUrl,
  ensureSqliteDirectory,
  isLocalSqliteUrl,
  repoRoot,
} from './selfhost-paths.mjs'

const selfHosted =
  ['true', '1', 'yes', 'on'].includes(String(process.env.SELFHOSTED || '').trim().toLowerCase()) ||
  ['true', '1', 'yes', 'on'].includes(String(process.env.SELFHOST_MODE || '').trim().toLowerCase())
const targetUrl = defaultDatabaseUrl()
const isRemote = !isLocalSqliteUrl(targetUrl)

// Cloud deployments apply schema out-of-band. Self-hosted nodes own their
// database, whether that is a local file or an external libSQL server.
if (isRemote && !selfHosted) {
  console.log('[selfhost] Remote database configured outside SELFHOSTED mode; skipping schema bootstrap.')
  process.exit(0)
}

const schemaPath = process.env.KYLRIX_SCHEMA_PATH || path.join(repoRoot, 'turso-schema.sql')

function splitStatements(source) {
  const statements = []
  let current = ''
  let quote = null
  let lineComment = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    const next = source[i + 1]
    if (lineComment) {
      current += ch
      if (ch === '\n') lineComment = false
      continue
    }
    if (!quote && ch === '-' && next === '-') {
      lineComment = true
      current += ch
      continue
    }
    if (quote) {
      current += ch
      if (ch === quote) {
        if (next === quote) {
          current += next
          i++
        } else {
          quote = null
        }
      }
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      current += ch
      continue
    }
    if (ch === ';') {
      if (current.trim()) statements.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) statements.push(current.trim())
  return statements.filter((statement) => {
    const stripped = statement.replace(/--[^\n]*/g, '').trim()
    return stripped.length > 0
  })
}

let client
try {
  if (!isRemote) ensureSqliteDirectory(targetUrl)
  client = createClient({ url: targetUrl, authToken: process.env.TURSO_AUTH_TOKEN || undefined })

  if (isRemote) {
    const attempts = 30
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await client.execute('SELECT 1')
        break
      } catch (error) {
        if (attempt === attempts) throw error
        console.log(`[selfhost] Waiting for libSQL server (${attempt}/${attempts})...`)
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }
    }
  } else {
    const pragmas = [
      'PRAGMA journal_mode=WAL',
      'PRAGMA busy_timeout=5000',
      'PRAGMA synchronous=NORMAL',
      'PRAGMA foreign_keys=ON',
      'PRAGMA temp_store=MEMORY',
    ]
    for (const pragma of pragmas) {
      try {
        await client.execute(pragma)
      } catch (error) {
        console.warn(`[selfhost] Skipped ${pragma}:`, error instanceof Error ? error.message : String(error))
      }
    }
  }

  const source = readFileSync(schemaPath, 'utf8')
  const statements = splitStatements(source)
  let applied = 0
  let skipped = 0
  for (const statement of statements) {
    try {
      await client.execute(statement)
      applied++
    } catch (error) {
      const message = String(error?.message || error)
      if (/already exists|duplicate column|duplicate key/i.test(message)) {
        skipped++
        continue
      }
      console.error('[selfhost] Schema statement failed:', message)
      console.error(statement.slice(0, 180))
      process.exitCode = 1
      break
    }
  }
  if (!process.exitCode) {
    console.log(`[selfhost] Schema ready at ${targetUrl} (${applied} applied, ${skipped} already present).`)
  }
} catch (error) {
  console.error('[selfhost] Fatal schema bootstrap error:', error?.message || error)
  process.exitCode = 1
} finally {
  try {
    client?.close()
  } catch {}
}
