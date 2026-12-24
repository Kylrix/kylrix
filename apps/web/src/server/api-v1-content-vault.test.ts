import fs from 'node:fs'
import path from 'node:path'
import { createClient  } from '@libsql/client'
import type {Client} from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-content-vault-${process.pid}-${Date.now()}.sqlite`
process.env.TURSO_DATABASE_URL = `file:${dbFile}`
process.env.TURSO_AUTH_TOKEN = ''
process.env.KYLRIX_MEK = Buffer.alloc(32, 1).toString('base64')
process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-32'
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
process.env.PUBLIC_ORIGIN = 'http://localhost:3000'

let client: Client
let api: any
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
    expect(flowRuns.map((r: any) => r.id)).toEqual(['fr-1'])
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
    expect(list.map((f: any) => f.id)).toContain(created.id)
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
    const listedIds = listed.map((item: any) => item.id)
    expect(listedIds).toContain(plain.id)
    expect(listedIds).toContain(sharedCreated.id)
    expect(listedIds).toContain(inheritedCreated.id)
    expect(listedIds).toContain('totp-meta-ok')
    expect(listedIds).not.toContain('totp-hidden-link')
    expect(listedIds).not.toContain('totp-hidden-attached')
    const listedShared = listed.find((item: any) => item.id === sharedCreated.id)
    expect(listedShared).toMatchObject({ issuer: 'SharedIssuer', secretKey: 'SHARED' })
    const listedInherited = listed.find((item: any) => item.id === inheritedCreated.id)
    expect(listedInherited).toMatchObject({ issuer: 'InheritedIssuer', secretKey: 'INHERITED' })
    const sealedList = await api.apiListTotp('totp-user', { sealed: true, limit: 3 })
    expect(sealedList.length).toBeLessThanOrEqual(3)
    expect(sealedList.every((item: any) => item.name === 'Encrypted Code')).toBe(true)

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
    ).catch((err: any) => err)
    expect(wrongKeyUpdate).toMatchObject({ status: 400, code: 'mek_required' })
    const agentUpdate = await api.apiUpdateTotp(
      'totp-user',
      plain.id,
      { secret: 'NOPE' },
      { actor: agentActor },
    ).catch((err: any) => err)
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
    }).catch((err: any) => err)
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
  })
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
    expect(personalList.map((item: any) => item.id)).toContain(personalItem.id)
    const readerPersonalList = await api.apiListVaultItems('vault-reader', {
      workspaceId: 'vault-personal',
    })
    expect(readerPersonalList.map((item: any) => item.id)).toContain(personalItem.id)

    const listed = await api.apiListVaultItems('vault-user', { mek, workspaceId: 'vault-ws' })
    expect(listed.map((item: any) => item.id)).toEqual(expect.arrayContaining([main.id, bodyMek.id]))
    const listedNames = await api.apiListVaultItems('vault-user', { mek, format: 'names' })
    const listedMain = listedNames.find((item: any) => item.id === main.id)
    expect(listedMain).toMatchObject({ format: 'names', locked: false })
    expect(listedMain?.names).toContain('API_KEY')
    const listedSealedNames = await api.apiListVaultItems('vault-user', {
      sealed: true,
      format: 'keys',
      limit: 100,
    })
    const sealedNameItem = listedSealedNames.find((item: any) => item.id === main.id)
    expect(sealedNameItem).toMatchObject({ format: 'names', locked: true, names: [] })
    const listedNoMek = await api.apiListVaultItems('vault-user', { limit: 100 })
    expect(listedNoMek.length).toBeGreaterThan(0)
    const readerEscrowList = await api.apiListVaultItems('vault-reader', { limit: 100 })
    const escrowListed = readerEscrowList.find((item: any) => item.id === escrowItem.id)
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
  })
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
