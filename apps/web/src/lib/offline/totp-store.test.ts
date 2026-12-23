import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
}))

vi.mock('./store', () => ({
  createLocalStore: () => ({
    list: async () => [...state.rows.values()],
    save: async (row: Record<string, unknown>) => {
      state.rows.set(String(row.id), row)
    },
    remove: async (id: string) => {
      state.rows.delete(id)
    },
  }),
}))

import {
  buildLocalTotpItem,
  buildPendingTotpDelete,
  buildPendingTotpUpdate,
  deleteLocalTotpItem,
  listLocalTotpItems,
  restoreLocalTotpItem,
  saveLocalTotpItem,
} from './totp-store'

beforeEach(() => {
  state.rows.clear()
})

describe('local totp store', () => {
  it('lists sorted items and supports save/delete/restore', async () => {
    const older = {
      ...buildLocalTotpItem({
        issuer: 'GitHub',
        accountName: null,
        encryptedSecret: 'enc-1',
        dek: 'dek-1',
      }),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const newer = {
      ...buildLocalTotpItem({
        issuer: 'GitLab',
        accountName: null,
        encryptedSecret: 'enc-2',
        dek: 'dek-2',
      }),
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }
    await saveLocalTotpItem(older)
    await saveLocalTotpItem(newer)
    expect((await listLocalTotpItems()).map((row) => row.id)).toEqual([newer.id, older.id])

    await saveLocalTotpItem({ ...older, pendingKind: 'delete' })
    await restoreLocalTotpItem(older.id)
    expect((await listLocalTotpItems()).find((row) => row.id === older.id)?.pendingKind).toBeUndefined()

    await restoreLocalTotpItem(newer.id)
    expect((await listLocalTotpItems()).find((row) => row.id === newer.id)?.pendingKind).toBe('create')
    await restoreLocalTotpItem('missing')

    await deleteLocalTotpItem(older.id)
    expect((await listLocalTotpItems()).map((row) => row.id)).toEqual([newer.id])
  })

  it('builds local items with defaults and account fallback precedence', () => {
    const timestamps = expect.any(String)
    const defaulted = buildLocalTotpItem({
      issuer: null,
      accountName: null,
      encryptedSecret: 'enc',
      dek: null,
    })
    expect(defaulted).toMatchObject({
      account: 'Authenticator',
      pendingAccount: 'Authenticator',
      encryptedSecret: 'enc',
      metadata: null,
      accountName: null,
      issuer: null,
      url: null,
      workspaceId: null,
      dek: null,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      isPublic: false,
      localOnly: true,
      pendingKind: 'create',
      pendingMetadata: null,
      createdAt: timestamps,
      updatedAt: timestamps,
    })
    expect(defaulted.id).toEqual(expect.any(String))

    expect(
      buildLocalTotpItem({
        id: 'fixed',
        issuer: 'Issuer',
        accountName: 'Account',
        pendingAccount: 'Pending',
        encryptedSecret: 'enc',
        dek: 'dek',
        metadata: '{"a":1}',
        url: 'https://example.test',
        workspaceId: 'ws-1',
        algorithm: 'SHA256',
        digits: 8,
        period: 60,
      }),
    ).toMatchObject({
      id: 'fixed',
      account: 'Pending',
      pendingAccount: 'Pending',
      pendingMetadata: '{"a":1}',
      metadata: '{"a":1}',
      url: 'https://example.test',
      workspaceId: 'ws-1',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    })
    expect(
      buildLocalTotpItem({
        issuer: 'Issuer',
        accountName: 'Account',
        encryptedSecret: 'enc',
        dek: null,
      }).account,
    ).toBe('Issuer')
    expect(
      buildLocalTotpItem({
        issuer: null,
        accountName: 'Account',
        encryptedSecret: 'enc',
        dek: null,
      }).account,
    ).toBe('Account')
  })

  it('builds pending updates and deletes', () => {
    const local = buildLocalTotpItem({
      id: 'totp-1',
      issuer: 'GitHub',
      accountName: 'octocat',
      encryptedSecret: 'enc',
      dek: 'dek',
    })
    const updated = buildPendingTotpUpdate(local, {
      account: 'renamed',
      digits: 8,
      isPublic: true,
      pendingMetadata: '{"x":1}',
    })
    expect(updated).toMatchObject({
      account: 'renamed',
      digits: 8,
      isPublic: true,
      pendingKind: 'create',
      pendingMetadata: '{"x":1}',
      pendingAccount: 'renamed',
      shareChanged: true,
      localOnly: true,
      pendingBaseUpdatedAt: null,
      pendingPatch: {
        account: 'renamed',
        digits: 8,
        isPublic: true,
        pendingMetadata: '{"x":1}',
      },
    })
    expect(updated.updatedAt).toEqual(expect.any(String))

    const remote = { ...local, localOnly: false, pendingKind: undefined } as never
    const remoteUpdate = buildPendingTotpUpdate(remote, { issuer: 'New Issuer' })
    expect(remoteUpdate).toMatchObject({
      pendingKind: 'update',
      pendingAccount: 'New Issuer',
      pendingMetadata: null,
      shareChanged: false,
      pendingBaseUpdatedAt: local.updatedAt,
      pendingPatch: { issuer: 'New Issuer' },
    })

    const explicitShare = buildPendingTotpUpdate(remote, {
      shareChanged: true,
      pendingAccount: 'explicit',
      pendingMetadata: null,
    })
    expect(explicitShare).toMatchObject({
      pendingAccount: 'explicit',
      pendingMetadata: null,
      shareChanged: true,
    })

    const preserved = buildPendingTotpUpdate(
      { ...remote, shareChanged: true, pendingAccount: 'old' } as never,
      { digits: 6 },
    )
    expect(preserved).toMatchObject({
      shareChanged: true,
      pendingAccount: 'old',
    })

    const deleted = buildPendingTotpDelete(local)
    expect(deleted).toMatchObject({
      id: 'totp-1',
      pendingKind: 'delete',
      pendingBaseUpdatedAt: local.updatedAt,
      localOnly: true,
      account: 'GitHub',
    })
  })
})
