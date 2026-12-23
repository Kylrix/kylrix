import { setAtRestRootKey } from './at-rest'
import { getActiveRoot } from './seal-keys'

let ready: Promise<void> | null = null

export function ensureAtRestKeyReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const root = await getActiveRoot()
      setAtRestRootKey(root.key)
    })().catch((error) => {
      ready = null
      throw error
    })
  }
  return ready
}
