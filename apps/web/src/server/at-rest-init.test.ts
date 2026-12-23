import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getActiveRoot: vi.fn(),
  setAtRestRootKey: vi.fn(),
}))

vi.mock('./seal-keys', () => ({
  getActiveRoot: mocks.getActiveRoot,
}))
vi.mock('./at-rest', () => ({
  setAtRestRootKey: mocks.setAtRestRootKey,
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
})

describe('ensureAtRestKeyReady', () => {
  it('loads and sets the root key once across concurrent calls', async () => {
    let resolveRoot!: (value: { key: Uint8Array }) => void
    mocks.getActiveRoot.mockReturnValue(
      new Promise((resolve) => {
        resolveRoot = resolve
      }),
    )
    const { ensureAtRestKeyReady } = await import('./at-rest-init')
    const first = ensureAtRestKeyReady()
    const second = ensureAtRestKeyReady()
    const root = { key: new Uint8Array([1, 2, 3]) }
    resolveRoot(root)
    await Promise.all([first, second])
    expect(mocks.getActiveRoot).toHaveBeenCalledTimes(1)
    expect(mocks.setAtRestRootKey).toHaveBeenCalledWith(root.key)
  })

  it('resets after failure so a later call retries', async () => {
    mocks.getActiveRoot
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce({ key: new Uint8Array([9]) })
    const { ensureAtRestKeyReady } = await import('./at-rest-init')
    await expect(ensureAtRestKeyReady()).rejects.toThrow('unavailable')
    await expect(ensureAtRestKeyReady()).resolves.toBeUndefined()
    expect(mocks.getActiveRoot).toHaveBeenCalledTimes(2)
    expect(mocks.setAtRestRootKey).toHaveBeenCalledWith(new Uint8Array([9]))
  })
})
