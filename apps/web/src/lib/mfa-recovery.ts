import { createVaultSecret, getVaultSecrets, updateVaultSecret } from '../server/vault'
import type { VaultSecretRow } from '../server/vault'
import { sealFields, unsealFields } from './vault-crypto'

const RECOVERY_TITLE = 'Kylrix recovery codes'
const RECOVERY_TAG = 'system:mfa-recovery'
const RECOVERY_FIELDS = ['username', 'password', 'notes'] as const

function parseMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function isRecoveryRow(row: VaultSecretRow): boolean {
  const meta = parseMetadata(row.metadata)
  const tags = Array.isArray(meta.tags) ? meta.tags : []
  return (
    row.name === RECOVERY_TITLE ||
    meta.system === 'mfa-recovery' ||
    tags.includes(RECOVERY_TAG)
  )
}

export async function persistMfaRecoveryCodes(
  codes: string[],
  mekBytes: Uint8Array<ArrayBuffer>,
): Promise<void> {
  if (codes.length === 0) return
  const rows = await getVaultSecrets()
  const existing = rows.find(isRecoveryRow) ?? null
  const { encryptedFields, wrappedDek } = await sealFields(
    {
      username: 'Recovery codes',
      password: codes.join(' '),
      notes: codes.join('\n'),
    },
    RECOVERY_FIELDS,
    mekBytes,
    existing?.dek ?? undefined,
  )
  const metadata = {
    ...(existing ? parseMetadata(existing.metadata) : {}),
    itemType: 'note',
    system: 'mfa-recovery',
    tags: [RECOVERY_TAG, 'system:mfa'],
    dek: wrappedDek,
  }
  if (existing) {
    await updateVaultSecret({
      data: {
        id: existing.id,
        title: RECOVERY_TITLE,
        type: 'note',
        metadata,
        fields: encryptedFields,
      },
    })
    return
  }
  await createVaultSecret({
    data: {
      title: RECOVERY_TITLE,
      type: 'note',
      metadata,
      fields: encryptedFields,
    },
  })
}

export async function loadMfaRecoveryCodes(
  mekBytes: Uint8Array<ArrayBuffer>,
): Promise<string[] | null> {
  const rows = await getVaultSecrets()
  const existing = rows.find(isRecoveryRow) ?? null
  if (!existing) return null
  const fields = await unsealFields(existing, RECOVERY_FIELDS, mekBytes)
  const source = fields.notes || fields.password || ''
  const codes = source
    .split(/\s+/)
    .map((value) => value.trim())
    .filter(Boolean)
  return codes.length > 0 ? codes : null
}
