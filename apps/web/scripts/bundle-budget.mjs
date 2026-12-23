#!/usr/bin/env node
/**
 * Reports client bundle sizes from the Cloudflare build output and enforces
 * budgets plus a baseline diff so accidental bundle growth fails CI.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { webRoot } from './selfhost-paths.mjs'

const defaultAssetsDir = path.join(
  webRoot,
  '.cloudflare',
  'output',
  'v1',
  'workers',
  'default',
  'assets',
  'assets',
)
const defaultBaselinePath = path.join(webRoot, 'scripts', 'bundle-budget.json')
const extensions = new Set(['.js', '.mjs', '.css'])

function parseArgs(argv) {
  const args = { dir: defaultAssetsDir, baseline: defaultBaselinePath, update: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--dir') args.dir = path.resolve(argv[++index] ?? '')
    else if (arg === '--baseline') args.baseline = path.resolve(argv[++index] ?? '')
    else if (arg === '--update') args.update = true
    else if (arg === '--help') {
      console.log('Usage: node scripts/bundle-budget.mjs [--dir <assets>] [--baseline <json>] [--update]')
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return args
}

function scanAssets(dir) {
  if (!fs.existsSync(dir)) {
    throw new Error(
      `Bundle output not found at ${dir}. Run "pnpm build" (Cloudflare build) before the bundle report.`,
    )
  }
  const chunks = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    const ext = path.extname(entry.name).toLowerCase()
    if (!extensions.has(ext)) continue
    const filePath = path.join(dir, entry.name)
    const raw = fs.readFileSync(filePath)
    chunks.push({
      name: entry.name,
      rawBytes: raw.byteLength,
      gzipBytes: zlib.gzipSync(raw, { level: 9 }).byteLength,
    })
  }
  chunks.sort((a, b) => b.rawBytes - a.rawBytes)
  return {
    totalRawBytes: chunks.reduce((sum, chunk) => sum + chunk.rawBytes, 0),
    totalGzipBytes: chunks.reduce((sum, chunk) => sum + chunk.gzipBytes, 0),
    maxChunkRawBytes: chunks[0]?.rawBytes ?? 0,
    chunkCount: chunks.length,
    chunks,
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'n/a'
  if (Math.abs(bytes) < 1024) return `${bytes} B`
  if (Math.abs(bytes) < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function signedBytes(bytes) {
  if (bytes === 0) return '0 B'
  return `${bytes > 0 ? '+' : '-'}${formatBytes(Math.abs(bytes))}`
}

const args = parseArgs(process.argv.slice(2))
const current = scanAssets(args.dir)
const chunkRaw = Object.fromEntries(current.chunks.map((chunk) => [chunk.name, chunk.rawBytes]))

if (args.update) {
  const previous = fs.existsSync(args.baseline)
    ? JSON.parse(fs.readFileSync(args.baseline, 'utf8'))
    : {}
  const budgets = previous.budgets ?? {
    totalRawBytes: Math.ceil((current.totalRawBytes * 1.08) / 50_000) * 50_000,
    totalGzipBytes: Math.ceil((current.totalGzipBytes * 1.08) / 25_000) * 25_000,
    maxChunkRawBytes: Math.ceil((current.maxChunkRawBytes * 1.08) / 25_000) * 25_000,
  }
  const next = {
    tolerancePercent: previous.tolerancePercent ?? 5,
    budgets,
    baseline: {
      generatedAt: new Date().toISOString(),
      totalRawBytes: current.totalRawBytes,
      totalGzipBytes: current.totalGzipBytes,
      maxChunkRawBytes: current.maxChunkRawBytes,
      chunkCount: current.chunkCount,
      chunks: Object.fromEntries(
        current.chunks.map((chunk) => [chunk.name, chunk.rawBytes]),
      ),
    },
  }
  fs.writeFileSync(args.baseline, `${JSON.stringify(next, null, 2)}\n`)
  console.log(`[bundle] Updated baseline at ${path.relative(webRoot, args.baseline)}`)
  console.log(
    `[bundle] ${current.chunkCount} assets, raw ${formatBytes(current.totalRawBytes)}, gzip ${formatBytes(current.totalGzipBytes)}, largest ${formatBytes(current.maxChunkRawBytes)}`,
  )
  process.exit(0)
}

if (!fs.existsSync(args.baseline)) {
  throw new Error(
    `Bundle baseline not found at ${args.baseline}. Run with --update after a verified build.`,
  )
}
const config = JSON.parse(fs.readFileSync(args.baseline, 'utf8'))
const baseline = config.baseline ?? {}
const budgets = config.budgets ?? {}
const tolerancePercent = Number(config.tolerancePercent ?? 5)
const tolerance = 1 + tolerancePercent / 100
const failures = []

console.log(
  `[bundle] ${current.chunkCount} assets — raw ${formatBytes(current.totalRawBytes)}, gzip ${formatBytes(current.totalGzipBytes)}, largest ${formatBytes(current.maxChunkRawBytes)}`,
)
if (baseline.totalRawBytes || baseline.totalGzipBytes) {
  console.log(
    `[bundle] delta vs baseline — raw ${signedBytes(current.totalRawBytes - (baseline.totalRawBytes ?? current.totalRawBytes))}, gzip ${signedBytes(current.totalGzipBytes - (baseline.totalGzipBytes ?? current.totalGzipBytes))}`,
  )
}

const totalRawLimit = Math.max(
  Number(budgets.totalRawBytes ?? Number.POSITIVE_INFINITY),
  Math.ceil((baseline.totalRawBytes ?? current.totalRawBytes) * tolerance),
)
const totalGzipLimit = Math.max(
  Number(budgets.totalGzipBytes ?? Number.POSITIVE_INFINITY),
  Math.ceil((baseline.totalGzipBytes ?? current.totalGzipBytes) * tolerance),
)
const maxChunkLimit = Math.max(
  Number(budgets.maxChunkRawBytes ?? Number.POSITIVE_INFINITY),
  Math.ceil((baseline.maxChunkRawBytes ?? current.maxChunkRawBytes) * tolerance),
)
if (current.totalRawBytes > totalRawLimit) {
  failures.push(
    `total raw ${formatBytes(current.totalRawBytes)} exceeds budget ${formatBytes(totalRawLimit)}`,
  )
}
if (current.totalGzipBytes > totalGzipLimit) {
  failures.push(
    `total gzip ${formatBytes(current.totalGzipBytes)} exceeds budget ${formatBytes(totalGzipLimit)}`,
  )
}
if (current.maxChunkRawBytes > maxChunkLimit) {
  failures.push(
    `largest chunk ${formatBytes(current.maxChunkRawBytes)} exceeds budget ${formatBytes(maxChunkLimit)}`,
  )
}

console.log('[bundle] largest assets:')
for (const chunk of current.chunks.slice(0, 10)) {
  const previous = baseline.chunks?.[chunk.name]
  const delta = typeof previous === 'number' ? ` (${signedBytes(chunk.rawBytes - previous)})` : ' (new)'
  console.log(
    `  ${chunk.name}  raw ${formatBytes(chunk.rawBytes)}${delta}  gzip ${formatBytes(chunk.gzipBytes)}`,
  )
}
const previousNames = new Set(Object.keys(baseline.chunks ?? {}))
const removed = [...previousNames].filter((name) => !(name in chunkRaw))
if (removed.length > 0) {
  console.log(`[bundle] removed assets: ${removed.join(', ')}`)
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[bundle] FAIL: ${failure}`)
  process.exit(1)
}
console.log('[bundle] budgets and baseline check passed')
