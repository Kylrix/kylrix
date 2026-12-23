// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: null as any,
  params: { code: 'invite-code' },
  getWorkspaceJoinPreview: vi.fn(),
  joinWorkspaceByCode: vi.fn(),
  refreshShell: vi.fn(),
  navigate: vi.fn(),
  invalidate: vi.fn(),
  pageHead: vi.fn((options: unknown) => ({ head: options })),
  ogImageUrl: vi.fn((options: unknown) => ({ image: options })),
  plainExcerpt: vi.fn((text: string | undefined, fallback: string, max: number) =>
    text ? text.slice(0, max) : fallback,
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useParams: () => mocks.params,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate,
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../lib/site-meta', () => ({
  ogImageUrl: mocks.ogImageUrl,
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  refreshShell: mocks.refreshShell,
}))

vi.mock('../server/workspaces', () => ({
  getWorkspaceJoinPreview: mocks.getWorkspaceJoinPreview,
  joinWorkspaceByCode: mocks.joinWorkspaceByCode,
}))

vi.mock('../components/brand/Logo', () => ({
  Logo: ({ to }: { to: string }) => <a href={to}>logo</a>,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button className={className}>Sign in</button>
  ),
}))

import { Route } from './join.$code'

const preview = (overrides: Record<string, unknown> = {}) => ({
  workspaceId: 'w1',
  name: 'Alpha workspace',
  description: 'Shared workspace description',
  signedIn: true,
  scope: 'write',
  keychainScope: true,
  scoped: false,
  label: null,
  collaborationDisabled: false,
  isOwner: false,
  alreadyMember: false,
  currentScope: null,
  currentKeychainScope: false,
  permissionsDiffer: false,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  localStorage.clear()
  mocks.loaderData = null
  mocks.params = { code: 'invite-code' }
  mocks.getWorkspaceJoinPreview.mockResolvedValue(null)
  mocks.joinWorkspaceByCode.mockResolvedValue({ permissionsUpdated: false, alreadyMember: false, workspaceId: 'w1' })
  mocks.refreshShell.mockResolvedValue(undefined)
  mocks.navigate.mockResolvedValue(undefined)
  mocks.invalidate.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('workspace join route', () => {
  it('loads previews with failure fallback and builds metadata', async () => {
    mocks.getWorkspaceJoinPreview.mockResolvedValueOnce(preview())
    await expect((Route as any).loader({ params: { code: 'invite-code' } })).resolves.toEqual(
      preview(),
    )
    expect(mocks.getWorkspaceJoinPreview).toHaveBeenCalledWith({ data: { code: 'invite-code' } })

    mocks.getWorkspaceJoinPreview.mockRejectedValueOnce(new Error('missing'))
    await expect((Route as any).loader({ params: { code: 'bad' } })).resolves.toBeNull()

    expect((Route as any).head({ loaderData: null, params: { code: 'c1' } })).toEqual({
      head: {
        title: 'Join workspace · Kylrix',
        description: 'You are invited to a shared workspace on Kylrix.',
        path: '/join/c1',
        image: { image: { kind: 'workspace-invite', id: 'c1' } },
        imageAlt: 'Join a workspace on Kylrix',
      },
    })
    expect(
      (Route as any).head({ loaderData: 'not-an-object', params: { code: 'c2' } }).head,
    ).toMatchObject({
      title: 'Join workspace · Kylrix',
      imageAlt: 'Join a workspace on Kylrix',
    })
    expect(
      (Route as any).head({
        loaderData: preview({ name: '', description: 'Invite details' }),
        params: { code: 'c3' },
      }).head,
    ).toEqual({
      title: 'Join workspace · Kylrix',
      description: 'Invite details',
      path: '/join/c3',
      image: { image: { kind: 'workspace-invite', id: 'c3' } },
      imageAlt: 'Join a workspace on Kylrix',
    })
    expect(
      (Route as any).head({ loaderData: preview(), params: { code: 'c4' } }).head,
    ).toMatchObject({
      title: 'Join Alpha workspace · Kylrix',
      imageAlt: 'Alpha workspace',
    })
  })

  it('renders invalid links and signed-out signed-in header states', () => {
    const Page = (Route as any).component as () => ReactNode
    const invalid = render(<Page />)
    expect(screen.getByText('This invite link is not valid')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    invalid.unmount()

    mocks.loaderData = preview({ signedIn: false })
    const signedOut = render(<Page />)
    expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(2)
    expect(screen.getByText('Sign in first, then join this workspace.')).toBeInTheDocument()
    signedOut.unmount()

    mocks.loaderData = preview({ signedIn: true })
    render(<Page />)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
  })

  it('renders preview variants for keychain, labels, disabled collaboration, owner, and existing members', () => {
    const Page = (Route as any).component as () => ReactNode

    mocks.loaderData = preview({
      description: '',
      keychainScope: false,
      scoped: true,
      label: 'Beta label',
    })
    const noKeychain = render(<Page />)
    expect(screen.getByText('Beta label')).toBeInTheDocument()
    expect(screen.getByText('No workspace key access')).toBeInTheDocument()
    expect(
      screen.getByText(/Encrypted items such as Secrets, Auth codes/),
    ).toBeInTheDocument()
    noKeychain.unmount()

    mocks.loaderData = preview({ keychainScope: true, scoped: true, label: '' })
    const keychain = render(<Page />)
    expect(screen.getByText('Workspace key access enabled')).toBeInTheDocument()
    expect(screen.getByText(/You will be able to view encrypted items/)).toBeInTheDocument()
    expect(screen.queryByText('Beta label')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Join Alpha workspace' })).toBeInTheDocument()
    keychain.unmount()

    mocks.loaderData = preview({
      collaborationDisabled: true,
      signedIn: true,
      isOwner: false,
      alreadyMember: false,
    })
    const disabledNoButton = render(<Page />)
    expect(screen.getByText(/Collaboration is temporarily disabled/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open workspace' })).not.toBeInTheDocument()
    disabledNoButton.unmount()

    mocks.loaderData = preview({
      collaborationDisabled: true,
      signedIn: true,
      isOwner: false,
      alreadyMember: true,
    })
    const disabledButton = render(<Page />)
    expect(screen.getByRole('button', { name: 'Open workspace' })).toBeInTheDocument()
    disabledButton.unmount()

    mocks.loaderData = preview({ collaborationDisabled: true, signedIn: true, isOwner: true })
    const disabledOwner = render(<Page />)
    expect(screen.getByRole('button', { name: 'Open workspace' })).toBeInTheDocument()
    disabledOwner.unmount()

    mocks.loaderData = preview({ isOwner: true, scope: 'admin' })
    const owner = render(<Page />)
    expect(screen.getByText(/You own this workspace/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open workspace' })).toBeInTheDocument()
    owner.unmount()

    mocks.loaderData = preview({
      alreadyMember: true,
      signedIn: true,
      currentScope: 'read',
      currentKeychainScope: true,
      scope: 'admin',
      keychainScope: false,
      permissionsDiffer: true,
    })
    const member = render(<Page />)
    expect(screen.getByText(/with read access and keychain access/)).toBeInTheDocument()
    expect(screen.getByText(/without keychain access/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept and replace permissions' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
    member.unmount()

    mocks.loaderData = preview({
      alreadyMember: true,
      signedIn: true,
      currentScope: 'read',
      currentKeychainScope: false,
      scope: 'admin',
      keychainScope: false,
      permissionsDiffer: false,
    })
    const memberWithoutKeychain = render(<Page />)
    expect(screen.getByText(/with read access without keychain access/)).toBeInTheDocument()
    expect(screen.getByText(/without keychain access\./)).toBeInTheDocument()
    memberWithoutKeychain.unmount()

    mocks.loaderData = preview({
      alreadyMember: true,
      signedIn: true,
      currentScope: null,
      keychainScope: true,
      permissionsDiffer: false,
    })
    const memberNoScope = render(<Page />)
    expect(screen.getByText(/\. Accepting this invite replaces your permissions with write access and keychain access/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept invite' })).toBeInTheDocument()
    memberNoScope.unmount()

    mocks.loaderData = preview({
      alreadyMember: true,
      signedIn: false,
    })
    render(<Page />)
    expect(screen.getByText(/Sign in first, then join this workspace/)).toBeInTheDocument()
  })

  it('joins with each result note and performs workspace opening', async () => {
    vi.useFakeTimers()
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    const Page = (Route as any).component as () => ReactNode

    let resolveJoin!: (value: unknown) => void
    mocks.joinWorkspaceByCode.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveJoin = resolve
      }),
    )
    mocks.loaderData = preview({ signedIn: true })
    const first = render(<Page />)
    const joinButton = screen.getByRole('button', { name: 'Join Alpha workspace' })
    fireEvent.click(joinButton)
    expect(mocks.joinWorkspaceByCode).toHaveBeenCalledWith({ data: { code: 'invite-code' } })
    expect(screen.getByRole('button', { name: 'Joining…' })).toBeDisabled()

    await act(async () => {
      resolveJoin({ permissionsUpdated: true, alreadyMember: false, workspaceId: 'w1' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    expect(localStorage.getItem('kylrix_active_workspace')).toBe('w1')
    expect(dispatchSpy).toHaveBeenCalledWith(expect.any(CustomEvent))
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(screen.getByText('Your workspace permissions were updated.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open workspace' })).not.toBeDisabled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/ideas' })
    first.unmount()

    mocks.joinWorkspaceByCode.mockResolvedValueOnce({
      permissionsUpdated: false,
      alreadyMember: true,
      workspaceId: '',
    })
    mocks.loaderData = preview({ signedIn: true })
    const second = render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Alpha workspace' }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('You are already a member.')).toBeInTheDocument()
    second.unmount()

    mocks.loaderData = preview({ isOwner: true, signedIn: true })
    const third = render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/ideas' })
    third.unmount()

    mocks.loaderData = preview({
      collaborationDisabled: true,
      signedIn: true,
      isOwner: true,
      alreadyMember: false,
    })
    const disabledOpen = render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/ideas' })
    disabledOpen.unmount()

    let resolveExisting!: (value: unknown) => void
    mocks.joinWorkspaceByCode.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveExisting = resolve
      }),
    )
    mocks.loaderData = preview({
      alreadyMember: true,
      signedIn: true,
      currentScope: 'read',
      keychainScope: false,
      permissionsDiffer: false,
    })
    const existing = render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Accept invite' }))
    expect(mocks.joinWorkspaceByCode).toHaveBeenCalledWith({ data: { code: 'invite-code' } })
    expect(screen.getByRole('button', { name: 'Applying…' })).toBeDisabled()
    await act(async () => {
      resolveExisting({ permissionsUpdated: false, alreadyMember: true, workspaceId: 'w1' })
      await Promise.resolve()
      await Promise.resolve()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/ideas' })
    existing.unmount()

    mocks.loaderData = preview({ signedIn: true })
    const fourth = render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Alpha workspace' }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('You are in.')).toBeInTheDocument()
    fourth.unmount()
    dispatchSpy.mockRestore()
  })

  it('handles join errors and refresh failures', async () => {
    const Page = (Route as any).component as () => ReactNode
    mocks.refreshShell.mockRejectedValue(new Error('refresh failed'))
    mocks.loaderData = preview({ isOwner: true, signedIn: true })
    const openFailure = render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/ideas' })
    openFailure.unmount()
    mocks.joinWorkspaceByCode.mockRejectedValueOnce(new Error('Join exploded'))
    mocks.loaderData = preview({ signedIn: true })
    const first = render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Join Alpha workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Join exploded')).toBeInTheDocument()
    expect(mocks.invalidate).not.toHaveBeenCalled()

    mocks.joinWorkspaceByCode.mockRejectedValueOnce('bad')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Join Alpha workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not join this workspace')).toBeInTheDocument()
    first.unmount()

    mocks.loaderData = preview({ signedIn: true })
    render(<Page />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Join Alpha workspace' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('You are in.')).toBeInTheDocument()
  })
})
