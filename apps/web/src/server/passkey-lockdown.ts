import { and, eq } from 'drizzle-orm'
import type { JsonObject } from '../lib/json-value'
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { parsePasskeyMeta } from '../lib/passkey-webauthn-options'
import { db } from './db/client'
import { keychain, passkey } from './db/schema'
import {
  burnChallenge,
  CHALLENGE_TTL_MS,
  createChallengeToken,
  parseTransportList,
  resolveOrigin,
  updateKeychainPasskeyMetadata,
  verifyChallengeToken,
} from './passkey-core'
import type { BetterAuthPasskeyRow, KeychainRow } from './passkey-core'

export async function getLockedAccountPasskeyOptions(userId: string): Promise<
  | { success: true; options: JsonObject; challengeToken: string }
  | { success: false; error: string }
> {
  try {
    const keychainRows = await db
      .select({
        account: keychain.account,
        metadata: keychain.metadata,
        nonce: keychain.nonce,
      })
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey')))
    const parsedRows = keychainRows.map(parsePasskeyMeta)
    const disabled = new Set(
      parsedRows
        .filter((meta) => !meta.authPasskey && meta.credentialId)
        .map((meta) => meta.credentialId as string),
    )
    const allowed = new Set<string>()
    for (const meta of parsedRows) {
      if (meta.authPasskey && meta.credentialId && !disabled.has(meta.credentialId)) {
        allowed.add(meta.credentialId)
      }
    }
    const baRows = await db
      .select({ credentialID: passkey.credentialID })
      .from(passkey)
      .where(eq(passkey.userId, userId))
    for (const row of baRows) {
      if (row.credentialID && !disabled.has(row.credentialID)) allowed.add(row.credentialID)
    }
    if (allowed.size === 0) {
      return { success: false, error: 'No passkey is available for this account.' }
    }
    const { rpID } = resolveOrigin()
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: Array.from(allowed).map((id) => ({ id, type: 'public-key' as const })),
      userVerification: 'preferred',
    })
    const expiresAt = Date.now() + CHALLENGE_TTL_MS
    return {
      success: true,
      options: JSON.parse(JSON.stringify(options)) as JsonObject,
      challengeToken: createChallengeToken(options.challenge, expiresAt),
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Could not start passkey verification.',
    }
  }
}

export async function verifyLockedAccountPasskey(
  userId: string,
  authResp: Record<string, unknown> | null,
  challengeToken: string,
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    if (!authResp) return { success: false, error: 'Invalid passkey response.' }
    const authRespId = typeof authResp.id === 'string' ? authResp.id.trim() : ''
    if (!authRespId) return { success: false, error: 'Credential not found.' }
    if (!challengeToken) return { success: false, error: 'Invalid challenge token.' }

    const keychainRows = await db
      .select()
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey')))
    let keychainRow: KeychainRow | null = null
    let parsed: ReturnType<typeof parsePasskeyMeta> | null = null
    for (const row of keychainRows) {
      const meta = parsePasskeyMeta(row)
      if (meta.credentialId && meta.credentialId === authRespId) {
        keychainRow = row
        parsed = meta
        break
      }
    }

    let baOnlyRow: BetterAuthPasskeyRow | null = null
    if (!keychainRow) {
      const baMatches = await db
        .select()
        .from(passkey)
        .where(and(eq(passkey.credentialID, authRespId), eq(passkey.userId, userId)))
        .limit(1)
      baOnlyRow = baMatches.at(0) ?? null
      if (!baOnlyRow) return { success: false, error: 'Credential not found.' }
    }

    let credentialId: string
    let publicKeyBase64: string
    let storedCounter: number
    let transports: string[]
    if (keychainRow && parsed) {
      if (!parsed.credentialId) return { success: false, error: 'Credential not found.' }
      if (!parsed.authPasskey) {
        return { success: false, error: 'This passkey is not authorized for login.' }
      }
      if (!parsed.publicKey) return { success: false, error: 'This passkey is missing its public key.' }
      credentialId = parsed.credentialId
      publicKeyBase64 = parsed.publicKey
      storedCounter = parsed.counter
      transports = parsed.transports
    } else if (baOnlyRow) {
      credentialId = baOnlyRow.credentialID
      publicKeyBase64 = baOnlyRow.publicKey
      storedCounter = Number(baOnlyRow.counter) || 0
      transports = parseTransportList(baOnlyRow.transports)
    } else {
      return { success: false, error: 'Credential not found.' }
    }

    const publicKeyBytes = Buffer.from(publicKeyBase64, 'base64')
    if (publicKeyBytes.length === 0) {
      return { success: false, error: 'This passkey is missing its public key.' }
    }
    const challengeCheck = verifyChallengeToken(challengeToken)
    if (!challengeCheck.valid || !challengeCheck.challenge) {
      return {
        success: false,
        error: challengeCheck.expired
          ? 'Passkey verification expired. Please retry.'
          : 'Invalid challenge token.',
      }
    }
    const consumed = await burnChallenge(
      challengeToken,
      challengeCheck.challenge,
      challengeCheck.expiresAt || Date.now() + CHALLENGE_TTL_MS,
    )
    if (!consumed) {
      return { success: false, error: 'This passkey challenge was already used. Please retry.' }
    }

    const { rpID, origin } = resolveOrigin()
    let verificationResult: Awaited<ReturnType<typeof verifyAuthenticationResponse>>
    try {
      verificationResult = await verifyAuthenticationResponse({
        response: authResp as unknown as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
        expectedChallenge: challengeCheck.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: credentialId,
          publicKey: Uint8Array.from(publicKeyBytes),
          counter: storedCounter,
          transports: transports as unknown as Parameters<
            typeof verifyAuthenticationResponse
          >[0]['credential']['transports'],
        },
      })
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Invalid passkey response.' }
    }
    if (!verificationResult.verified) return { success: false, error: 'Invalid passkey response.' }

    const newCounter = verificationResult.authenticationInfo.newCounter
    if (keychainRow) {
      try {
        await db
          .update(keychain)
          .set(updateKeychainPasskeyMetadata(keychainRow, { counter: newCounter }))
          .where(eq(keychain.id, keychainRow.id))
      } catch {
        /* counter sync is best effort */
      }
    } else if (baOnlyRow) {
      try {
        await db.update(passkey).set({ counter: newCounter }).where(eq(passkey.id, baOnlyRow.id))
      } catch {
        /* counter sync is best effort */
      }
    }
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Passkey verification failed.',
    }
  }
}
