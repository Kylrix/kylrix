import { useCallback, useMemo } from 'react'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { ShareSidebar } from './ShareSidebar'
import type { SharePanelOptions } from './ShareSidebar'

type ShareSidebarContextValue = {
  openShare: (options: SharePanelOptions) => void
}

export function useShareSidebar(): ShareSidebarContextValue {
  const sidebar = useNativeSidebar()

  const openShare = useCallback(
    (options: SharePanelOptions) => {
      const key = 'share-drawer'
      if (sidebar.layers.some((layer) => layer.key === key)) {
        sidebar.remove(key, { silent: true })
      }
      sidebar.push({
        key,
        width: 460,
        presentation: 'bottom',
        mobileHeight: 60,
        title: options.title,
        render: (api) => <ShareSidebar api={api} options={options} />,
      })
    },
    [sidebar],
  )

  return useMemo(() => ({ openShare }), [openShare])
}
