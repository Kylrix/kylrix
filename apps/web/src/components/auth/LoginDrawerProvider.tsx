import { createContext, useCallback, useContext, useMemo, useState } from 'react'

export type LoginDrawerOptions = {
  email?: string
  mode?: 'sign-in' | 'add-account'
  isAddAccount?: boolean
}

type LoginDrawerState = {
  isOpen: boolean
  options: LoginDrawerOptions
  open: (options?: LoginDrawerOptions) => void
  close: () => void
}

const LoginDrawerContext = createContext<LoginDrawerState | null>(null)

function normalizeOptions(value: unknown): LoginDrawerOptions {
  if (!value || typeof value !== 'object') return {}
  const record = value as Record<string, unknown>
  if (!('email' in record) && !('mode' in record) && !('isAddAccount' in record)) return {}
  return {
    email: typeof record.email === 'string' ? record.email : undefined,
    mode:
      record.mode === 'add-account' || record.mode === 'sign-in' ? record.mode : undefined,
    isAddAccount: record.isAddAccount === true ? true : undefined,
  }
}

export function LoginDrawerProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const [options, setOptions] = useState<LoginDrawerOptions>({})
  const open = useCallback((next?: LoginDrawerOptions) => {
    setOptions(normalizeOptions(next))
    setIsOpen(true)
  }, [])
  const close = useCallback(() => setIsOpen(false), [])
  const value = useMemo(() => ({ isOpen, options, open, close }), [isOpen, options, open, close])

  return <LoginDrawerContext.Provider value={value}>{children}</LoginDrawerContext.Provider>
}

export function useLoginDrawer(): LoginDrawerState {
  const context = useContext(LoginDrawerContext)
  if (!context) throw new Error('useLoginDrawer must be used inside LoginDrawerProvider')
  return context
}
