import type { ObjectHistoryKind, ObjectHistorySnapshot } from '../offline/object-history'
import { withObjectHistorySuppressed } from '../offline/object-history'
import {
  buildPendingIdeaUpdate,
  getLocalIdea,
  saveLocalIdea,
} from '../offline/idea-store'
import {
  buildPendingGoalUpdate,
  getLocalGoal,
  saveLocalGoal,
} from '../offline/goal-store'
import {
  buildPendingEventUpdate,
  getLocalEvent,
  saveLocalEvent,
} from '../offline/event-store'
import {
  buildPendingFormUpdate,
  getLocalForm,
  saveLocalForm,
} from '../offline/form-store'
import {
  buildPendingFlowUpdate,
  getLocalFlow,
  saveLocalFlow,
} from '../offline/flow-store'
import {
  buildPendingAgentUpdate,
  getLocalAgentSession,
  saveLocalAgentSession,
} from '../offline/agent-store'
import {
  buildPendingVaultUpdate,
  getLocalVaultItem,
  saveLocalVaultItem,
} from '../offline/vault-store'
import {
  buildPendingTotpUpdate,
  getLocalTotpItem,
  saveLocalTotpItem,
} from '../offline/totp-store'
import {
  buildPendingFeedItemUpdate,
  getLocalFeedItem,
  saveLocalFeedItem,
} from '../offline/feed-store'
import { enqueuePending } from './queue'
import { nudgeSync } from './sync'
import { isFormClosureDue } from '../form-closure'

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function diffPatch(
  snapshot: ObjectHistorySnapshot,
  base: Record<string, unknown>,
  keys: string[],
): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  for (const key of keys) {
    if (!(key in snapshot)) continue
    if (!sameValue(snapshot[key], base[key])) patch[key] = snapshot[key]
  }
  return patch
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function formDetailFieldsFromSnapshot(
  snapshot: ObjectHistorySnapshot,
  fallback: unknown,
): unknown {
  if (Array.isArray(snapshot.detailFields) && snapshot.detailFields.length > 0) {
    return snapshot.detailFields
  }
  const raw = snapshot.fields
  if (Array.isArray(raw) && raw.length > 0) {
    if (typeof raw[0] === 'string') {
      return raw.map((label) => ({
        id: String(label),
        label: String(label),
        type: 'text',
        required: false,
        options: [],
      }))
    }
    return raw
  }
  return fallback
}

