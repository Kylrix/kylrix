import * as React from 'react'
import { useCallback, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { ShareSidebar } from './ShareSidebar'
import type { SharePanelOptions } from './ShareSidebar'

type ShareSidebarContextValue = {
  openShare: (options: SharePanelOptions) => void
}

const ShareSidebarContext = React.createContext<ShareSidebarContextValue | null>(null)

export function ShareSidebarProvider({ children }: { children: ReactNode }) {
  const sidebar = useNativeSidebar()

  const openShare = useCallback(
    (options: SharePanelOptions) => {
      const slug = options.resourceType.trim().toLowerCase().replace(/\s+/g, '-')
      sidebar.push({
        key: `share-${slug}-${options.resourceId}`,
        width: 440,
        presentation: 'bottom',
        mobileHeight: 62,
        title: options.title,
        render: (api) => <ShareSidebar api={api} options={options} />,
      })
    },
    [sidebar],
  )

  const value = useMemo(() => ({ openShare }), [openShare])
  return <ShareSidebarContext.Provider value={value}>{children}</ShareSidebarContext.Provider>
}

export function useShareSidebar(): ShareSidebarContextValue {
  const context = React.useContext(ShareSidebarContext)
  if (!context) throw new Error('useShareSidebar must be used inside ShareSidebarProvider')
  return context
}
