import fs from 'node:fs'
import path from 'node:path'
import { createClient  } from '@libsql/client'
import type {Client} from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-workspaces-${process.pid}-${Date.now()}.sqlite`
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
