import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  insertValues: vi.fn(async () => undefined),
  dispatchTelegramNotification: vi.fn(),
  isLoopsConfigured: vi.fn(),
  sendLoopsEmail: vi.fn(),
}))

vi.mock('./db/client', () => ({
  db: {
    insert: mocks.insert,
  },
}))
vi.mock('./db/schema', () => ({
  notifications: { __name: 'notifications' },
}))
vi.mock('./telegram', () => ({
  dispatchTelegramNotification: mocks.dispatchTelegramNotification,
}))
vi.mock('./email', () => ({
  isLoopsConfigured: mocks.isLoopsConfigured,
  sendLoopsEmail: mocks.sendLoopsEmail,
}))

import { createNotification, notifyWorkspaceCollaborator } from './notifications-send'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.insert.mockImplementation(() => ({ values: mocks.insertValues }))
  mocks.insertValues.mockResolvedValue(undefined)
  mocks.dispatchTelegramNotification.mockResolvedValue(false)
  mocks.isLoopsConfigured.mockReturnValue(true)
  mocks.sendLoopsEmail.mockResolvedValue(undefined)
})

describe('createNotification', () => {
  it('skips notifications to the originator', async () => {
    await createNotification({
      userId: 'user-1',
      originatorId: 'user-1',
      title: 'Title',
      body: 'Body',
      type: 'idea',
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('inserts a notification and dispatches Telegram with escaped HTML', async () => {
    mocks.dispatchTelegramNotification.mockResolvedValue(true)
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Hi <team> & friends',
      body: 'Body > all',
      type: 'comment',
      pointer: '/idea/1',
      awaitDelivery: true,
      delivery: {
        notificationType: 'mention',
        resourceType: 'idea',
        resourceId: 'idea-1',
        ctaText: 'Open idea',
      },
    })

    expect(mocks.insert).toHaveBeenCalledWith({ __name: 'notifications' })
    expect(mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        originatorId: 'origin',
        targets: JSON.stringify(['recipient']),
        targetPointer: '/idea/1',
        type: 'comment',
        metadata: JSON.stringify({ title: 'Hi <team> & friends', body: 'Body > all' }),
        isRead: false,
        createdAt: expect.any(String),
      }),
    )
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'recipient',
      '<b>Hi &lt;team&gt; &amp; friends</b>\nBody &gt; all',
      {
        title: 'Hi <team> & friends',
        ctaUrl: '/idea/1',
        ctaText: 'Open idea',
        notificationType: 'mention',
        resourceType: 'idea',
        resourceId: 'idea-1',
      },
    )
    expect(mocks.isLoopsConfigured).not.toHaveBeenCalled()
  })

  it('falls back to email when Telegram is unavailable or fails', async () => {
    mocks.dispatchTelegramNotification.mockRejectedValueOnce(new Error('telegram down'))
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Title',
      body: 'Body',
      type: 'workspace',
      delivery: {
        ctaUrl: '/workspace/1',
        ctaText: 'Open',
        email: {
          to: '  user@example.test ',
          recipientName: 'Ada',
          subject: 'Subject',
          title: 'Email title',
          paragraphs: ['First', 'Second'],
          ctaText: 'Go',
        },
      },
      awaitDelivery: true,
    })

    expect(mocks.isLoopsConfigured).toHaveBeenCalled()
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith({
      to: 'user@example.test',
      template: 'notification',
      subject: 'Subject',
      title: 'Email title',
      recipientName: 'Ada',
      paragraphs: ['First', 'Second'],
      previewText: 'First',
      ctaText: 'Go',
      ctaUrl: '/workspace/1',
    })
  })

  it('uses sensible email defaults and skips unconfigured or missing recipients', async () => {
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Fallback title',
      body: 'Body',
      type: 'workspace',
      awaitDelivery: true,
      delivery: {
        email: {
          to: 'user@example.test',
          subject: 'Subject',
          paragraphs: [],
        },
      },
    })
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Fallback title',
        previewText: 'Body',
        ctaText: 'Open',
        ctaUrl: '/app',
      }),
    )

    mocks.sendLoopsEmail.mockClear()
    mocks.isLoopsConfigured.mockReturnValue(false)
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Title',
      body: 'Body',
      type: 'workspace',
      awaitDelivery: true,
      delivery: {
        email: { to: 'user@example.test', subject: 'Subject', paragraphs: ['x'] },
      },
    })
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()

    mocks.isLoopsConfigured.mockReturnValue(true)
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Title',
      body: 'Body',
      type: 'workspace',
      awaitDelivery: true,
      delivery: {
        email: { to: '   ', subject: 'Subject', paragraphs: ['x'] },
      },
    })
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Title',
      body: 'Body',
      type: 'workspace',
      awaitDelivery: true,
    })
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()

    mocks.dispatchTelegramNotification.mockClear()
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: '',
      body: '',
      type: 'workspace',
      awaitDelivery: true,
    })
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'recipient',
      '<b></b>\n',
      expect.objectContaining({ title: '', ctaText: 'Open' }),
    )
  })

  it('swallows delivery errors and supports fire-and-forget delivery', async () => {
    mocks.dispatchTelegramNotification.mockResolvedValue(false)
    mocks.sendLoopsEmail.mockRejectedValueOnce(new Error('smtp down'))
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Title',
      body: 'Body',
      type: 'workspace',
      awaitDelivery: true,
      delivery: {
        email: { to: 'user@example.test', subject: 'Subject', paragraphs: ['x'] },
      },
    })
    expect(mocks.sendLoopsEmail).toHaveBeenCalled()

    mocks.sendLoopsEmail.mockClear()
    await createNotification({
      userId: 'recipient',
      originatorId: 'origin',
      title: 'Title',
      body: 'Body',
      type: 'workspace',
      delivery: {
        email: { to: 'user@example.test', subject: 'Subject', paragraphs: ['x'] },
      },
    })
    await vi.waitFor(() => expect(mocks.sendLoopsEmail).toHaveBeenCalled())

    await expect(
      createNotification({
        userId: 'recipient',
        originatorId: 'origin',
        title: 'Title',
        body: 'Body',
        type: 'workspace',
        awaitDelivery: true,
        delivery: {
          get ctaUrl() {
            throw new Error('delivery exploded')
          },
        } as never,
      }),
    ).resolves.toBeUndefined()
  })
})

