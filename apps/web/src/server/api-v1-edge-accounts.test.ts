import fs from 'node:fs'
import path from 'node:path'
import { createClient  } from '@libsql/client'
import type {Client} from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-edge-accounts-${process.pid}-${Date.now()}.sqlite`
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
      isPublished: 1 as any,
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
    ;(auth.api as any).signInEmail = vi.fn(async () => ({
      user: { id: 'signin-ve', email: '', name: 'Verified Empty' },
    }))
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
      ;(auth.api as any).signInEmail = originalSignIn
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
