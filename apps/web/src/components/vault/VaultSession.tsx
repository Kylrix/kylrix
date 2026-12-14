import { createContext, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

type VaultSessionValue = {
  mek: Uint8Array<ArrayBuffer> | null
  setMek: (mek: Uint8Array<ArrayBuffer> | null) => void
}

const VaultSessionContext = createContext<VaultSessionValue | null>(null)

export function VaultSessionProvider({ children }: { children: ReactNode }) {
  const [mek, setMek] = useState<Uint8Array<ArrayBuffer> | null>(null)
  const value = useMemo(() => ({ mek, setMek }), [mek])
  return <VaultSessionContext.Provider value={value}>{children}</VaultSessionContext.Provider>
}

export function useVaultSession(): VaultSessionValue {
  const context = useContext(VaultSessionContext)
  if (!context) throw new Error('useVaultSession must be used inside VaultSessionProvider')
  return context
}
