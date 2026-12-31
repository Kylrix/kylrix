import type { JsonObject } from './json-value'

export type HarnessTargetType = 'agent' | 'session' | 'account'
export type HarnessClaimTargetType = 'agent' | 'session'
export type HarnessPrincipalKind = 'user' | 'agent' | 'harness'
export type HarnessClaimMode = 'shared' | 'exclusive'

export type HarnessRequestIdentity = {
  id: string
  name: string
  version: string
  instanceId: string
  machineId: string
  machineLabel: string
  platform: string
}

export type HarnessRecord = {
  id: string
  userId: string
  name: string
  version: string
  instanceId: string
  machineId: string
  machineLabel: string
  platform: string
  status: string
  metadata: JsonObject | null
  firstSeenAt: string
  lastSeenAt: string
  createdAt: string
  updatedAt: string
}

export type HarnessDriverClaim = {
  id: string
  userId: string
  harnessId: string
  harnessName: string | null
  harnessVersion: string | null
  machineId: string | null
  machineLabel: string | null
  targetType: HarnessClaimTargetType
  targetId: string
  mode: HarnessClaimMode
  status: 'active' | 'released' | 'expired'
  leaseExpiresAt: string
  lastHeartbeatAt: string
  releasedAt: string | null
  createdAt: string
  updatedAt: string
}

export type AgentInstructorRecord = {
  id: string
  ownerUserId: string
  targetType: HarnessTargetType
  targetId: string
  principalKind: HarnessPrincipalKind
  principalId: string
  label: string | null
  permission: string
  status: string
  grantedBy: string
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
  updatedAt: string
}

export type HarnessAgentLink = {
  agentId: string
  agentName: string | null
  harnessId: string
  harnessName: string
  mode: HarnessClaimMode
  targetType: HarnessClaimTargetType
  targetId: string
  claimId: string
  status: string
  leaseExpiresAt: string
}

export type HarnessOverview = {
  harnesses: HarnessRecord[]
  claims: HarnessDriverClaim[]
  instructors: AgentInstructorRecord[]
}

export const HARNESS_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

function hashString(value: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= code + index
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `${h1.toString(36).padStart(7, '0')}${h2.toString(36).padStart(7, '0')}`
}

export function normalizeHarnessName(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (!value) return ''
  const cleaned = value.replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return cleaned.slice(0, 64)
}

export function normalizeHarnessField(raw: unknown, max = 128): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

export function harnessIdentityId(input: {
  userId: string
  name: string
  instanceId: string
  machineId: string
}): string {
  const name = normalizeHarnessName(input.name) || 'unknown'
  const instanceId = normalizeHarnessField(input.instanceId, 128) || 'default'
  const machineId = normalizeHarnessField(input.machineId, 128)
  return `hrn_${hashString(`${input.userId}|${name}|${instanceId}|${machineId}`)}`
}

export function normalizeHarnessRequestIdentity(
  userId: string,
  input: {
    name?: unknown
    version?: unknown
    instanceId?: unknown
    machineId?: unknown
    machineLabel?: unknown
    platform?: unknown
  },
): HarnessRequestIdentity | null {
  const name = normalizeHarnessName(input.name)
  if (!name) return null
  const version = normalizeHarnessField(input.version, 64)
  const instanceId = normalizeHarnessField(input.instanceId, 128) || 'default'
  const machineId = normalizeHarnessField(input.machineId, 128)
  const machineLabel = normalizeHarnessField(input.machineLabel, 128)
  const platform = normalizeHarnessField(input.platform, 64)
  return {
    id: harnessIdentityId({ userId, name, instanceId, machineId }),
    name,
    version,
    instanceId,
    machineId,
    machineLabel,
    platform,
  }
}

type HeaderReader = {
  get: (name: string) => string | null
}

function parseHarnessHeader(raw: string): Record<string, unknown> {
  const value = raw.trim()
  if (!value) return {}
  if (value.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(value)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return {}
    }
  }
  const slash = value.indexOf('/')
  if (slash > 0) {
    return { name: value.slice(0, slash), version: value.slice(slash + 1) }
  }
  const semi = value.split(';')
  if (semi.length > 1) {
    const result: Record<string, unknown> = { name: semi[0] }
    for (const part of semi.slice(1)) {
      const eq = part.indexOf('=')
      if (eq <= 0) continue
      const key = part.slice(0, eq).trim().toLowerCase()
      const val = part.slice(eq + 1).trim()
      if (key === 'version') result.version = val
      else if (key === 'instance' || key === 'instance_id' || key === 'instanceid') result.instanceId = val
      else if (key === 'machine' || key === 'machine_id' || key === 'machineid') result.machineId = val
      else if (key === 'machine_label' || key === 'machinelabel') result.machineLabel = val
      else if (key === 'platform') result.platform = val
    }
    return result
  }
  return { name: value }
}

export function harnessIdentityFromHeaders(
  userId: string,
  headers: HeaderReader,
): HarnessRequestIdentity | null {
  const raw = headers.get('x-kylrix-harness') ?? ''
  const parsed = parseHarnessHeader(raw)
  const name = parsed.name ?? headers.get('x-kylrix-harness-name')
  const version = parsed.version ?? headers.get('x-kylrix-harness-version')
  const instanceId =
    parsed.instanceId ??
    parsed.instance ??
    headers.get('x-kylrix-harness-instance') ??
    headers.get('x-kylrix-instance-id')
  const machineId =
    parsed.machineId ??
    parsed.machine ??
    headers.get('x-kylrix-machine-id') ??
    headers.get('x-kylrix-machine')
  const machineLabel =
    parsed.machineLabel ??
    headers.get('x-kylrix-machine-label') ??
    headers.get('x-kylrix-machine-name')
  const platform = parsed.platform ?? headers.get('x-kylrix-machine-platform')
  return normalizeHarnessRequestIdentity(userId, {
    name,
    version,
    instanceId,
    machineId,
    machineLabel,
    platform,
  })
}

export function isHarnessTargetType(value: unknown): value is HarnessTargetType {
  return value === 'agent' || value === 'session' || value === 'account'
}

export function isHarnessClaimTargetType(value: unknown): value is HarnessClaimTargetType {
  return value === 'agent' || value === 'session'
}

export function isHarnessPrincipalKind(value: unknown): value is HarnessPrincipalKind {
  return value === 'user' || value === 'agent' || value === 'harness'
}

export function isHarnessClaimMode(value: unknown): value is HarnessClaimMode {
  return value === 'shared' || value === 'exclusive'
}
