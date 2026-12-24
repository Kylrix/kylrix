import fs from 'node:fs'
import path from 'node:path'
import { createClient, type Client } from '@libsql/client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-${process.pid}-${Date.now()}.sqlite`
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
    auth.api.signUpEmail = signUpMock as never
    auth.api.signInEmail = signInMock as never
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
      auth.api.signUpEmail = originalSignUp
      auth.api.signInEmail = originalSignIn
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

describe('api-v1 threads, search, agent sessions', () => {
  it('creates and accesses threads across parent kinds', async () => {
    await seedUser('thread-user')
    await seedUser('other-user')
    await seedWorkspace('thread-ws', 'thread-user')
    await seedWorkspace('other-ws', 'other-user')
    await seedIdea('thread-idea', 'thread-user', { workspaceId: 'thread-ws' })
    await seedIdea('other-idea', 'other-user')
    await seedGoal('thread-goal', 'thread-user')
    await seedEvent('thread-event', 'thread-user')
    await testDb.insert(schema.forms).values({
      id: 'thread-form',
      userId: 'thread-user',
      title: 'Thread form',
      schemaJson: '[]',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.vaultItems).values({
      id: 'thread-vault',
      userId: 'thread-user',
      title: 'Thread vault',
      type: 'login',
      encryptedData: 'x',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.agents).values({
      id: 'thread-agent',
      ownerId: 'thread-user',
      publicKey: 'pk',
      config: '{}',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.workspaceObjects).values({
      id: 'thread-obj',
      workspaceId: 'thread-ws',
      entityKind: 'idea',
      entityId: 'thread-obj-entity',
      userId: 'thread-user',
      createdAt: now,
    })
    await testDb.insert(schema.conversations).values({
      id: 'thread-chat',
      creatorId: 'thread-user',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.conversationMembers).values({
      id: 'thread-chat-member',
      conversationId: 'thread-chat',
      userId: 'other-user',
      joinedAt: 1,
    })

    await expect(api.apiEnsureThread('thread-user', {})).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiEnsureThread('thread-user', { parentKind: 'user', parentId: 'x'.repeat(200) }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiEnsureThread('thread-user', { parentKind: 'user', parentId: 'other-user' }),
    ).rejects.toMatchObject({ status: 404 })

    const userThread = await api.apiEnsureThread('thread-user', {
      parentKind: 'user',
      parentId: 'thread-user',
      channel: 'discuss',
    })
    expect(userThread.created).toBe(true)
    expect(userThread.thread.title).toBe('user discussion')
    const again = await api.apiEnsureThread('thread-user', {
      parent_kind: 'user',
      parent_id: 'thread-user',
      channel: 'discuss',
    })
    expect(again.created).toBe(false)

    const kinds: Array<[string, string]> = [
      ['dm', 'thread-chat'],
      ['chat', 'thread-chat'],
      ['workspace', 'thread-ws'],
      ['agents', 'thread-agent'],
      ['notes', 'thread-idea'],
      ['goals', 'thread-goal'],
      ['events', 'thread-event'],
      ['forms', 'thread-form'],
      ['vault', 'thread-vault'],
      ['object', 'thread-obj-entity'],
    ]
    for (const [kind, parentId] of kinds) {
      const res = await api.apiEnsureThread('thread-user', {
        parentKind: kind,
        parentId,
        title: `Title ${kind}`,
      })
      expect(res.created).toBe(true)
      expect(res.thread.title).toBe(`Title ${kind}`)
    }
    for (const [kind, parentId] of [
      ['dm', 'missing-chat'],
      ['workspace', 'other-ws'],
      ['workspace', 'missing-ws'],
      ['agent', 'missing-agent'],
      ['note', 'other-idea'],
      ['note', 'missing-idea'],
      ['goal', 'missing-goal'],
      ['event', 'missing-event'],
      ['form', 'missing-form'],
      ['vault_item', 'missing-vault'],
      ['object', 'missing-object'],
      ['unknown', 'x'],
    ] as Array<[string, string]>) {
      await expect(
        api.apiEnsureThread('thread-user', { parentKind: kind, parentId }),
      ).rejects.toMatchObject({ status: 404 })
    }
    await expect(
      api.apiEnsureThread('thread-user', { parentKind: '', parentId: 'x' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiEnsureThread('thread-user', { parentKind: 'user', parentId: '' }),
    ).rejects.toMatchObject({ status: 400 })

    const filtered = await api.apiListThreads('thread-user', {
      parentKind: 'user',
      parentId: 'thread-user',
    })
    expect(filtered).toHaveLength(1)
    expect(
      await api.apiListThreads('thread-user', {
        parentKind: 'note' ,
        parentId: 'other-idea',
      }),
    ).toEqual([])
    expect(
      await api.apiListThreads('thread-user', {
        parentKind: 'note',
        parentId: '',
      }),
    ).toHaveLength(11)

    await testDb.insert(schema.threads).values({
      id: 'hidden-thread',
      creatorId: 'thread-user',
      targetKind: 'note',
      targetId: 'note:other-idea:general',
      createdAt: now,
      updatedAt: now,
    })
    const allThreads = await api.apiListThreads('thread-user')
    expect(allThreads.some((t) => t.id === 'hidden-thread')).toBe(false)
    expect(allThreads.some((t) => t.id === userThread.thread.id)).toBe(true)

    await expect(api.apiGetThread('thread-user', 'missing-thread')).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetThread('thread-user', 'hidden-thread')).rejects.toMatchObject({
      status: 404,
    })
    const got = await api.apiGetThread('thread-user', userThread.thread.id)
    expect(got).toMatchObject({ id: userThread.thread.id })

    await expect(
      api.apiSendThreadMessage('thread-user', userThread.thread.id, {}),
    ).rejects.toMatchObject({ status: 400 })
    const message = await api.apiSendThreadMessage('thread-user', userThread.thread.id, {
      content: 'hello',
      metadata: { a: 1 },
    })
    expect(message).toMatchObject({ content: 'hello' })
    const message2 = await api.apiSendThreadMessage('thread-user', userThread.thread.id, {
      text: 'via text',
    })
    expect(message2).toMatchObject({ content: 'via text' })
    const messages = await api.apiListThreadMessages('thread-user', userThread.thread.id, 0)
    expect(messages).toHaveLength(1)
    const messagesAll = await api.apiListThreadMessages('thread-user', userThread.thread.id)
    expect(messagesAll).toHaveLength(2)
  })

  it('searches accessible ideas, goals, and events', async () => {
    await seedUser('search-user')
    await seedWorkspace('search-ws', 'search-user')
    await seedUser('search-other')
    await seedWorkspace('search-other-ws', 'search-other')
    await seedIdea('search-idea', 'search-user', {
      title: 'Needle idea',
      content: 'body',
      summary: 'sum',
      workspaceId: 'search-ws',
    })
    await seedIdea('search-idea-content', 'search-user', {
      title: 'Other',
      content: 'has NEedle inside',
    })
    await seedIdea('search-idea-trashed', 'search-user', {
      title: 'Needle trashed',
      isTrashed: true,
    })
    await seedIdea('search-idea-other', 'search-other', { title: 'Needle other' })
    await seedGoal('search-goal', 'search-user', {
      title: 'Goal',
      description: 'needle goal',
      workspaceId: 'search-ws',
    })
    await seedGoal('search-goal-other', 'search-other', { title: 'Needle goal other' })
    await seedEvent('search-event', 'search-user', {
      title: 'Needle event',
      description: 'desc',
      workspaceId: 'search-ws',
    })
    await seedEvent('search-event-other', 'search-other', { title: 'Needle event other' })

    expect(await api.apiSearch('search-user', '   ')).toEqual({ ideas: [], goals: [], events: [] })
    const result = await api.apiSearch('search-user', 'needle')
    expect(result.ideas.map((x) => x.id).sort()).toEqual(
      ['search-idea', 'search-idea-content'].sort(),
    )
    expect(result.goals.map((x) => x.id)).toEqual(['search-goal'])
    expect(result.events.map((x) => x.id)).toEqual(['search-event'])
    const wildcard = await api.apiSearch('search-user', '%_')
    expect(wildcard.ideas).toHaveLength(0)
  })

  it('manages agent sessions, harness mirrors, briefs, checkpoints', async () => {
    await seedUser('agent-user')
    await seedWorkspace('agent-ws', 'agent-user')
    await testDb.insert(schema.agenticSessions).values([
      {
        id: 'agent-sess-ws',
        userId: 'agent-user',
        sessionTitle: 'WS session',
        harness: 'claude',
        status: 'active',
        isWorkspace: true,
        workspaceId: 'agent-ws',
        projectId: 'agent-ws',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'agent-sess-personal',
        userId: 'agent-user',
        sessionTitle: null,
        harness: null,
        status: 'idle',
        isWorkspace: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'agent-sess-trashed',
        userId: 'agent-user',
        isTrash: true,
        createdAt: now,
        updatedAt: now,
      },
    ])

    expect((await api.apiListAgentSessions('agent-user')).map((x) => x.id).sort()).toEqual(
      ['agent-sess-personal', 'agent-sess-ws'].sort(),
    )
    expect(
      (await api.apiListAgentSessions('agent-user', { scope: 'personal' })).map((x) => x.id),
    ).toEqual(['agent-sess-personal'])
    expect(
      (await api.apiListAgentSessions('agent-user', { scope: 'workspace' })).map((x) => x.id),
    ).toEqual(['agent-sess-ws'])
    expect(
      (await api.apiListAgentSessions('agent-user', { scope: 'workspace', workspaceId: 'agent-ws' })).map(
        (x) => x.id,
      ),
    ).toEqual(['agent-sess-ws'])
    await expect(
      api.apiListAgentSessions('agent-user', { scope: 'workspace', workspaceId: 'missing' }),
    ).rejects.toMatchObject({ status: 403 })
    expect(
      (
        await api.apiListAgentSessions('agent-user', {
          harness: 'claude',
          limit: 5,
        })
      ).map((x) => x.id),
    ).toEqual(['agent-sess-ws'])

    const created = await api.apiCreateAgentSession('agent-user', {})
    expect(created.title).toBe('New session')
    const createdHarness = await api.apiCreateAgentSession('agent-user', {
      title: 'Mine',
      harness: 'cursor',
    })
    expect(createdHarness).toMatchObject({ title: 'Mine' })

    await expect(api.apiGetAgentSession('agent-user', 'missing-session')).rejects.toMatchObject({
      status: 404,
    })
    const fetched = await api.apiGetAgentSession('agent-user', created.id)
    expect(fetched).toMatchObject({ id: created.id, title: 'New session' })
    const actor = { userId: 'agent-user', scopes: ['agents:write' as const], tokenId: 't' }
    expect(await api.apiGetAgentSession('agent-user', created.id, actor)).toMatchObject({
      id: created.id,
    })
    await expect(
      api.apiGetAgentSession('agent-user', created.id, {
        userId: 'other-user',
        scopes: [],
        tokenId: 't',
      }),
    ).rejects.toMatchObject({ status: 404 })

    const updated = await api.apiUpdateAgentSession('agent-user', created.id, {
      title: '',
      isPinned: true,
      status: '',
    })
    expect(updated).toMatchObject({ title: 'Untitled session', isPinned: true })
    await api.apiUpdateAgentSession('agent-user', created.id, { title: 'Renamed', status: 'done' }, actor)
    expect((await api.apiGetAgentSession('agent-user', created.id)).title).toBe('Renamed')

    await expect(
      api.apiPostAgentMessage('agent-user', created.id, {}),
    ).rejects.toMatchObject({ status: 400 })
    const posted = await api.apiPostAgentMessage('agent-user', created.id, {
      content: 'Hello agent',
    })
    expect(posted.id).toBeTruthy()
    const msgs = await api.apiListAgentMessages('agent-user', created.id)
    expect(msgs).toHaveLength(1)
    expect(msgs[0]).toMatchObject({ content: 'Hello agent' })

    const deleted = await api.apiDeleteAgentSession('agent-user', created.id)
    expect(deleted).toMatchObject({ deleted: true, trashed: true, success: true })
    await expect(api.apiGetAgentSession('agent-user', created.id)).rejects.toMatchObject({
      status: 404,
    })

    await expect(api.apiCreateHarnessSession('agent-user', {})).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      api.apiCreateHarnessSession('agent-user', {
        harness: 'claude',
        workspaceId: 'missing-ws',
      }),
    ).rejects.toMatchObject({ status: 403 })
    const harnessSession = await api.apiCreateHarnessSession('agent-user', {
      harness: 'Claude Code!!',
      title: '',
      prompt: 'Fix it',
      workspaceId: 'agent-ws',
    })
    expect(harnessSession).toMatchObject({
      harness: 'claudecode',
      title: '[claudecode] mirror',
      mode: 'mirror',
    })
    const harnessByProject = await api.apiCreateHarnessSession('agent-user', {
      name: 'codex',
      projectId: 'agent-ws',
      title: 'Project harness',
    })
    expect(harnessByProject.harness).toBe('codex')

    await expect(
      api.apiAppendHarnessMirror('agent-user', 'missing-session', { content: 'x' }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiAppendHarnessMirror('agent-user', 'agent-sess-personal', { content: 'x' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiAppendHarnessMirror('agent-user', harnessSession.id, {}),
    ).rejects.toMatchObject({ status: 400 })
    const appended = await api.apiAppendHarnessMirror('agent-user', harnessSession.id, {
      transcript: ['line1', { role: 'user', content: 'hello' }, { foo: 'bar' }, null, 4],
      role: 'user',
      toolCalls: [{ name: 't' }],
    })
    expect(appended).toMatchObject({ appended: true, count: 3 })
    const appended2 = await api.apiAppendHarnessMirror('agent-user', harnessSession.id, {
      content: 'direct content',
      role: 'weird',
    })
    expect(appended2.appended).toBe(true)
    const harnessMsgs = await api.apiListAgentMessages('agent-user', harnessSession.id)
    expect(harnessMsgs.length).toBeGreaterThanOrEqual(2)

    await testDb
      .update(schema.agenticSessions)
      .set({ chatHistory: JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ role: 'user', content: `m${i}` }))) })
      .where((await import('drizzle-orm')).eq(schema.agenticSessions.id, harnessSession.id))
    const appended3 = await api.apiAppendHarnessMirror('agent-user', harnessSession.id, {
      prompt: 'prompt content',
    })
    expect(appended3.count).toBe(200)

    await expect(
      api.apiListAgentCheckpoints('agent-user', 'missing-session'),
    ).rejects.toMatchObject({ status: 404 })
    const emptyCheckpoints = await api.apiListAgentCheckpoints('agent-user', harnessSession.id)
    expect(emptyCheckpoints).toBeTruthy()
    await expect(
      api.apiCreateAgentCheckpoint('agent-user', 'missing-session', { summary: 'x' }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiCreateAgentCheckpoint('agent-user', harnessSession.id, {}),
    ).rejects.toMatchObject({ status: 400 })
    const checkpoint = await api.apiCreateAgentCheckpoint('agent-user', harnessSession.id, {
      summary: 'Did work',
      content: 'ignored',
      state: { existing: true },
      status: 'in_progress',
      next: 'more',
      decisions: ['d1'],
      open: ['o1'],
      blockers: ['b1'],
      files: ['f1'],
      tests: 'pass',
      repo: 'repo',
      branch: 'main',
      commit: 'abc',
      title: 'checkpoint title',
      refs: { a: 1 },
      harness: 'claude',
      author: 'me',
      dedupeKey: 'dedupe-1',
    })
    expect(checkpoint.deduped).toBe(false)
    const deduped = await api.apiCreateAgentCheckpoint('agent-user', harnessSession.id, {
      summary: 'Did work again',
      dedupe_key: 'dedupe-1',
    })
    expect(deduped.deduped).toBe(true)

    const briefRes = await api.apiGetAgentBrief('agent-user', harnessSession.id)
    expect(briefRes.sessionId).toBe(harnessSession.id)
    await expect(api.apiGetAgentBrief('agent-user', 'missing-session')).rejects.toMatchObject({
      status: 404,
    })

    const resumed = await api.apiResumeAgentSession('agent-user', {
      sessionId: harnessSession.id,
      sinceSeq: 0,
    })
    expect(resumed.session.id).toBe(harnessSession.id)
    expect(resumed.workspace).toMatchObject({ id: 'agent-ws', title: 'Workspace agent-ws' })
    const resumedByRepo = await api.apiResumeAgentSession('agent-user', { repo: 'repo' })
    expect(resumedByRepo.session.id).toBe(harnessSession.id)
    const resumedByWorkspace = await api.apiResumeAgentSession('agent-user', {
      workspaceId: 'agent-ws',
    })
    expect(resumedByWorkspace.session.id).toBeTruthy()
    await expect(
      api.apiResumeAgentSession('agent-user', { sessionId: 'missing-session' }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiResumeAgentSession('no-sessions-user', {}),
    ).rejects.toMatchObject({ status: 404 })
  })
})

describe('api-v1 forms and chats', () => {
  it('manages forms CRUD and responses', async () => {
    await seedUser('form-user')
    await seedUser('form-other')
    await seedWorkspace('form-ws', 'form-user')
    await seedWorkspace('form-other-ws', 'form-other')
    await testDb.insert(schema.forms).values({
      id: 'seed-form',
      userId: 'form-user',
      title: 'Seed Form',
      description: null,
      fields: JSON.stringify([{ id: 'f1', label: 'Name', type: 'text', required: true, options: [] }]),
      schemaJson: JSON.stringify({ fields: [] }),
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.formResponses).values({
      id: 'resp-1',
      formId: 'seed-form',
      dataJson: '{"a":1}',
      createdAt: now,
    })

    const forms = await api.apiListForms('form-user')
    expect(forms).toEqual([
      expect.objectContaining({ id: 'seed-form', title: 'Seed Form', fieldCount: 1 }),
    ])
    expect(
      await api.apiListForms('form-user', { workspaceId: 'form-ws' }),
    ).toEqual([])
    await expect(
      api.apiListForms('form-user', { workspaceId: 'form-other-ws' }),
    ).rejects.toMatchObject({ status: 403 })

    const got = await api.apiGetForm('form-user', 'seed-form')
    expect(got).toMatchObject({ responseCount: 1, fieldCount: 1 })
    await expect(api.apiGetForm('form-user', 'missing-form')).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      api.apiGetForm('form-user', 'seed-form', {
        userId: 'form-user',
        scopes: [],
        tokenId: 't',
      }),
    ).resolves.toMatchObject({ id: 'seed-form' })
    await expect(
      api.apiGetForm('form-other', 'seed-form', {
        userId: 'form-other',
        scopes: [],
        tokenId: 't',
      }),
    ).rejects.toMatchObject({ status: 404 })

    await expect(api.apiCreateForm('form-user', {})).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateForm('form-user', { title: 'Bad ws', workspaceId: 'form-other-ws' }),
    ).rejects.toMatchObject({ status: 403 })
    const created = await api.apiCreateForm('form-user', {
      title: 'New Form',
      description: 'desc',
      schema: JSON.stringify([
        'Plain string label',
        '   ',
        { label: 'Age', type: 'number', required: true, options: ['1', ' ', 'x'], id: 'age' },
        { title: 'Title fallback', type: 'bogus', options: 'no' },
        { label: '' },
        null,
        4,
        ['array'],
      ]),
      workspaceId: 'form-ws',
    })
    expect(created).toMatchObject({
      title: 'New Form',
      description: 'desc',
      fieldCount: 3,
      workspaceId: 'form-ws',
    })
    const parsed = await api.apiGetForm('form-user', created.id)
    expect(parsed.fields.map((f) => f.label)).toEqual(['Plain string label', 'Age', 'Title fallback'])
    expect(parsed.fields[1]).toMatchObject({
      id: 'age',
      type: 'number',
      required: true,
      options: ['1', 'x'],
    })

    const invalidJsonFields = await api.apiCreateForm('form-user', {
      title: 'Bad fields',
      fields: '{not json',
    })
    expect(invalidJsonFields.fieldCount).toBe(0)

    await expect(
      api.apiUpdateForm('form-user', created.id, { title: '  ' }),
    ).rejects.toMatchObject({ status: 400 })
    const updated = await api.apiUpdateForm('form-user', created.id, {
      title: 'Updated Form',
      description: 'new desc',
      schema: '{bad',
      isPublished: true,
      isClosed: false,
    })
    expect(updated).toMatchObject({
      title: 'Updated Form',
      description: 'new desc',
      isPublished: true,
      isClosed: false,
      fieldCount: 0,
      status: 'published',
    })
    const closed = await api.apiUpdateForm('form-user', created.id, { isClosed: true })
    expect(closed).toMatchObject({ isPublished: true, isClosed: true, status: 'closed' })
    const draft = await api.apiUpdateForm('form-user', created.id, {
      isPublished: false,
      isClosed: false,
    })
    expect(draft).toMatchObject({ isPublished: false, isClosed: false, status: 'draft' })
    const actor = { userId: 'form-user', scopes: ['forms:write' as const], tokenId: 't' }
    await expect(
      api.apiUpdateForm('form-other', created.id, {}, 'api', {
        userId: 'form-other',
        scopes: [],
        tokenId: 't',
      }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiGetForm('form-user', created.id, actor),
    ).resolves.toMatchObject({ id: created.id })

    const responses = await api.apiListFormResponses('form-user', 'seed-form')
    expect(responses).toHaveLength(1)
    expect(responses[0]).toMatchObject({ id: 'resp-1' })

    const deleted = await api.apiDeleteForm('form-user', created.id)
    expect(deleted).toMatchObject({ trashed: true, success: true })
    await expect(api.apiGetForm('form-user', created.id)).rejects.toMatchObject({ status: 404 })
  })

  it('manages chats, messages, and channels', async () => {
    await seedUser('chat-user')
    await seedUser('chat-other')
    await seedWorkspace('chat-ws', 'chat-user')
    await testDb.insert(schema.workspaceMembers).values([
      {
        id: 'wm-chat-1',
        workspaceId: 'chat-ws',
        userId: 'chat-user',
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        createdAt: now,
      },
      {
        id: 'wm-chat-2',
        workspaceId: 'chat-ws',
        userId: 'chat-other',
        role: 'member',
        accessScope: 'write',
        keychainScope: false,
        createdAt: now,
      },
    ])

    const notes = await api.apiCreateChat('chat-user', {})
    expect(notes).toMatchObject({ name: 'My notes', type: 'direct' })
    const titled = await api.apiCreateChat('chat-user', {
      title: 'Titled chat',
      workspaceId: 'chat-ws',
    })
    expect(titled).toMatchObject({ name: 'Titled chat', workspaceId: 'chat-ws' })
    const typed = await api.apiCreateChat('chat-user', {
      name: 'Typed',
      type: 'group',
    })
    expect(typed.type).toBe('group')
    await expect(
      api.apiCreateChat('chat-user', { name: 'Bad ws', workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      api.apiCreateChat('chat-user', { participantId: 'chat-user' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateChat('chat-user', { participantId: 'form-user' }),
    ).rejects.toMatchObject({ status: 403 })
    const direct = await api.apiCreateChat('chat-user', {
      participantId: 'chat-other',
      name: 'Direct chat',
      initialMessage: 'Hi there',
    })
    expect(direct).toMatchObject({ name: 'Direct chat', participantCount: 2 })
    expect(direct.sent).toBeTruthy()
    const reused = await api.apiCreateChat('chat-user', {
      recipientId: 'chat-other',
      message: 'Again',
    })
    expect(reused.conversationId).toBe(direct.conversationId)
    const noMsg = await api.apiCreateChat('chat-user', {
      participantId: 'chat-other',
      content: '',
    })
    expect(noMsg.sent).toBeNull()
    const byConversation = await api.apiCreateChat('chat-user', {
      conversationId: direct.conversationId,
      content: 'Via conversation id',
    })
    expect(byConversation.conversationId).toBe(direct.conversationId)
    expect(byConversation.sent).toBeTruthy()

    const chats = await api.apiListChats('chat-user')
    expect(chats.map((c) => c.id)).toContain(notes.id)
    expect(chats.map((c) => c.id)).toContain(direct.conversationId)
    const otherChats = await api.apiListChats('chat-other')
    expect(otherChats.map((c) => c.id)).toContain(direct.conversationId)

    await expect(
      api.apiListChatMessages('chat-other', notes.id),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiSendChatMessage('chat-user', direct.conversationId, {}),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiSendChatMessage('chat-user', direct.conversationId, {
        content: 'x',
        channelId: 'missing-channel',
      }),
    ).rejects.toMatchObject({ status: 404 })
    const sent = await api.apiSendChatMessage('chat-user', direct.conversationId, {
      content: 'Hello',
    })
    expect(sent.id).toBeTruthy()
    const msgs = await api.apiListChatMessages('chat-user', direct.conversationId)
    expect(msgs.length).toBeGreaterThanOrEqual(3)
    expect(msgs.some((m) => m.mine)).toBe(true)

    await expect(api.apiGetChat('chat-other', notes.id)).rejects.toMatchObject({ status: 404 })
    const chat = await api.apiGetChat('chat-user', direct.conversationId)
    expect(chat).toMatchObject({ id: direct.conversationId })

    await expect(
      api.apiCreateChatChannel('chat-user', direct.conversationId, { name: 'general' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateChatChannel('chat-user', typed.id, { name: '' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateChatChannel('chat-user', typed.id, { name: 'x'.repeat(41) }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateChatChannel('chat-user', typed.id, { name: '!!!' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateChatChannel('chat-user', typed.id, { name: 'general' }),
    ).rejects.toMatchObject({ status: 400 })
    const channel1 = await api.apiCreateChatChannel('chat-user', typed.id, {
      name: 'Design Talk!',
      id: 'chan-1',
    })
    expect(channel1).toMatchObject({ id: 'chan-1', slug: 'design-talk', position: 1 })
    await expect(
      api.apiCreateChatChannel('chat-user', typed.id, { name: 'design talk' }),
    ).rejects.toMatchObject({ status: 400 })
    const channel2 = await api.apiCreateChatChannel('chat-user', typed.id, { name: 'Random' })
    expect(channel2.position).toBe(2)
    const channelList = await api.apiListChatChannels('chat-user', typed.id)
    expect(channelList.map((c) => c.slug)).toEqual(['design-talk', 'random'])

    await expect(
      api.apiRenameChatChannel('chat-user', typed.id, channel1.id, { name: '' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiRenameChatChannel('chat-user', typed.id, channel1.id, { name: '!!!!' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiRenameChatChannel('chat-user', typed.id, channel1.id, { name: 'all' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiRenameChatChannel('chat-user', typed.id, 'missing-channel', { name: 'ok' }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiRenameChatChannel('chat-user', typed.id, channel1.id, { name: 'random' }),
    ).rejects.toMatchObject({ status: 400 })
    const renamed = await api.apiRenameChatChannel('chat-user', typed.id, channel1.id, {
      name: 'Design',
    })
    expect(renamed).toMatchObject({ name: 'Design', slug: 'design' })

    const sentToChannel = await api.apiSendChatMessage('chat-user', typed.id, {
      content: 'Channel msg',
      channelId: channel1.id,
    })
    expect(sentToChannel.channelId).toBe(channel1.id)
    const channelMsgs = await api.apiListChatMessages('chat-user', typed.id, channel1.id)
    expect(channelMsgs).toHaveLength(1)

    await expect(
      api.apiDeleteChatChannel('chat-user', typed.id, 'missing-channel'),
    ).rejects.toMatchObject({ status: 404 })
    const removed = await api.apiDeleteChatChannel('chat-user', typed.id, channel1.id)
    expect(removed).toMatchObject({ success: true, channelId: channel1.id })
    const afterDelete = await api.apiListChatMessages('chat-user', typed.id)
    expect(afterDelete[0].channelId).toBeNull()
  })
})

describe('api-v1 flows', () => {
  it('lists templates, drafts, runs, and manages flows', async () => {
    await seedUser('flow-user')
    await seedWorkspace('flow-ws', 'flow-user')
    await testDb.insert(schema.subscriptions).values({
      id: 'flow-sub',
      userId: 'flow-user',
      tier: 'pro',
      status: 'active',
      createdAt: now,
      updatedAt: now,
      currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    })
    await testDb.insert(schema.flowRuns).values([
      {
        id: 'fr-1',
        userId: 'flow-user',
        flowId: 'flow-1',
        trigger: 'manual',
        surface: 'api',
        status: 'ok',
        entityKind: 'idea',
        entityId: 'i1',
        workspaceId: 'flow-ws',
        error: null,
        durationMs: 10,
        createdAt: now,
      },
      {
        id: 'fr-2',
        userId: 'flow-user',
        flowId: 'flow-2',
        trigger: 'schedule',
        surface: 'web',
        status: 'error',
        error: null,
        createdAt: now,
      },
    ])

    expect(api.apiListFlowTemplates().items.length).toBeGreaterThan(0)
    const primitives = api.apiListFlowPrimitives()
    expect(primitives.actions.length).toBeGreaterThan(0)
    expect(primitives.triggers.length).toBeGreaterThan(0)
    expect(primitives.templates.length).toBeGreaterThan(0)
    const draft = api.apiDraftFlow('flow-user', { prompt: 'Summarize my ideas daily' })
    expect(draft).toBeTruthy()

    const allRuns = await api.apiListFlowRuns('flow-user', { limit: 1 })
    expect(allRuns).toHaveLength(1)
    const flowRuns = await api.apiListFlowRuns('flow-user', { flowId: 'flow-1' })
    expect(flowRuns.map((r) => r.id)).toEqual(['fr-1'])
    expect(flowRuns[0]).toMatchObject({ workspaceId: 'flow-ws', durationMs: 10 })

    const templates = api.apiListFlowTemplates().items
    const created = await api.apiCreateFlow('flow-user', {
      templateId: templates[0].id,
      workspaceId: 'flow-ws',
    })
    expect(created.title).toBeTruthy()
    expect(created.workspaceId).toBe('flow-ws')
    const manual = await api.apiCreateFlow('flow-user', {
      title: 'Manual flow',
      kind: 'custom',
      description: 'desc',
      steps: [
        'string step',
        '   ',
        { title: 'structured' },
        null,
      ],
      triggers: [
        'string trigger',
        '',
        { title: 'trigger' },
      ],
    })
    expect(manual).toMatchObject({ title: 'Manual flow', kind: 'custom' })
    const fallback = await api.apiCreateFlow('flow-user', {
      name: '',
      steps: 'bad',
      triggers: 'bad',
      kind: '',
    })
    expect(fallback.title).toBe('Untitled flow')
    await expect(
      api.apiCreateFlow('flow-user', { name: 'Bad ws', workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiCreateFlow('free-flow-user', { name: 'No pro' }),
    ).rejects.toMatchObject({ status: 402 })

    const list = await api.apiListFlows('flow-user')
    expect(list.map((f) => f.id)).toContain(created.id)
    expect(list[0]).toHaveProperty('status')

    const got = await api.apiGetFlow('flow-user', created.id)
    expect(got).toMatchObject({ id: created.id })
    const actor = { userId: 'flow-user', scopes: ['flows:write' as const], tokenId: 't' }
    await expect(api.apiGetFlow('flow-user', created.id, actor)).resolves.toMatchObject({
      id: created.id,
    })
    await expect(api.apiGetFlow('flow-user', 'missing-flow')).rejects.toMatchObject({ status: 404 })

    const updated = await api.apiUpdateFlow('flow-user', created.id, {
      title: 'Updated flow',
      description: 'new desc',
      flowKind: 'automation2',
      steps: [{ title: 's1' }],
      triggers: [{ title: 't1' }],
      workspaceId: '',
    })
    expect(updated).toMatchObject({ title: 'Updated flow', description: 'new desc' })
    const updatedActor = await api.apiUpdateFlow(
      'flow-user',
      created.workflowId,
      { name: 'Actor update', workspaceId: 'flow-ws' },
      actor,
    )
    expect(updatedActor).toMatchObject({ title: 'Actor update', workspaceId: 'flow-ws' })
    await expect(
      api.apiUpdateFlow('flow-user', created.id, { workspaceId: 'missing-ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateFlow('flow-user', 'missing-flow', { name: 'x' }),
    ).rejects.toMatchObject({ status: 404 })

    const published = await api.apiPublishFlow('flow-user', created.id, {})
    expect(published.isPublic).toBe(true)
    const unpublished = await api.apiPublishFlow('flow-user', created.id, { published: false })
    expect(unpublished.isPublic).toBe(false)
    await expect(api.apiPublishFlow('flow-user', 'missing-flow')).rejects.toMatchObject({
      status: 404,
    })

    const deleted = await api.apiDeleteFlow('flow-user', created.id)
    expect(deleted).toMatchObject({ deleted: true, trashed: true, success: true })
    await expect(api.apiDeleteFlow('flow-user', created.id)).rejects.toMatchObject({ status: 404 })
    const actorDeleted = await api.apiDeleteFlow('flow-user', manual.id, actor)
    expect(actorDeleted).toMatchObject({ deleted: true, trashed: true, success: true })
  })
})

describe('api-v1 authenticators', () => {
  const mek = new Uint8Array(32).fill(9)
  const wrongMek = new Uint8Array(32).fill(3)
  const mekB64 = Buffer.from(mek).toString('base64')

  it('creates, lists, views, updates, and deletes TOTP secrets', async () => {
    await seedUser('totp-user')
    await seedUser('totp-sharer')
    await seedUser('totp-inherit')
    await seedUser('totp-reader')
    await seedUser('totp-member')
    await seedUser('totp-nobody')
    await seedWorkspace('totp-ws', 'totp-user')
    await seedWorkspace('totp-inherit', 'totp-inherit')
    await seedWorkspace('other-totp-ws', 'totp-sharer')

    await expect(api.apiCreateTotp('totp-user', {})).rejects.toMatchObject({ status: 400 })
    const agentActor = {
      userId: 'totp-user',
      scopes: ['totp:write' as const],
      tokenId: 'agent-tok',
      agentId: 'missing-agent',
    }
    await expect(
      api.apiCreateTotp('totp-user', { secret: 'ABC' }, { actor: agentActor }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp(
        'totp-user',
        { secret: 'ABC', workspaceId: 'missing-ws' },
        { mek, workspaceId: 'missing-ws' },
      ),
    ).rejects.toMatchObject({ status: 403 })

    const plain = await api.apiCreateTotp(
      'totp-user',
      {
        id: 'totp-plain',
        secret: 'AB CD',
        issuer: 'Issuer',
        accountName: 'acct',
        name: 'Name',
        url: 'https://issuer.example',
        algorithm: 'SHA256',
        digits: '8',
        period: '60',
        workspaceId: 'totp-ws',
      },
      { mek },
    )
    expect(plain).toMatchObject({
      id: 'totp-plain',
      name: 'Issuer',
      account: 'acct',
      issuer: 'Issuer',
      accountName: 'acct',
      url: 'https://issuer.example',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
      secretKey: 'ABCD',
      secret: 'ABCD',
      hasSecret: true,
    })

    const onlyIssuer = await api.apiCreateTotp(
      'totp-user',
      { secret: 'A', issuer: 'OnlyIssuer', digits: 0, period: -2 },
      { mek },
    )
    expect(onlyIssuer).toMatchObject({ name: 'OnlyIssuer', digits: 6, period: 30 })
    const onlyAccount = await api.apiCreateTotp(
      'totp-user',
      { secretKey: 'B', accountName: 'OnlyAcct' },
      { mek },
    )
    expect(onlyAccount).toMatchObject({ name: 'OnlyAcct' })
    const minimal = await api.apiCreateTotp('totp-user', { secret: 'C' }, { mek })
    expect(minimal).toMatchObject({ name: 'Authenticator', issuer: 'Smart Code' })

    const encrypted = await api.apiCreateTotp(
      'totp-user',
      {
        id: 'totp-enc',
        encryptedSecret: 'cipher-secret',
        name: 'EncLabel',
        metadata: {
          algorithm: 'MD5',
          digits: 0,
          period: 0,
          tags: ['a', 5, 'b'],
          issuer: 'MetaIssuer',
          accountName: 'MetaAcct',
          url: 'https://meta.example',
          folderId: 'folder-1',
          isFavorite: true,
        },
      },
      { mek },
    )
    expect(encrypted).toMatchObject({
      id: 'totp-enc',
      name: 'MetaIssuer',
      accountName: 'MetaAcct',
      tags: ['a', 'b'],
      folderId: 'folder-1',
      isFavorite: true,
      digits: 6,
      period: 30,
    })
    const encryptedStringMeta = await api.apiCreateTotp(
      'totp-user',
      {
        encryptedSecret: 'cipher-2',
        metadata: JSON.stringify({ issuer: 'StringMeta', digits: 8, period: 45 }),
      },
      { mek },
    )
    expect(encryptedStringMeta.name).toBe('StringMeta')
    await api.apiCreateTotp('totp-user', { encryptedSecret: 'cipher-3' }, { mek })

    await expect(api.apiGetTotp('totp-user', 'missing')).rejects.toMatchObject({ status: 404 })
    const sealed = await api.apiGetTotp('totp-user', plain.id, { sealed: true })
    expect(sealed).toMatchObject({
      name: 'Encrypted Code',
      account: null,
      issuer: 'Encrypted Code',
      accountName: null,
      url: null,
    })
    expect(sealed.sealed).toMatchObject({
      issuer: expect.any(String),
      accountName: expect.any(String),
      secretKey: expect.any(String),
      url: expect.any(String),
      dek: expect.any(String),
    })
    const agentView = await api.apiGetTotp('totp-user', plain.id, { actor: agentActor })
    expect(agentView).toMatchObject({ name: 'Encrypted Code', account: null })
    const actorRead = {
      userId: 'totp-user',
      scopes: ['totp:read' as const],
      tokenId: 'totp-read-tok',
    }
    expect(await api.apiGetTotp('totp-user', plain.id, { actor: actorRead, mek })).toMatchObject({
      id: plain.id,
    })

    await testDb.insert(schema.workspaceObjects).values({
      id: 'totp-link-hidden',
      workspaceId: 'other-totp-ws',
      entityKind: 'totp',
      entityId: 'totp-hidden-link',
      userId: 'totp-user',
      createdAt: now,
    })
    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'totp-hidden-link',
        userId: 'totp-user',
        account: 'Hidden link',
        encryptedSecret: 'x',
        metadata: JSON.stringify({ workspaceId: 'totp-ws' }),
        createdAt: now,
      },
      {
        id: 'totp-hidden-attached',
        userId: 'totp-user',
        account: 'Hidden attached',
        encryptedSecret: 'x',
        metadata: JSON.stringify({ workspaceId: 'other-totp-ws' }),
        createdAt: now,
      },
      {
        id: 'totp-meta-ok',
        userId: 'totp-user',
        account: 'Meta ok',
        encryptedSecret: 'x',
        metadata: JSON.stringify({ workspaceId: 'totp-ws' }),
        createdAt: now,
      },
    ])

    const sharedCreated = await api.apiCreateTotp('totp-sharer', {
      secret: 'SHARED',
      issuer: 'SharedIssuer',
    })
    await testDb.insert(schema.workspaceObjects).values({
      id: 'totp-link-shared',
      workspaceId: 'totp-ws',
      entityKind: 'totp',
      entityId: sharedCreated.id,
      userId: 'totp-sharer',
      createdAt: now,
    })
    const inheritedCreated = await api.apiCreateTotp('totp-inherit', {
      secret: 'INHERITED',
      issuer: 'InheritedIssuer',
    })
    await testDb.insert(schema.workspaceMembers).values({
      id: 'totp-inherit-member',
      workspaceId: 'totp-inherit',
      userId: 'totp-user',
      role: 'member',
      accessScope: 'admin',
      keychainScope: true,
      createdAt: now,
    })

    const listed = await api.apiListTotp('totp-user', { limit: 100 })
    const listedIds = listed.map((item) => item.id)
    expect(listedIds).toContain(plain.id)
    expect(listedIds).toContain(sharedCreated.id)
    expect(listedIds).toContain(inheritedCreated.id)
    expect(listedIds).toContain('totp-meta-ok')
    expect(listedIds).not.toContain('totp-hidden-link')
    expect(listedIds).not.toContain('totp-hidden-attached')
    const listedShared = listed.find((item) => item.id === sharedCreated.id)
    expect(listedShared).toMatchObject({ issuer: 'SharedIssuer', secretKey: 'SHARED' })
    const listedInherited = listed.find((item) => item.id === inheritedCreated.id)
    expect(listedInherited).toMatchObject({ issuer: 'InheritedIssuer', secretKey: 'INHERITED' })
    const sealedList = await api.apiListTotp('totp-user', { sealed: true, limit: 3 })
    expect(sealedList.length).toBeLessThanOrEqual(3)
    expect(sealedList.every((item) => item.name === 'Encrypted Code')).toBe(true)

    const noRowsUser = await api.apiListTotp('totp-nobody')
    expect(noRowsUser).toEqual([])

    await expect(api.apiUpdateTotp('totp-user', 'missing', {})).rejects.toMatchObject({
      status: 404,
    })
    const updated = await api.apiUpdateTotp('totp-user', plain.id, {
      name: 'Renamed',
      account: 'Renamed Account',
      issuer: 'NewIssuer',
      accountName: 'NewAcct',
      url: 'https://new.example',
      secret: 'NEW SECRET',
      algorithm: 'SHA512',
      digits: '7',
      period: '45',
      mek: mekB64,
    })
    expect(updated).toMatchObject({
      account: 'NewAcct',
      issuer: 'NewIssuer',
      accountName: 'NewAcct',
      url: 'https://new.example',
      algorithm: 'SHA512',
      digits: 7,
      period: 45,
      secretKey: 'NEWSECRET',
      secret: 'NEWSECRET',
    })
    const updatedInherit = await api.apiUpdateTotp('totp-user', plain.id, {
      secret: 'INHERIT SECRET',
      mek: mekB64,
    })
    expect(updatedInherit).toMatchObject({
      issuer: 'NewIssuer',
      accountName: 'NewAcct',
      secretKey: 'INHERITSECRET',
    })
    const wrongKeyUpdate = await api.apiUpdateTotp(
      'totp-user',
      plain.id,
      { secret: 'NOPE' },
      { mek: wrongMek },
    ).catch((err) => err)
    expect(wrongKeyUpdate).toMatchObject({ status: 400, code: 'mek_required' })
    const agentUpdate = await api.apiUpdateTotp(
      'totp-user',
      plain.id,
      { secret: 'NOPE' },
      { actor: agentActor },
    ).catch((err) => err)
    expect(agentUpdate).toMatchObject({ status: 400, code: 'mek_required' })

    const labelTotp = await api.apiCreateTotp('totp-user', { secret: 'D' }, { mek })
    const labelByAccountName = await api.apiUpdateTotp(
      'totp-user',
      labelTotp.id,
      { accountName: 'Account Label' },
      { mek },
    )
    expect(labelByAccountName.account).toBe('Account Label')
    const labelByAccount = await api.apiUpdateTotp(
      'totp-user',
      labelTotp.id,
      { account: 'Account Column' },
      { mek },
    )
    expect(labelByAccount.account).toBe('Account Column')
    const blankLabel = await api.apiUpdateTotp(
      'totp-user',
      labelTotp.id,
      { name: '   ' },
      { mek },
    )
    expect(blankLabel.id).toBe(labelTotp.id)
    const clearedEncrypted = await api.apiUpdateTotp('totp-user', plain.id, {
      encryptedSecret: '',
    }).catch((err) => err)
    expect(clearedEncrypted).toMatchObject({ status: 400 })
    const encryptedUpdated = await api.apiUpdateTotp(
      'totp-user',
      plain.id,
      {
        encryptedSecret: 'replacement-cipher',
        metadata: { tags: ['z'], issuer: 'UpdatedMeta' },
      },
      { mek },
    )
    expect(encryptedUpdated.id).toBe(plain.id)
    await api.apiUpdateTotp('totp-user', plain.id, { encryptedSecret: 'cipher', metadata: 5 })
    await api.apiUpdateTotp('totp-user', plain.id, { metadata: null })

    const legacyMeta = await testDb.insert(schema.totpSecrets).values({
      id: 'totp-legacy-meta',
      userId: 'totp-user',
      account: 'Legacy',
      encryptedSecret: 'plain-secret',
      metadata: null,
      createdAt: now,
    })
    void legacyMeta
    const legacyUpdated = await api.apiUpdateTotp(
      'totp-user',
      'totp-legacy-meta',
      { secret: 'LEGACY NEW', issuer: 'Legacy Issuer' },
      { mek },
    )
    expect(legacyUpdated).toMatchObject({ issuer: 'Legacy Issuer', secretKey: 'LEGACYNEW' })

    await testDb.insert(schema.workspaceMembers).values([
      {
        id: 'totp-member-reader',
        workspaceId: 'totp-ws',
        userId: 'totp-reader',
        role: 'member',
        accessScope: 'read',
        keychainScope: true,
        createdAt: now,
      },
      {
        id: 'totp-member-writer',
        workspaceId: 'totp-ws',
        userId: 'totp-member',
        role: 'member',
        accessScope: 'write',
        keychainScope: false,
        createdAt: now,
      },
    ])
    await expect(api.apiGetTotp('totp-reader', plain.id, { mek })).resolves.toMatchObject({
      id: plain.id,
    })
    await expect(api.apiGetTotp('totp-member', plain.id, { mek })).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetTotp('totp-reader', plain.id)).resolves.toMatchObject({ id: plain.id })
    await expect(api.apiUpdateTotp('totp-member', plain.id, { name: 'Nope' })).rejects.toMatchObject({
      status: 404,
    })

    await seedUser('totp-owner-personal')
    await seedWorkspace('totp-owner-personal', 'totp-owner-personal')
    await testDb.insert(schema.workspaceMembers).values([
      {
        id: 'totp-personal-write-no-key',
        workspaceId: 'totp-owner-personal',
        userId: 'totp-member',
        role: 'member',
        accessScope: 'write',
        keychainScope: false,
        createdAt: now,
      },
      {
        id: 'totp-personal-read-key',
        workspaceId: 'totp-owner-personal',
        userId: 'totp-reader',
        role: 'member',
        accessScope: 'read',
        keychainScope: true,
        createdAt: now,
      },
    ])
    const personalTotp = await api.apiCreateTotp('totp-owner-personal', {
      secret: 'PERSONAL',
      issuer: 'Personal',
    })
    await expect(api.apiGetTotp('totp-reader', personalTotp.id)).resolves.toMatchObject({
      issuer: 'Personal',
    })
    await expect(api.apiUpdateTotp('totp-member', personalTotp.id, { name: 'Nope' })).rejects.toMatchObject({
      status: 404,
    })
    const ownerActor = {
      userId: 'totp-owner-personal',
      scopes: ['totp:write' as const],
      tokenId: 'owner-totp-tok',
    }
    await expect(
      api.apiUpdateTotp('totp-member', personalTotp.id, { name: 'Nope' }, { actor: ownerActor }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiGetTotp('totp-member', personalTotp.id, { actor: ownerActor }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(api.apiDeleteTotp('totp-member', personalTotp.id)).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      api.apiDeleteTotp('totp-member', personalTotp.id, ownerActor),
    ).rejects.toMatchObject({ status: 403 })
    await expect(api.apiGetTotp('totp-sharer', personalTotp.id)).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetTotp('totp-user', 'totp-hidden-attached')).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetTotp('totp-user', 'totp-hidden-link')).rejects.toMatchObject({
      status: 404,
    })

    await expect(api.apiDeleteTotp('totp-user', 'missing')).rejects.toMatchObject({ status: 404 })
    const deleted = await api.apiDeleteTotp('totp-user', minimal.id)
    expect(deleted).toMatchObject({ deleted: true, trashed: true, success: true })
    await expect(api.apiGetTotp('totp-user', minimal.id)).rejects.toMatchObject({ status: 404 })
    const actorDeleted = await api.apiDeleteTotp('totp-user', onlyIssuer.id, actorRead)
    expect(actorDeleted).toMatchObject({ deleted: true, success: true })
    const agentDelete = await api.apiDeleteTotp(
      'totp-user',
      onlyAccount.id,
      { ...agentActor, scopes: ['totp:write' as const] },
    )
    expect(agentDelete).toMatchObject({ deleted: true, success: true })
  }, 30_000)
})

describe('api-v1 vault items', () => {
  const mek = new Uint8Array(32).fill(9)
  const wrongMek = new Uint8Array(32).fill(3)
  const mekB64 = Buffer.from(mek).toString('base64')

  it('creates, lists, updates, prunes, and deletes vault items', async () => {
    await seedUser('vault-user')
    await seedUser('vault-reader')
    await seedUser('vault-writer')
    await seedUser('vault-outsider')
    await seedUser('vault-personal')
    await seedUser('vault-escrow-owner')
    await seedUser('vault-env')
    await seedUser('vault-key-status')
    await seedWorkspace('vault-ws', 'vault-user')
    await seedWorkspace('vault-personal', 'vault-personal')
    await seedWorkspace('vault-escrow-ws', 'vault-escrow-owner')
    await testDb.insert(schema.workspaceMembers).values([
      {
        id: 'vault-member-reader',
        workspaceId: 'vault-ws',
        userId: 'vault-reader',
        role: 'member',
        accessScope: 'read',
        keychainScope: true,
        createdAt: now,
      },
      {
        id: 'vault-member-writer',
        workspaceId: 'vault-ws',
        userId: 'vault-writer',
        role: 'member',
        accessScope: 'write',
        keychainScope: true,
        createdAt: now,
      },
      {
        id: 'vault-member-escrow-reader',
        workspaceId: 'vault-escrow-ws',
        userId: 'vault-reader',
        role: 'member',
        accessScope: 'read',
        keychainScope: true,
        createdAt: now,
      },
      {
        id: 'vault-personal-reader',
        workspaceId: 'vault-personal',
        userId: 'vault-reader',
        role: 'member',
        accessScope: 'read',
        keychainScope: true,
        createdAt: now,
      },
    ])

    const agentActor = {
      userId: 'vault-user',
      scopes: ['vault:write' as const],
      tokenId: 'vault-agent',
      agentId: 'missing-agent',
    }
    const readActor = {
      userId: 'vault-user',
      scopes: ['vault:read' as const, 'vault:write' as const],
      tokenId: 'vault-tok',
    }

    await expect(
      api.apiCreateVaultItem('vault-user', { name: '   ' }, { mek }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateVaultItem('vault-user', { name: 'No Key' }, { actor: agentActor }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateVaultItem(
        'vault-outsider',
        { name: 'Denied' },
        { mek, workspaceId: 'vault-ws' },
      ),
    ).rejects.toMatchObject({ status: 403 })

    const main = await api.apiCreateVaultItem(
      'vault-user',
      {
        id: 'vault-main',
        name: 'Main Secret',
        username: 'alice',
        password: 'p@ss word',
        url: 'https://example.com',
        notes: 'note line',
        customFields: [
          { label: 'API_KEY', value: 'abc' },
          { key: 'SPACED', value: 'hello world' },
          { name: 'QUOTED', value: '"already quoted"' },
          { label: 'SINGLE', value: "'single quoted'" },
          { label: 'HASH', value: 'a#b' },
          { label: 'EQ', value: 'a=b' },
          { label: '', value: 'skip' },
          'not-an-object',
          null,
        ],
        cardNumber: '4111',
        cardholderName: 'Alice',
        cardExpiry: '12/30',
        cardCVV: '123',
        cardPIN: '9999',
        folderId: 'folder-1',
        isFavorite: true,
        isPinned: true,
        isEnv: true,
        tags: ['alpha', 7, 'beta'],
        itemType: 'login',
      },
      { mek, workspaceId: 'vault-ws' },
    )
    expect(main).toMatchObject({
      id: 'vault-main',
      name: 'Main Secret',
      username: 'alice',
      secret: 'p@ss word',
      password: 'p@ss word',
      url: 'https://example.com',
      notes: 'note line',
      cardNumber: '4111',
      cardholderName: 'Alice',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '9999',
      folderId: 'folder-1',
      isFavorite: true,
      isPinned: true,
      isEnv: true,
      tags: ['alpha', 'beta'],
      itemType: 'login',
      hasSecret: true,
      keyUsed: true,
      projectId: 'vault-ws',
      isWorkspace: true,
    })
    expect(main.envText).toContain('API_KEY=abc')
    expect(main.envText).toContain('SPACED="hello world"')
    expect(main.envText).toContain('QUOTED="already quoted"')
    expect(main.envText).toContain("SINGLE='single quoted'")
    expect(main.envText).toContain('HASH="a#b"')
    expect(main.envText).toContain('EQ="a=b"')

    const encData = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'Enc Data', encrypted_data: 'data1', secret: 'ignored', password: 'ignored' },
      { mek },
    )
    expect(encData.secret).toBe('data1')
    const encData2 = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'Enc Data 2', encryptedData: 'data2' },
      { mek },
    )
    expect(encData2.secret).toBe('data2')
    const secretField = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'Secret Field', secret: 'data3' },
      { mek },
    )
    expect(secretField.secret).toBe('data3')
    const bodyMek = await api.apiCreateVaultItem('vault-user', {
      name: 'Body Mek',
      secret: 'body-secret',
      mek: mekB64,
      type: 'env',
      workspaceId: 'vault-ws',
      isPublic: false,
    })
    expect(bodyMek).toMatchObject({ secret: 'body-secret', itemType: 'env' })

    const noSecret = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'No Secret', username: null, password: null, cardNumber: null },
      { mek },
    )
    expect(noSecret.hasSecret).toBe(false)

    const envPass = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'api key title!', password: 'onlypass' },
      { mek },
    )
    const envPassView = await api.apiGetVaultItem('vault-user', envPass.id, {
      mek,
      format: 'env',
    })
    expect(envPassView.envText).toBe('API_KEY_TITLE=onlypass')
    const envSymbols = await api.apiCreateVaultItem(
      'vault-user',
      { name: '!!!', password: 'symbolpass' },
      { mek },
    )
    const envSymbolsView = await api.apiGetVaultItem('vault-user', envSymbols.id, {
      mek,
      format: 'dotenv',
    })
    expect(envSymbolsView.envText).toBe('SECRET=symbolpass')
    expect(envSymbolsView.format).toBe('env')

    const envRaw = await api.apiCreateVaultItem(
      'vault-user',
      {
        name: 'Raw Env',
        customFields: 'export FOO=bar\n# comment\nbad line',
        password: 'ignored',
      },
      { mek },
    )
    const envRawView = await api.apiGetVaultItem('vault-user', envRaw.id, { mek })
    expect(envRawView.envText).toBe('export FOO=bar\n# comment\nbad line')

    const envObject = await api.apiCreateVaultItem(
      'vault-user',
      {
        name: 'Object Env',
        customFields: { PLAIN: 'value', ' ': 'skip' },
        notes: '# comment\nNOT AN ASSIGNMENT\nA=1\nB="two words"\nC=\'three\'\nexport D=4\n',
        password: 'hidden-fallback',
      },
      { mek },
    )
    const envObjectView = await api.apiGetVaultItem('vault-user', envObject.id, { mek })
    expect(envObjectView.envText).toContain('PLAIN=value')
    expect(envObjectView.envText).toContain('A=1')
    expect(envObjectView.envText).toContain('B="two words"')
    expect(envObjectView.envText).toContain('C=three')
    expect(envObjectView.envText).toContain('D=4')
    expect(envObjectView.envText).not.toContain('hidden-fallback')

    const envNoMatch = await api.apiCreateVaultItem(
      'vault-user',
      {
        name: 'No Match Env',
        customFields: 'not dotenv text',
        notes: '# only comment\nNO EQUALS\nZ=9\n',
      },
      { mek },
    )
    const envNoMatchView = await api.apiGetVaultItem('vault-user', envNoMatch.id, { mek })
    expect(envNoMatchView.envText).toBe('Z=9')

    await expect(api.apiGetVaultItem('vault-user', 'missing')).rejects.toMatchObject({
      status: 404,
    })
    const sealed = await api.apiGetVaultItem('vault-user', main.id, { sealed: true })
    expect(sealed).toMatchObject({
      name: 'Protected Secret',
      username: null,
      url: null,
      hasSecret: true,
      keyUsed: false,
    })
    expect(sealed.sealed).toMatchObject({
      password: expect.any(String),
      cardNumber: expect.any(String),
      notes: expect.any(String),
    })
    const agentView = await api.apiGetVaultItem('vault-user', main.id, { actor: agentActor })
    expect(agentView.name).toBe('Protected Secret')
    const actorView = await api.apiGetVaultItem('vault-user', main.id, {
      mek,
      actor: readActor,
    })
    expect(actorView.name).toBe('Main Secret')

    for (const format of [
      'names',
      'names-only',
      'names_only',
      'env-names',
      'env-names-only',
      'keys',
    ]) {
      const namesView = await api.apiGetVaultItem('vault-user', main.id, { mek, format })
      expect(namesView.format).toBe('names')
      expect(namesView.names).toContain('API_KEY')
      expect(namesView.keys).toEqual(namesView.names)
      expect(namesView.envNames).toEqual(namesView.names)
      expect(namesView.envText).toContain('API_KEY=')
      expect(namesView.locked).toBe(false)
    }
    const ownerNamesLocked = await api.apiGetVaultItem('vault-user', main.id, {
      format: 'names',
    })
    expect(ownerNamesLocked.names).toEqual([])
    expect(ownerNamesLocked.envText).toBe('')
    expect(ownerNamesLocked.locked).toBe(false)

    const readerDefault = await api.apiGetVaultItem('vault-reader', main.id)
    expect(readerDefault.name).toBe('Protected Secret')
    await expect(
      api.apiGetVaultItem('vault-reader', main.id, { format: 'names' }),
    ).rejects.toMatchObject({ status: 403, code: 'owner_key_required' })
    await expect(
      api.apiGetVaultItem('vault-reader', main.id, { format: 'dotenv' }),
    ).rejects.toMatchObject({ status: 403, code: 'owner_key_required' })

    const publicInWs = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'Public In WS', password: 'pubws', isPublic: true },
      { mek, workspaceId: 'vault-ws' },
    )
    const publicInWsReader = await api.apiGetVaultItem('vault-reader', publicInWs.id)
    expect(publicInWsReader.name).toBe('Protected Secret')
    await expect(
      api.apiGetVaultItem('vault-reader', publicInWs.id, { format: 'env' }),
    ).rejects.toMatchObject({ status: 403 })

    const escrowItem = await api.apiCreateVaultItem(
      'vault-escrow-owner',
      {
        name: 'Escrow Item',
        password: 'escrow-pass',
        username: 'escrow-user',
      },
      { workspaceId: 'vault-escrow-ws' },
    )
    expect(escrowItem.name).toBe('Escrow Item')
    const escrowRead = await api.apiGetVaultItem('vault-reader', escrowItem.id)
    expect(escrowRead).toMatchObject({ name: 'Escrow Item', secret: 'escrow-pass' })
    expect(escrowRead.keyUsed).toBe(true)

    const personalItem = await api.apiCreateVaultItem('vault-personal', {
      name: 'Personal Vault Item',
      password: 'personal-pass',
    })
    expect(personalItem.name).toBe('Personal Vault Item')
    const personalList = await api.apiListVaultItems('vault-personal', {
      workspaceId: 'vault-personal',
    })
    expect(personalList.map((item) => item.id)).toContain(personalItem.id)
    const readerPersonalList = await api.apiListVaultItems('vault-reader', {
      workspaceId: 'vault-personal',
    })
    expect(readerPersonalList.map((item) => item.id)).toContain(personalItem.id)

    const listed = await api.apiListVaultItems('vault-user', { mek, workspaceId: 'vault-ws' })
    expect(listed.map((item) => item.id)).toEqual(expect.arrayContaining([main.id, bodyMek.id]))
    const listedNames = await api.apiListVaultItems('vault-user', { mek, format: 'names' })
    const listedMain = listedNames.find((item) => item.id === main.id)
    expect(listedMain).toMatchObject({ format: 'names', locked: false })
    expect(listedMain?.names).toContain('API_KEY')
    const listedSealedNames = await api.apiListVaultItems('vault-user', {
      sealed: true,
      format: 'keys',
      limit: 100,
    })
    const sealedNameItem = listedSealedNames.find((item) => item.id === main.id)
    expect(sealedNameItem).toMatchObject({ format: 'names', locked: true, names: [] })
    const listedNoMek = await api.apiListVaultItems('vault-user', { limit: 100 })
    expect(listedNoMek.length).toBeGreaterThan(0)
    const readerEscrowList = await api.apiListVaultItems('vault-reader', { limit: 100 })
    const escrowListed = readerEscrowList.find((item) => item.id === escrowItem.id)
    expect(escrowListed).toMatchObject({ name: 'Escrow Item', keyUsed: true })

    await expect(
      api.apiUpdateVaultItem('vault-user', 'missing', {}),
    ).rejects.toMatchObject({ status: 404 })
    const updated = await api.apiUpdateVaultItem(
      'vault-user',
      main.id,
      {
        title: 'Renamed Secret',
        itemType: 'env',
        type: 'login',
        folderId: 'folder-2',
        isFavorite: false,
        isPinned: false,
        isEnv: false,
        isPublic: false,
        public: true,
        isGuest: true,
        isShared: true,
        tags: ['x', 1, 'y'],
        username: 'bob',
        password: 'newpass',
        url: 'https://new.example',
        notes: 'new note',
        customFields: { A: '1' },
        cardNumber: '4000',
        cardholderName: 'Bob',
        cardExpiry: '01/31',
        cardCVV: '12',
        cardPIN: '34',
      },
      { mek },
    )
    expect(updated).toMatchObject({
      name: 'Renamed Secret',
      username: 'bob',
      secret: 'newpass',
      url: 'https://new.example',
      notes: 'new note',
      cardNumber: '4000',
      cardholderName: 'Bob',
      cardExpiry: '01/31',
      cardCVV: '12',
      cardPIN: '34',
      itemType: 'env',
      folderId: 'folder-2',
      isFavorite: false,
      isPinned: false,
      isEnv: false,
      tags: ['x', 'y'],
    })
    const updatedPublic = await api.apiUpdateVaultItem(
      'vault-user',
      main.id,
      { secret: 'secret-two', isPublic: false },
      { mek },
    )
    expect(updatedPublic.secret).toBe('secret-two')
    const updatedEncData = await api.apiUpdateVaultItem(
      'vault-user',
      main.id,
      { encrypted_data: 'enc-data-update', tags: 'not-array' },
      { mek },
    )
    expect(updatedEncData.secret).toBe('enc-data-update')
    expect(updatedEncData.tags).toEqual([])
    const updatedMetadataOnly = await api.apiUpdateVaultItem('vault-user', main.id, {
      isFavorite: true,
      isPinned: true,
      isEnv: true,
      isGuest: false,
      isShared: false,
      tags: ['again', 2],
    })
    expect(updatedMetadataOnly.id).toBe(main.id)
    const updatedMetadataExisting = await api.apiUpdateVaultItem('vault-user', main.id, {
      isFavorite: false,
    })
    expect(updatedMetadataExisting.id).toBe(main.id)
    const updatedBodyMek = await api.apiUpdateVaultItem('vault-user', main.id, {
      secret: 'body-mek-updated',
      mek: mekB64,
    })
    expect(updatedBodyMek.secret).toBe('body-mek-updated')

    await testDb.insert(schema.vaultItems).values({
      id: 'vault-legacy',
      userId: 'vault-user',
      title: 'Legacy',
      type: 'login',
      encryptedData: 'legacy-pass',
      metadata: JSON.stringify({
        name: 'Legacy',
        username: 'legacyu',
        password: 'legacy-pass',
        url: 'https://legacy.example',
        notes: 'legacy notes',
        customFields: '{"L":"1"}',
        cardNumber: '111',
        cardholderName: 'LN',
        cardExpiry: '02/30',
        cardCVV: '321',
        cardPIN: '654',
        itemType: 'login',
        tags: ['legacy'],
      }),
      isTrashed: false,
      storageVersion: 1,
      createdAt: now,
      updatedAt: now,
    })
    const migrated = await api.apiUpdateVaultItem(
      'vault-user',
      'vault-legacy',
      { password: 'migrated-pass' },
      { mek },
    )
    expect(migrated).toMatchObject({
      name: 'Legacy',
      username: 'legacyu',
      secret: 'migrated-pass',
      url: 'https://legacy.example',
      notes: 'legacy notes',
      cardNumber: '111',
      cardholderName: 'LN',
      cardExpiry: '02/30',
      cardCVV: '321',
      cardPIN: '654',
      storageVersion: 2,
      tags: ['legacy'],
    })
    await testDb.insert(schema.vaultItems).values({
      id: 'vault-legacy-meta',
      userId: 'vault-user',
      title: 'Legacy Meta',
      type: 'login',
      encryptedData: 'legacy-meta-pass',
      metadata: JSON.stringify({ itemType: 'login', password: 'legacy-meta-pass' }),
      isTrashed: false,
      storageVersion: 1,
      createdAt: now,
      updatedAt: now,
    })
    const legacyMetaUpdated = await api.apiUpdateVaultItem(
      'vault-user',
      'vault-legacy-meta',
      { isFavorite: true },
    )
    expect(legacyMetaUpdated.id).toBe('vault-legacy-meta')
    await testDb.insert(schema.vaultItems).values({
      id: 'vault-legacy-locked',
      userId: 'vault-user',
      title: 'Legacy Locked',
      type: 'login',
      encryptedData: 'aes-gcm:broken',
      metadata: JSON.stringify({ itemType: 'login', password: 'aes-gcm:broken' }),
      isTrashed: false,
      storageVersion: 1,
      createdAt: now,
      updatedAt: now,
    })
    await expect(
      api.apiUpdateVaultItem(
        'vault-user',
        'vault-legacy-locked',
        { password: 'nope' },
        { mek },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'vault_locked' })

    await expect(
      api.apiUpdateVaultItem('vault-reader', main.id, { name: 'No Write' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateVaultItem('vault-writer', main.id, { password: 'no-key' }),
    ).rejects.toMatchObject({ status: 403, code: 'owner_key_required' })
    const writerUpdated = await api.apiUpdateVaultItem(
      'vault-writer',
      main.id,
      { password: 'writer-pass' },
      { mek },
    )
    expect(writerUpdated.secret).toBe('writer-pass')
    await expect(
      api.apiUpdateVaultItem('vault-user', main.id, { password: 'agent-nope' }, { actor: agentActor }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })

    const noEnv = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'No Env', username: 'only' },
      { mek },
    )
    await expect(
      api.apiPruneVaultEnvItem('vault-user', 'missing', { keys: ['A'] }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiPruneVaultEnvItem('vault-user', noEnv.id, { keys: ['X'] }, { mek }),
    ).rejects.toMatchObject({ status: 400 })
    const pruneItem = await api.apiCreateVaultItem(
      'vault-user',
      {
        name: 'Prune Title',
        customFields: [
          { id: 'cf-one', label: 'KEEP', value: '1' },
          { key: 'DROP', value: '2' },
          { name: 'SECRETS_ID', value: 'sid' },
          { label: '', value: 'skip' },
        ],
        notes: '# keep comment\nKEEP=n\nDROP=n\nNOEQUALS\n',
        password: 'prunepass',
      },
      { mek },
    )
    await expect(
      api.apiPruneVaultEnvItem('vault-user', pruneItem.id, {}, { mek }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiPruneVaultEnvItem(
        'vault-user',
        pruneItem.id,
        { keys: ['KEEP'] },
        { mek: wrongMek },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'vault_locked' })
    await expect(
      api.apiPruneVaultEnvItem(
        'vault-user',
        pruneItem.id,
        { keys: ['KEEP'] },
        { actor: agentActor },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiPruneVaultEnvItem('vault-reader', main.id, { keys: ['A'] }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiPruneVaultEnvItem('vault-writer', main.id, { keys: ['A'] }),
    ).rejects.toMatchObject({ status: 403, code: 'owner_key_required' })

    const prunePreview = await api.apiPruneVaultEnvItem(
      'vault-user',
      pruneItem.id,
      { keys: ['KEEP', 'KEEP=value', '', 'SECRETS_ID', '#c', 'KEEP'] },
      { mek },
    )
    expect(prunePreview).toMatchObject({
      id: pruneItem.id,
      name: 'Prune Title',
      dryRun: true,
      applied: false,
      kept: ['KEEP'],
      removed: ['DROP'],
      keptCount: 1,
      removedCount: 1,
      sampleCount: 1,
      totalBefore: 2,
    })
    const pruneApplied = await api.apiPruneVaultEnvItem(
      'vault-user',
      pruneItem.id,
      { keys: ['KEEP'], apply: true },
      { mek },
    )
    expect(pruneApplied).toMatchObject({ dryRun: false, applied: true, kept: ['KEEP'] })
    const prunedView = await api.apiGetVaultItem('vault-user', pruneItem.id, { mek })
    expect(prunedView.customFields).toContain('KEEP')
    expect(prunedView.customFields).not.toContain('DROP')
    expect(prunedView.notes).toContain('# keep comment')
    expect(prunedView.notes).toContain('KEEP=n')
    expect(prunedView.notes).not.toContain('DROP=n')
    expect(prunedView.notes).toContain('NOEQUALS')
    expect(prunedView.secret).toBe('prunepass')
    const pruneEmptyApplied = await api.apiPruneVaultEnvItem(
      'vault-user',
      pruneItem.id,
      { sampleKeys: 'NOT_PRESENT\n# comment\n', dryRun: false },
      { mek },
    )
    expect(pruneEmptyApplied).toMatchObject({ kept: [], removed: ['KEEP'] })
    const prunedEmptyView = await api.apiGetVaultItem('vault-user', pruneItem.id, { mek })
    expect(prunedEmptyView.customFields ?? null).toBeNull()

    const passwordPrune = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'PASS_ONLY', password: 'secretval' },
      { mek },
    )
    const passwordPruneApplied = await api.apiPruneVaultEnvItem(
      'vault-user',
      passwordPrune.id,
      { keys: 'PASS_ONLY=1\n', apply: true },
      { mek, actor: readActor },
    )
    expect(passwordPruneApplied).toMatchObject({ kept: ['PASS_ONLY'], removed: [] })
    const passwordPrunedView = await api.apiGetVaultItem('vault-user', passwordPrune.id, { mek })
    expect(passwordPrunedView.secret).toBeUndefined()

    const sourcePrune = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'SOURCE_PRUNE', password: 'sourceval' },
      { mek },
    )
    await api.apiPruneVaultEnvItem(
      'vault-user',
      sourcePrune.id,
      { keys: ['SOURCE_PRUNE'], apply: true },
      { mek, source: 'worker' },
    )

    await expect(
      api.apiDeleteVaultItem('vault-user', 'missing'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiDeleteVaultItem('vault-reader', main.id),
    ).rejects.toMatchObject({ status: 403 })
    const toDelete = await api.apiCreateVaultItem(
      'vault-user',
      { name: 'Delete Me', password: 'bye' },
      { mek },
    )
    const deleted = await api.apiDeleteVaultItem('vault-user', toDelete.id)
    expect(deleted).toMatchObject({ id: toDelete.id, deleted: true, success: true })
    await expect(api.apiGetVaultItem('vault-user', toDelete.id)).rejects.toMatchObject({
      status: 404,
    })
    const deletedByWriter = await api.apiDeleteVaultItem('vault-writer', main.id)
    expect(deletedByWriter.success).toBe(true)

    const statusBefore = await api.apiVaultKeychainStatus('vault-key-status')
    expect(statusBefore).toMatchObject({ managedEnabled: true, managedAvailable: false, personalKeychain: false, mode: 'none' })
    await api.apiCreateVaultItem('vault-key-status', { name: 'Provision Me' })
    const statusManaged = await api.apiVaultKeychainStatus('vault-key-status')
    expect(statusManaged).toMatchObject({ managedEnabled: true, managedAvailable: true, personalKeychain: false, mode: 'managed' })
    await testDb.insert(schema.keychain).values({
      id: 'vault-keychain-status',
      userId: 'vault-key-status',
      account: 'vault-key-status',
      type: 'password',
      encryptedPayload: 'wrapped',
      nonce: 'nonce',
      metadata: JSON.stringify({ salt: 'salt' }),
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.convenienceSettings).values({
      userId: 'vault-key-status',
      enabled: false,
      createdAt: now,
      updatedAt: now,
    })
    const statusPersonal = await api.apiVaultKeychainStatus('vault-key-status')
    expect(statusPersonal).toMatchObject({ managedEnabled: false, managedAvailable: false, personalKeychain: true, mode: 'personal' })

    await seedUser('unlock-user')
    await expect(api.apiUnlockVault('unlock-user')).rejects.toMatchObject({ status: 404 })
    await seedUser('unlock-argon-nonce')
    await seedUser('unlock-argon-string')
    await seedUser('unlock-pbkdf')
    await seedUser('unlock-null')
    await seedUser('unlock-passkey')
    await testDb.insert(schema.keychain).values([
      {
        id: 'unlock-argon-nonce-row',
        userId: 'unlock-argon-nonce',
        account: 'unlock-argon-nonce',
        type: 'password',
        encryptedPayload: 'wrapped1',
        nonce: 'A'.repeat(32),
        metadata: JSON.stringify({ params: { algo: 'Argon2id' } }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'unlock-argon-string-row',
        userId: 'unlock-argon-string',
        account: 'unlock-argon-string',
        type: 'password',
        encryptedPayload: 'wrapped2',
        nonce: null,
        metadata: JSON.stringify({ salt: 'salt-meta', params: 'Argon2id-variant' }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'unlock-pbkdf-row',
        userId: 'unlock-pbkdf',
        account: 'unlock-pbkdf',
        type: 'password',
        encryptedPayload: 'wrapped3',
        nonce: null,
        metadata: JSON.stringify({ salt: 'plain-salt', params: { algo: 'PBKDF2', t: 1 } }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'unlock-null-row',
        userId: 'unlock-null',
        account: 'unlock-null',
        type: 'password',
        encryptedPayload: 'wrapped4',
        nonce: null,
        metadata: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'unlock-passkey-row',
        userId: 'unlock-passkey',
        account: 'unlock-passkey',
        type: 'passkey',
        encryptedPayload: 'wrapped5',
        nonce: null,
        metadata: null,
        createdAt: now,
        updatedAt: now,
      },
    ])
    expect(await api.apiUnlockVault('unlock-argon-nonce')).toMatchObject({
      success: true,
      unlocked: false,
      isArgon: true,
      keychain: { wrappedKey: 'wrapped1', salt: 'A'.repeat(32), isArgon: true },
    })
    expect(await api.apiUnlockVault('unlock-argon-string')).toMatchObject({
      isArgon: true,
      keychain: { wrappedKey: 'wrapped2', salt: 'salt-meta', params: 'Argon2id-variant', isArgon: true },
    })
    expect(await api.apiUnlockVault('unlock-pbkdf')).toMatchObject({
      isArgon: false,
      keychain: { wrappedKey: 'wrapped3', salt: 'plain-salt', isArgon: false },
    })
    expect(await api.apiUnlockVault('unlock-null')).toMatchObject({
      isArgon: false,
      keychain: { wrappedKey: 'wrapped4', salt: '', params: null, isArgon: false },
    })
    await expect(api.apiUnlockVault('unlock-passkey')).rejects.toMatchObject({ status: 404 })
  }, 30_000)
})

describe('api-v1 public vault shares', () => {
  const shareMek = new Uint8Array(32).fill(7)
  const shareKey = Buffer.from(shareMek).toString('base64')

  it('serves public vault items with share keys and suspension', async () => {
    await seedUser('vault-public')
    const pub = await api.apiCreateVaultItem(
      'vault-public',
      {
        id: 'vault-pub-main',
        name: 'Public Secret',
        username: 'pubu',
        password: 'pubpass',
        url: 'https://pub.example',
        notes: 'pub note',
        customFields: [{ label: 'PUB_KEY', value: 'pubval' }],
        cardNumber: '4000',
        cardholderName: 'P U B',
        cardExpiry: '11/29',
        cardCVV: '777',
        cardPIN: '8888',
        isPublic: true,
        tags: ['pub'],
      },
      { mek: shareMek },
    )
    const pubGuest = await api.apiCreateVaultItem(
      'vault-public',
      { name: 'Guest Secret', secret: 'guestpass', isGuest: true },
      { mek: shareMek },
    )
    const pubShared = await api.apiCreateVaultItem(
      'vault-public',
      { name: 'Shared Secret', password: 'sharedpass', isShared: true },
      { mek: shareMek },
    )
    const pubFlag = await api.apiCreateVaultItem(
      'vault-public',
      { name: 'Public Flag Secret', password: 'flagpass', public: true },
      { mek: shareMek },
    )
    const privateItem = await api.apiCreateVaultItem(
      'vault-public',
      { name: 'Private Secret', password: 'privatepass' },
      { mek: shareMek },
    )

    await expect(api.apiGetPublicVaultItem('missing')).rejects.toMatchObject({ status: 404 })
    await expect(api.apiGetPublicVaultItem(privateItem.id)).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetPublicVaultItem('https://kylrix.tech/vault/public'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(api.apiGetPublicVaultItem('abc#key')).rejects.toMatchObject({ status: 404 })

    const sealed = await api.apiGetPublicVaultItem(pub.id)
    expect(sealed).toMatchObject({
      id: pub.id,
      name: 'Protected Secret',
      itemType: 'login',
      isPublic: true,
      hasSecret: true,
      envText: null,
      keyUsed: false,
    })
    expect(sealed.sealed).toMatchObject({
      name: expect.any(String),
      password: expect.any(String),
      cardNumber: expect.any(String),
    })
    expect((await api.apiGetPublicVaultItem(pubGuest.id)).name).toBe('Protected Secret')
    expect((await api.apiGetPublicVaultItem(pubShared.id)).name).toBe('Protected Secret')
    expect((await api.apiGetPublicVaultItem(pubFlag.id)).name).toBe('Protected Secret')
    await expect(
      api.apiGetPublicVaultItem(pub.id, { format: 'names' }),
    ).rejects.toMatchObject({ status: 403, code: 'share_key_required' })
    await expect(
      api.apiGetPublicVaultItem(pub.id, { shareKey: 'not-a-key' }),
    ).rejects.toMatchObject({ status: 400 })

    const shared = await api.apiGetPublicVaultItem(`${pub.id}#${shareKey}`)
    expect(shared).toMatchObject({
      id: pub.id,
      name: 'Public Secret',
      itemType: 'login',
      username: 'pubu',
      url: 'https://pub.example',
      secret: 'pubpass',
      password: 'pubpass',
      notes: 'pub note',
      cardNumber: '4000',
      cardholderName: 'P U B',
      cardExpiry: '11/29',
      cardCVV: '777',
      cardPIN: '8888',
      isPublic: true,
      format: null,
      keyUsed: true,
      hasSecret: true,
    })
    expect(shared.customFields).toContain('PUB_KEY')
    expect(shared.envText).toContain('PUB_KEY=pubval')
    const slashShared = await api.apiGetPublicVaultItem(`${pub.id}/${shareKey}`)
    expect(slashShared.name).toBe('Public Secret')
    const optionShared = await api.apiGetPublicVaultItem(`${pub.id}#bad`, {
      shareKey,
    })
    expect(optionShared.name).toBe('Public Secret')
    const named = await api.apiGetPublicVaultItem(pub.id, {
      shareKey,
      format: 'names',
    })
    expect(named).toMatchObject({
      format: 'names',
      isEnv: true,
      keyUsed: true,
      locked: false,
      names: ['PUB_KEY'],
      keys: ['PUB_KEY'],
      envNames: ['PUB_KEY'],
      envText: 'PUB_KEY=',
    })
    const envView = await api.apiGetPublicVaultItem(pub.id, {
      shareKey,
      format: 'env',
      pure: true,
    })
    expect(envView).toMatchObject({ format: 'env', keyUsed: true })
    expect(envView.envText).toContain('PUB_KEY=pubval')

    await testDb.insert(schema.vaultItems).values([
      {
        id: 'vault-pub-legacy',
        userId: 'vault-public',
        title: 'Legacy Public',
        type: 'env',
        encryptedData: 'legacyplain',
        metadata: JSON.stringify({
          isPublic: true,
          name: 'Legacy Public',
          password: 'legacyplain',
          username: 'legacyu',
          customFields: 'K=V',
        }),
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'vault-pub-empty',
        userId: 'vault-public',
        title: 'Empty Legacy',
        type: '',
        encryptedData: '',
        metadata: JSON.stringify({ isPublic: true }),
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
    ])
    const legacyPublic = await api.apiGetPublicVaultItem('vault-pub-legacy', { shareKey })
    expect(legacyPublic).toMatchObject({
      name: 'Legacy Public',
      itemType: 'env',
      username: 'legacyu',
      secret: 'legacyplain',
      hasSecret: true,
      keyUsed: true,
    })
    expect(legacyPublic.envText).toBe('K=V')
    const emptyPublic = await api.apiGetPublicVaultItem('vault-pub-empty', { shareKey })
    expect(emptyPublic).toMatchObject({
      name: 'Empty Legacy',
      itemType: 'login',
      hasSecret: false,
      keyUsed: true,
    })

    const { sealFields, VAULT_ENCRYPTED_FIELDS } = await import('../lib/vault-crypto')
    const { workspaceObjectAadsForMeta } = await import('../lib/workspace-keys')
    const wsMeta = {
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-aad',
      keyId: 'key-aad',
      keyEpoch: 3,
      keyAadVersion: 2,
    }
    const aads = workspaceObjectAadsForMeta(
      { workspaceId: 'ws-aad', workspaceKeyId: 'key-aad', epoch: 3, version: 2 },
      'vault-pub-aad',
    )
    const aadSealed = await sealFields(
      { name: 'AAD Secret', password: 'aadpass', username: 'aadu' },
      VAULT_ENCRYPTED_FIELDS,
      shareMek,
      undefined,
      aads.dataAad,
    )
    await testDb.insert(schema.vaultItems).values({
      id: 'vault-pub-aad',
      userId: 'vault-public',
      title: aadSealed.encryptedFields.name ?? 'AAD Secret',
      type: 'login',
      encryptedData: '',
      metadata: JSON.stringify({
        ...wsMeta,
        isPublic: true,
        itemType: 'login',
        dek: aadSealed.wrappedDek,
      }),
      username: aadSealed.encryptedFields.username ?? null,
      password: aadSealed.encryptedFields.password ?? null,
      isTrashed: false,
      storageVersion: 2,
      createdAt: now,
      updatedAt: now,
    })
    const aadPublic = await api.apiGetPublicVaultItem('vault-pub-aad', { shareKey })
    expect(aadPublic).toMatchObject({
      name: 'AAD Secret',
      username: 'aadu',
      secret: 'aadpass',
    })

    await client.execute({
      sql: 'UPDATE vault_items SET public_suspended = 1 WHERE id = ?',
      args: [pub.id],
    })
    await expect(api.apiGetPublicVaultItem(pub.id)).rejects.toMatchObject({
      status: 410,
      code: 'public_item_suspended',
    })
  })
})

async function seedSubscription(userId: string, tier = 'pro') {
  await testDb.insert(schema.subscriptions).values({
    id: `sub-${userId}`,
    userId,
    tier,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    currentPeriodEnd: '2099-01-01T00:00:00.000Z',
  })
  const { invalidateUserPlanContext } = await import('./billing/entitlements')
  invalidateUserPlanContext(userId)
}

async function seedWorkspaceMember(
  workspaceId: string,
  userId: string,
  overrides: Partial<typeof schema.workspaceMembers.$inferInsert> = {},
) {
  await testDb.insert(schema.workspaceMembers).values({
    id: `wm-${workspaceId}-${userId}`,
    workspaceId,
    userId,
    role: 'member',
    accessScope: 'write',
    keychainScope: false,
    createdAt: now,
    ...overrides,
  })
}

describe('api-v1 workspace management', () => {
  it('reads, updates, deletes, and attaches workspace objects', async () => {
    for (const id of [
      'ws-owner',
      'ws-admin',
      'ws-member',
      'ws-reader',
      'ws-outsider',
      'ws-other',
      'ws-personal',
      'ws-personal-null',
    ]) {
      await seedUser(id)
    }
    await seedSubscription('ws-owner')
    await seedWorkspace('ws-main', 'ws-owner', { description: 'Main desc', isPublic: true })
    await seedWorkspace('ws-other', 'ws-other')
    await seedWorkspace('ws-nodesc', 'ws-owner', { description: null, isPublic: false })
    await seedWorkspace('ws-main2', 'ws-owner')
    await seedWorkspace('ws-personal', 'ws-personal')
    await seedWorkspace('ws-personal-null', 'ws-personal-null', { ownerId: null })
    await seedWorkspaceMember('ws-main', 'ws-admin', {
      role: 'admin',
      accessScope: 'write',
      keychainScope: false,
    })
    await seedWorkspaceMember('ws-main', 'ws-member', {
      role: 'member',
      accessScope: 'write',
      keychainScope: true,
    })
    await seedWorkspaceMember('ws-main', 'ws-reader', {
      role: 'member',
      accessScope: 'read',
      keychainScope: false,
    })

    await expect(api.apiGetWorkspace('ws-owner', 'missing-ws')).rejects.toMatchObject({
      status: 404,
    })
    expect(await api.apiGetWorkspace('ws-owner', 'ws-main')).toMatchObject({
      id: 'ws-main',
      name: 'Workspace ws-main',
      title: 'Workspace ws-main',
      description: 'Main desc',
      summary: 'Main desc',
      isAgentic: false,
      isPublic: true,
      visibility: 'public',
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
    })
    expect(await api.apiGetWorkspace('ws-owner', 'ws-nodesc')).toMatchObject({
      description: '',
      summary: '',
      isPublic: false,
      visibility: 'private',
    })
    expect(await api.apiGetWorkspace('ws-reader', 'ws-main')).toMatchObject({
      role: 'member',
      scope: 'read',
      keychainScope: false,
    })
    expect(await api.apiGetWorkspace('ws-member', 'ws-main')).toMatchObject({
      role: 'member',
      scope: 'write',
      keychainScope: true,
    })
    await expect(api.apiGetWorkspace('ws-outsider', 'ws-main')).rejects.toMatchObject({
      status: 404,
    })

    const ownerActor = {
      userId: 'ws-owner',
      scopes: ['workspaces:write' as const],
      tokenId: 'ws-owner-tok',
    }
    const outsiderActor = {
      userId: 'ws-outsider',
      scopes: ['workspaces:write' as const],
      tokenId: 'ws-outsider-tok',
    }
    expect(await api.apiGetWorkspace('ws-owner', 'ws-main', ownerActor)).toMatchObject({
      id: 'ws-main',
    })
    await expect(
      api.apiGetWorkspace('ws-outsider', 'ws-main', outsiderActor),
    ).rejects.toMatchObject({ status: 404 })

    await expect(
      api.apiUpdateWorkspace('ws-owner', 'missing-ws', {}, ownerActor),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateWorkspace('ws-outsider', 'ws-main', {}, outsiderActor),
    ).rejects.toMatchObject({
      status: 403,
      message: 'You do not have access to this workspace',
    })
    await expect(api.apiUpdateWorkspace('ws-reader', 'ws-main', {})).rejects.toMatchObject({
      status: 403,
      message: 'Only workspace admins can update this workspace',
    })
    await expect(
      api.apiUpdateWorkspace('ws-owner', 'ws-main', { name: '   ' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiUpdateWorkspace('ws-owner', 'ws-main', { title: '' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiUpdateWorkspace('ws-owner', 'ws-main', { visibility: 'secret' }),
    ).rejects.toMatchObject({ status: 400 })

    expect(await api.apiUpdateWorkspace('ws-owner', 'ws-main', { name: 'Renamed' })).toMatchObject({
      name: 'Renamed',
      title: 'Renamed',
    })
    expect(
      await api.apiUpdateWorkspace('ws-owner', 'ws-main', {
        title: 'Title Renamed',
        description: 'New desc',
      }),
    ).toMatchObject({ name: 'Title Renamed', title: 'Title Renamed', description: 'New desc' })
    expect(
      await api.apiUpdateWorkspace('ws-owner', 'ws-main', { summary: 'Summary desc' }),
    ).toMatchObject({ description: 'Summary desc', summary: 'Summary desc' })
    expect(
      await api.apiUpdateWorkspace('ws-owner', 'ws-main', { visibility: 'TEAM' }),
    ).toMatchObject({ isPublic: false, visibility: 'private' })
    expect(
      await api.apiUpdateWorkspace('ws-admin', 'ws-main', { visibility: 'public' }),
    ).toMatchObject({ isPublic: true, visibility: 'public' })
    expect(
      await api.apiUpdateWorkspace('ws-owner', 'ws-main', { visibility: 'private' }),
    ).toMatchObject({ isPublic: false, visibility: 'private' })
    expect(
      await api.apiUpdateWorkspace(
        'ws-owner',
        'ws-main',
        { description: 'Actor desc' },
        ownerActor,
      ),
    ).toMatchObject({ description: 'Actor desc' })

    await expect(api.apiDeleteWorkspace('ws-owner', 'missing-ws')).rejects.toMatchObject({
      status: 403,
    })
    await expect(api.apiDeleteWorkspace('ws-admin', 'ws-main')).rejects.toMatchObject({
      status: 403,
    })
    await expect(api.apiDeleteWorkspace('ws-personal', 'ws-personal')).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      api.apiDeleteWorkspace('ws-personal-null', 'ws-personal-null'),
    ).rejects.toMatchObject({ status: 400 })

    await seedWorkspace('ws-del', 'ws-owner')
    await seedWorkspaceMember('ws-del', 'ws-owner', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspaceMember('ws-del', 'ws-member')
    await testDb.insert(schema.workspaceScopedInvites).values({
      id: 'inv-del',
      workspaceId: 'ws-del',
      code: 'code-del',
      label: null,
      accessScope: 'read',
      keychainScope: false,
      createdBy: 'ws-owner',
      createdAt: now,
      updatedAt: now,
    })
    expect(await api.apiDeleteWorkspace('ws-owner', 'ws-del')).toEqual({
      id: 'ws-del',
      deleted: true,
      success: true,
    })
    await expect(api.apiGetWorkspace('ws-owner', 'ws-del')).rejects.toMatchObject({
      status: 404,
    })

    await expect(
      api.apiAttachWorkspaceObject('ws-outsider', 'ws-main', {
        entityKind: 'idea',
        entityId: 'x',
      }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'missing-ws', {
        entityKind: 'idea',
        entityId: 'x',
      }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {})).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', { kind: 'idea' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', { kind: 'custom', id: 'x' }),
    ).rejects.toMatchObject({ status: 400 })

    for (const [kind, id] of [
      ['idea', 'missing-idea'],
      ['goal', 'missing-goal'],
      ['event', 'missing-event'],
      ['form', 'missing-form'],
      ['vault', 'missing-vault'],
      ['totp', 'missing-totp'],
    ]) {
      await expect(
        api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
          entityKind: kind,
          entityId: id,
        }),
      ).rejects.toMatchObject({ status: 404 })
    }

    await seedIdea('ws-att-idea', 'ws-owner', { workspaceId: 'ws-main', isTrashed: false })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'idea',
        entityId: 'ws-att-idea',
      }),
    ).resolves.toMatchObject({
      workspaceId: 'ws-main',
      entityKind: 'idea',
      entityId: 'ws-att-idea',
      attached: true,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'idea',
        entityId: 'ws-att-idea',
      }),
    ).resolves.toMatchObject({ alreadyAttached: true })

    await seedIdea('ws-att-idea-other', 'ws-other', {
      workspaceId: 'ws-other',
      isTrashed: false,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'idea',
        entityId: 'ws-att-idea-other',
      }),
    ).rejects.toMatchObject({ status: 403 })

    await seedGoal('ws-att-goal', 'ws-owner', { isTrashed: false })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'goal',
        entityId: 'ws-att-goal',
      }),
    ).resolves.toMatchObject({ entityKind: 'goal', attached: true })
    await seedGoal('ws-att-goal-other', 'ws-other', { isTrashed: false })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'goal',
        entityId: 'ws-att-goal-other',
      }),
    ).rejects.toMatchObject({ status: 403 })

    await seedEvent('ws-att-event', 'ws-owner')
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'event',
        entityId: 'ws-att-event',
      }),
    ).resolves.toMatchObject({ entityKind: 'event', attached: true })

    await testDb.insert(schema.forms).values({
      id: 'ws-att-form',
      userId: 'ws-owner',
      title: 'Attach Form',
      schemaJson: '[]',
      createdAt: now,
      updatedAt: now,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'form',
        entityId: 'ws-att-form',
      }),
    ).resolves.toMatchObject({ entityKind: 'form', attached: true })

    await testDb.insert(schema.vaultItems).values({
      id: 'ws-att-vault',
      userId: 'ws-owner',
      title: 'Attach Vault',
      type: 'login',
      encryptedData: 'x',
      isTrashed: false,
      createdAt: now,
      updatedAt: now,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'credential',
        entityId: 'ws-att-vault',
      }),
    ).resolves.toMatchObject({ entityKind: 'credential', attached: true })

    await testDb.insert(schema.totpSecrets).values({
      id: 'ws-att-totp',
      userId: 'ws-owner',
      account: 'attach-totp',
      encryptedSecret: 'x',
      isTrashed: false,
      createdAt: now,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'totp',
        entityId: 'ws-att-totp',
      }),
    ).resolves.toMatchObject({ entityKind: 'totp', attached: true })

    await testDb.insert(schema.totpSecrets).values({
      id: 'ws-att-totp-other',
      userId: 'ws-other',
      account: 'attach-other',
      encryptedSecret: 'x',
      isTrashed: false,
      createdAt: now,
    })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main', {
        entityKind: 'totp',
        entityId: 'ws-att-totp-other',
      }),
    ).rejects.toMatchObject({ status: 403 })

    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'ws-att-totp-link-true',
        userId: 'ws-other',
        account: 'attach-link-true',
        encryptedSecret: 'x',
        isTrashed: false,
        createdAt: now,
      },
      {
        id: 'ws-att-totp-link-false',
        userId: 'ws-other',
        account: 'attach-link-false',
        encryptedSecret: 'x',
        isTrashed: false,
        createdAt: now,
      },
    ])
    await testDb.insert(schema.workspaceObjects).values([
      {
        id: 'wo-totp-link-true',
        workspaceId: 'ws-main',
        entityKind: 'totp',
        entityId: 'ws-att-totp-link-true',
        userId: 'ws-other',
        createdAt: now,
      },
      {
        id: 'wo-totp-link-false',
        workspaceId: 'ws-other',
        entityKind: 'totp',
        entityId: 'ws-att-totp-link-false',
        userId: 'ws-other',
        createdAt: now,
      },
    ])
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main2', {
        entityKind: 'totp',
        entityId: 'ws-att-totp-link-true',
      }),
    ).resolves.toMatchObject({ workspaceId: 'ws-main2', attached: true })
    await expect(
      api.apiAttachWorkspaceObject('ws-owner', 'ws-main2', {
        entityKind: 'totp',
        entityId: 'ws-att-totp-link-false',
      }),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('lists, adds, updates, and removes workspace collaborators', async () => {
    await seedUser('wc-owner', { username: 'wc-owner-name', name: 'Owner' })
    await seedSubscription('wc-owner')
    await seedUser('wc-admin', { username: 'wc-admin-name' })
    await seedUser('wc-admin2', { username: 'wc-admin2-name' })
    await seedUser('wc-roleowner', { username: 'wc-roleowner-name' })
    await seedUser('wc-member', { username: 'wc-member-name' })
    await seedUser('wc-reader')
    await seedUser('wc-outside')
    await seedUser('wc-invitee', {
      email: 'invitee@example.com',
      username: 'invitee',
      displayUsername: 'Invitee Name',
      name: 'Invitee',
    })
    await seedUser('wc-invitee2', {
      email: 'invitee2@example.com',
      username: null,
      displayUsername: 'Profile Invitee',
      name: 'Invitee Two',
    })
    await seedUser('wc-adminself')
    await seedUser('wc-free')
    await testDb.insert(schema.profiles).values({
      id: 'prof-wc-invitee2',
      userId: 'wc-invitee2',
      username: 'profileuser',
    })

    await seedWorkspace('wc-list-ws', 'wc-owner')
    await seedWorkspaceMember('wc-list-ws', 'wc-owner', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspaceMember('wc-list-ws', 'wc-admin', {
      role: 'admin',
      accessScope: 'read',
      keychainScope: false,
    })
    await seedWorkspaceMember('wc-list-ws', 'wc-admin2', {
      role: 'member',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspaceMember('wc-list-ws', 'wc-member', {
      role: 'member',
      accessScope: 'write',
      keychainScope: true,
    })
    await seedWorkspaceMember('wc-list-ws', 'wc-reader', {
      role: 'member',
      accessScope: 'read',
      keychainScope: false,
    })
    await seedWorkspaceMember('wc-list-ws', 'wc-roleowner', {
      role: 'owner',
      accessScope: 'read',
      keychainScope: false,
    })

    await expect(
      api.apiListWorkspaceCollaborators('wc-outside', 'wc-list-ws'),
    ).rejects.toMatchObject({ status: 404 })
    const collaborators = await api.apiListWorkspaceCollaborators('wc-owner', 'wc-list-ws')
    const byId = new Map(collaborators.map((item) => [item.userId, item]))
    expect(byId.get('wc-owner')).toMatchObject({
      email: 'wc-owner@example.com',
      username: 'wc-owner-name',
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
      isYou: true,
    })
    expect(byId.get('wc-admin')).toMatchObject({
      role: 'admin',
      scope: 'admin',
      keychainScope: false,
    })
    expect(byId.get('wc-admin2')).toMatchObject({
      role: 'member',
      scope: 'admin',
      keychainScope: true,
    })
    expect(byId.get('wc-member')).toMatchObject({
      role: 'member',
      scope: 'write',
      keychainScope: true,
    })
    expect(byId.get('wc-reader')).toMatchObject({
      email: 'wc-reader@example.com',
      username: null,
      role: 'member',
      scope: 'read',
      keychainScope: false,
    })
    expect(byId.get('wc-roleowner')).toMatchObject({
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
    })

    const readerView = await api.apiListWorkspaceCollaborators('wc-reader', 'wc-list-ws')
    const readerSelf = readerView.find((item) => item.userId === 'wc-reader')
    const readerOther = readerView.find((item) => item.userId === 'wc-owner')
    expect(readerSelf).toMatchObject({
      email: 'wc-reader@example.com',
      username: null,
      isYou: true,
      scope: 'read',
    })
    expect(readerOther).toMatchObject({ email: null, username: null, isYou: false })

    await seedWorkspace('wc-legacy', 'wc-owner', { keyScheme: 'legacy' })
    await seedWorkspace('wc-ops-ws', 'wc-owner')
    await seedWorkspaceMember('wc-ops-ws', 'wc-owner', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspace('wc-addwrite-ws', 'wc-owner')
    await seedWorkspaceMember('wc-addwrite-ws', 'wc-owner', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspace('wc-scope-ws', 'wc-owner')
    await seedWorkspaceMember('wc-scope-ws', 'wc-owner', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspaceMember('wc-scope-ws', 'wc-admin2', {
      role: 'member',
      accessScope: 'admin',
      keychainScope: false,
    })
    await seedWorkspace('wc-self-ws', 'wc-owner')
    await seedWorkspaceMember('wc-self-ws', 'wc-owner', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspaceMember('wc-self-ws', 'wc-adminself', {
      role: 'admin',
      accessScope: 'admin',
      keychainScope: true,
    })
    await testDb.insert(schema.workspaceKeys).values({
      id: 'wk-wc-self',
      workspaceId: 'wc-self-ws',
      epoch: 1,
      status: 'active',
      createdAt: now,
    })
    await seedWorkspace('wc-free-ws', 'wc-free')
    await seedWorkspaceMember('wc-free-ws', 'wc-free', {
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspaceMember('wc-free-ws', 'wc-member')

    await expect(
      api.apiAddWorkspaceCollaborator('wc-reader', 'wc-list-ws', { identifier: 'x' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-owner', 'wc-legacy', {
        identifier: 'invitee@example.com',
      }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', { identifier: '   ' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', {
        identifier: 'nobody@example.com',
      }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', {
        identifier: 'wc-owner-name',
      }),
    ).rejects.toMatchObject({ status: 400 })

    expect(
      await api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', {
        email: 'invitee@example.com',
        permission: 'viewer',
      }),
    ).toMatchObject({
      userId: 'wc-invitee',
      email: 'invitee@example.com',
      username: 'invitee',
      role: 'member',
      scope: 'read',
      keychainScope: false,
      isYou: false,
    })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', {
        email: 'invitee@example.com',
      }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', {
        username: 'profileuser',
        scope: 'admin',
        keychainScope: true,
      }),
    ).rejects.toThrow(/no active workspace key/)

    await testDb.insert(schema.workspaceKeys).values({
      id: 'wk-wc-ops',
      workspaceId: 'wc-ops-ws',
      epoch: 1,
      status: 'active',
      createdAt: now,
    })
    expect(
      await api.apiAddWorkspaceCollaborator('wc-owner', 'wc-ops-ws', {
        username: 'profileuser',
        scope: 'admin',
        keychainScope: true,
      }),
    ).toMatchObject({
      userId: 'wc-invitee2',
      username: 'profileuser',
      role: 'admin',
      scope: 'admin',
      keychainScope: true,
      isYou: false,
    })
    expect(
      await api.apiAddWorkspaceCollaborator('wc-owner', 'wc-addwrite-ws', {
        userId: 'wc-invitee',
        keychainScope: false,
      }),
    ).toMatchObject({
      userId: 'wc-invitee',
      role: 'member',
      scope: 'write',
      keychainScope: false,
    })
    await expect(
      api.apiAddWorkspaceCollaborator('wc-free', 'wc-free-ws', {
        identifier: 'invitee@example.com',
      }),
    ).rejects.toMatchObject({ status: 402, code: 'workspace_seat_limit' })

    await expect(
      api.apiUpdateWorkspaceCollaborator('wc-reader', 'wc-ops-ws', 'wc-invitee', {}),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-legacy', 'wc-invitee', {}),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-owner', {}),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-outside', {}),
    ).rejects.toMatchObject({ status: 404 })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {}),
    ).toMatchObject({
      scope: 'read',
      keychainScope: false,
      role: 'member',
      username: 'invitee',
      isYou: false,
    })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        accessScope: 'editor',
        keychain_scope: true,
      }),
    ).toMatchObject({ scope: 'write', keychainScope: true, role: 'member' })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        access_scope: 'admin',
        keychain: false,
      }),
    ).toMatchObject({ scope: 'admin', keychainScope: false, role: 'admin' })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        permission: 'viewer',
        keychainScope: false,
      }),
    ).toMatchObject({ scope: 'read', keychainScope: false, role: 'member' })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        role: 'write',
      }),
    ).toMatchObject({ scope: 'write', role: 'member' })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        scope: null,
      }),
    ).toMatchObject({ scope: 'write', role: 'member' })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        scope: '',
      }),
    ).toMatchObject({ scope: 'write' })
    await expect(
      api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee', {
        scope: 'super',
      }),
    ).rejects.toMatchObject({ status: 400 })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee2', {}),
    ).toMatchObject({ scope: 'admin', role: 'admin', username: null, isYou: false })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-owner', 'wc-scope-ws', 'wc-admin2', {}),
    ).toMatchObject({ scope: 'admin', role: 'admin' })
    expect(
      await api.apiUpdateWorkspaceCollaborator('wc-adminself', 'wc-self-ws', 'wc-adminself', {
        scope: 'write',
      }),
    ).toMatchObject({ isYou: true, scope: 'write', role: 'member' })

    await expect(
      api.apiRemoveWorkspaceCollaborator('wc-reader', 'wc-ops-ws', 'wc-invitee'),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiRemoveWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-owner'),
    ).rejects.toMatchObject({ status: 400 })
    expect(
      await api.apiRemoveWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-outside'),
    ).toEqual({ userId: 'wc-outside', removed: true, success: true })
    expect(
      await api.apiRemoveWorkspaceCollaborator('wc-owner', 'wc-ops-ws', 'wc-invitee2'),
    ).toEqual({ userId: 'wc-invitee2', removed: true, success: true })
  })

  it('manages workspace invite links', async () => {
    await seedUser('wi-owner', { username: 'wi-owner-name' })
    await seedUser('wi-member', { username: 'wi-member-name' })
    await seedUser('wi-outside')
    await seedWorkspace('wi-ws', 'wi-owner')
    await seedWorkspace('wi-legacy', 'wi-owner', { keyScheme: 'legacy' })
    await seedWorkspaceMember('wi-ws', 'wi-member', {
      role: 'member',
      accessScope: 'read',
      keychainScope: false,
    })

    const ownerActor = {
      userId: 'wi-owner',
      scopes: ['workspaces:write' as const],
      tokenId: 'wi-owner-tok',
    }
    const outsideActor = {
      userId: 'wi-outside',
      scopes: ['workspaces:write' as const],
      tokenId: 'wi-outside-tok',
    }

    await expect(
      api.apiListWorkspaceInvites('wi-owner', 'wi-missing'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiListWorkspaceInvites('wi-owner', 'wi-legacy'),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiListWorkspaceInvites('wi-member', 'wi-ws'),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiListWorkspaceInvites('wi-outside', 'wi-ws', outsideActor),
    ).rejects.toMatchObject({ status: 404 })
    const initial = await api.apiListWorkspaceInvites('wi-owner', 'wi-ws', ownerActor)
    expect(initial.defaultInvite).toMatchObject({
      kind: 'default',
      id: 'default',
      scope: 'read',
      keychainScope: false,
    })
    expect(initial.defaultInvite.code).toBeTruthy()
    expect(initial.invites).toEqual([])
    const repeated = await api.apiListWorkspaceInvites('wi-owner', 'wi-ws', ownerActor)
    expect(repeated.defaultInvite.code).toBe(initial.defaultInvite.code)

    await expect(
      api.apiCreateWorkspaceInvite('wi-outside', 'wi-ws', {}, outsideActor),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', { expiresAt: 'not-a-date' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', { scope: 'owner' }),
    ).rejects.toMatchObject({ status: 400 })
    expect(
      await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {}, ownerActor),
    ).toMatchObject({
      reused: true,
      invite: { kind: 'default', scope: 'read', keychainScope: false, label: null },
    })
    const scopedWrite = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      scope: 'write',
      label: '  Writers  ',
      expires_in_days: 7,
      no_reuse: true,
    })
    expect(scopedWrite).toMatchObject({
      reused: false,
      invite: {
        kind: 'scoped',
        scope: 'write',
        label: 'Writers',
        keychainScope: false,
      },
    })
    expect(scopedWrite.invite.expiresAt).toBeTruthy()
    await expect(
      api.apiCreateWorkspaceInvite(
        'wi-owner',
        'wi-ws',
        { keychainScope: true, noReuse: true },
        ownerActor,
      ),
    ).rejects.toMatchObject({ status: 400 })

    await testDb.insert(schema.workspaceKeys).values({
      id: 'wk-wi',
      workspaceId: 'wi-ws',
      epoch: 1,
      status: 'active',
      createdAt: now,
    })
    const scopedAdminKeychain = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      permission: 'admin',
      keychain_scope: true,
      noReuse: true,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      label: '   ',
    })
    expect(scopedAdminKeychain).toMatchObject({
      reused: false,
      invite: { kind: 'scoped', scope: 'admin', keychainScope: true, label: null },
    })
    expect(scopedAdminKeychain.invite.expiresAt).toBeTruthy()
    const noExpiry = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      scope: null,
      expiresAt: null,
      noReuse: true,
    })
    expect(noExpiry).toMatchObject({
      invite: { scope: 'read', expiresAt: null, keychainScope: false },
    })
    const noDays = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      access_scope: 'read',
      expiresInDays: null,
      keychain: false,
      noReuse: true,
    })
    expect(noDays).toMatchObject({
      invite: { scope: 'read', expiresAt: null, keychainScope: false },
    })
    const undefinedExpiry = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      expiresAt: undefined,
      expires_in_days: undefined,
      noReuse: true,
    })
    expect(undefinedExpiry).toMatchObject({ invite: { expiresAt: null } })
    const roleInvite = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      role: 'write',
      expires_at: '',
      noReuse: true,
    })
    expect(roleInvite).toMatchObject({
      invite: { scope: 'write', expiresAt: null, keychainScope: false },
    })
    const expiresDaysNull = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      expiresInDays: null,
      noReuse: true,
    })
    expect(expiresDaysNull).toMatchObject({ invite: { expiresAt: null } })
    const expiresDays = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      expiresInDays: 3,
      noReuse: true,
    })
    expect(expiresDays.invite.expiresAt).toBeTruthy()
    const noExpiresAt = await api.apiCreateWorkspaceInvite('wi-owner', 'wi-ws', {
      expires_at: null,
      noReuse: true,
    })
    expect(noExpiresAt).toMatchObject({ invite: { expiresAt: null } })

    await expect(
      api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', 'missing-invite', {}),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', 'default', {
        expiresAt: 'not-a-date',
      }),
    ).rejects.toMatchObject({ status: 400 })
    expect(
      await api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', 'default', {
        scope: 'write',
        keychainScope: false,
      }),
    ).toMatchObject({ id: 'default', scope: 'write', keychainScope: false })
    expect(
      await api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', 'default', {
        expiresInDays: 30,
      }),
    ).toMatchObject({ id: 'default', scope: 'write' })
    expect(
      await api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', scopedWrite.invite.id, {}),
    ).toMatchObject({ id: scopedWrite.invite.id, scope: 'write' })
    expect(
      await api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', scopedWrite.invite.id, {
        accessScope: 'admin',
        keychainScope: false,
        label: 'Updated',
        expiresAt: null,
      }),
    ).toMatchObject({
      id: scopedWrite.invite.id,
      scope: 'admin',
      keychainScope: false,
      label: 'Updated',
      expiresAt: null,
    })
    expect(
      await api.apiUpdateWorkspaceInvite('wi-owner', 'wi-ws', scopedWrite.invite.id, {
        label: '   ',
        expiresInDays: null,
      }),
    ).toMatchObject({ label: null, expiresAt: null })

    await expect(
      api.apiRevokeWorkspaceInvite('wi-owner', 'wi-ws', 'default'),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiRevokeWorkspaceInvite('wi-member', 'wi-ws', scopedAdminKeychain.invite.id),
    ).rejects.toMatchObject({ status: 403 })
    expect(
      await api.apiRevokeWorkspaceInvite('wi-owner', 'wi-ws', scopedWrite.invite.id),
    ).toEqual({ id: scopedWrite.invite.id, revoked: true, success: true })
  })

  it('creates workspaces with validation and plan limits', async () => {
    await seedUser('wn-free')
    for (const index of [1, 2, 3]) {
      await seedWorkspace(`wn-free-${index}`, 'wn-free')
    }
    await expect(
      api.apiCreateWorkspace('wn-free', { name: 'Over Limit' }),
    ).rejects.toMatchObject({ status: 402, code: 'workspace_limit_reached' })

    await seedUser('wn-pro')
    await seedSubscription('wn-pro')
    await expect(api.apiCreateWorkspace('wn-pro', { name: '   ' })).rejects.toMatchObject({
      status: 400,
      message: 'Give the workspace a name',
    })
    await expect(api.apiCreateWorkspace('wn-pro', { title: '' })).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      api.apiCreateWorkspace('wn-pro', { name: 'Bad Visibility', visibility: 'secret' }),
    ).rejects.toMatchObject({ status: 400 })

    const byTitle = await api.apiCreateWorkspace('wn-pro', {
      title: '  Title WS  ',
      summary: '  Summary Desc  ',
      visibility: 'team',
      isAgentic: true,
    })
    expect(byTitle).toMatchObject({
      name: 'Title WS',
      title: 'Title WS',
      description: 'Summary Desc',
      summary: 'Summary Desc',
      isAgentic: true,
      isPublic: false,
      visibility: 'private',
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
    })
    const { eq } = await import('drizzle-orm')
    const createdRows = await testDb
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.id, byTitle.id))
    expect(createdRows[0]).toMatchObject({
      id: byTitle.id,
      creatorId: 'wn-pro',
      ownerId: 'wn-pro',
      name: 'Title WS',
      description: 'Summary Desc',
      keyScheme: 'pending',
      isPublic: false,
      isAgentic: true,
    })
    expect(createdRows[0]?.inviteCode).toBeTruthy()
    const createdMembers = await testDb
      .select()
      .from(schema.workspaceMembers)
      .where(eq(schema.workspaceMembers.workspaceId, byTitle.id))
    expect(createdMembers).toHaveLength(1)
    expect(createdMembers[0]).toMatchObject({
      userId: 'wn-pro',
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
    })

    const publicWs = await api.apiCreateWorkspace('wn-pro', {
      name: 'Public WS',
      description: '  Desc  ',
      visibility: 'public',
    })
    expect(publicWs).toMatchObject({
      name: 'Public WS',
      description: 'Desc',
      isPublic: true,
      visibility: 'public',
      isAgentic: false,
    })
    const privateWs = await api.apiCreateWorkspace('wn-pro', {
      name: 'Private WS',
      visibility: 'private',
    })
    expect(privateWs).toMatchObject({
      name: 'Private WS',
      visibility: 'private',
      isPublic: false,
      description: '',
    })
  })
})

