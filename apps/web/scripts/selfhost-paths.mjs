import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptsDir = path.dirname(fileURLToPath(import.meta.url))

export const webRoot = path.resolve(scriptsDir, '..')
export const repoRoot = path.resolve(webRoot, '..', '..')

export function isLocalSqliteUrl(url) {
  return /^(file|sqlite):/i.test(String(url || '').trim())
}

export function defaultDatabaseUrl() {
  const configured = String(process.env.TURSO_DATABASE_URL || '').trim()
  if (configured) return configured
  if (fs.existsSync('/app/data')) return 'file:/app/data/kylrix.db'
  return `file:${path.join(repoRoot, 'data', 'kylrix.db')}`
}

export function sqlitePathFromUrl(url) {
  const raw = String(url || '').trim()
  if (!isLocalSqliteUrl(raw)) return null
  let filePath = raw.replace(/^(file|sqlite):\/\//i, '').replace(/^(file|sqlite):/i, '')
  filePath = filePath.split('?')[0].split('#')[0]
  try {
    filePath = decodeURIComponent(filePath)
  } catch {
    // Keep the undecoded path when it contains malformed escapes.
  }
  if (!filePath) return null
  return path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath)
}

export function ensureSqliteDirectory(url) {
  const filePath = sqlitePathFromUrl(url)
  if (!filePath) return null
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  return filePath
}
