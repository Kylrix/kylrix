import { useEffect, useState } from 'react'
import type { ThemeChoice } from './theme'
import {
  THEME_MEDIA_QUERY,
  THEME_STORAGE_KEY,
  applyTheme,
  readThemeChoice,
  subscribeTheme,
} from './theme'

export function useThemeChoice(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice)

  useEffect(() => {
    const sync = () => setChoice(readThemeChoice())
    const unsubscribe = subscribeTheme(sync)
    const media = window.matchMedia(THEME_MEDIA_QUERY)
    const onSystemChange = () => {
      if (readThemeChoice() !== 'system') return
      applyTheme('system', { persist: false })
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return
      const next = readThemeChoice()
      applyTheme(next, { persist: false })
      setChoice(next)
    }
    media.addEventListener('change', onSystemChange)
    window.addEventListener('storage', onStorage)
    return () => {
      unsubscribe()
      media.removeEventListener('change', onSystemChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return [choice, (next: ThemeChoice) => applyTheme(next)]
}
