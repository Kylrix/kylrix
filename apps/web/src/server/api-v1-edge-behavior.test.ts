import fs from 'node:fs'
import path from 'node:path'
import { createClient  } from '@libsql/client'
import type {Client} from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-edge-behavior-${process.pid}-${Date.now()}.sqlite`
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
    expect((await api.apiListThreads('edge-th-user')).some((row: any) => row.id === generated.thread.id)).toBe(true)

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
        (row: any) => row.id === 'edge-form-owner-personal',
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
    expect(rawChats.find((row: any) => row.id === 'edge-chat-title-only')).toMatchObject({
      name: 'Only Title',
      participantCount: 1,
      lastMessage: '',
    })
    expect(rawChats.find((row: any) => row.id === 'edge-chat-noname')).toMatchObject({ name: 'Chat' })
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
    expect(listed.find((flow: any) => flow.id === 'edge-flow-draft')).toMatchObject({ status: 'draft' })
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
      expect(listed.some((row: any) => row.id === 'cov-grant-own')).toBe(true)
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
    expect(inherited.map((row: any) => row.id)).toContain('cov-inh2-free')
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
      expect(listed.some((row: any) => row.id === 'cov-escrow-shared')).toBe(true)
    }
  })
})
