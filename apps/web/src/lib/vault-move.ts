import { parseMetadataObject, readWrappedDek } from './vault-share'
import {
  sealFields,
  TOTP_FIELDS,
  unsealFieldsStrict,
  VAULT_ENCRYPTED_FIELDS,
} from './vault-crypto'
import {
  parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch,
  workspaceObjectAad,
} from './workspace-keys'

export class MovePreparationCancelled extends Error {
  constructor() {
    super('Move cancelled')
    this.name = 'MovePreparationCancelled'
  }
}

export type MoveScopeResolvedKey = {
  key: Uint8Array<ArrayBuffer>
  scheme: 'mek' | 'legacy' | 'wdek_v1'
  workspaceId: string | null
  keyId?: string
  epoch?: number
}

export type MoveScopeResolver = (
  workspaceId: string | null,
  options?: { keyId?: string | null; epoch?: number | null },
) => Promise<MoveScopeResolvedKey>

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function rowMetadataRaw(row: Record<string, unknown>): string | null {
  if (typeof row.pendingMetadata === 'string') return row.pendingMetadata
  return stringOrNull(row.metadata)
}

function mergedRowMetadata(row: Record<string, unknown>): Record<string, unknown> {
  return {
    ...parseMetadataObject(stringOrNull(row.metadata)),
    ...parseMetadataObject(stringOrNull(row.pendingMetadata)),
  }
}

export async function reencryptEncryptedRowForMove(input: {
  kind: 'vault' | 'totp'
  id: string
  row: Record<string, unknown>
  sourceWorkspaceId: string | null
  targetKeyScopeId: string | null
  resolveScopeKey: MoveScopeResolver
}): Promise<Record<string, unknown>> {
  const { kind, id, row } = input
  const rawMeta = rowMetadataRaw(row)
  const sourceMeta = parseWorkspaceObjectKeyMeta(rawMeta)
  const sourceScopeId = sourceMeta?.workspaceId ?? input.sourceWorkspaceId
  const sourceResolved = await input.resolveScopeKey(
    sourceScopeId,
    sourceMeta
      ? { keyId: sourceMeta.workspaceKeyId, epoch: sourceMeta.epoch }
      : undefined,
  )
  const sourceAad = sourceMeta
    ? workspaceObjectAad({
        workspaceId: sourceMeta.workspaceId,
        objectId: id,
        workspaceKeyId: sourceMeta.workspaceKeyId,
        epoch: sourceMeta.epoch,
      })
    : undefined
  const wrappedDek = readWrappedDek({
    id,
    dek: stringOrNull(row.dek),
    metadata: stringOrNull(row.metadata),
    pendingMetadata: stringOrNull(row.pendingMetadata),
  })
  const targetResolved = await input.resolveScopeKey(input.targetKeyScopeId)
  const targetAad =
    targetResolved.scheme === 'wdek_v1' &&
    targetResolved.workspaceId &&
    targetResolved.keyId &&
    targetResolved.epoch !== undefined
      ? workspaceObjectAad({
          workspaceId: targetResolved.workspaceId,
          objectId: id,
          workspaceKeyId: targetResolved.keyId,
          epoch: targetResolved.epoch,
        })
      : undefined

  const nextMeta = mergedRowMetadata(row)
  delete nextMeta.keyScheme
  delete nextMeta.keyWorkspaceId
  delete nextMeta.keyId
  delete nextMeta.keyEpoch

  if (kind === 'vault') {
    const unsealed = await unsealFieldsStrict(
      { ...row, dek: wrappedDek ?? null },
      VAULT_ENCRYPTED_FIELDS,
      sourceResolved.key,
      sourceAad,
    )
    const sealed = await sealFields(
      unsealed,
      VAULT_ENCRYPTED_FIELDS,
      targetResolved.key,
      undefined,
      targetAad,
    )
    const metadata = JSON.stringify({
      ...nextMeta,
      dek: sealed.wrappedDek,
      ...workspaceKeyMetadataPatch(targetResolved),
    })
    return {
      name: sealed.encryptedFields.name ?? stringOrNull(row.name) ?? '',
      username: sealed.encryptedFields.username ?? null,
      password: sealed.encryptedFields.password ?? null,
      url: sealed.encryptedFields.url ?? null,
      notes: sealed.encryptedFields.notes ?? null,
      customFields: sealed.encryptedFields.customFields ?? null,
      cardNumber: sealed.encryptedFields.cardNumber ?? null,
      cardholderName: sealed.encryptedFields.cardholderName ?? null,
      cardExpiry: sealed.encryptedFields.cardExpiry ?? null,
      cardCVV: sealed.encryptedFields.cardCVV ?? null,
      cardPIN: sealed.encryptedFields.cardPIN ?? null,
      dek: sealed.wrappedDek,
      metadata,
      pendingMetadata: metadata,
    }
  }

  const unsealed = await unsealFieldsStrict(
    {
      ...row,
      secretKey: stringOrNull(row.encryptedSecret) ?? '',
      dek: wrappedDek ?? null,
    },
    TOTP_FIELDS,
    sourceResolved.key,
    sourceAad,
  )
  const sealed = await sealFields(
    unsealed,
    TOTP_FIELDS,
    targetResolved.key,
    undefined,
    targetAad,
  )
  nextMeta.issuer = sealed.encryptedFields.issuer ?? null
  nextMeta.accountName = sealed.encryptedFields.accountName ?? null
  nextMeta.url = sealed.encryptedFields.url ?? null
  nextMeta.dek = sealed.wrappedDek
  if (nextMeta.algorithm === undefined && typeof row.algorithm === 'string') {
    nextMeta.algorithm = row.algorithm
  }
  if (nextMeta.digits === undefined && typeof row.digits === 'number') {
    nextMeta.digits = row.digits
  }
  if (nextMeta.period === undefined && typeof row.period === 'number') {
    nextMeta.period = row.period
  }
  Object.assign(nextMeta, workspaceKeyMetadataPatch(targetResolved))
  const metadata = JSON.stringify(nextMeta)
  return {
    issuer: sealed.encryptedFields.issuer ?? null,
    accountName: sealed.encryptedFields.accountName ?? null,
    url: sealed.encryptedFields.url ?? null,
    encryptedSecret: sealed.encryptedFields.secretKey ?? '',
    dek: sealed.wrappedDek,
    metadata,
    pendingMetadata: metadata,
  }
}
