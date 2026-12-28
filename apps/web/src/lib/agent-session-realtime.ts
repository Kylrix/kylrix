function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export type AgentSessionRealtimeMatch = {
  sessionId?: string | null
  targetType?: string | null
  targetId?: string | null
  sessionKind?: string | null
}

export function matchesAgentRealtimeEvent(
  rawDetail: unknown,
  match: AgentSessionRealtimeMatch,
): boolean {
  const detail = asRecord(rawDetail)
  if (!detail) return false
  const kind = text(detail.kind)
  if (kind !== 'agent_message' && kind !== 'agent') return false
  const payload = asRecord(detail.payload)
  const eventSessionId =
    text(payload?.sessionId) ??
    (kind === 'agent' ? text(detail.id) ?? text(payload?.id) : null)
  if (match.sessionId && eventSessionId && match.sessionId === eventSessionId) return true
  if (kind !== 'agent_message') return false
  if (match.targetType && match.targetId) {
    const targetType = text(payload?.targetType)
    const targetId = text(payload?.targetId)
    if (targetType !== match.targetType || targetId !== match.targetId) return false
    const eventKind = text(payload?.sessionKind)
    if (match.sessionKind && eventKind && eventKind !== match.sessionKind) return false
    return true
  }
  return false
}