describe('notifyWorkspaceCollaborator', () => {
  it('builds workspace invite notification content with default names', async () => {
    await notifyWorkspaceCollaborator({
      recipientId: 'recipient',
      recipientName: '  ',
      recipientEmail: 'collab@example.test',
      recipientUsername: ' collab ',
      inviterId: 'inviter',
      inviterName: ' ',
      workspaceId: 'ws-1',
      workspaceName: '  ',
      scope: 'write',
      keychainScope: true,
    })

    expect(mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        originatorId: 'inviter',
        targets: JSON.stringify(['recipient']),
        targetPointer: '/workspace/ws-1',
        type: 'workspace',
        metadata: JSON.stringify({
          title: 'Added to a workspace',
          body: 'A workspace admin added you to a workspace with write access and keychain access.',
        }),
      }),
    )
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'recipient',
      '<b>Added to a workspace</b>\nA workspace admin added you to a workspace with write access and keychain access.',
      expect.objectContaining({
        ctaUrl: '/workspace/ws-1',
        ctaText: 'Open workspace',
        notificationType: 'invite',
        resourceType: 'workspace',
        resourceId: 'ws-1',
      }),
    )
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'collab@example.test',
        recipientName: 'collab',
        subject: 'You were added to a workspace on Kylrix',
        title: 'You were added to a workspace',
        paragraphs: [
          'Hi collab,',
          'A workspace admin added you to the workspace "a workspace" on Kylrix with write access and keychain access.',
          'Open Kylrix to start collaborating in the workspace.',
        ],
      }),
    )
  })

  it('uses a generic greeting when no recipient name is known', async () => {
    await notifyWorkspaceCollaborator({
      recipientId: 'recipient',
      recipientName: null,
      recipientEmail: 'unknown@example.test',
      inviterId: 'inviter',
      inviterName: 'Ada',
      workspaceId: 'ws-3',
      workspaceName: 'Team Workspace',
      scope: 'read',
      keychainScope: false,
    })
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientName: undefined,
        paragraphs: [
          'Hi there,',
          'Ada added you to the workspace "Team Workspace" on Kylrix with read access without keychain access.',
          'Open Kylrix to start collaborating in the workspace.',
        ],
      }),
    )
  })

  it('omits email details when no recipient email exists', async () => {
    await notifyWorkspaceCollaborator({
      recipientId: 'recipient',
      recipientName: null,
      recipientEmail: null,
      inviterId: 'inviter',
      inviterName: 'Ada',
      workspaceId: 'ws-2',
      workspaceName: 'Team Workspace',
      scope: 'read',
      keychainScope: false,
    })
    expect(mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: JSON.stringify({
          title: 'Added to Team Workspace',
          body: 'Ada added you to Team Workspace with read access without keychain access.',
        }),
      }),
    )
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()
  })
})
