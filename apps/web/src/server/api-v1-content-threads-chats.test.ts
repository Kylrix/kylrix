import fs from 'node:fs'
import path from 'node:path'
import { createClient  } from '@libsql/client'
import type {Client} from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as schema from './db/schema'

const dbFile = `/tmp/kylrix-api-v1-content-threads-${process.pid}-${Date.now()}.sqlite`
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
    expect(allThreads.some((t: any) => t.id === 'hidden-thread')).toBe(false)
    expect(allThreads.some((t: any) => t.id === userThread.thread.id)).toBe(true)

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
    expect(result.ideas.map((x: any) => x.id).sort()).toEqual(
      ['search-idea', 'search-idea-content'].sort(),
    )
    expect(result.goals.map((x: any) => x.id)).toEqual(['search-goal'])
    expect(result.events.map((x: any) => x.id)).toEqual(['search-event'])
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

    expect((await api.apiListAgentSessions('agent-user')).map((x: any) => x.id).sort()).toEqual(
      ['agent-sess-personal', 'agent-sess-ws'].sort(),
    )
    expect(
      (await api.apiListAgentSessions('agent-user', { scope: 'personal' })).map((x: any) => x.id),
    ).toEqual(['agent-sess-personal'])
    expect(
      (await api.apiListAgentSessions('agent-user', { scope: 'workspace' })).map((x: any) => x.id),
    ).toEqual(['agent-sess-ws'])
    expect(
      (await api.apiListAgentSessions('agent-user', { scope: 'workspace', workspaceId: 'agent-ws' })).map(
        (x: any) => x.id,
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
      ).map((x: any) => x.id),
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
    expect(parsed.fields.map((f: any) => f.label)).toEqual(['Plain string label', 'Age', 'Title fallback'])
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
    expect(chats.map((c: any) => c.id)).toContain(notes.id)
    expect(chats.map((c: any) => c.id)).toContain(direct.conversationId)
    const otherChats = await api.apiListChats('chat-other')
    expect(otherChats.map((c: any) => c.id)).toContain(direct.conversationId)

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
    expect(msgs.some((m: any) => m.mine)).toBe(true)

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
    expect(channelList.map((c: any) => c.slug)).toEqual(['design-talk', 'random'])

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