export async function restoreObjectHistorySnapshot(
  kind: ObjectHistoryKind,
  id: string,
  snapshot: ObjectHistorySnapshot,
  currentFallback?: unknown,
): Promise<Record<string, unknown> | null> {
  let saved: unknown = null
  if (kind === 'idea') {
    const base = ((await getLocalIdea(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'title',
      'content',
      'tags',
      'isPinned',
      'isPublic',
      'isGuest',
      'isPublished',
      'isArticle',
    ])
    const local = withObjectHistorySuppressed(() =>
      buildPendingIdeaUpdate(
        base as unknown as Parameters<typeof buildPendingIdeaUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingIdeaUpdate>[1],
      ),
    )
    await saveLocalIdea(local)
    saved = local
  } else if (kind === 'goal') {
    const base = ((await getLocalGoal(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'title',
      'description',
      'status',
      'priority',
      'dueDate',
      'tags',
      'isPublic',
      'isGuest',
      'reminderEnabled',
    ])
    const shareChanged = 'isPublic' in patch || 'isGuest' in patch
    const local = withObjectHistorySuppressed(() =>
      buildPendingGoalUpdate(
        base as unknown as Parameters<typeof buildPendingGoalUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingGoalUpdate>[1],
        shareChanged,
      ),
    )
    await saveLocalGoal(local)
    saved = local
  } else if (kind === 'event') {
    const base = ((await getLocalEvent(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'title',
      'description',
      'startTime',
      'endTime',
      'location',
      'meetingUrl',
      'isAllDay',
      'isPublic',
      'isGuest',
      'reminderEnabled',
    ])
    const shareChanged = 'isPublic' in patch || 'isGuest' in patch
    const local = withObjectHistorySuppressed(() =>
      buildPendingEventUpdate(
        base as unknown as Parameters<typeof buildPendingEventUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingEventUpdate>[1],
        shareChanged,
      ),
    )
    await saveLocalEvent(local)
    saved = local
  } else if (kind === 'form') {
    const base = ((await getLocalForm(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'title',
      'description',
      'isPublic',
      'isGuest',
      'isPublished',
      'isClosed',
      'isPoll',
      'pollPublicVotes',
      'pollPublicIdentity',
      'allowResponseEdit',
      'allowMultipleSubmissions',
      'closesAt',
    ])
    const currentFields = formDetailFieldsFromSnapshot(
      { detailFields: base.detailFields, fields: base.fields },
      undefined,
    )
    const targetFields = formDetailFieldsFromSnapshot(snapshot, currentFields)
    if (!sameValue(targetFields, currentFields)) patch.detailFields = targetFields
    const local = withObjectHistorySuppressed(() =>
      buildPendingFormUpdate(
        base as unknown as Parameters<typeof buildPendingFormUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingFormUpdate>[1],
      ),
    )
    local.status =
      local.isClosed || isFormClosureDue(local.closesAt)
        ? 'closed'
        : local.isPublic
          ? 'published'
          : 'draft'
    await saveLocalForm(local)
    saved = local
  } else if (kind === 'flow') {
    const found = ((await getLocalFlow(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!found) return null
    const base = {
      ...found,
      steps: found.detailSteps ?? found.steps ?? [],
      triggers: found.detailTriggers ?? found.triggers ?? [],
    }
    const patch = diffPatch(snapshot, found, [
      'name',
      'description',
      'isPublic',
      'isGuest',
    ])
    const currentSteps = base.steps
    const currentTriggers = base.triggers
    const targetSteps = snapshot.detailSteps ?? snapshot.steps ?? currentSteps
    const targetTriggers = snapshot.detailTriggers ?? snapshot.triggers ?? currentTriggers
    if (!sameValue(targetSteps, currentSteps)) patch.steps = targetSteps
    if (!sameValue(targetTriggers, currentTriggers)) patch.triggers = targetTriggers
    const local = withObjectHistorySuppressed(() =>
      buildPendingFlowUpdate(
        base as unknown as Parameters<typeof buildPendingFlowUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingFlowUpdate>[1],
      ),
    )
    await saveLocalFlow(local)
    saved = local
  } else if (kind === 'agent') {
    const base = ((await getLocalAgentSession(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, ['title', 'isPinned', 'isPublic'])
    const local = withObjectHistorySuppressed(() =>
      buildPendingAgentUpdate(
        base as unknown as Parameters<typeof buildPendingAgentUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingAgentUpdate>[1],
      ),
    )
    await saveLocalAgentSession(local)
    saved = local
  } else if (kind === 'vault') {
    const base = ((await getLocalVaultItem(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'name',
      'username',
      'password',
      'url',
      'notes',
      'customFields',
      'cardNumber',
      'cardholderName',
      'cardExpiry',
      'cardCVV',
      'cardPIN',
      'dek',
      'isPublic',
      'isGuest',
      'isShared',
      'workspaceId',
      'type',
      'itemType',
    ])
    const targetMetadata =
      snapshot.pendingMetadata !== undefined ? snapshot.pendingMetadata : snapshot.metadata
    const currentMeta = base.pendingMetadata ?? base.metadata ?? null
    if (targetMetadata !== undefined && !sameValue(targetMetadata, currentMeta)) {
      patch.pendingMetadata = targetMetadata ?? null
    }
    const targetType = snapshot.pendingType ?? snapshot.type ?? snapshot.itemType
    const currentType = base.pendingType ?? base.type ?? base.itemType
    if (targetType !== undefined && !sameValue(targetType, currentType)) {
      patch.pendingType = targetType
    }
    const shareChanged =
      'isPublic' in patch || 'isGuest' in patch || 'isShared' in patch
    if (shareChanged) patch.shareChanged = true
    const local = withObjectHistorySuppressed(() =>
      buildPendingVaultUpdate(
        base as unknown as Parameters<typeof buildPendingVaultUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingVaultUpdate>[1],
      ),
    )
    await saveLocalVaultItem(local)
    saved = local
  } else if (kind === 'totp') {
    const base = ((await getLocalTotpItem(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'account',
      'accountName',
      'issuer',
      'url',
      'encryptedSecret',
      'dek',
      'algorithm',
      'digits',
      'period',
      'workspaceId',
      'isPublic',
      'isGuest',
      'isShared',
    ])
    const targetAccount =
      snapshot.pendingAccount ?? snapshot.account ?? snapshot.issuer ?? snapshot.accountName
    const currentAccount =
      base.pendingAccount ?? base.account ?? base.issuer ?? base.accountName
    if (targetAccount !== undefined && !sameValue(targetAccount, currentAccount)) {
      patch.pendingAccount = targetAccount
    }
    const targetMetadata =
      snapshot.pendingMetadata !== undefined ? snapshot.pendingMetadata : snapshot.metadata
    const currentMeta = base.pendingMetadata ?? base.metadata ?? null
    if (targetMetadata !== undefined && !sameValue(targetMetadata, currentMeta)) {
      patch.pendingMetadata = targetMetadata ?? null
    }
    const shareChanged =
      'isPublic' in patch || 'isGuest' in patch || 'isShared' in patch
    if (shareChanged) patch.shareChanged = true
    const local = withObjectHistorySuppressed(() =>
      buildPendingTotpUpdate(
        base as unknown as Parameters<typeof buildPendingTotpUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingTotpUpdate>[1],
      ),
    )
    await saveLocalTotpItem(local)
    saved = local
  } else {
    const base = ((await getLocalFeedItem(id)) ?? currentFallback) as Record<string, unknown> | null
    if (!base) return null
    const patch = diffPatch(snapshot, base, [
      'title',
      'body',
      'summary',
      'category',
      'coverColor',
      'format',
      'isPinned',
      'isPublished',
      'href',
    ])
    if (Array.isArray(snapshot.objects) && !sameValue(snapshot.objects, base.objects)) {
      patch.objects = snapshot.objects
    }
    const local = withObjectHistorySuppressed(() =>
      buildPendingFeedItemUpdate(
        base as unknown as Parameters<typeof buildPendingFeedItemUpdate>[0],
        patch as unknown as Parameters<typeof buildPendingFeedItemUpdate>[1],
      ),
    )
    await saveLocalFeedItem(local)
    saved = local
  }
  if (!saved) return null
  await enqueuePending(kind, id, 'upsert')
  nudgeSync()
  return asRecord(saved)
}
