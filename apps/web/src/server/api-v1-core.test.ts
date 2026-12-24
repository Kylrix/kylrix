import fs from 'node:fs'
import path from 'node:path'
import { createClient  } from '@libsql/client'
import type {Client} from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-core-${process.pid}-${Date.now()}.sqlite`
process.env.TURSO_DATABASE_URL = `file:${dbFile}`
process.env.TURSO_AUTH_TOKEN = ''
process.env.KYLRIX_MEK = Buffer.alloc(32, 1).toString('base64')
process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-32'
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
process.env.PUBLIC_ORIGIN = 'http://localhost:3000'

let client: Client
let api: typeof import('./api-v1')
let testDb: typeof import('./db/client').db

const now = '2026-01-01T00:00:00.000Z'

async function seedUser(id: string, overrides: Partial<typeof schema.user.$inferInsert> = {}) {
  await testDb.insert(schema.user).values({
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    emailVerified: false,
    createdAt: new Date(now),
    updatedAt: new Date(now),
    ...overrides,
  })
}

beforeAll(async () => {
  client = createClient({ url: `file:${dbFile}` })
  await client.executeMultiple(
    fs.readFileSync(path.resolve(__dirname, '../../../../turso-schema.sql'), 'utf8'),
  )
  const clientModule = await import('./db/client')
  testDb = clientModule.db
  const { ensureAtRestKeyReady } = await import('./at-rest-init')
  await ensureAtRestKeyReady()
  api = await import('./api-v1')
}, 60000)

afterAll(async () => {
  client.close()
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true })
  }
})

async function seedWorkspace(
  id: string,
  ownerId: string,
  overrides: Partial<typeof schema.workspaces.$inferInsert> = {},
) {
  await testDb.insert(schema.workspaces).values({
    id,
    creatorId: ownerId,
    ownerId,
    name: `Workspace ${id}`,
    keyScheme: 'wdek_v1',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  })
}

async function seedIdea(
  id: string,
  userId: string,
  overrides: Partial<typeof schema.ideas.$inferInsert> = {},
) {
  await testDb.insert(schema.ideas).values({
    id,
    userId,
    title: `Idea ${id}`,
    content: `Content ${id}`,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  })
}

async function seedGoal(
  id: string,
  userId: string,
  overrides: Partial<typeof schema.goals.$inferInsert> = {},
) {
  await testDb.insert(schema.goals).values({
    id,
    userId,
    title: `Goal ${id}`,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  })
}

async function seedEvent(
  id: string,
  creatorId: string,
  overrides: Partial<typeof schema.events.$inferInsert> = {},
) {
  await testDb.insert(schema.events).values({
    id,
    creatorId,
    title: `Event ${id}`,
    startTime: now,
    endTime: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  })
}

describe('api-v1 core queries', () => {
  it('profiles accounts and lists workspace objects', async () => {
    await seedUser('u1', {
      emailVerified: true,
      username: 'userone',
      displayUsername: 'User One',
    })
    const profile = await api.apiProfile('u1', { scopes: ['notes:read'], tokenId: 'tok-1' })
    expect(profile).toMatchObject({
      id: 'u1',
      accountId: 'u1',
      username: 'userone',
      displayUsername: 'User One',
      email: 'u1@example.com',
      emailVerified: true,
      scopes: ['notes:read'],
      patId: 'tok-1',
    })
    await expect(api.apiProfile('missing')).rejects.toMatchObject({
      status: 404,
      message: 'Account not found',
    })

    await testDb.insert(schema.workspaces).values({
      id: 'ws1',
      creatorId: 'u1',
      ownerId: 'u1',
      name: 'Workspace 1',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.workspaceObjects).values({
      id: 'wo1',
      workspaceId: 'ws1',
      entityKind: 'idea',
      entityId: 'i1',
      userId: 'u1',
      createdAt: now,
    })
    const objects = await api.apiListObjects('u1', { workspaceId: 'ws1', limit: 5 })
    expect(objects).toHaveLength(1)
    expect(objects[0]).toMatchObject({ id: 'wo1', entityId: 'i1' })
    expect(await api.apiListObjects('u1')).toHaveLength(1)
  })
})

describe('api-v1 metadata, auth, feedback, sync, billing', () => {
  it('builds agent guide, error shape, scope helpers', async () => {
    const guide = api.apiGetAgentGuide({ workspaceId: 'w', repo: 'r', existingVersion: 'v' })
    expect(guide).toBeTruthy()
    expect(api.scopeOk(['notes:read'], 'notes', 'read')).toBe(true)
    expect(api.scopeOk(['notes:write'], 'notes', 'read')).toBe(true)
    expect(api.scopeOk(['notes:read'], 'notes', 'write')).toBe(false)
    const err = new api.ApiError(418, 'teapot', 'code', 5)
    expect(err).toMatchObject({ status: 418, message: 'teapot', code: 'code', retryAfter: 5 })
  })

  it('reports auth status with throttles', async () => {
    expect(await api.apiAuthStatus()).toEqual({
      signupEnabled: true,
      authMethods: ['pat', 'oauth2', 'email_password'],
    })
    expect(await api.apiAuthStatus('u1@example.com', 'ck-auth-1')).toMatchObject({ exists: true })
    expect(await api.apiAuthStatus('nobody@example.com', 'ck-auth-2')).toMatchObject({ exists: false })

    for (let i = 0; i < 10; i++) {
      await api.apiAuthStatus('throttle-email@example.com', `ck-email-${i}`)
    }
    await expect(
      api.apiAuthStatus('throttle-email@example.com', 'ck-email-final'),
    ).rejects.toMatchObject({ status: 429 })

    for (let i = 0; i < 30; i++) {
      await api.apiAuthStatus(`throttle-ip-${i}@example.com`, 'ck-same-ip')
    }
    await expect(
      api.apiAuthStatus('throttle-ip-final@example.com', 'ck-same-ip'),
    ).rejects.toMatchObject({ status: 429 })
  })

  it('submits feedback with normalization and throttling', async () => {
    await seedUser('fb-owner')
    await testDb.insert(schema.forms).values({
      id: 'fb-form',
      userId: 'fb-owner',
      title: 'Feedback',
      schemaJson: '[]',
      createdAt: now,
      updatedAt: now,
    })
    const prev = process.env.FEEDBACK_FORM_ID
    process.env.FEEDBACK_FORM_ID = 'fb-form'
    try {
      const first = await api.apiSubmitFeedback(
        {
          details: 'A bug happened',
          category: 'bug report',
          modules: ['billing', '', 'api'],
          source: 'cli',
          metadata: { extra: true },
        },
        'u1',
        'fb-key-1',
      )
      expect(first.formId).toBe('fb-form')
      const stored = await testDb.query.formResponses.findFirst({
        where: (t, { eq }) => eq(t.id, first.id),
      })
      expect(stored).toBeTruthy()

      const second = await api.apiSubmitFeedback(
        { message: 'Feature please', title: 'Custom', category: 'feature request', module: 'a,b, ' },
        null,
        'fb-key-2',
      )
      expect(second.formId).toBe('fb-form')
      await api.apiSubmitFeedback({ details: 'Perf', category: 'performance issue' }, null, 'fb-key-3')
      await api.apiSubmitFeedback({ details: 'Other', category: 'unknown' }, null, 'fb-key-4')
      await api.apiSubmitFeedback(
        { details: 'Array modules', modules: Array.from({ length: 12 }, (_, i) => `m${i}`) },
        null,
        'fb-key-5',
      )
      await api.apiSubmitFeedback({ details: 'Null metadata', metadata: 'bad' }, null, 'fb-key-6')
      await expect(api.apiSubmitFeedback({}, null, 'fb-key-7')).rejects.toMatchObject({ status: 400 })

      for (let i = 0; i < 12; i++) {
        await api.apiSubmitFeedback({ details: `report ${i}` }, null, 'fb-throttle')
      }
      await expect(
        api.apiSubmitFeedback({ details: 'one too many' }, null, 'fb-throttle'),
      ).rejects.toMatchObject({ status: 429 })

      delete process.env.FEEDBACK_FORM_ID
      await testDb.insert(schema.forms).values({
        id: '6aae3dab003a7247b90a',
        userId: 'fb-owner',
        title: 'Default Feedback',
        schemaJson: '[]',
        createdAt: now,
        updatedAt: now,
      })
      const defaultForm = await api.apiSubmitFeedback({ details: 'Default form' }, null, 'fb-key-8')
      expect(defaultForm.formId).toBe('6aae3dab003a7247b90a')
    } finally {
      if (prev === undefined) delete process.env.FEEDBACK_FORM_ID
      else process.env.FEEDBACK_FORM_ID = prev
    }
  })

  it('lists identities, sync handshake/account, billing coins/status', async () => {
    await seedUser('sync-user', { emailVerified: true })
    await testDb.insert(schema.account).values([
      {
        id: 'acc-1',
        accountId: 'google-acc',
        providerId: 'Google',
        userId: 'sync-user',
        createdAt: new Date(now),
        updatedAt: new Date(now),
      },
      {
        id: 'acc-2',
        accountId: 'appwrite-acc',
        providerId: 'appwrite',
        userId: 'sync-user',
        createdAt: new Date(now),
        updatedAt: new Date(now),
      },
    ])
    const identities = await api.apiListIdentities('sync-user')
    expect(identities).toHaveLength(1)
    expect(identities[0]).toMatchObject({ provider: 'google', accountId: 'google-acc' })

    const emptyHandshake = await api.apiSyncHandshake('sync-user', 'tok')
    expect(emptyHandshake.account).toMatchObject({ hasKeychain: false, keychainCount: 0 })

    const sync1 = await api.apiSyncAccount('sync-user', {
      account: { email: 'Sync@Example.com' },
      keychain: [
        null,
        'bad',
        { type: 'password', encryptedPayload: 'x', nonce: 'y' },
      ],
    }).catch((err) => err)
    expect(sync1).toBeInstanceOf(Error)

    const sync2 = await api.apiSyncAccount('sync-user', {
      account: {
        email: 'Sync@Example.com',
        keychain: [
          { type: 'vault', encryptedPayload: 'wrap1', nonce: 'salt1', account: 'acct', params: '{"a":1}' },
          { type: 'invalid type!', encryptedPayload: 'x', nonce: 'y' },
          { type: 'notes', wrappedKey: 'wrap2', salt: 'salt2', params: { algo: 'x' } },
        ],
      },
    })
    expect(sync2).toMatchObject({
      success: true,
      email: 'sync@example.com',
      replicatedKeychain: true,
      syncedKeychainCount: 2,
    })
    const client2 = await api.apiSyncHandshake('sync-user', 'tok')
    expect(client2.account).toMatchObject({ hasKeychain: true, keychainCount: 2 })

    const sync3 = await api.apiSyncAccount('sync-user', {
      keychain: [{ type: 'vault', encryptedPayload: 'wrap3', nonce: 'salt3', params: { x: 1 } }],
      email: 'fallback@example.com',
    })
    expect(sync3).toMatchObject({
      replicatedKeychain: true,
      syncedKeychainCount: 1,
      email: 'fallback@example.com',
    })
    const sync3b = await api.apiSyncAccount('sync-user', {
      keychain: [{ type: 'vault', encryptedPayload: 'wrap3', nonce: 'salt3' }],
    })
    expect(sync3b).toMatchObject({
      replicatedKeychain: false,
      syncedKeychainCount: 1,
    })
    const sync4 = await api.apiSyncAccount('sync-user', {})
    expect(sync4).toMatchObject({ replicatedKeychain: false, syncedKeychainCount: 0 })
    expect(sync4.email).toBeUndefined()

    const coins = await api.apiListBillingCoins()
    expect(Array.isArray(coins.coins)).toBe(true)

    await testDb.insert(schema.billingTransactions).values([
      {
        id: 'tx1',
        paymentId: 'p1',
        userId: 'sync-user',
        plan: 'pro',
        amountUsd: '$12.00',
        status: 'completed',
        provider: 'crypto',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'tx2',
        paymentId: 'p2',
        userId: 'sync-user',
        plan: 'manual',
        amountUsd: '$0',
        provider: 'manual',
        createdAt: now,
        updatedAt: now,
      },
    ])
    const status = await api.apiBillingStatus('sync-user')
    expect(status.tier).toBe('FREE')
    expect(status.transactions).toHaveLength(1)
    expect(status.transactions[0]).toMatchObject({ id: 'tx1', plan: 'pro' })

    await testDb.insert(schema.subscriptions).values({
      id: 'sub-pro',
      userId: 'sync-user',
      tier: 'pro',
      status: 'active',
      createdAt: now,
      updatedAt: now,
      currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    })
    const { invalidateUserPlanContext } = await import('./billing/entitlements')
    invalidateUserPlanContext('sync-user')
    const proStatus = await api.apiBillingStatus('sync-user')
    expect(proStatus.tier).toBe('PRO')
    expect(proStatus.features.scopedKeys).toBe(true)
  })
})

describe('api-v1 collaborators, auth lifecycle, workspaces', () => {
  it('lists shared items and resource collaborators across types', async () => {
    await seedUser('collab-owner')
    await seedUser('collab-viewer', { username: 'viewer_name' })
    await seedIdea('c-idea', 'collab-owner')
    await seedGoal('c-goal', 'collab-owner')
    await seedEvent('c-event', 'collab-owner')
    await testDb.insert(schema.forms).values({
      id: 'c-form',
      userId: 'collab-owner',
      title: 'Form c',
      schemaJson: '[]',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.vaultItems).values({
      id: 'c-vault',
      userId: 'collab-owner',
      title: 'Vault c',
      type: 'login',
      encryptedData: 'x',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.totpSecrets).values({
      id: 'c-totp',
      userId: 'collab-owner',
      account: 'totp-acct',
      encryptedSecret: 'x',
      createdAt: now,
    })
    await seedWorkspace('c-ws', 'collab-owner')
    await testDb.insert(schema.workflows).values({
      id: 'c-flow-row',
      workflowId: 'c-flow',
      name: 'Flow c',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.agenticSessions).values({
      id: 'c-session',
      userId: 'collab-owner',
      createdAt: now,
      updatedAt: now,
    })
    const types: Array<[string, string, Partial<typeof schema.collaborators.$inferInsert>]> = [
      ['note', 'c-idea', { status: null, accepted: true }],
      ['goal', 'c-goal', { status: 'accepted', accepted: true }],
      ['event', 'c-event', { status: null, accepted: false }],
      ['form', 'c-form', {}],
      ['vault', 'c-vault', {}],
      ['totp', 'c-totp', {}],
      ['workspace', 'c-ws', {}],
      ['flow', 'c-flow', {}],
      ['agent_session', 'c-session', {}],
      ['custom', 'missing', {}],
    ]
    for (const [i, [resourceType, resourceId, extra]] of types.entries()) {
      await testDb.insert(schema.collaborators).values({
        id: `collab-row-${i}`,
        resourceType,
        resourceId,
        userId: 'collab-viewer',
        permission: i % 2 ? 'write' : 'read',
        inviterId: 'collab-owner',
        invitedAt: now,
        ...extra,
      })
    }
    const shared = await api.apiListSharedWithMe('collab-viewer')
    expect(shared.count).toBe(types.length)
    expect(shared.shared.find((x) => x.id === 'collab-row-0')?.title).toBe('Idea c-idea')
    expect(shared.shared.find((x) => x.id === 'collab-row-8')?.title).toBe('')
    expect(shared.shared.find((x) => x.id === 'collab-row-9')?.title).toBe('')

    await expect(
      api.apiListResourceCollaborators('collab-owner', 'idea', 'missing'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiListResourceCollaborators('u1', 'idea', 'c-idea'),
    ).rejects.toMatchObject({ status: 403 })
    const list = await api.apiListResourceCollaborators('collab-owner', 'idea', 'c-idea')
    expect(list.canManage).toBe(true)
    expect(list.collaborators).toHaveLength(1)
    expect(list.collaborators[0]).toMatchObject({
      displayName: 'User collab-viewer',
      username: 'viewer_name',
      permission: 'viewer',
    })
  })

  it('invites, responds to, and removes collaborators', async () => {
    await seedUser('inv-owner')
    await seedUser('inv-target')
    await testDb.insert(schema.subscriptions).values({
      id: 'inv-sub',
      userId: 'inv-owner',
      tier: 'pro',
      status: 'active',
      createdAt: now,
      updatedAt: now,
      currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    })
    const { invalidateUserPlanContext } = await import('./billing/entitlements')
    invalidateUserPlanContext('inv-owner')
    await testDb.insert(schema.subscriptions).values({
      id: 'inv-target-sub',
      userId: 'inv-target',
      tier: 'pro',
      status: 'active',
      createdAt: now,
      updatedAt: now,
      currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    })
    invalidateUserPlanContext('inv-target')
    await seedIdea('inv-idea', 'inv-owner')

    await expect(
      api.apiInviteCollaborator('inv-owner', { resourceType: 'idea', resourceId: '' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiInviteCollaborator('inv-owner', { resourceType: 'idea', resourceId: 'inv-idea' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiInviteCollaborator('inv-owner', {
        resourceType: 'idea',
        resourceId: 'inv-idea',
        targetUserId: 'inv-owner',
      }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiInviteCollaborator('inv-owner', {
        resourceType: 'idea',
        resourceId: 'missing',
        targetUserId: 'inv-target',
      }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiInviteCollaborator('inv-owner', {
        resourceType: 'idea',
        resourceId: 'inv-idea',
        targetUserId: 'no-such-user',
      }),
    ).rejects.toMatchObject({ status: 400 })

    const invited = await api.apiInviteCollaborator('inv-owner', {
      resourceType: 'idea',
      resourceId: 'inv-idea',
      targetUserId: 'inv-target',
      permission: 'read',
    })
    expect(invited).toMatchObject({ status: 'pending', permission: 'viewer' })

    await expect(
      api.apiListResourceCollaborators('inv-owner', 'idea', 'c-idea'),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiInviteCollaborator('inv-target', {
        resourceType: 'idea',
        resourceId: 'inv-idea',
        targetUserId: 'inv-owner',
      }),
    ).rejects.toMatchObject({ status: 403 })

    const reinvited = await api.apiInviteCollaborator('inv-owner', {
      resourceType: 'idea',
      resourceId: 'inv-idea',
      targetUserId: 'inv-target',
      permission: 'admin',
    })
    expect(reinvited).toMatchObject({ permission: 'admin', alreadyCollaborator: false })
    await testDb
      .update(schema.collaborators)
      .set({ accepted: true, status: 'accepted', permission: 'admin' })
      .where((await import('drizzle-orm')).eq(schema.collaborators.id, reinvited.id))
    const reinvitedAccepted = await api.apiInviteCollaborator('inv-owner', {
      resourceType: 'idea',
      resourceId: 'inv-idea',
      targetUserId: 'inv-target',
      permission: 'write',
    })
    expect(reinvitedAccepted).toMatchObject({ alreadyCollaborator: true, permission: 'editor' })

    await expect(
      api.apiRespondCollaborator('inv-target', { resourceType: 'idea', resourceId: '' }),
    ).rejects.toMatchObject({ status: 400 })
    const declined = await api.apiRespondCollaborator('inv-target', {
      resourceType: 'idea',
      resourceId: 'inv-idea',
      accept: false,
    })
    expect(declined).toMatchObject({ status: 'declined', count: 1 })
    const accepted = await api.apiRespondCollaborator('inv-target', {
      resourceType: 'idea',
      resourceId: 'inv-idea',
    })
    expect(accepted).toMatchObject({ status: 'accepted', count: 1 })
    await expect(
      api.apiRespondCollaborator('uh-oh', { resourceType: 'idea', resourceId: 'inv-idea' }),
    ).rejects.toMatchObject({ status: 404 })

    await expect(
      api.apiRemoveCollaborator('inv-owner', {
        resourceType: 'idea',
        resourceId: 'inv-idea',
      }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiRemoveCollaborator('inv-owner', {
        resourceType: 'idea',
        resourceId: 'missing',
        targetUserId: 'inv-target',
      }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiRemoveCollaborator('inv-target', {
        resourceType: 'idea',
        resourceId: 'inv-idea',
        targetUserId: 'inv-owner',
      }),
    ).rejects.toMatchObject({ status: 403 })
    const removed = await api.apiRemoveCollaborator('inv-owner', {
      resourceType: 'idea',
      resourceId: 'inv-idea',
      targetUserId: 'inv-target',
    })
    expect(removed).toMatchObject({ success: true, removed: 1 })
    await expect(
      api.apiRemoveCollaborator('inv-owner', {
        resourceType: 'idea',
        resourceId: 'inv-idea',
        targetUserId: 'inv-target',
      }),
    ).rejects.toMatchObject({ status: 404 })
  })

  it('signs up and signs in through auth boundaries', async () => {
    const { auth } = await import('./auth')
    const signUpMock = vi.fn()
    const signInMock = vi.fn()
    const originalSignUp = auth.api.signUpEmail
    const originalSignIn = auth.api.signInEmail
    ;(auth.api as any).signUpEmail = signUpMock as never
    ;(auth.api as any).signInEmail = signInMock as never
    try {
      await expect(api.apiSignUp({ email: 'bad', password: 'password1' })).rejects.toMatchObject({
        status: 400,
      })
      await expect(
        api.apiSignUp({ email: 'short@example.com', password: 'short' }),
      ).rejects.toMatchObject({ status: 400 })
      await expect(
        api.apiSignUp({ email: 'u1@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 409 })

      for (let i = 0; i < 4; i++) {
        await expect(
          api.apiSignUp({ email: 'u1@example.com', password: 'password1' }),
        ).rejects.toMatchObject({ status: 409 })
      }
      await expect(
        api.apiSignUp({ email: 'u1@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 429 })

      signUpMock.mockImplementationOnce(async () => ({ user: { id: '' } }))
      await expect(
        api.apiSignUp({ email: 'new-bad@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 500 })

      signUpMock.mockImplementationOnce(async ({ body }: { body: { email: string; name: string } }) => {
        await seedUser('signup-u', { email: body.email, name: body.name })
        return { user: { id: 'signup-u', email: body.email, name: body.name } }
      })
      const unverified = await api.apiSignUp({
        email: 'signup-u@example.com',
        password: 'password1',
      })
      expect(unverified).toMatchObject({
        accountId: 'signup-u',
        emailVerified: false,
        user: { emailVerified: false, username: null },
      })

      signUpMock.mockImplementationOnce(async ({ body }: { body: { email: string; name: string } }) => {
        await seedUser('signup-v', {
          email: body.email,
          name: body.name,
          emailVerified: true,
        })
        return { user: { id: 'signup-v', email: body.email, name: body.name, username: 'fallbacku' } }
      })
      const verified = await api.apiSignUp({
        email: 'signup-v@example.com',
        password: 'password1',
        name: 'Verified User',
      })
      expect(verified).toMatchObject({
        accountId: 'signup-v',
        emailVerified: true,
        user: { emailVerified: true },
      })
      expect(verified.user.username).toBeTruthy()

      await expect(api.apiSignIn({ email: 'x@example.com' })).rejects.toMatchObject({ status: 400 })
      signInMock.mockRejectedValueOnce(new Error('nope'))
      await expect(
        api.apiSignIn({ email: 'signin-fail@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 401 })

      signInMock.mockResolvedValueOnce({ user: { id: '' } })
      await expect(
        api.apiSignIn({ email: 'signin-empty@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 401 })

      await seedUser('locked-u', { email: 'locked@example.com' })
      await testDb.insert(schema.accountLockdowns).values({
        userId: 'locked-u',
        lockedAt: now,
        updatedAt: now,
      })
      signInMock.mockResolvedValueOnce({ user: { id: 'locked-u', email: 'locked@example.com', name: 'Locked' } })
      await expect(
        api.apiSignIn({ email: 'locked@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 423 })

      await seedUser('signin-u', { email: 'signin-u@example.com', name: '' })
      signInMock.mockResolvedValueOnce({
        user: { id: 'signin-u', email: '', name: '' },
      })
      const signedIn = await api.apiSignIn({
        email: 'signin-u@example.com',
        password: 'password1',
      })
      expect(signedIn).toMatchObject({
        accountId: 'signin-u',
        user: { email: 'signin-u@example.com', name: 'signin-u@example.com', username: null },
      })

      await seedUser('signin-v', {
        email: 'signin-v@example.com',
        emailVerified: true,
        username: 'existingname',
      })
      signInMock.mockResolvedValueOnce({
        user: { id: 'signin-v', email: 'signin-v@example.com', name: 'Signin V', username: 'existingname' },
      })
      const signedInVerified = await api.apiSignIn({
        email: 'signin-v@example.com',
        password: 'password1',
      })
      expect(signedInVerified.user).toMatchObject({
        emailVerified: true,
        username: 'existingname',
      })

      for (let i = 0; i < 10; i++) {
        signInMock.mockRejectedValueOnce(new Error('bad'))
        await expect(
          api.apiSignIn({ email: 'signin-throttle@example.com', password: 'password1' }),
        ).rejects.toMatchObject({ status: 401 })
      }
      await expect(
        api.apiSignIn({ email: 'signin-throttle@example.com', password: 'password1' }),
      ).rejects.toMatchObject({ status: 429 })
    } finally {
      (auth.api as any).signUpEmail = originalSignUp
      ;(auth.api as any).signInEmail = originalSignIn
    }
  })

  it('lists workspaces and handles ideas lifecycle', async () => {
    await seedUser('no-workspace-user')
    const personalOnly = await api.apiListWorkspaces('no-workspace-user')
    expect(personalOnly).toEqual([
      {
        id: 'no-workspace-user',
        name: "User no-workspace-user's workspace",
        description: '',
        isAgentic: false,
      },
    ])
    await seedUser('idea-user')
    await seedWorkspace('idea-ws', 'idea-user', { description: 'desc', isAgentic: true })
    const workspaces = await api.apiListWorkspaces('idea-user')
    expect(workspaces.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: 'idea-user', name: "User idea-user's workspace", description: '', isAgentic: false },
      { id: 'idea-ws', name: 'Workspace idea-ws', description: 'desc', isAgentic: true },
    ])

    await expect(api.apiCreateIdea('idea-user', {})).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateIdea('idea-user', { title: 'No access', workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })

    const personal = await api.apiCreateIdea('idea-user', {
      content: 'First line\nBody',
      tags: ['a', 2, 'b'],
    })
    expect(personal).toMatchObject({ title: 'First line', content: 'First line\nBody', tags: ['a', 'b'] })

    const inWorkspace = await api.apiCreateIdea(
      'idea-user',
      { title: 'Workspace idea', workspaceId: 'idea-ws', id: 'idea-custom-id', tags: ['x'] },
      'mcp',
    )
    expect(inWorkspace).toMatchObject({ id: 'idea-custom-id', workspaceId: 'idea-ws' })

    const listPersonal = await api.apiListIdeas('idea-user')
    expect(listPersonal.map((x) => x.id)).toContain(personal.id)
    expect(listPersonal.map((x) => x.id)).not.toContain('idea-custom-id')
    const listWs = await api.apiListIdeas('idea-user', { workspaceId: 'idea-ws', limit: -1 })
    expect(listWs.map((x) => x.id)).toEqual(['idea-custom-id'])
    await expect(
      api.apiListIdeas('idea-user', { workspaceId: 'not-readable' }),
    ).rejects.toMatchObject({ status: 403 })

    const fetched = await api.apiGetIdea('idea-user', personal.id)
    expect(fetched).toMatchObject({ id: personal.id, tags: ['a', 'b'] })
    await expect(api.apiGetIdea('idea-user', 'missing-idea')).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetIdea('idea-user', 'idea-custom-id', { userId: 'idea-user', scopes: [], tokenId: 't' }),
    ).resolves.toMatchObject({ id: 'idea-custom-id' })

    const updated = await api.apiUpdateIdea('idea-user', personal.id, {
      title: '   ',
      content: 'Updated',
      isPinned: true,
      tags: 'not-array',
    })
    expect(updated.id).toBe(personal.id)
    const afterUpdate = await api.apiGetIdea('idea-user', personal.id)
    expect(afterUpdate).toMatchObject({
      title: 'First line',
      content: 'Updated',
      isPinned: true,
      tags: [],
    })
    await api.apiUpdateIdea('idea-user', personal.id, {
      title: 'New title',
      tags: ['z', 1],
    })
    expect((await api.apiGetIdea('idea-user', personal.id)).tags).toEqual(['z'])
    await expect(
      api.apiUpdateIdea('idea-user', 'missing-idea', {}),
    ).rejects.toMatchObject({ status: 404 })

    const deleted = await api.apiDeleteIdea('idea-user', personal.id)
    expect(deleted).toMatchObject({ trashed: true, success: true })
    await expect(api.apiGetIdea('idea-user', personal.id)).rejects.toMatchObject({ status: 404 })
    await expect(api.apiUpdateIdea('idea-user', personal.id, {})).resolves.toBeTruthy()
  })
})

describe('api-v1 goals, events, tags', () => {
  it('manages goals lifecycle and listing', async () => {
    await seedUser('goal-user')
    await seedWorkspace('goal-ws', 'goal-user')
    await seedGoal('seed-goal-1', 'goal-user', { description: null, priority: null, status: 'done' })
    await seedGoal('seed-goal-2', 'goal-user', { workspaceId: 'goal-ws', status: 'todo' })

    const list = await api.apiListGoals('goal-user')
    expect(list.map((x) => x.id)).toContain('seed-goal-1')
    expect(list.map((x) => x.id)).not.toContain('seed-goal-2')
    const filtered = await api.apiListGoals('goal-user', { status: 'done' })
    expect(filtered.map((x) => x.id)).toEqual(['seed-goal-1'])
    expect(filtered[0]).toMatchObject({ description: '', priority: 'medium' })
    const invalidStatus = await api.apiListGoals('goal-user', { status: 'nonsense' })
    expect(invalidStatus).toHaveLength(1)
    const wsGoals = await api.apiListGoals('goal-user', { workspaceId: 'goal-ws' })
    expect(wsGoals.map((x) => x.id)).toEqual(['seed-goal-2'])
    await expect(
      api.apiListGoals('goal-user', { workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(api.apiCreateGoal('goal-user', {})).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateGoal('goal-user', { title: 'x', workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })
    const created = await api.apiCreateGoal('goal-user', {
      title: 'Goal One',
      description: 'desc',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-12-31',
      tags: ['work', 5],
      workspaceId: 'goal-ws',
    })
    expect(created).toMatchObject({ title: 'Goal One', status: 'in_progress', priority: 'high' })
    const defaults = await api.apiCreateGoal('goal-user', {
      title: 'Goal Defaults',
      status: 'bogus',
      priority: 'bogus',
    })
    expect(defaults).toMatchObject({ status: 'todo', priority: 'medium' })

    const fetched = await api.apiGetGoal('goal-user', created.id)
    expect(fetched).toMatchObject({ description: 'desc', tags: ['work'], dueDate: '2026-12-31' })
    await expect(api.apiGetGoal('goal-user', 'missing-goal')).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetGoal('goal-user', created.id, { userId: 'goal-user', scopes: [], tokenId: 't' }),
    ).resolves.toMatchObject({ id: created.id })

    const updated = await api.apiUpdateGoal('goal-user', created.id, {
      title: '',
      description: 'new desc',
      status: 'done',
      priority: 'low',
      dueDate: '',
      tags: ['x'],
    })
    expect(updated.id).toBe(created.id)
    const after = await api.apiGetGoal('goal-user', created.id)
    expect(after).toMatchObject({
      title: 'Goal One',
      description: 'new desc',
      status: 'done',
      priority: 'low',
      dueDate: null,
      tags: ['x'],
    })
    expect(after.completedAt).toBeTruthy()
    await api.apiUpdateGoal('goal-user', created.id, {
      status: 'invalid',
      priority: 'invalid',
      tags: 'nope',
      title: 'Renamed',
    })
    const after2 = await api.apiGetGoal('goal-user', created.id)
    expect(after2).toMatchObject({ status: 'done', priority: 'low', tags: [], title: 'Renamed' })
    await api.apiUpdateGoal('goal-user', created.id, { status: 'todo' })
    expect((await api.apiGetGoal('goal-user', created.id)).completedAt).toBeNull()
    await expect(
      api.apiUpdateGoal('goal-user', 'missing-goal', {}),
    ).rejects.toMatchObject({ status: 404 })

    const deleted = await api.apiDeleteGoal('goal-user', created.id)
    expect(deleted).toMatchObject({ trashed: true, success: true })
    await expect(
      api.apiUpdateGoal('goal-user', created.id, { title: 'Trashed update' }),
    ).resolves.toBeTruthy()
  })

  it('manages events lifecycle and URL validation', async () => {
    await seedUser('event-user')
    await seedWorkspace('event-ws', 'event-user')
    await seedEvent('seed-event', 'event-user', { description: null })

    const events = await api.apiListEvents('event-user')
    expect(events.map((x) => x.id)).toContain('seed-event')
    expect(events[0]).toMatchObject({ description: '' })
    const wsEvents = await api.apiListEvents('event-user', { workspaceId: 'event-ws' })
    expect(wsEvents).toEqual([])
    await expect(
      api.apiListEvents('event-user', { workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(api.apiCreateEvent('event-user', {})).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateEvent('event-user', { title: 'No start' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateEvent('event-user', {
        title: 'Bad ws',
        startTime: now,
        workspaceId: 'missing-ws',
      }),
    ).rejects.toMatchObject({ status: 403 })

    const full = await api.apiCreateEvent('event-user', {
      title: 'Event One',
      startTime: '2026-02-01T10:00:00.000Z',
      endTime: '2026-02-01T11:00:00.000Z',
      location: 'Room',
      meetingUrl: 'https://example.com/meet',
      isAllDay: true,
      workspaceId: 'event-ws',
    })
    expect(full).toMatchObject({ title: 'Event One', workspaceId: 'event-ws' })
    const simple = await api.apiCreateEvent('event-user', {
      title: 'Simple',
      startTime: '2026-02-01T10:00:00.000Z',
      meetingUrl: 'ftp://bad.example.com',
    })
    expect(simple.id).toBeTruthy()
    await api.apiCreateEvent('event-user', {
      title: 'Scheme-less',
      startTime: '2026-02-01T10:00:00.000Z',
      meetingUrl: 'example.com/meet',
    })
    await api.apiCreateEvent('event-user', {
      title: 'Protocol-relative',
      startTime: '2026-02-01T10:00:00.000Z',
      meetingUrl: '//example.com',
    })
    await api.apiCreateEvent('event-user', {
      title: 'Malformed',
      startTime: '2026-02-01T10:00:00.000Z',
      meetingUrl: 'http://[bad',
    })

    const fetched = await api.apiGetEvent('event-user', full.id)
    expect(fetched).toMatchObject({ location: 'Room', meetingUrl: 'https://example.com/meet' })
    await expect(api.apiGetEvent('event-user', 'missing-event')).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      api.apiGetEvent('event-user', full.id, { userId: 'event-user', scopes: [], tokenId: 't' }),
    ).resolves.toMatchObject({ id: full.id })

    await expect(
      api.apiUpdateEvent('event-user', full.id, { title: '   ' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiUpdateEvent('event-user', full.id, { startTime: '' }),
    ).rejects.toMatchObject({ status: 400 })
    const updated = await api.apiUpdateEvent('event-user', full.id, {
      title: 'Updated event',
      description: 'new',
      startTime: '2026-03-01T10:00:00.000Z',
      endTime: '2026-03-01T11:00:00.000Z',
      location: 'New room',
      meetingUrl: 'https://example.org/x',
      isAllDay: false,
    })
    expect(updated).toMatchObject({
      title: 'Updated event',
      location: 'New room',
      isAllDay: false,
    })
    const unchanged = await api.apiUpdateEvent('event-user', full.id, {
      endTime: '',
      location: '',
      meetingUrl: '',
    })
    expect(unchanged).toMatchObject({ location: 'New room', meetingUrl: 'https://example.org/x' })
    await expect(
      api.apiUpdateEvent('event-user', 'missing-event', {}),
    ).rejects.toMatchObject({ status: 404 })
    const deleted = await api.apiDeleteEvent('event-user', full.id)
    expect(deleted).toMatchObject({ trashed: true, success: true })
  })

  it('lists, creates, and deletes tags with fallbacks', async () => {
    await seedUser('tag-user')
    await seedIdea('tag-idea', 'tag-user', { tags: JSON.stringify(['Alpha', 'beta']) })
    await seedGoal('tag-goal', 'tag-user', { tags: 'beta, gamma' })
    const derived = await api.apiListTags('tag-user')
    expect(derived.find((t) => t.name === 'beta')?.usageCount).toBe(2)
    expect(derived.find((t) => t.name === 'Alpha')?.usageCount).toBe(1)

    await expect(api.apiCreateTag('tag-user', {})).rejects.toMatchObject({ status: 400 })
    const created = await api.apiCreateTag('tag-user', {
      name: ' Alpha ',
      color: '#fff',
      description: 'first',
      isPublic: true,
      isGuest: true,
    })
    expect(created).toMatchObject({
      name: 'Alpha',
      color: '#fff',
      description: 'first',
      isPublic: true,
      isGuest: true,
    })
    const existing = await api.apiCreateTag('tag-user', { name: 'alpha' })
    expect(existing.id).toBe(created.id)
    const minimal = await api.apiCreateTag('tag-user', { name: 'Minimal' })
    expect(minimal).toMatchObject({ color: '#A855F7', description: '' })

    await testDb.insert(schema.tags).values([
      {
        id: 'tag-empty-name',
        name: '',
        nameLower: '',
        userId: 'tag-user',
        metadata: '{"color":"#123456","description":"meta"}',
        usageCount: null,
        createdAt: now,
        tag: 'fallback-tag',
        color: '',
      },
      {
        id: 'tag-id-fallback',
        name: '',
        nameLower: '',
        userId: 'tag-user',
        metadata: 'not-json',
        usageCount: 0,
        createdAt: now,
      },
    ])
    const listed = await api.apiListTags('tag-user')
    expect(listed.find((t) => t.id === 'tag-empty-name')).toMatchObject({
      name: 'fallback-tag',
      color: '#123456',
      description: 'meta',
      usageCount: 0,
    })
    expect(listed.find((t) => t.id === 'tag-id-fallback')).toMatchObject({
      name: 'tag-id-fallback',
      color: null,
      description: '',
    })

    await expect(api.apiDeleteTag('tag-user', 'missing-tag')).rejects.toMatchObject({ status: 404 })
    const removed = await api.apiDeleteTag('tag-user', created.id)
    expect(removed).toMatchObject({ deleted: true, success: true })
  })
})
