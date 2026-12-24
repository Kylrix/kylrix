import fs from 'node:fs'
import path from 'node:path'
import { createClient, type Client } from '@libsql/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-edge-views-${process.pid}-${Date.now()}.sqlite`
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
  })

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
