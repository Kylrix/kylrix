import fs from 'node:fs'
import path from 'node:path'
import { createClient, type Client } from '@libsql/client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-edge-content-${process.pid}-${Date.now()}.sqlite`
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
  })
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
