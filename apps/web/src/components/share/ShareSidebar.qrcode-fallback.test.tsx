// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

const mocks = vi.hoisted(() => ({
  toDataURL: vi.fn(async () => 'data:image/png;base64,NO_DEFAULT'),
}))

vi.mock('qrcode', () => ({ default: undefined, toDataURL: mocks.toDataURL }))

import { ShareSidebar } from './ShareSidebar'

describe('ShareSidebar qrcode module without default export', () => {
  it('uses the module itself when default is absent', async () => {
    const api: SidebarLayerApi = {
      key: 'share',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    }
    render(
      <ShareSidebar
        api={api}
        options={{
          resourceType: 'idea',
          resourceId: 'i1',
          title: 'Idea',
          isPublic: false,
          enableShare: vi.fn(async () => 'https://kylrix.test/p/qr'),
          disableShare: vi.fn(async () => {}),
        }}
      />,
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'QR code' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'QR code' }))
    await waitFor(() => expect(mocks.toDataURL).toHaveBeenCalledWith('https://kylrix.test/p/qr', { width: 320, margin: 1 }))
    expect(await screen.findByAltText('Share link QR code')).toHaveAttribute('src', 'data:image/png;base64,NO_DEFAULT')
  })
})