describe('api-v1 edge coverage: accounts, auth, billing, collaborator profiles', () => {
  it('profiles verified users with missing usernames and display names', async () => {
    await seedUser('ec-profile', {
      emailVerified: true,
      username: '   ',
      displayUsername: null,
    })
    const profile = await api.apiProfile('ec-profile')
    expect(profile.emailVerified).toBe(true)
    expect(profile.username).toBeTruthy()
    expect(profile.displayUsername).toBe(profile.username)
    expect(profile.scopes).toEqual([])
    expect(profile.patId).toBeNull()

    await seedUser('ec-profile-unverified', { emailVerified: false, username: null })
    const unverified = await api.apiProfile('ec-profile-unverified')
    expect(unverified).toMatchObject({
      email: null,
      emailVerified: false,
      username: null,
      displayUsername: null,
    })
  })

  it('handles auth status without a client key and trims oversized throttle maps', async () => {
    await seedUser('ec-auth-status', { email: 'ec-auth-status@example.com' })
    expect(await api.apiAuthStatus('ec-auth-status@example.com')).toMatchObject({ exists: true })
    expect(await api.apiAuthStatus('ec-auth-missing@example.com')).toMatchObject({ exists: false })

    const base = Date.now()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(base)
    try {
      for (let i = 0; i < 5002; i++) {
        await api.apiAuthStatus('ec-throttle-map@example.com', `ec-map-${i}`).catch(() => null)
      }
      const advanced = base + 120_000
      nowSpy.mockReturnValue(advanced)
      expect(
        await api.apiAuthStatus('ec-after-cleanup@example.com', 'ec-after-cleanup-key'),
      ).toMatchObject({ exists: false })
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('skips incomplete sync keychain entries and rejects implicit password factors', async () => {
    await seedUser('ec-sync', { emailVerified: true })
    const skipped = await api.apiSyncAccount('ec-sync', {
      keychain: [
        { type: 'vault', wrappedKey: 'missing-salt' },
        { type: 'vault', nonce: 'missing-wrap' },
        { type: 'vault', encryptedPayload: '', nonce: 'blank-wrap' },
      ],
    })
    expect(skipped).toMatchObject({
      replicatedKeychain: false,
      syncedKeychainCount: 0,
    })
    await expect(
      api.apiSyncAccount('ec-sync', {
        keychain: [{ encryptedPayload: 'wrap', nonce: 'salt' }],
      }),
    ).rejects.toThrow('Keychain authentication factors cannot be synced through this endpoint.')
  })

  it('reports team seats, lifetime expiry, and transaction defaults', async () => {
    await seedUser('ec-team')
    await testDb.insert(schema.subscriptions).values({
      id: 'ec-sub-team',
      userId: 'ec-team',
      tier: 'teams',
      status: 'active',
      seats: 7,
      currentPeriodEnd: '2099-01-01T00:00:00.000Z',
      createdAt: now,
      updatedAt: now,
    })
    const { invalidateUserPlanContext } = await import('./billing/entitlements')
    invalidateUserPlanContext('ec-team')
    const team = await api.apiBillingStatus('ec-team')
    expect(team).toMatchObject({
      tier: 'TEAMS',
      active: true,
      seats: 7,
      source: 'subscription_row',
      features: { teams: true, securityManager: true },
    })

    await seedUser('ec-lifetime')
    await testDb.insert(schema.subscriptions).values({
      id: 'ec-sub-lifetime',
      userId: 'ec-lifetime',
      tier: 'lifetime',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    invalidateUserPlanContext('ec-lifetime')
    const lifetime = await api.apiBillingStatus('ec-lifetime')
    expect(lifetime).toMatchObject({ tier: 'LIFETIME', seats: null, expiresAt: null })

    await seedUser('ec-tx')
    await testDb.insert(schema.billingTransactions).values({
      id: 'ec-tx-row',
      paymentId: 'ec-pay',
      userId: 'ec-tx',
      plan: '',
      amountUsd: '$5.00',
      status: null,
      provider: null,
      createdAt: null,
      updatedAt: null,
    })
    const tx = await api.apiBillingStatus('ec-tx')
    expect(tx.transactions[0]).toMatchObject({
      id: 'ec-tx-row',
      plan: 'pro',
      amountUsd: '$5.00',
      status: 'completed',
      provider: 'crypto',
      createdAt: null,
    })
  })

  it('reveals collaborator profile fallbacks and missing-resource validation', async () => {
    await seedUser('ec-collab-owner')
    await seedSubscription('ec-collab-owner')
    await seedUser('ec-collab-noname', { name: '', username: 'ecuname' })
    await seedUser('ec-collab-empty', { name: '', username: null })
    await seedIdea('ec-collab-idea', 'ec-collab-owner')
    await testDb.insert(schema.collaborators).values([
      {
        id: 'ec-collab-row-noname',
        resourceId: 'ec-collab-idea',
        resourceType: 'note',
        userId: 'ec-collab-noname',
        permission: 'viewer',
        inviterId: 'ec-collab-owner',
        accepted: true,
        status: 'accepted',
        invitedAt: now,
      },
      {
        id: 'ec-collab-row-empty',
        resourceId: 'ec-collab-idea',
        resourceType: 'note',
        userId: 'ec-collab-empty',
        permission: 'viewer',
        inviterId: 'ec-collab-owner',
        accepted: false,
        status: null,
        invitedAt: now,
      },
    ])
    const listed = await api.apiListResourceCollaborators(
      'ec-collab-owner',
      'idea',
      'ec-collab-idea',
    )
    const byUser = new Map(listed.collaborators.map((row) => [row.userId, row]))
    expect(byUser.get('ec-collab-noname')).toMatchObject({
      displayName: 'ecuname',
      username: 'ecuname',
    })
    expect(byUser.get('ec-collab-empty')).toMatchObject({
      displayName: null,
      username: null,
      status: 'pending',
    })

    await seedIdea('ec-collab-empty-idea', 'ec-collab-owner')
    const none = await api.apiListResourceCollaborators(
      'ec-collab-owner',
      'note',
      'ec-collab-empty-idea',
    )
    expect(none.collaborators).toEqual([])
    await expect(
      api.apiListResourceCollaborators('ec-collab-owner', 'note', 'missing-resource'),
    ).rejects.toMatchObject({ status: 404 })

    await expect(
      api.apiInviteCollaborator('ec-collab-owner', { resourceType: 'idea', targetUserId: 'x' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiInviteCollaborator('ec-collab-owner', { resourceType: 'idea', resourceId: 'x' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiInviteCollaborator('ec-collab-owner', { resourceType: 'idea', resourceId: 'x', targetUserId: 'ec-collab-owner' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(api.apiRespondCollaborator('ec-collab-owner', {})).rejects.toMatchObject({ status: 400 })
    await expect(api.apiRemoveCollaborator('ec-collab-owner', {})).rejects.toMatchObject({ status: 400 })

    const defaultPerm = await api.apiInviteCollaborator('ec-collab-owner', {
      resourceType: 'note',
      resourceId: 'ec-collab-empty-idea',
      targetUserId: 'ec-collab-noname',
    })
    expect(defaultPerm).toMatchObject({ permission: 'editor', status: 'pending' })
  })
})

describe('api-v1 edge coverage: realtime payloads, profile auth, and shared visibility', () => {
  it('builds realtime payloads for legacy rows and raw form deletions', async () => {
    await seedUser('rt-user')
    await seedIdea('rt-idea', 'rt-user', {
      summary: 'Legacy summary',
      tags: null,
      isPublic: null,
      isPublished: 1,
    })
    await expect(api.apiUpdateIdea('rt-user', 'rt-idea', { title: 'Updated legacy' })).resolves.toBeTruthy()
    await expect(api.apiDeleteIdea('rt-user', 'rt-idea')).resolves.toMatchObject({ trashed: true })

    const noTags = await api.apiCreateIdea('rt-user', { title: 'No tags' })
    expect(noTags.id).toBeTruthy()

    await seedGoal('rt-goal', 'rt-user', { status: '', priority: null, description: null })
    await expect(api.apiGetGoal('rt-user', 'rt-goal')).resolves.toMatchObject({
      description: '',
      priority: 'medium',
      status: '',
    })
    await expect(api.apiUpdateGoal('rt-user', 'rt-goal', { title: 'Updated goal' })).resolves.toBeTruthy()
    await expect(api.apiDeleteGoal('rt-user', 'rt-goal')).resolves.toMatchObject({ trashed: true })

    await testDb.insert(schema.forms).values({
      id: 'rt-form',
      userId: 'rt-user',
      title: 'Raw form',
      description: '',
      schemaJson: '[]',
      fields: '[]',
      status: null,
      createdAt: now,
      updatedAt: now,
    })
    await expect(api.apiDeleteForm('rt-user', 'rt-form')).resolves.toMatchObject({ trashed: true })
  })

  it('ensures a username for verified sign-in when auth returns no email', async () => {
    const { auth } = await import('./auth')
    const originalSignIn = auth.api.signInEmail
    auth.api.signInEmail = vi.fn(async () => ({
      user: { id: 'signin-ve', email: '', name: 'Verified Empty' },
    })) as never
    try {
      await seedUser('signin-ve', {
        email: 'signin-ve@example.com',
        name: 'Verified Empty',
        emailVerified: true,
      })
      const result = await api.apiSignIn({
        email: 'signin-ve@example.com',
        password: 'password1',
      })
      expect(result.user).toMatchObject({
        id: 'signin-ve',
        email: 'signin-ve@example.com',
        emailVerified: true,
      })
      expect(result.user.username).toBeTruthy()
    } finally {
      auth.api.signInEmail = originalSignIn
    }
  })

  it('validates missing collaborator resource types and shares personal encrypted rows', async () => {
    await seedUser('inv-null')
    await expect(
      api.apiInviteCollaborator('inv-null', { resourceId: 'x', targetUserId: 'y' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      api.apiInviteCollaborator('inv-null', {
        resourceType: null,
        resourceId: 'x',
        targetUserId: 'y',
      }),
    ).rejects.toMatchObject({ status: 400 })

    for (const id of ['vis-owner', 'vis-collab', 'vis-nokey', 'vis-writer', 'vis-admin', 'vis-direct']) {
      await seedUser(id)
    }
    await seedWorkspace('vis-owner', 'vis-owner')
    await seedWorkspaceMember('vis-owner', 'vis-collab', {
      accessScope: 'read',
      keychainScope: true,
    })
    await seedWorkspaceMember('vis-owner', 'vis-nokey', {
      accessScope: 'read',
      keychainScope: false,
    })
    await seedWorkspaceMember('vis-owner', 'vis-writer', {
      accessScope: 'write',
      keychainScope: true,
    })
    await seedWorkspaceMember('vis-owner', 'vis-admin', {
      role: 'admin',
      accessScope: 'admin',
      keychainScope: true,
    })
    await seedWorkspace('vis-ws', 'vis-owner')

    await seedIdea('vis-idea-open', 'vis-owner', { title: 'Open idea' })
    await seedIdea('vis-idea-enc', 'vis-owner', { title: 'Encrypted idea', isEncrypted: true })
    await seedIdea('vis-ws-idea', 'vis-owner', {
      title: 'Workspace idea',
      workspaceId: 'vis-ws',
      isWorkspace: true,
    })
    await seedGoal('vis-goal', 'vis-owner', { title: 'Shared goal' })
    await seedEvent('vis-event', 'vis-owner', { title: 'Shared event' })

    const directActor = {
      userId: 'vis-direct',
      scopes: ['notes:read' as const],
      tokenId: 'vis-direct-token',
    }
    await testDb.insert(schema.collaborators).values([
      {
        id: 'vis-collab-direct',
        resourceType: 'note',
        resourceId: 'vis-idea-enc',
        userId: 'vis-direct',
        permission: 'viewer',
        inviterId: 'vis-owner',
        status: 'accepted',
        accepted: true,
        invitedAt: now,
      },
      {
        id: 'vis-collab-ws',
        resourceType: 'note',
        resourceId: 'vis-ws-idea',
        userId: 'vis-direct',
        permission: 'viewer',
        inviterId: 'vis-owner',
        status: 'accepted',
        accepted: true,
        invitedAt: now,
      },
    ])

    await expect(api.apiGetIdea('vis-collab', 'vis-idea-enc')).resolves.toMatchObject({
      id: 'vis-idea-enc',
    })
    await expect(api.apiGetIdea('vis-collab', 'vis-idea-open')).resolves.toMatchObject({
      id: 'vis-idea-open',
    })
    await expect(api.apiGetIdea('vis-nokey', 'vis-idea-enc')).rejects.toMatchObject({ status: 404 })
    await expect(api.apiGetIdea('vis-nokey', 'vis-idea-open')).resolves.toMatchObject({
      id: 'vis-idea-open',
    })
    await expect(api.apiGetGoal('vis-collab', 'vis-goal')).resolves.toMatchObject({ id: 'vis-goal' })
    await expect(api.apiGetEvent('vis-collab', 'vis-event')).resolves.toMatchObject({
      id: 'vis-event',
    })
    expect((await api.apiListIdeas('vis-collab', { workspaceId: 'vis-owner' })).map((r) => r.id).sort()).toEqual([
      'vis-idea-enc',
      'vis-idea-open',
    ])
    expect((await api.apiListGoals('vis-collab', { workspaceId: 'vis-owner' })).map((r) => r.id)).toEqual([
      'vis-goal',
    ])
    expect((await api.apiListEvents('vis-collab', { workspaceId: 'vis-owner' })).map((r) => r.id)).toEqual([
      'vis-event',
    ])

    await expect(api.apiGetIdea('vis-direct', 'vis-idea-enc', directActor)).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetIdea('vis-direct', 'vis-ws-idea', directActor)).rejects.toMatchObject({
      status: 404,
    })

    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'vis-totp',
        userId: 'vis-owner',
        account: 'Shared Totp',
        encryptedSecret: 'sealed',
        metadata: null,
        createdAt: now,
      },
      {
        id: 'vis-totp-attached',
        userId: 'vis-direct',
        account: 'Attached Totp',
        encryptedSecret: 'sealed',
        metadata: JSON.stringify({ workspaceId: 'vis-missing-ws' }),
        createdAt: now,
      },
    ])

    await expect(api.apiGetTotp('vis-collab', 'vis-totp')).resolves.toMatchObject({ id: 'vis-totp' })
    await expect(api.apiGetTotp('vis-nokey', 'vis-totp')).rejects.toMatchObject({ status: 404 })
    await expect(api.apiUpdateTotp('vis-collab', 'vis-totp', { name: 'Denied' })).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      api.apiUpdateTotp('vis-writer', 'vis-totp', { name: 'Writer Update' }),
    ).resolves.toMatchObject({ id: 'vis-totp' })
    await expect(
      api.apiUpdateTotp('vis-admin', 'vis-totp', { name: 'Admin Update' }),
    ).resolves.toMatchObject({ id: 'vis-totp' })
    await expect(api.apiGetTotp('vis-direct', 'vis-totp-attached')).rejects.toMatchObject({
      status: 404,
    })
  })
})

describe('api-v1 edge coverage: actor write guards and bound scoped tokens', () => {
  it('exercises collaborator actor writes, workspace guards, and event get/update edges', async () => {
    for (const id of [
      'wr-owner',
      'wr-other',
      'wr-writer',
      'wr-direct',
      'wr-ws-writer',
      'wr-ws-nokey',
    ]) {
      await seedUser(id)
    }
    await seedWorkspace('wr-owner', 'wr-owner')
    await seedWorkspace('wr-ws', 'wr-owner')
    await seedWorkspace('unreadable-ws', 'wr-other')
    await seedWorkspaceMember('wr-owner', 'wr-writer', {
      accessScope: 'read',
      keychainScope: false,
    })
    await seedWorkspaceMember('wr-ws', 'wr-ws-writer', {
      accessScope: 'write',
      keychainScope: true,
    })
    await seedWorkspaceMember('wr-ws', 'wr-ws-nokey', {
      accessScope: 'write',
      keychainScope: false,
    })

    await seedIdea('wr-idea-enc', 'wr-owner', { isEncrypted: true })
    await seedIdea('wr-idea-open', 'wr-owner')
    await seedIdea('wr-ws-idea-enc', 'wr-owner', {
      workspaceId: 'wr-ws',
      isWorkspace: true,
      isEncrypted: true,
    })
    await seedIdea('wr-ws-idea-open', 'wr-owner', {
      workspaceId: 'wr-ws',
      isWorkspace: true,
    })
    await seedIdea('wr-unreadable-idea', 'wr-owner', {
      workspaceId: 'unreadable-ws',
      isWorkspace: true,
    })
    await seedGoal('wr-goal-enc', 'wr-owner', { isEncrypted: true })
    await seedGoal('wr-goal-open', 'wr-owner')
    await seedGoal('wr-ws-goal-enc', 'wr-owner', {
      workspaceId: 'wr-ws',
      isWorkspace: true,
      isEncrypted: true,
    })
    await seedGoal('wr-ws-goal-open', 'wr-owner', {
      workspaceId: 'wr-ws',
      isWorkspace: true,
    })
    await seedGoal('wr-unreadable-goal', 'wr-owner', {
      workspaceId: 'unreadable-ws',
      isWorkspace: true,
    })
    await seedEvent('wr-event', 'wr-owner')
    await seedEvent('wr-event-null', 'wr-owner', { description: null })
    await seedEvent('wr-ws-event', 'wr-owner', {
      workspaceId: 'wr-ws',
      isWorkspace: true,
    })
    await seedEvent('wr-unreadable-event', 'wr-owner', {
      workspaceId: 'unreadable-ws',
      isWorkspace: true,
    })

    const acceptedRows: Array<{
      id: string
      resourceType: string
      resourceId: string
      userId: string
      permission: string
    }> = [
      { id: 'wr-c-idea-1', resourceType: 'note', resourceId: 'wr-idea-enc', userId: 'wr-writer', permission: 'editor' },
      { id: 'wr-c-idea-2', resourceType: 'note', resourceId: 'wr-idea-enc', userId: 'wr-direct', permission: 'editor' },
      { id: 'wr-c-idea-3', resourceType: 'note', resourceId: 'wr-ws-idea-enc', userId: 'wr-ws-writer', permission: 'editor' },
      { id: 'wr-c-idea-4', resourceType: 'note', resourceId: 'wr-ws-idea-enc', userId: 'wr-ws-nokey', permission: 'editor' },
      { id: 'wr-c-goal-1', resourceType: 'goal', resourceId: 'wr-goal-enc', userId: 'wr-writer', permission: 'editor' },
      { id: 'wr-c-goal-2', resourceType: 'goal', resourceId: 'wr-goal-enc', userId: 'wr-direct', permission: 'editor' },
      { id: 'wr-c-goal-3', resourceType: 'goal', resourceId: 'wr-ws-goal-enc', userId: 'wr-ws-writer', permission: 'editor' },
      { id: 'wr-c-goal-4', resourceType: 'goal', resourceId: 'wr-ws-goal-enc', userId: 'wr-ws-nokey', permission: 'editor' },
      { id: 'wr-c-goal-open', resourceType: 'goal', resourceId: 'wr-goal-open', userId: 'wr-direct', permission: 'viewer' },
    ]
    await testDb.insert(schema.collaborators).values(
      acceptedRows.map((row) => ({
        ...row,
        inviterId: 'wr-owner',
        status: 'accepted',
        accepted: true,
        invitedAt: now,
      })),
    )

    const actor = (userId: string, scopes: string[]) => ({
      userId,
      scopes: scopes as never,
      tokenId: `wr-token-${userId}`,
    })
    const noteActor = (userId: string) => actor(userId, ['notes:read', 'notes:write'])
    const goalActor = (userId: string) => actor(userId, ['goals:read', 'goals:write'])
    const eventActor = (userId: string) => actor(userId, ['events:read', 'events:write'])

    await expect(
      api.apiGetIdea('wr-owner', 'missing-wr-idea', noteActor('wr-owner')),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetGoal('wr-owner', 'missing-wr-goal', goalActor('wr-owner')),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetEvent('wr-owner', 'missing-wr-event', eventActor('wr-owner')),
    ).rejects.toMatchObject({ status: 404 })

    await expect(api.apiGetGoal('wr-direct', 'wr-goal-enc', goalActor('wr-direct'))).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetGoal('wr-direct', 'wr-goal-open', goalActor('wr-direct'))).resolves.toMatchObject({
      id: 'wr-goal-open',
    })
    await expect(api.apiGetGoal('wr-writer', 'wr-goal-enc')).rejects.toMatchObject({ status: 404 })
    await expect(api.apiGetGoal('wr-owner', 'wr-unreadable-goal')).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetEvent('wr-owner', 'wr-event-null')).resolves.toMatchObject({
      id: 'wr-event-null',
      description: '',
    })
    await expect(api.apiGetEvent('wr-owner', 'wr-unreadable-event')).rejects.toMatchObject({
      status: 404,
    })
    await expect(api.apiGetEvent('wr-direct', 'wr-ws-event', eventActor('wr-direct'))).rejects.toMatchObject({
      status: 404,
    })

    await expect(
      api.apiUpdateIdea('wr-owner', 'wr-idea-enc', { title: 'Same actor' }, 'api', noteActor('wr-owner')),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateIdea('wr-writer', 'wr-idea-enc', { title: 'No key' }, 'api', noteActor('wr-writer')),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateIdea('wr-direct', 'wr-idea-enc', { title: 'Direct' }, 'api', noteActor('wr-direct')),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateIdea('wr-ws-writer', 'wr-ws-idea-enc', { title: 'Ws actor' }, 'api', noteActor('wr-ws-writer')),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateIdea('wr-ws-nokey', 'wr-ws-idea-enc', { title: 'No key ws' }, 'api', noteActor('wr-ws-nokey')),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateIdea('wr-ws-nokey', 'wr-ws-idea-enc', { title: 'No key ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateIdea('wr-ws-writer', 'wr-ws-idea-enc', { title: 'Writer ws' }),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateIdea('wr-ws-writer', 'wr-ws-idea-open', { title: 'Writer open' }),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateIdea('wr-direct', 'wr-ws-idea-open', { title: 'Deny ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateIdea('wr-direct', 'wr-idea-enc', { title: 'No actor' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateIdea('wr-owner', 'wr-idea-enc', { title: 'Owner' }),
    ).resolves.toBeTruthy()

    await expect(
      api.apiUpdateGoal('wr-owner', 'wr-goal-enc', { title: 'Same actor' }, 'api', goalActor('wr-owner')),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateGoal('wr-writer', 'wr-goal-enc', { title: 'No key' }, 'api', goalActor('wr-writer')),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateGoal('wr-direct', 'wr-goal-enc', { title: 'Direct' }, 'api', goalActor('wr-direct')),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateGoal('wr-ws-writer', 'wr-ws-goal-enc', { title: 'Ws actor' }, 'api', goalActor('wr-ws-writer')),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateGoal('wr-ws-nokey', 'wr-ws-goal-enc', { title: 'No key ws' }, 'api', goalActor('wr-ws-nokey')),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateGoal('wr-ws-nokey', 'wr-ws-goal-enc', { title: 'No key ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateGoal('wr-ws-writer', 'wr-ws-goal-enc', { title: 'Writer ws' }),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateGoal('wr-ws-writer', 'wr-ws-goal-open', { title: 'Writer open' }),
    ).resolves.toBeTruthy()
    await expect(
      api.apiUpdateGoal('wr-direct', 'wr-ws-goal-open', { title: 'Deny ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateGoal('wr-direct', 'wr-goal-enc', { title: 'No actor' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateGoal('wr-owner', 'wr-goal-enc', { title: 'Owner' }),
    ).resolves.toBeTruthy()

    await expect(
      api.apiUpdateEvent('wr-owner', 'wr-event', { title: 'Actor event' }, 'api', eventActor('wr-owner')),
    ).resolves.toMatchObject({ title: 'Actor event' })
    await expect(
      api.apiUpdateEvent('wr-direct', 'wr-ws-event', { title: 'Deny ws' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateEvent('wr-ws-writer', 'wr-ws-event', { title: 'Writer ws' }),
    ).resolves.toMatchObject({ title: 'Writer ws' })
    await expect(
      api.apiUpdateEvent('wr-owner', 'wr-event', { title: 'Personal event' }),
    ).resolves.toMatchObject({ title: 'Personal event' })
    await expect(
      api.apiUpdateEvent('wr-direct', 'wr-event', { title: 'Deny personal' }),
    ).rejects.toMatchObject({ status: 403 })

    const grant = (
      resourceId: string,
      permission: 'viewer' | 'editor' | 'admin',
      resourceType = 'note',
    ) => ({
      id: `wr-grant-${resourceId}`,
      tokenId: 'wr-bound-token',
      resourceType,
      resourceId,
      resources: [],
      permission,
      createdAt: now,
      expiresAt: null,
      revokedAt: null,
    })
    const boundActor = (
      resourceId: string,
      permission: 'viewer' | 'editor' | 'admin',
      resourceType = 'note',
    ) => ({
      userId: 'wr-owner',
      scopes: ['notes:read', 'notes:write'] as never,
      tokenId: 'wr-bound-token',
      category: 'collaborator_token' as const,
      grant: grant(resourceId, permission, resourceType),
    })

    await expect(
      api.apiGetIdea('wr-owner', 'wr-idea-open', boundActor('other-idea', 'viewer')),
    ).rejects.toMatchObject({ status: 403, message: 'This scoped key can only access its assigned objects' })
    await expect(
      api.apiUpdateIdea(
        'wr-owner',
        'wr-ws-idea-open',
        { title: 'Bound deny' },
        'api',
        boundActor('other-idea', 'viewer'),
      ),
    ).rejects.toMatchObject({ status: 403, message: 'This scoped key can only access its assigned objects' })
    await expect(
      api.apiUpdateIdea(
        'wr-owner',
        'wr-idea-open',
        { title: 'Bound read only' },
        'api',
        boundActor('wr-idea-open', 'viewer'),
      ),
    ).rejects.toMatchObject({ status: 403, message: 'This scoped key has read-only access' })
  })
})

describe('api-v1 edge coverage: legacy threads and session branch edges', () => {
  it('covers thread parsing, workspace parents, and session edge branches', async () => {
    await seedUser('edge-th-user')
    await seedUser('edge-th-other')
    await seedWorkspace('edge-th-ws', 'edge-th-user')
    await seedWorkspace('edge-th-other-ws', 'edge-th-other')
    await seedGoal('edge-th-ws-goal', 'edge-th-user', { workspaceId: 'edge-th-ws' })
    await seedEvent('edge-th-ws-event', 'edge-th-user', { workspaceId: 'edge-th-ws' })
    await testDb.insert(schema.forms).values({
      id: 'edge-th-ws-form',
      userId: 'edge-th-user',
      title: 'WS form',
      schemaJson: '[]',
      fields: '[]',
      workspaceId: 'edge-th-ws',
      isWorkspace: true,
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.vaultItems).values({
      id: 'edge-th-ws-vault',
      userId: 'edge-th-user',
      title: 'WS vault',
      type: 'login',
      encryptedData: 'x',
      workspaceId: 'edge-th-ws',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.threads).values([
      {
        id: 'edge-th-legacy-empty',
        creatorId: 'edge-th-user',
        targetKind: '',
        targetId: '',
        title: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-th-legacy-noprefix',
        creatorId: 'edge-th-user',
        targetKind: 'user',
        targetId: 'edge-th-user',
        title: null,
        createdAt: now,
        updatedAt: now,
      },
    ])

    await expect(
      api.apiEnsureThread('edge-th-user', { parentKind: 'goal', parentId: 'edge-th-ws-goal' }),
    ).resolves.toMatchObject({ created: true })
    await expect(
      api.apiEnsureThread('edge-th-user', { parentKind: 'event', parentId: 'edge-th-ws-event' }),
    ).resolves.toMatchObject({ created: true })
    await expect(
      api.apiEnsureThread('edge-th-user', { parentKind: 'form', parentId: 'edge-th-ws-form' }),
    ).resolves.toMatchObject({ created: true })
    await expect(
      api.apiEnsureThread('edge-th-user', { parentKind: 'vault', parentId: 'edge-th-ws-vault' }),
    ).resolves.toMatchObject({ created: true })
    const generated = await api.apiEnsureThread('edge-th-user', {
      parentKind: 'user',
      parentId: 'edge-th-user',
    })
    expect(generated.thread.title).toBe('user thread')
    const blankChannel = await api.apiEnsureThread('edge-th-user', {
      parentKind: 'user',
      parentId: 'edge-th-user',
      channel: '   ',
    })
    expect(blankChannel.thread.id).toBe(generated.thread.id)

    const legacyNoPrefix = await api.apiGetThread('edge-th-user', 'edge-th-legacy-noprefix')
    expect(legacyNoPrefix.title).toBe('Thread')
    await expect(
      api.apiGetThread('edge-th-user', 'edge-th-legacy-empty'),
    ).rejects.toMatchObject({ status: 404 })
    expect((await api.apiListThreads('edge-th-user')).some((row) => row.id === generated.thread.id)).toBe(true)

    await seedUser('edge-sess-user')
    await seedUser('edge-sess-other')
    await seedWorkspace('edge-sess-ws', 'edge-sess-user')
    await seedWorkspace('edge-sess-other-ws', 'edge-sess-other')
    await testDb.insert(schema.agenticSessions).values([
      {
        id: 'edge-sess-ws',
        userId: 'edge-sess-user',
        sessionTitle: 'WS session',
        harness: 'codex',
        status: 'active',
        isWorkspace: true,
        workspaceId: 'edge-sess-ws',
        projectId: 'edge-sess-ws',
        chatHistory: '[]',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-sess-personal',
        userId: 'edge-sess-user',
        sessionTitle: null,
        harness: 'codex',
        status: 'idle',
        chatHistory: '[]',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-sess-foreign',
        userId: 'edge-sess-other',
        sessionTitle: 'Foreign',
        harness: 'codex',
        isWorkspace: true,
        workspaceId: 'edge-sess-other-ws',
        projectId: 'edge-sess-other-ws',
        chatHistory: '[]',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-sess-history-null',
        userId: 'edge-sess-user',
        sessionTitle: 'History null',
        harness: 'codex',
        status: 'active',
        chatHistory: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-sess-history-bad',
        userId: 'edge-sess-user',
        sessionTitle: 'History bad',
        harness: 'codex',
        status: 'active',
        chatHistory: '{bad',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-sess-history-obj',
        userId: 'edge-sess-user',
        sessionTitle: 'History obj',
        harness: 'codex',
        status: 'active',
        chatHistory: '{}',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-sess-project',
        userId: 'edge-sess-user',
        sessionTitle: 'Project session',
        harness: 'codex',
        status: 'active',
        workspaceId: null,
        projectId: 'edge-sess-ws',
        chatHistory: '[]',
        createdAt: now,
        updatedAt: now,
      },
    ])
    const sessActor = {
      userId: 'edge-sess-user',
      scopes: ['agents:read', 'agents:write'] as never,
      tokenId: 'edge-sess-actor',
    }
    await expect(
      api.apiGetAgentSession('edge-sess-user', 'edge-sess-ws', sessActor),
    ).resolves.toMatchObject({ id: 'edge-sess-ws' })
    await expect(
      api.apiUpdateAgentSession('edge-sess-user', 'edge-sess-ws', { isPinned: true }, sessActor),
    ).resolves.toMatchObject({ isPinned: true })
    await expect(
      api.apiGetAgentSession('edge-sess-user', 'edge-sess-personal', sessActor),
    ).resolves.toMatchObject({ id: 'edge-sess-personal', title: '' })
    await expect(
      api.apiGetAgentSession('edge-sess-user', 'edge-sess-foreign', sessActor),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateAgentSession('edge-sess-user', 'edge-sess-foreign', { isPinned: true }, sessActor),
    ).rejects.toMatchObject({ status: 403 })

    const actorDelete = await api.apiCreateAgentSession('edge-sess-user', {
      id: 'edge-sess-delete-actor',
      title: 'Delete actor',
    })
    await expect(
      api.apiDeleteAgentSession('edge-sess-user', actorDelete.id, sessActor),
    ).resolves.toMatchObject({ deleted: true })

    const harnessNoWs = await api.apiCreateHarnessSession('edge-sess-user', { harness: 'codex' })
    expect(harnessNoWs).toMatchObject({ harness: 'codex' })
    await api.apiAppendHarnessMirror('edge-sess-user', 'edge-sess-history-null', { content: 'x' })
    await api.apiAppendHarnessMirror('edge-sess-user', 'edge-sess-history-bad', { content: 'x' })
    await api.apiAppendHarnessMirror('edge-sess-user', 'edge-sess-history-obj', { content: 'x' })
    await api.apiAppendHarnessMirror('edge-sess-user', harnessNoWs.id, {
      transcript: 'raw transcript',
    })
    await api.apiAppendHarnessMirror('edge-sess-user', harnessNoWs.id, {
      toolCalls: [{ name: 'only-tools' }],
    })

    await api.apiCreateAgentCheckpoint('edge-sess-user', harnessNoWs.id, { summary: 'plain checkpoint' })
    await api.apiCreateAgentCheckpoint('edge-sess-user', 'edge-sess-project', {
      summary: 'project checkpoint',
    })
    const emptySession = await api.apiCreateHarnessSession('edge-sess-user', { harness: 'codex' })
    const resumedEmpty = await api.apiResumeAgentSession('edge-sess-user', {
      sessionId: emptySession.id,
    })
    expect(resumedEmpty.brief).toBeNull()
    await api.apiResumeAgentSession('edge-sess-user', { sessionId: harnessNoWs.id })
    const resumedSince = await api.apiResumeAgentSession('edge-sess-user', {
      sessionId: harnessNoWs.id,
      sinceSeq: 1,
    })
    expect(resumedSince.session.id).toBe(harnessNoWs.id)
    const resumedProject = await api.apiResumeAgentSession('edge-sess-user', {
      sessionId: 'edge-sess-project',
    })
    expect(resumedProject.workspace).toMatchObject({ id: 'edge-sess-ws' })
  })
})

describe('api-v1 edge coverage: forms, chats, and flows', () => {
  it('covers shared forms, field limits, workspace form guards, and actor edits', async () => {
    await seedUser('edge-form-user')
    await seedUser('edge-form-other')
    await seedUser('edge-form-shared')
    await seedWorkspace('edge-form-ws', 'edge-form-user')
    await seedWorkspace('edge-form-other-ws', 'edge-form-other')
    await seedWorkspace('edge-form-user', 'edge-form-user')
    await testDb.insert(schema.workspaceMembers).values({
      id: 'edge-form-shared-member',
      workspaceId: 'edge-form-user',
      userId: 'edge-form-shared',
      role: 'member',
      accessScope: 'read',
      keychainScope: false,
      createdAt: now,
    })
    await testDb.insert(schema.forms).values([
      {
        id: 'edge-form-owner-personal',
        userId: 'edge-form-user',
        title: 'Owner personal',
        schemaJson: '[]',
        fields: '[]',
        isWorkspace: false,
        workspaceId: null,
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-form-ws-form',
        userId: 'edge-form-user',
        title: 'WS form',
        schemaJson: '[]',
        fields: '[]',
        isWorkspace: true,
        workspaceId: 'edge-form-ws',
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-form-unreadable',
        userId: 'edge-form-user',
        title: 'Unreadable',
        schemaJson: '[]',
        fields: '[]',
        isWorkspace: true,
        workspaceId: 'edge-form-other-ws',
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
    ])

    await expect(
      api.apiGetForm('edge-form-shared', 'edge-form-owner-personal'),
    ).resolves.toMatchObject({ id: 'edge-form-owner-personal' })
    expect(
      (await api.apiListForms('edge-form-shared', { workspaceId: 'edge-form-user' })).some(
        (row) => row.id === 'edge-form-owner-personal',
      ),
    ).toBe(true)
    await api.apiListForms('edge-form-user', { workspaceId: 'edge-form-ws' })

    const many = await api.apiCreateForm('edge-form-user', {
      title: 'Many fields',
      fields: Array.from({ length: 52 }, (_, index) => `Field ${index}`),
    })
    expect(many.fieldCount).toBe(50)

    const actorRead = {
      userId: 'edge-form-user',
      scopes: ['forms:read', 'forms:write'] as never,
      tokenId: 'edge-form-actor-read',
    }
    const actorOther = {
      userId: 'edge-form-other',
      scopes: ['forms:read', 'forms:write'] as never,
      tokenId: 'edge-form-actor-other',
    }
    await expect(
      api.apiGetForm('edge-form-user', 'edge-form-missing', actorRead),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetForm('edge-form-other', 'edge-form-ws-form', actorOther),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateForm('edge-form-other', 'edge-form-ws-form', { title: 'No' }, 'api', actorOther),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiGetForm('edge-form-user', 'edge-form-ws-form', actorRead),
    ).resolves.toMatchObject({ id: 'edge-form-ws-form' })
    await expect(
      api.apiUpdateForm(
        'edge-form-user',
        'edge-form-ws-form',
        { description: 'Actor edit' },
        'api',
        actorRead,
      ),
    ).resolves.toMatchObject({ description: 'Actor edit' })

    await expect(
      api.apiGetForm('edge-form-user', 'edge-form-unreadable'),
    ).rejects.toMatchObject({ status: 404 })

    const sharedForm = await api.apiGetForm('edge-form-shared', 'edge-form-owner-personal')
    expect(sharedForm).toMatchObject({ id: 'edge-form-owner-personal' })
    await expect(
      api.apiUpdateForm('edge-form-shared', 'edge-form-owner-personal', { title: 'Denied' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiDeleteForm('edge-form-shared', 'edge-form-owner-personal'),
    ).rejects.toMatchObject({ status: 403 })

    const updatedFields = await api.apiUpdateForm('edge-form-user', 'edge-form-ws-form', {
      fields: ['A', { label: 'B' }],
    })
    expect(updatedFields.fieldCount).toBe(2)
    const closedForm = await api.apiUpdateForm('edge-form-user', 'edge-form-ws-form', {
      isClosed: true,
    })
    expect(closedForm.isClosed).toBe(true)
    const stillClosed = await api.apiUpdateForm('edge-form-user', 'edge-form-ws-form', {
      title: 'Closed title',
    })
    expect(stillClosed.isClosed).toBe(true)
  })

  it('covers chat fallbacks, empty memberships, ghost conversations, and unreadable sends', async () => {
    await seedUser('edge-chat-user')
    await seedUser('edge-chat-other')
    await seedUser('edge-chat-empty')
    await seedUser('edge-chat-fresh')
    await seedUser('edge-chat-pair')
    await seedWorkspace('edge-chat-ws', 'edge-chat-user')
    await testDb.insert(schema.workspaceMembers).values([
      {
        id: 'edge-chat-wm-1',
        workspaceId: 'edge-chat-ws',
        userId: 'edge-chat-user',
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        createdAt: now,
      },
      {
        id: 'edge-chat-wm-2',
        workspaceId: 'edge-chat-ws',
        userId: 'edge-chat-other',
        role: 'member',
        accessScope: 'write',
        keychainScope: false,
        createdAt: now,
      },
      {
        id: 'edge-chat-wm-3',
        workspaceId: 'edge-chat-ws',
        userId: 'edge-chat-fresh',
        role: 'member',
        accessScope: 'write',
        keychainScope: false,
        createdAt: now,
      },
      {
        id: 'edge-chat-wm-4',
        workspaceId: 'edge-chat-ws',
        userId: 'edge-chat-pair',
        role: 'member',
        accessScope: 'write',
        keychainScope: false,
        createdAt: now,
      },
    ])
    await testDb.insert(schema.conversations).values([
      {
        id: 'edge-chat-title-only',
        creatorId: 'edge-chat-user',
        type: 'group',
        title: 'Only Title',
        name: null,
        participantCount: null,
        lastMessageText: null,
        lastMessageAt: null,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-chat-noname',
        creatorId: 'edge-chat-user',
        type: 'direct',
        title: null,
        name: null,
        participantCount: null,
        lastMessageText: null,
        lastMessageAt: null,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-chat-group',
        creatorId: 'edge-chat-user',
        type: 'group',
        name: 'Group chat',
        participantCount: 2,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
    await testDb.insert(schema.conversationMembers).values([
      {
        id: 'edge-chat-group-pair',
        conversationId: 'edge-chat-group',
        userId: 'edge-chat-pair',
        role: 'member',
        joinedAt: 1,
      },
      {
        id: 'edge-chat-group-other',
        conversationId: 'edge-chat-group',
        userId: 'edge-chat-other',
        role: 'member',
        joinedAt: 1,
      },
      {
        id: 'edge-chat-ghost-member',
        conversationId: 'edge-chat-ghost',
        userId: 'edge-chat-user',
        role: 'member',
        joinedAt: 1,
      },
    ])
    await testDb.insert(schema.inboxChannels).values({
      id: 'edge-chat-raw-channel',
      conversationId: 'edge-chat-group',
      name: 'Raw channel',
      slug: 'raw-channel',
      kind: '',
      position: 0,
      createdBy: 'edge-chat-user',
      createdAt: now,
      updatedAt: now,
    })

    expect(await api.apiListChats('edge-chat-empty')).toEqual([])
    const rawChats = await api.apiListChats('edge-chat-user')
    expect(rawChats.find((row) => row.id === 'edge-chat-title-only')).toMatchObject({
      name: 'Only Title',
      participantCount: 1,
      lastMessage: '',
    })
    expect(rawChats.find((row) => row.id === 'edge-chat-noname')).toMatchObject({ name: 'Chat' })
    expect(await api.apiGetChat('edge-chat-user', 'edge-chat-title-only')).toMatchObject({
      name: 'Only Title',
      participantCount: 1,
    })

    const freshDirect = await api.apiCreateChat('edge-chat-fresh', {
      participantId: 'edge-chat-other',
    })
    expect(freshDirect.conversationId).toBeTruthy()
    const pairDirect = await api.apiCreateChat('edge-chat-pair', {
      participantId: 'edge-chat-other',
    })
    expect(pairDirect.conversationId).toBeTruthy()

    await expect(
      api.apiGetChat('edge-chat-user', 'edge-chat-ghost'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiListChatChannels('edge-chat-user', 'edge-chat-ghost'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiListChatChannels('edge-chat-empty', 'edge-chat-group'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiSendChatMessage('edge-chat-empty', 'edge-chat-group', { content: 'nope' }),
    ).rejects.toMatchObject({ status: 404 })

    const channels = await api.apiListChatChannels('edge-chat-user', 'edge-chat-group')
    expect(channels[0]).toMatchObject({ kind: 'custom', position: 0 })
  })

  it('covers flow trigger fallbacks, metadata and link guards, draft status, and update branches', async () => {
    await seedUser('edge-flow-user')
    await seedUser('edge-flow-other')
    await seedWorkspace('edge-flow-ws', 'edge-flow-user')
    await seedWorkspace('edge-flow-other-ws', 'edge-flow-other')
    await seedSubscription('edge-flow-user')

    const created = await api.apiCreateFlow('edge-flow-user', {
      name: 'Edge flow',
      triggers: [null, { title: '   ' }],
      workspaceId: 'edge-flow-ws',
    })
    expect(created.id).toBeTruthy()

    await testDb.insert(schema.workflows).values([
      {
        id: 'edge-flow-draft',
        workflowId: 'edge-flow-draft',
        name: 'Draft flow',
        description: '',
        niche: 'general',
        steps: '[]',
        triggers: '[]',
        metadata: null,
        reviewStatus: null,
        flowKind: 'automation',
        isPublic: false,
        ownerId: 'edge-flow-user',
        installCount: 0,
        version: 1,
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-flow-meta-disallowed',
        workflowId: 'edge-flow-meta-disallowed',
        name: 'Meta other',
        description: '',
        niche: 'general',
        steps: '[]',
        triggers: '[]',
        metadata: JSON.stringify({ workspaceId: 'edge-flow-other-ws' }),
        reviewStatus: 'approved',
        flowKind: 'automation',
        isPublic: false,
        ownerId: 'edge-flow-user',
        installCount: 0,
        version: 1,
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-flow-link-disallowed',
        workflowId: 'edge-flow-link-disallowed',
        name: 'Link other',
        description: '',
        niche: 'general',
        steps: '[]',
        triggers: '[]',
        metadata: null,
        reviewStatus: 'approved',
        flowKind: 'automation',
        isPublic: false,
        ownerId: 'edge-flow-user',
        installCount: 0,
        version: 1,
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-flow-ownerless',
        workflowId: 'edge-flow-ownerless',
        name: 'Ownerless',
        description: '',
        niche: 'general',
        steps: '[]',
        triggers: '[]',
        metadata: null,
        reviewStatus: null,
        flowKind: 'automation',
        isPublic: false,
        ownerId: null,
        installCount: 0,
        version: 1,
        isTrash: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'edge-flow-null-deletedAt',
        workflowId: 'edge-flow-null-deletedAt',
        name: 'Deleted marker',
        description: '',
        niche: 'general',
        steps: '[]',
        triggers: '[]',
        metadata: null,
        reviewStatus: 'approved',
        flowKind: 'automation',
        isPublic: false,
        ownerId: 'edge-flow-user',
        installCount: 0,
        version: 1,
        isTrash: false,
        deletedAt: '',
        createdAt: now,
        updatedAt: now,
      },
    ])
    await testDb.insert(schema.workspaceObjects).values({
      id: 'edge-flow-link-row',
      workspaceId: 'edge-flow-other-ws',
      entityKind: 'flow',
      entityId: 'edge-flow-link-disallowed',
      userId: 'edge-flow-user',
      createdAt: now,
    })
    const actor = {
      userId: 'edge-flow-user',
      scopes: ['flows:read', 'flows:write'] as never,
      tokenId: 'edge-flow-actor',
    }

    const listed = await api.apiListFlows('edge-flow-user')
    expect(listed.find((flow) => flow.id === 'edge-flow-draft')).toMatchObject({ status: 'draft' })
    expect(await api.apiGetFlow('edge-flow-user', 'edge-flow-draft')).toMatchObject({
      status: 'draft',
    })
    expect(await api.apiGetFlow('edge-flow-user', 'edge-flow-draft', actor)).toMatchObject({
      status: 'draft',
    })

    await expect(
      api.apiUpdateFlow('edge-flow-user', 'edge-flow-meta-disallowed', { name: 'No' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiGetFlow('edge-flow-user', 'edge-flow-meta-disallowed', actor),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateFlow('edge-flow-user', 'edge-flow-link-disallowed', { name: 'No' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiGetFlow('edge-flow-user', 'edge-flow-link-disallowed', actor),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateFlow('edge-flow-user', 'edge-flow-null-deletedAt', { name: 'No' }),
    ).rejects.toMatchObject({ status: 404 })

    await expect(api.apiGetFlow('edge-flow-user', 'edge-flow-ownerless', actor)).resolves.toMatchObject({
      id: 'edge-flow-ownerless',
      status: 'draft',
    })
    const ownerlessUpdated = await api.apiUpdateFlow(
      'edge-flow-user',
      'edge-flow-ownerless',
      { name: 'Actor ownerless', workspaceId: 'edge-flow-ws' },
      actor,
    )
    expect(ownerlessUpdated).toMatchObject({ title: 'Actor ownerless', workspaceId: 'edge-flow-ws' })

    const kindUpdated = await api.apiUpdateFlow('edge-flow-user', created.id, {
      kind: 'custom-edge',
    })
    expect(kindUpdated).toMatchObject({ kind: 'custom-edge' })
    const kindFallback = await api.apiUpdateFlow('edge-flow-user', created.id, {
      kind: '',
      flowKind: '',
    })
    expect(kindFallback).toMatchObject({ kind: 'automation' })
    const snakeWorkspace = await api.apiUpdateFlow('edge-flow-user', created.id, {
      workspace_id: 'edge-flow-ws',
    })
    expect(snakeWorkspace).toMatchObject({ workspaceId: 'edge-flow-ws' })
  })
})

describe('api-v1 edge coverage: TOTP linkage, grants, MEK resolution, and agent paths', () => {
  const mek = new Uint8Array(32).fill(11)
  const mekB64 = Buffer.from(mek).toString('base64')

  it('covers TOTP linkage, metadata parsing, and actor access branches', async () => {
    expect(api.resolveMek('AAAA')).toBeNull()
    expect(api.resolveMek('!!!')).toBeNull()

    await seedUser('cov-meta-user')
    await seedWorkspace('cov-meta-ws', 'cov-meta-user')
    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'cov-meta-ok',
        userId: 'cov-meta-user',
        account: 'Meta OK',
        encryptedSecret: 'x',
        metadata: JSON.stringify({ workspaceId: 'cov-meta-ws' }),
        createdAt: now,
      },
      {
        id: 'cov-meta-array',
        userId: 'cov-meta-user',
        account: 'Meta Array',
        encryptedSecret: 'x',
        metadata: '[]',
        createdAt: now,
      },
      {
        id: 'cov-meta-empty-secret',
        userId: 'cov-meta-user',
        account: 'Meta Empty',
        encryptedSecret: '',
        metadata: JSON.stringify({ workspaceId: 'cov-meta-ws' }),
        createdAt: now,
      },
    ])
    await expect(api.apiGetTotp('cov-meta-user', 'cov-meta-ok')).resolves.toMatchObject({
      id: 'cov-meta-ok',
    })
    await expect(api.apiGetTotp('cov-meta-user', 'cov-meta-array')).resolves.toMatchObject({
      id: 'cov-meta-array',
    })
    await expect(
      api.apiGetTotp('cov-meta-user', 'cov-meta-empty-secret', { mek }),
    ).resolves.toMatchObject({ id: 'cov-meta-empty-secret' })

    await seedUser('cov-link-owner')
    await seedUser('cov-link-viewer')
    await seedWorkspace('cov-link-allow1', 'cov-link-owner')
    await seedWorkspace('cov-link-allow2', 'cov-link-owner')
    await seedWorkspace('cov-link-nokey', 'cov-link-owner')
    await seedWorkspace('cov-link-deny', 'cov-link-owner')
    await seedWorkspaceMember('cov-link-allow1', 'cov-link-viewer', {
      accessScope: 'read',
      keychainScope: true,
    })
    await seedWorkspaceMember('cov-link-allow2', 'cov-link-viewer', {
      accessScope: 'write',
      keychainScope: true,
    })
    await seedWorkspaceMember('cov-link-nokey', 'cov-link-viewer', {
      accessScope: 'write',
      keychainScope: false,
    })
    await testDb.insert(schema.totpSecrets).values({
      id: 'cov-multi-totp',
      userId: 'cov-link-owner',
      account: 'Multi Link',
      encryptedSecret: 'x',
      metadata: null,
      createdAt: now,
    })
    await testDb.insert(schema.workspaceObjects).values([
      {
        id: 'cov-link-deny-row',
        workspaceId: 'cov-link-deny',
        entityKind: 'totp',
        entityId: 'cov-multi-totp',
        userId: 'cov-link-owner',
        createdAt: now,
      },
      {
        id: 'cov-link-nokey-row',
        workspaceId: 'cov-link-nokey',
        entityKind: 'totp',
        entityId: 'cov-multi-totp',
        userId: 'cov-link-owner',
        createdAt: now,
      },
      {
        id: 'cov-link-allow1-row',
        workspaceId: 'cov-link-allow1',
        entityKind: 'totp',
        entityId: 'cov-multi-totp',
        userId: 'cov-link-owner',
        createdAt: now,
      },
      {
        id: 'cov-link-allow2-row',
        workspaceId: 'cov-link-allow2',
        entityKind: 'totp',
        entityId: 'cov-multi-totp',
        userId: 'cov-link-owner',
        createdAt: now,
      },
    ])
    await expect(api.apiGetTotp('cov-link-viewer', 'cov-multi-totp')).resolves.toMatchObject({
      id: 'cov-multi-totp',
    })
    await expect(
      api.apiUpdateTotp('cov-link-viewer', 'cov-multi-totp', { name: 'Linked Update' }),
    ).resolves.toMatchObject({ id: 'cov-multi-totp' })
    await expect(api.apiDeleteTotp('cov-link-viewer', 'cov-multi-totp')).resolves.toMatchObject({
      deleted: true,
    })

    await seedUser('cov-totp-owner')
    await seedUser('cov-totp-reader')
    await seedUser('cov-totp-writer')
    await seedWorkspace('cov-totp-owner', 'cov-totp-owner')
    await seedWorkspaceMember('cov-totp-owner', 'cov-totp-reader', {
      accessScope: 'read',
      keychainScope: true,
    })
    await seedWorkspaceMember('cov-totp-owner', 'cov-totp-writer', {
      accessScope: 'write',
      keychainScope: true,
    })
    await testDb.insert(schema.totpSecrets).values({
      id: 'cov-totp-personal-row',
      userId: 'cov-totp-owner',
      account: 'Personal Row',
      encryptedSecret: 'x',
      metadata: null,
      createdAt: now,
    })
    const readerActor = {
      userId: 'cov-totp-reader',
      scopes: ['totp:read' as const],
      tokenId: 'cov-totp-reader-tok',
    }
    const writerActor = {
      userId: 'cov-totp-writer',
      scopes: ['totp:write' as const],
      tokenId: 'cov-totp-writer-tok',
    }
    await expect(
      api.apiGetTotp('cov-totp-reader', 'cov-totp-personal-row', { actor: readerActor }),
    ).resolves.toMatchObject({ id: 'cov-totp-personal-row' })
    await expect(
      api.apiUpdateTotp(
        'cov-totp-writer',
        'cov-totp-personal-row',
        { name: 'Writer Updated' },
        { actor: writerActor },
      ),
    ).resolves.toMatchObject({ id: 'cov-totp-personal-row' })
    await expect(
      api.apiDeleteTotp('cov-totp-writer', 'cov-totp-personal-row', writerActor),
    ).resolves.toMatchObject({ deleted: true })

    await seedUser('cov-totp-nokey')
    await seedWorkspaceMember('cov-totp-owner', 'cov-totp-nokey', {
      accessScope: 'write',
      keychainScope: false,
    })
    await testDb.insert(schema.totpSecrets).values({
      id: 'cov-totp-nokey-row',
      userId: 'cov-totp-owner',
      account: 'NoKey Row',
      encryptedSecret: 'x',
      metadata: null,
      createdAt: now,
    })
    const nokeyActor = {
      userId: 'cov-totp-nokey',
      scopes: ['totp:write' as const, 'totp:read' as const],
      tokenId: 'cov-totp-nokey-tok',
    }
    const ownerActor = {
      userId: 'cov-totp-owner',
      scopes: ['totp:write' as const, 'totp:read' as const],
      tokenId: 'cov-totp-owner-tok',
    }
    await expect(
      api.apiGetTotp('cov-totp-nokey', 'cov-totp-nokey-row', { actor: ownerActor }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateTotp('cov-totp-nokey', 'cov-totp-nokey-row', { name: 'Nope' }, { actor: ownerActor }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiDeleteTotp('cov-totp-nokey', 'cov-totp-nokey-row', ownerActor),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiGetTotp('cov-totp-nokey', 'cov-totp-nokey-row', { actor: nokeyActor }),
    ).rejects.toMatchObject({ status: 404 })
  })

  it('covers TOTP grant matching and inherited listing edges', async () => {
    await seedUser('cov-grant-user')
    await testDb.insert(schema.totpSecrets).values({
      id: 'cov-grant-own',
      userId: 'cov-grant-user',
      account: 'Grant Own',
      encryptedSecret: 'x',
      metadata: null,
      createdAt: now,
    })
    const makeGrant = (overrides: Record<string, unknown> = {}) => ({
      id: 'cov-grant-1',
      tokenId: 'cov-grant-tok',
      resourceType: 'totp',
      resourceId: 'cov-grant-own',
      resources: [] as { resourceType: string; resourceId: string }[],
      permission: 'viewer',
      createdAt: now,
      expiresAt: null as string | null,
      revokedAt: null as string | null,
      ...overrides,
    })
    const makeBoundActor = (overrides: Record<string, unknown> = {}) => ({
      userId: 'cov-grant-user',
      scopes: ['totp:read' as const],
      tokenId: 'cov-grant-tok',
      category: 'collaborator_token' as const,
      ...overrides,
    })
    const plainActor = {
      userId: 'cov-grant-user',
      scopes: ['totp:read' as const],
      tokenId: 'cov-grant-plain',
    }
    const noGrantActor = makeBoundActor({ grant: null })
    const revokedGrantActor = makeBoundActor({
      grant: makeGrant({ revokedAt: now }),
    })
    const expiredGrantActor = makeBoundActor({
      grant: makeGrant({ expiresAt: '2000-01-01T00:00:00.000Z' }),
    })
    const primaryMatchActor = makeBoundActor({ grant: makeGrant() })
    const primaryMismatchIdActor = makeBoundActor({
      grant: makeGrant({ resourceId: 'cov-grant-other' }),
    })
    const primaryMismatchTypeActor = makeBoundActor({
      grant: makeGrant({ resourceType: 'note' }),
    })
    const multiGrantActor = makeBoundActor({
      grant: makeGrant({
        resources: [
          { resourceType: 'note', resourceId: 'cov-grant-own' },
          { resourceType: 'totp', resourceId: 'cov-grant-other' },
          { resourceType: 'totp', resourceId: 'cov-grant-own' },
        ],
      }),
    })

    const cases = [
      plainActor,
      noGrantActor,
      revokedGrantActor,
      expiredGrantActor,
      primaryMatchActor,
      primaryMismatchIdActor,
      primaryMismatchTypeActor,
      multiGrantActor,
    ]
    for (const actor of cases) {
      const listed = await api.apiListTotp('cov-grant-user', { actor })
      expect(listed.some((row) => row.id === 'cov-grant-own')).toBe(true)
    }
    expect(await api.apiListTotp('')).toEqual([])

    await seedUser('cov-inh-owner')
    await seedUser('cov-inh-viewer')
    await seedWorkspace('cov-inh-owner', 'cov-inh-owner')
    await seedWorkspaceMember('cov-inh-owner', 'cov-inh-viewer', {
      accessScope: 'read',
      keychainScope: true,
    })
    expect(await api.apiListTotp('cov-inh-viewer')).toEqual([])

    await seedUser('cov-inh2-owner')
    await seedUser('cov-inh2-viewer')
    await seedWorkspace('cov-inh2-owner', 'cov-inh2-owner')
    await seedWorkspaceMember('cov-inh2-owner', 'cov-inh2-viewer', {
      accessScope: 'read',
      keychainScope: true,
    })
    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'cov-inh2-linked',
        userId: 'cov-inh2-owner',
        account: 'Inherited Linked',
        encryptedSecret: 'x',
        metadata: null,
        createdAt: now,
      },
      {
        id: 'cov-inh2-free',
        userId: 'cov-inh2-owner',
        account: 'Inherited Free',
        encryptedSecret: 'x',
        metadata: null,
        createdAt: now,
      },
    ])
    await testDb.insert(schema.workspaceObjects).values({
      id: 'cov-inh2-link-row',
      workspaceId: 'cov-inh2-owner',
      entityKind: 'totp',
      entityId: 'cov-inh2-linked',
      userId: 'cov-inh2-owner',
      createdAt: now,
    })
    const inherited = await api.apiListTotp('cov-inh2-viewer')
    expect(inherited.map((row) => row.id)).toContain('cov-inh2-free')
  })

  it('covers agent identity MEK resolution and managed resolution guards', async () => {
    await seedUser('cov-agent-owner')
    await testDb.insert(schema.agents).values([
      {
        id: 'cov-cfg-mehex',
        ownerId: 'cov-agent-owner',
        publicKey: 'pk-mehex',
        config: JSON.stringify({ mekHex: mekB64 }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-cfg-mek',
        ownerId: 'cov-agent-owner',
        publicKey: 'pk-mek',
        config: JSON.stringify({ mek: mekB64 }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-cfg-entropy',
        ownerId: 'cov-agent-owner',
        publicKey: 'pk-entropy',
        config: JSON.stringify({ entropyHex: mekB64 }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-cfg-empty',
        ownerId: 'cov-agent-owner',
        publicKey: 'pk-empty',
        config: JSON.stringify({ mekHex: '', mek: '', entropyHex: '' }),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-cfg-bad',
        ownerId: 'cov-agent-owner',
        publicKey: 'pk-bad',
        config: JSON.stringify({ mekHex: 'AAAA' }),
        createdAt: now,
        updatedAt: now,
      },
    ])
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: 'agent_cov-cfg-mehex' }),
    ).resolves.toMatchObject({ hasSecret: true })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: 'agent_cov-cfg-mek' }),
    ).resolves.toMatchObject({ hasSecret: true })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: 'agent_cov-cfg-entropy' }),
    ).resolves.toMatchObject({ hasSecret: true })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: 'agent_cov-cfg-empty' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: 'agent_cov-cfg-bad' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: 'agent_cov-missing' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('', { secret: 'A', agentId: 'agent_cov-missing' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'A', agentId: '   ' }),
    ).resolves.toMatchObject({ hasSecret: true })

    const insertProfile = async (
      id: string,
      userId: string,
      preferences: string | null,
    ) => {
      await testDb.insert(schema.profiles).values({
        id,
        userId,
        username: userId,
        preferences,
        createdAt: now,
        updatedAt: now,
      })
    }
    await insertProfile(
      'agent_cov-prof-wrong',
      'cov-prof-user-wrong',
      JSON.stringify({ ownerId: 'someone-else', mekHex: mekB64 }),
    )
    await insertProfile('cov-prof-empty', 'cov-prof-user-empty', null)
    await insertProfile(
      'agent_cov-prof-noraw',
      'cov-prof-user-noraw',
      JSON.stringify({ ownerId: 'cov-agent-owner' }),
    )
    await insertProfile(
      'agent_cov-prof-emptyraw',
      'cov-prof-user-emptyraw',
      JSON.stringify({ ownerId: 'cov-agent-owner', mekHex: '', mek: '', entropyHex: '' }),
    )
    await insertProfile(
      'agent_cov-prof-mehex',
      'cov-prof-user-mehex',
      JSON.stringify({ ownerId: 'cov-agent-owner', mekHex: mekB64 }),
    )
    await insertProfile(
      'cov-prof-mek',
      'cov-prof-user-mek',
      JSON.stringify({ ownerId: 'cov-agent-owner', mek: mekB64 }),
    )
    await insertProfile(
      'agent_cov-prof-entropy',
      'cov-prof-user-entropy',
      JSON.stringify({ ownerId: 'cov-agent-owner', entropyHex: mekB64 }),
    )
    await insertProfile(
      'agent_cov-prof-bad',
      'cov-prof-user-bad',
      JSON.stringify({ ownerId: 'cov-agent-owner', mekHex: 'AAAA', mek: mekB64 }),
    )

    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'agent_cov-prof-wrong' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'cov-prof-empty' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'agent_cov-prof-noraw' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'agent_cov-prof-emptyraw' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'agent_cov-prof-mehex' }),
    ).resolves.toMatchObject({ hasSecret: true })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'cov-prof-mek' }),
    ).resolves.toMatchObject({ hasSecret: true })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'agent_cov-prof-entropy' }),
    ).resolves.toMatchObject({ hasSecret: true })
    await expect(
      api.apiCreateTotp('cov-agent-owner', { secret: 'P', agentId: 'agent_cov-prof-bad' }),
    ).rejects.toMatchObject({ status: 400, code: 'mek_required' })

    await seedUser('cov-mek-user')
    for (const category of ['agentic_pat', 'agent_provisioning_key', 'agent_enclave_token']) {
      const actor = {
        userId: 'cov-mek-user',
        scopes: ['vault:write' as const],
        tokenId: `cov-mek-${category}`,
        category,
      }
      await expect(
        api.apiCreateTotp('cov-mek-user', { secret: 'X' }, { actor: actor as never }),
      ).rejects.toMatchObject({ status: 400, code: 'mek_required' })
    }

    await seedUser('cov-agentic-creator')
    await seedWorkspace('cov-agentic-ws', 'cov-agentic-creator', {
      ownerId: null,
      isAgentic: true,
    })
    await testDb.insert(schema.agents).values({
      id: 'cov-agentic-creator',
      ownerId: 'cov-agentic-creator',
      publicKey: 'pk-agentic',
      config: JSON.stringify({ mekHex: mekB64 }),
      createdAt: now,
      updatedAt: now,
    })
    await expect(
      api.apiCreateTotp('cov-agentic-creator', {
        secret: 'AGENTIC',
        workspaceId: 'cov-agentic-ws',
      }),
    ).resolves.toMatchObject({ hasSecret: true })
    await seedUser('   ')
    await seedUser('cov-agentic-empty-user')
    await seedWorkspace('cov-agentic-empty-ws', '   ', {
      ownerId: null,
      isAgentic: true,
    })
    await expect(
      api.apiCreateTotp('cov-agentic-empty-user', {
        secret: 'EMPTY',
        workspaceId: 'cov-agentic-empty-ws',
      }),
    ).rejects.toMatchObject({ status: 403 })

    await seedUser('cov-escrow-viewer')
    await seedUser('cov-escrow-owner')
    await seedWorkspace('cov-escrow-ws', 'cov-escrow-owner')
    await seedWorkspaceMember('cov-escrow-ws', 'cov-escrow-viewer', {
      accessScope: 'read',
      keychainScope: true,
    })
    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'cov-escrow-shared',
        userId: 'cov-escrow-owner',
        account: 'Escrow Shared',
        encryptedSecret: 'x',
        metadata: null,
        createdAt: now,
      },
    ])
    await testDb.insert(schema.workspaceObjects).values([
      {
        id: 'cov-escrow-shared-link',
        workspaceId: 'cov-escrow-ws',
        entityKind: 'totp',
        entityId: 'cov-escrow-shared',
        userId: 'cov-escrow-owner',
        createdAt: now,
      },
    ])
    const escrowGrant = {
      id: 'cov-escrow-grant',
      tokenId: 'cov-escrow-tok',
      resourceType: 'totp',
      resourceId: 'cov-escrow-shared',
      resources: [],
      permission: 'viewer',
      createdAt: now,
      expiresAt: null,
      revokedAt: null,
    }
    const escrowActors = [
      undefined,
      {
        userId: 'cov-escrow-viewer',
        scopes: ['totp:read' as const],
        tokenId: 'cov-escrow-read',
      },
      {
        userId: 'cov-escrow-viewer',
        scopes: ['totp:read' as const],
        tokenId: 'cov-escrow-agent',
        category: 'agentic_pat',
      },
      {
        userId: 'cov-escrow-viewer',
        scopes: ['totp:read' as const],
        tokenId: 'cov-escrow-bound',
        category: 'collaborator_token',
        grant: null,
      },
      {
        userId: 'cov-escrow-viewer',
        scopes: ['totp:read' as const],
        tokenId: 'cov-escrow-bound-active',
        category: 'collaborator_token',
        grant: escrowGrant,
      },
    ]
    for (const actor of escrowActors) {
      const listed = await api.apiListTotp('cov-escrow-viewer', {
        actor: actor as never,
      })
      expect(listed.some((row) => row.id === 'cov-escrow-shared')).toBe(true)
    }
  }, 30_000)
})

describe('api-v1 edge coverage: shared visibility, session, and chat branches', () => {
  it('covers encrypted shared visibility and actor workspace checks', async () => {
    for (const id of [
      'cov-vis-owner',
      'cov-vis-collab',
      'cov-vis-nokey',
      'cov-vis-direct',
      'cov-vis-writer',
    ]) {
      await seedUser(id)
    }
    await seedWorkspace('cov-vis-owner', 'cov-vis-owner')
    await seedWorkspaceMember('cov-vis-owner', 'cov-vis-collab', {
      accessScope: 'read',
      keychainScope: true,
    })
    await seedWorkspaceMember('cov-vis-owner', 'cov-vis-nokey', {
      accessScope: 'write',
      keychainScope: false,
    })
    await seedWorkspaceMember('cov-vis-owner', 'cov-vis-writer', {
      accessScope: 'write',
      keychainScope: true,
    })
    await seedIdea('cov-vis-idea-enc', 'cov-vis-owner', { isEncrypted: true })
    await seedGoal('cov-vis-goal-enc', 'cov-vis-owner', { isEncrypted: true })
    await testDb.insert(schema.collaborators).values([
      {
        id: 'cov-vis-direct-idea',
        resourceType: 'note',
        resourceId: 'cov-vis-idea-enc',
        userId: 'cov-vis-direct',
        permission: 'editor',
        inviterId: 'cov-vis-owner',
        status: 'accepted',
        accepted: true,
        invitedAt: now,
      },
      {
        id: 'cov-vis-direct-goal',
        resourceType: 'goal',
        resourceId: 'cov-vis-goal-enc',
        userId: 'cov-vis-direct',
        permission: 'editor',
        inviterId: 'cov-vis-owner',
        status: 'accepted',
        accepted: true,
        invitedAt: now,
      },
    ])
    const collabActor = {
      userId: 'cov-vis-collab',
      scopes: ['notes:read' as const],
      tokenId: 'cov-vis-collab-tok',
    }
    await expect(
      api.apiGetIdea('cov-vis-collab', 'cov-vis-idea-enc', collabActor),
    ).resolves.toMatchObject({ id: 'cov-vis-idea-enc' })

    const directActor = {
      userId: 'cov-vis-direct',
      scopes: ['notes:write' as const, 'goals:write' as const],
      tokenId: 'cov-vis-direct-tok',
    }
    await expect(
      api.apiUpdateIdea('cov-vis-direct', 'cov-vis-idea-enc', { title: 'Direct idea' }, 'api', directActor),
    ).resolves.toMatchObject({ id: 'cov-vis-idea-enc' })
    await expect(
      api.apiUpdateGoal('cov-vis-direct', 'cov-vis-goal-enc', { title: 'Direct goal' }, 'api', directActor),
    ).resolves.toMatchObject({ id: 'cov-vis-goal-enc' })

    const nokeyActor = {
      userId: 'cov-vis-nokey',
      scopes: ['notes:write' as const, 'goals:write' as const],
      tokenId: 'cov-vis-nokey-tok',
    }
    await expect(
      api.apiUpdateIdea('cov-vis-nokey', 'cov-vis-idea-enc', { title: 'NoKey' }, 'api', nokeyActor),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateGoal('cov-vis-nokey', 'cov-vis-goal-enc', { title: 'NoKey' }, 'api', nokeyActor),
    ).rejects.toMatchObject({ status: 403 })

    const writerActor = {
      userId: 'cov-vis-writer',
      scopes: ['notes:write' as const, 'goals:write' as const],
      tokenId: 'cov-vis-writer-tok',
    }
    await expect(
      api.apiUpdateIdea('cov-vis-writer', 'cov-vis-idea-enc', { title: 'Writer' }, 'api', writerActor),
    ).resolves.toMatchObject({ id: 'cov-vis-idea-enc' })
    await expect(
      api.apiUpdateGoal('cov-vis-writer', 'cov-vis-goal-enc', { title: 'Writer' }, 'api', writerActor),
    ).resolves.toMatchObject({ id: 'cov-vis-goal-enc' })
  })

  it('covers session message failures, resume without checkpoints, and empty chat workspace lists', async () => {
    await seedUser('cov-msg-user')
    await seedUser('cov-msg-other')
    await seedWorkspace('cov-msg-ws', 'cov-msg-other')
    await testDb.insert(schema.agenticSessions).values({
      id: 'cov-msg-sess',
      userId: 'cov-msg-user',
      createdAt: now,
      updatedAt: now,
    })
    await testDb.insert(schema.workspaceObjects).values({
      id: 'cov-msg-link',
      workspaceId: 'cov-msg-ws',
      entityKind: 'agent_session',
      entityId: 'cov-msg-sess',
      userId: 'cov-msg-user',
      createdAt: now,
    })
    await expect(
      api.apiPostAgentMessage('cov-msg-user', 'cov-msg-sess', { content: 'hello' }),
    ).rejects.toMatchObject({ status: 404 })

    await seedUser('cov-resume-user')
    await testDb.insert(schema.agenticSessions).values({
      id: 'cov-resume-sess',
      userId: 'cov-resume-user',
      createdAt: now,
      updatedAt: now,
    })
    await expect(
      api.apiResumeAgentSession('cov-resume-user', { sessionId: 'cov-resume-sess' }),
    ).resolves.toMatchObject({
      session: { id: 'cov-resume-sess' },
    })

    await seedUser('cov-chat-fresh')
    await seedUser('cov-chat-other')
    await expect(
      api.apiCreateChat('cov-chat-fresh', { participantId: 'cov-chat-other' }),
    ).rejects.toMatchObject({ status: 403 })
  })
})

describe('api-v1 edge coverage: vault views, public shares, and workspace fallbacks', () => {
  it('covers vault view fallbacks, plaintext detection, escrow without secrets, and public share edges', async () => {
    const mekV = new Uint8Array(32).fill(13)
    const mekVB64 = Buffer.from(mekV).toString('base64')
    await seedUser('cov-vault-owner')
    await seedUser('cov-vault-viewer')
    await seedUser('cov-vault-escrow-owner')
    await seedUser('cov-vault-personal-owner')
    await seedUser('cov-vault-personal-member')
    await seedUser('cov-vault-personal-writer')
    await seedUser('cov-vault-bound-caller')
    await seedUser('cov-vault-collab')
    await seedUser('cov-vpub-owner')

    await seedWorkspace('cov-vault-escrow-ws', 'cov-vault-escrow-owner')
    await seedWorkspaceMember('cov-vault-escrow-ws', 'cov-vault-viewer', {
      accessScope: 'read',
      keychainScope: true,
    })
    await seedWorkspace('cov-vault-personal-owner', 'cov-vault-personal-owner')
    await seedWorkspaceMember('cov-vault-personal-owner', 'cov-vault-personal-member', {
      accessScope: 'read',
      keychainScope: true,
    })
    await seedWorkspaceMember('cov-vault-personal-owner', 'cov-vault-personal-writer', {
      accessScope: 'write',
      keychainScope: true,
    })

    await testDb.insert(schema.vaultItems).values([
      {
        id: 'cov-vault-raw-empty',
        userId: 'cov-vault-owner',
        title: '',
        type: '',
        encryptedData: '',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-raw-custom-type',
        userId: 'cov-vault-owner',
        title: 'Custom Type',
        type: 'custom',
        encryptedData: '',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-locked-title',
        userId: 'cov-vault-owner',
        title: 'Plain Locked Title',
        type: 'login',
        encryptedData: 'secret',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-plain-ws',
        userId: 'cov-vault-owner',
        title: 'Whitespace Fields',
        type: 'login',
        encryptedData: '',
        password: 'plainpass',
        customFields: '   ',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-plain-untitled',
        userId: 'cov-vault-owner',
        title: '',
        type: 'login',
        encryptedData: '',
        password: 'plainpass',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-card-only',
        userId: 'cov-vault-owner',
        title: 'Card Only',
        type: 'card',
        encryptedData: '',
        cardNumber: '4111',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-update-meta-fallback',
        userId: 'cov-vault-owner',
        title: 'Meta Fallback',
        type: 'note',
        encryptedData: '',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-update-type-fallback',
        userId: 'cov-vault-owner',
        title: 'Type Fallback',
        type: '',
        encryptedData: '',
        metadata: '{}',
        isTrashed: false,
        storageVersion: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-migrate-noname',
        userId: 'cov-vault-owner',
        title: '',
        type: 'login',
        encryptedData: 'legacy-pass',
        metadata: JSON.stringify({ itemType: 'login' }),
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-prune-v1',
        userId: 'cov-vault-owner',
        title: 'V1 Prune',
        type: 'env',
        encryptedData: '',
        metadata: JSON.stringify({
          itemType: 'env',
          customFields: JSON.stringify([
            { label: 'KEEP', value: '1' },
            { label: 'DROP', value: '2' },
          ]),
        }),
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-prune-v1-type',
        userId: 'cov-vault-owner',
        title: 'V1 Custom Prune',
        type: 'custom',
        encryptedData: '',
        metadata: JSON.stringify({
          customFields: JSON.stringify([{ label: 'KEEP', value: '1' }]),
        }),
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cov-vault-prune-v1-untitled',
        userId: 'cov-vault-owner',
        title: '',
        type: '',
        encryptedData: '',
        metadata: JSON.stringify({
          customFields: JSON.stringify([{ label: 'KEEP', value: '1' }]),
        }),
        isTrashed: false,
        storageVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
    ])

    const rawEmpty = await api.apiGetVaultItem('cov-vault-owner', 'cov-vault-raw-empty', {
      mek: mekV,
    })
    expect(rawEmpty).toMatchObject({ itemType: 'login', tags: [], name: 'Untitled' })
    const rawSealedEmpty = await api.apiGetVaultItem('cov-vault-owner', 'cov-vault-raw-empty', {
      sealed: true,
    })
    expect(rawSealedEmpty).toMatchObject({ sealed: expect.any(Object), hasSecret: false })
    const rawCustomType = await api.apiGetVaultItem(
      'cov-vault-owner',
      'cov-vault-raw-custom-type',
      { mek: mekV },
    )
    expect(rawCustomType.itemType).toBe('custom')
    const lockedTitle = await api.apiGetVaultItem('cov-vault-owner', 'cov-vault-locked-title')
    expect(lockedTitle.name).toBe('Plain Locked Title')

    const plainWs = await api.apiGetVaultItem('cov-vault-owner', 'cov-vault-plain-ws', {
      mek: mekV,
    })
    expect(plainWs).toMatchObject({ name: 'Whitespace Fields', secret: 'plainpass' })
    const plainWsNames = await api.apiGetVaultItem('cov-vault-owner', 'cov-vault-plain-ws', {
      mek: mekV,
      format: 'names',
    })
    expect(plainWsNames.names).toEqual(['WHITESPACE_FIELDS'])
    const plainUntitled = await api.apiGetVaultItem(
      'cov-vault-owner',
      'cov-vault-plain-untitled',
      { mek: mekV },
    )
    expect(plainUntitled.name).toBe('Untitled')
    const plainUntitledNames = await api.apiGetVaultItem(
      'cov-vault-owner',
      'cov-vault-plain-untitled',
      { mek: mekV, format: 'names' },
    )
    expect(plainUntitledNames.name).toBe('Untitled')
    const plainUntitledEnv = await api.apiGetVaultItem(
      'cov-vault-owner',
      'cov-vault-plain-untitled',
      { mek: mekV, format: 'env' },
    )
    expect(plainUntitledEnv.envText).toContain('UNTITLED=plainpass')
    const cardOnly = await api.apiGetVaultItem('cov-vault-owner', 'cov-vault-card-only', {
      mek: mekV,
      format: 'env',
    })
    expect(cardOnly).toMatchObject({ envText: '', hasSecret: true })

    const arrayFields = await api.apiCreateVaultItem(
      'cov-vault-owner',
      {
        name: 'Array Missing Values',
        customFields: [{ label: 'MISSING' }, { label: 'NULLVAL', value: null }],
      },
      { mek: mekV },
    )
    expect((await api.apiGetVaultItem('cov-vault-owner', arrayFields.id, { mek: mekV })).envText)
      .toContain('MISSING=')
    const objectFields = await api.apiCreateVaultItem(
      'cov-vault-owner',
      { name: 'Object Null Value', customFields: { NULLOBJ: null } },
      { mek: mekV },
    )
    expect((await api.apiGetVaultItem('cov-vault-owner', objectFields.id, { mek: mekV })).envText)
      .toContain('NULLOBJ=')
    const primitiveFields = await api.apiCreateVaultItem(
      'cov-vault-owner',
      { name: 'Primitive Fields', customFields: '"quoted"', password: 'prim-pass' },
      { mek: mekV },
    )
    expect((await api.apiGetVaultItem('cov-vault-owner', primitiveFields.id, { mek: mekV })).envText)
      .toContain('PRIMITIVE_FIELDS=prim-pass')
    const primitiveNames = await api.apiGetVaultItem(
      'cov-vault-owner',
      primitiveFields.id,
      { mek: mekV, format: 'names' },
    )
    expect(primitiveNames.names).toEqual(['PRIMITIVE_FIELDS'])
    const plainList = await api.apiListVaultItems('cov-vault-owner', {
      mek: mekV,
      format: 'names',
      limit: 200,
    })
    expect(plainList.some((item) => item.id === 'cov-vault-plain-untitled' && item.name === 'Untitled'))
      .toBe(true)

    const escrowNoSecret = await api.apiCreateVaultItem(
      'cov-vault-escrow-owner',
      { name: 'Escrow No Secret' },
      { workspaceId: 'cov-vault-escrow-ws' },
    )
    await expect(
      api.apiGetVaultItem('cov-vault-viewer', escrowNoSecret.id),
    ).resolves.toMatchObject({ hasSecret: false })
    await expect(
      api.apiGetVaultItem('cov-vault-bound-caller', escrowNoSecret.id),
    ).rejects.toMatchObject({ status: 404 })

    const personalItem = await api.apiCreateVaultItem(
      'cov-vault-personal-owner',
      { name: 'Personal Owner Item', password: 'personal-secret' },
      { mek: mekV },
    )
    await expect(
      api.apiGetVaultItem('cov-vault-personal-member', personalItem.id),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiGetVaultItem('cov-vault-personal-member', personalItem.id, {
        actor: {
          userId: 'cov-vault-personal-member',
          scopes: ['vault:read' as const],
          tokenId: 'cov-vault-personal-read-actor',
        },
      }),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      api.apiUpdateVaultItem('cov-vault-personal-member', personalItem.id, {}),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.apiUpdateVaultItem('cov-vault-personal-writer', personalItem.id, {}, {
        actor: {
          userId: 'cov-vault-personal-writer',
          scopes: ['vault:write' as const],
          tokenId: 'cov-vault-personal-write-actor',
        },
      }),
    ).rejects.toMatchObject({ status: 403 })
    await testDb.insert(schema.collaborators).values({
      id: 'cov-vault-personal-collab',
      resourceId: personalItem.id,
      resourceType: 'vault',
      userId: 'cov-vault-collab',
      permission: 'viewer',
      status: 'accepted',
      accepted: true,
    })
    await expect(
      api.apiGetVaultItem('cov-vault-collab', personalItem.id, {
        actor: {
          userId: 'cov-vault-collab',
          scopes: ['vault:read' as const],
          tokenId: 'cov-vault-collab-actor',
        },
      }),
    ).resolves.toMatchObject({ name: 'Protected Secret' })

    const boundGrant = {
      id: 'cov-vault-bound-grant',
      tokenId: 'cov-vault-bound-token',
      resourceType: 'vault',
      resourceId: personalItem.id,
      resources: [],
      permission: 'viewer',
      createdAt: now,
      expiresAt: null,
      revokedAt: null,
    }
    const boundActor = {
      userId: 'cov-vault-bound-caller',
      scopes: ['vault:read' as const],
      tokenId: 'cov-vault-bound-token',
      category: 'collaborator_token',
      grant: boundGrant,
    }
    const boundView = await api.apiGetVaultItem('cov-vault-bound-caller', personalItem.id, {
      actor: boundActor,
    })
    expect(boundView.name).toBe('Protected Secret')

    const titleOnly = await api.apiCreateVaultItem(
      'cov-vault-owner',
      { title: 'Title Only Secret', secret: 'title-secret' },
      { mek: mekV },
    )
    expect(titleOnly.name).toBe('Title Only Secret')
    const typeUpdated = await api.apiUpdateVaultItem(
      'cov-vault-owner',
      titleOnly.id,
      { type: 'env' },
      { mek: mekV },
    )
    expect(typeUpdated.itemType).toBe('env')
    const metaFallback = await api.apiUpdateVaultItem(
      'cov-vault-owner',
      'cov-vault-update-meta-fallback',
      { isFavorite: true },
    )
    expect(metaFallback.itemType).toBe('note')
    const typeFallback = await api.apiUpdateVaultItem(
      'cov-vault-owner',
      'cov-vault-update-type-fallback',
      { isFavorite: true },
    )
    expect(typeFallback.itemType).toBe('login')
    const publicOnlyItem = await api.apiCreateVaultItem(
      'cov-vault-owner',
      { name: 'Public Only Update', password: 'public-pass' },
      { mek: mekV },
    )
    await api.apiUpdateVaultItem(
      'cov-vault-owner',
      publicOnlyItem.id,
      { public: true },
      { mek: mekV },
    )
    await expect(api.apiGetPublicVaultItem(publicOnlyItem.id)).resolves.toMatchObject({
      name: 'Protected Secret',
    })
    const migrateNoName = await api.apiUpdateVaultItem(
      'cov-vault-owner',
      'cov-vault-migrate-noname',
      { password: 'new-pass' },
      { mek: mekV },
    )
    expect(migrateNoName.storageVersion).toBe(2)

    const pruneV1 = await api.apiPruneVaultEnvItem(
      'cov-vault-owner',
      'cov-vault-prune-v1',
      { keys: ['KEEP'], apply: true },
      { mek: mekV },
    )
    expect(pruneV1).toMatchObject({ kept: ['KEEP'], removed: ['DROP'], applied: true })
    const pruneV1Type = await api.apiPruneVaultEnvItem(
      'cov-vault-owner',
      'cov-vault-prune-v1-type',
      { keys: ['KEEP'], apply: true },
      { mek: mekV },
    )
    expect(pruneV1Type.applied).toBe(true)
    const pruneV1Untitled = await api.apiPruneVaultEnvItem(
      'cov-vault-owner',
      'cov-vault-prune-v1-untitled',
      { keys: ['KEEP'], apply: true },
      { mek: mekV },
    )
    expect(pruneV1Untitled.name).toBe('Untitled')

    const mekP = new Uint8Array(32).fill(17)
    const shareKeyP = Buffer.from(mekP).toString('base64')
    const publicNoSecret = await api.apiCreateVaultItem(
      'cov-vpub-owner',
      { name: 'Public No Secret', isPublic: true },
      { mek: mekP },
    )
    const publicSealedNoSecret = await api.apiGetPublicVaultItem(publicNoSecret.id)
    expect(publicSealedNoSecret).toMatchObject({
      name: 'Protected Secret',
      hasSecret: false,
      envText: null,
    })
    await expect(api.apiGetPublicVaultItem(`${publicNoSecret.id}#`)).resolves.toMatchObject({
      name: 'Protected Secret',
    })
    await expect(api.apiGetPublicVaultItem(`${publicNoSecret.id}/`)).resolves.toMatchObject({
      name: 'Protected Secret',
    })
    await expect(
      api.apiGetPublicVaultItem(publicNoSecret.id, { shareKey: 'AAAA' }),
    ).rejects.toMatchObject({ status: 400 })
    const publicUnsealedNoSecret = await api.apiGetPublicVaultItem(publicNoSecret.id, {
      shareKey: shareKeyP,
    })
    expect(publicUnsealedNoSecret.hasSecret).toBe(false)
    const publicEnvNoSecret = await api.apiCreateVaultItem(
      'cov-vpub-owner',
      {
        name: 'Public Env No Secret',
        isPublic: true,
        customFields: [{ label: 'PUBLIC_KEY', value: 'value' }],
      },
      { mek: mekP },
    )
    const publicNamesNoSecret = await api.apiGetPublicVaultItem(publicEnvNoSecret.id, {
      shareKey: shareKeyP,
      format: 'names',
    })
    expect(publicNamesNoSecret).toMatchObject({
      hasSecret: false,
      names: ['PUBLIC_KEY'],
    })
    await testDb.insert(schema.vaultItems).values({
      id: 'cov-vpub-empty-title',
      userId: 'cov-vpub-owner',
      title: '',
      type: 'login',
      encryptedData: '',
      metadata: JSON.stringify({ isPublic: true }),
      isTrashed: false,
      storageVersion: 1,
      createdAt: now,
      updatedAt: now,
    })
    const publicEmptyTitle = await api.apiGetPublicVaultItem('cov-vpub-empty-title', {
      shareKey: shareKeyP,
    })
    expect(publicEmptyTitle.name).toBe('Shared secret')

    await expect(api.apiVaultKeychainStatus('cov-vault-owner')).resolves.toMatchObject({
      managedEnabled: true,
    })
  }, 30_000)

  it('covers workspace fallback access and invite admin branches', async () => {
    await seedUser('cov-ws-creator')
    await seedUser('cov-ws-pro')
    await seedUser('cov-ws-target')
    await seedUser('cov-ws-target2')
    await seedSubscription('cov-ws-pro')
    await seedWorkspace('cov-ws-null-owner', 'cov-ws-creator', { ownerId: null })
    const creatorActor = {
      userId: 'cov-ws-creator',
      scopes: ['workspaces:write' as const],
      tokenId: 'cov-ws-creator-token',
    }
    expect(
      await api.apiGetWorkspace('cov-ws-creator', 'cov-ws-null-owner', creatorActor),
    ).toMatchObject({ id: 'cov-ws-null-owner', role: 'owner', scope: 'admin' })
    expect(
      await api.apiUpdateWorkspace(
        'cov-ws-creator',
        'cov-ws-null-owner',
        { description: 'Null owner update' },
        creatorActor,
      ),
    ).toMatchObject({ description: 'Null owner update' })

    await seedWorkspace('cov-ws-collab-target', 'cov-ws-pro')
    await seedWorkspace('cov-ws-ghost-invite', 'cov-ws-pro')
    const { sql } = await import('drizzle-orm')
    await testDb.run(sql`PRAGMA foreign_keys = OFF`)
    try {
      await testDb.insert(schema.workspaceMembers).values({
        id: 'cov-ws-ghost-member',
        workspaceId: 'cov-ws-ghost-invite',
        userId: 'cov-ws-ghost',
        role: 'admin',
        accessScope: 'admin',
        keychainScope: false,
        createdAt: now,
      })
    } finally {
      await testDb.run(sql`PRAGMA foreign_keys = ON`)
    }
    await testDb.insert(schema.collaborators).values({
      id: 'cov-ws-ghost-collab',
      resourceId: 'cov-ws-collab-target',
      resourceType: 'workspace',
      userId: 'cov-ws-ghost',
      permission: 'admin',
      status: 'accepted',
      accepted: true,
    })
    const ghostActor = {
      userId: 'cov-ws-ghost',
      scopes: ['workspaces:write' as const],
      tokenId: 'cov-ws-ghost-token',
    }
    expect(
      await api.apiGetWorkspace('cov-ws-ghost', 'cov-ws-collab-target', ghostActor),
    ).toMatchObject({ id: 'cov-ws-collab-target', scope: 'read' })
    await expect(
      api.apiUpdateWorkspace('cov-ws-ghost', 'cov-ws-collab-target', {}, ghostActor),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      api.apiAddWorkspaceCollaborator('cov-ws-ghost', 'cov-ws-ghost-invite', {
        userId: 'cov-ws-target',
      }),
    ).resolves.toMatchObject({ userId: 'cov-ws-target' })

    await seedWorkspace('cov-ws-null-add', 'cov-ws-pro', { ownerId: null })
    await expect(
      api.apiAddWorkspaceCollaborator('cov-ws-pro', 'cov-ws-null-add', {
        userId: 'cov-ws-target2',
      }),
    ).resolves.toMatchObject({ userId: 'cov-ws-target2' })

    await expect(
      api.apiListWorkspaceInvites('cov-ws-creator', 'cov-ws-null-owner', creatorActor),
    ).resolves.toMatchObject({ defaultInvite: expect.any(Object) })

    const created = await api.apiCreateWorkspace('cov-ws-pro', {
      name: 'Default Visibility Workspace',
    })
    expect(created).toMatchObject({ visibility: 'private', isPublic: false })
  })

  it('handles managed seal table failures for status, agent resolution, and escrow', async () => {
    await seedUser('cov-drop-user')
    await seedUser('cov-drop-owner')
    await seedUser('cov-drop-viewer')
    await seedWorkspace('cov-drop-ws', 'cov-drop-owner')
    await seedWorkspaceMember('cov-drop-ws', 'cov-drop-viewer', {
      accessScope: 'read',
      keychainScope: true,
    })
    await testDb.insert(schema.totpSecrets).values([
      {
        id: 'cov-drop-own',
        userId: 'cov-drop-user',
        account: 'Drop Own',
        encryptedSecret: 'x',
        metadata: null,
        createdAt: now,
      },
      {
        id: 'cov-drop-shared',
        userId: 'cov-drop-owner',
        account: 'Drop Shared',
        encryptedSecret: 'x',
        metadata: null,
        createdAt: now,
      },
    ])
    await testDb.insert(schema.workspaceObjects).values({
      id: 'cov-drop-link',
      workspaceId: 'cov-drop-ws',
      entityKind: 'totp',
      entityId: 'cov-drop-shared',
      userId: 'cov-drop-owner',
      createdAt: now,
    })

    const restore = `CREATE TABLE IF NOT EXISTS managed_key_seals (
      user_id TEXT PRIMARY KEY,
      keychain_id TEXT NOT NULL,
      encrypted_password TEXT NOT NULL,
      encrypted_mek TEXT,
      root_version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      rotated_at TEXT,
      last_used_at TEXT
    )`
    await client.execute('DROP TABLE IF EXISTS managed_key_seals')
    try {
      await expect(api.apiVaultKeychainStatus('cov-drop-user')).resolves.toMatchObject({
        managedAvailable: false,
      })
      const ownList = await api.apiListTotp('cov-drop-user')
      expect(ownList.some((row) => row.id === 'cov-drop-own')).toBe(true)
      const sharedList = await api.apiListTotp('cov-drop-viewer')
      expect(sharedList.some((row) => row.id === 'cov-drop-shared')).toBe(true)
    } finally {
      await client.execute(restore)
    }
  })
})
