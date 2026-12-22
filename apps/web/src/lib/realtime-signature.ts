export type RealtimeSignatureFields = {
  kind: string
  action: string
  id: string
  timestamp: number
  userId: string | null
  workspaceId: string | null
  payload: Record<string, unknown> | null
}

/**
 * Canonical string for realtime event signatures. Client and server must build
 * this identically so a relay cannot tamper with or inject events.
 */
export function canonicalRealtimePayload(fields: RealtimeSignatureFields): string {
  return [
    'kylrix-realtime-v1',
    fields.kind,
    fields.action,
    fields.id,
    String(fields.timestamp),
    fields.userId ?? '',
    fields.workspaceId ?? '',
    JSON.stringify(fields.payload ?? null),
  ].join('\n')
}
