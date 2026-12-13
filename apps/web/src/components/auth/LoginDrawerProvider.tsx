import { createContext, useCallback, useContext, useMemo, useState } from 'react'

type LoginDrawerState = {
  isOpen: boolean
  open: () => void
  close: () => void
}

const LoginDrawerContext = createContext<LoginDrawerState | null>(null)

export function LoginDrawerProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const value = useMemo(() => ({ isOpen, open, close }), [isOpen, open, close])

  return <LoginDrawerContext.Provider value={value}>{children}</LoginDrawerContext.Provider>
}

export function useLoginDrawer(): LoginDrawerState {
  const context = useContext(LoginDrawerContext)
  if (!context) throw new Error('useLoginDrawer must be used inside LoginDrawerProvider')
  return context
}
