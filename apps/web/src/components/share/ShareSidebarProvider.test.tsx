// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  sidebarProps: null as null | Record<string, unknown>,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ push: mocks.push }),
}))

vi.mock('./ShareSidebar', () => ({
  ShareSidebar: (props: Record<string, unknown>) => {
    mocks.sidebarProps = props
    return <div data-testid="share-sidebar" />
  },
}))

import { ShareSidebarProvider, useShareSidebar } from './ShareSidebarProvider'

let captured: ReturnType<typeof useShareSidebar> | null = null
function Capture() {
  captured = useShareSidebar()
  return null
}

beforeEach(() => {
  vi.clearAllMocks()
  captured = null
  mocks.sidebarProps = null
})

describe('ShareSidebarProvider', () => {
  it('pushes a normalized share sidebar layer and renders the sidebar', () => {
    render(
      <ShareSidebarProvider>
        <Capture />
      </ShareSidebarProvider>,
    )
    expect(captured).toBeTruthy()
    act(() => {
      captured!.openShare({ resourceType: '  My  Kind ', resourceId: 'res-1', title: 'Share it' })
    })
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const input = mocks.push.mock.calls[0][0]
    expect(input).toMatchObject({
      key: 'share-my-kind-res-1',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 62,
      title: 'Share it',
    })
    const api = { key: 'share-my-kind-res-1' }
    const rendered = input.render(api) as ReactNode
    render(<>{rendered}</>)
    expect(screen.getByTestId('share-sidebar')).toBeInTheDocument()
    expect(mocks.sidebarProps).toEqual({
      api,
      options: { resourceType: '  My  Kind ', resourceId: 'res-1', title: 'Share it' },
    })
  })

  it('throws when used outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useShareSidebar())).toThrow(
      'useShareSidebar must be used inside ShareSidebarProvider',
    )
    spy.mockRestore()
  })
})
