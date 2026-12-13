import { useEffect, useState } from 'react'

export function useOnlineTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const retry = () => setTick((value) => value + 1)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])
  return tick
}
