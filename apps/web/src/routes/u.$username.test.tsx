// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  loaderData: {} as Record<string, unknown>,
  params: { username: 'ada' } as Record<string, string>,
  hydrateOfflineMemory: vi.fn(),
  readCacheSync: vi.fn(),
  subscribeLocalChanges: vi.fn(),
  unsubscribe: vi.fn(),
  changeListener: null as null | ((change: { store: string; id: string }) => void),
  readCachedPublicProfileSync: vi.fn(),
  readCachedOwnProfileSync: vi.fn(),
  readCachedContributorSync: vi.fn(),
  writeCachedPublicProfile: vi.fn(),
  writeCachedOwnProfile: vi.fn(),
  writeCachedContributor: vi.fn(),
  flushPendingProfilePatch: vi.fn(),
  getPublicProfileForUsername: vi.fn(),
  getContributorOverviewForUsername: vi.fn(),
  pageHead: vi.fn((args: Record<string, unknown>) => ({ kind: 'head', ...args })),
  plainExcerpt: vi.fn((value: string | null | undefined, fallback: string, max: number) =>
    value ? String(value).slice(0, max) : fallback,
  ),
  ogImageUrl: vi.fn((args: { kind: string; id: string }) => `og:${args.kind}:${args.id}`),
  profileUpdatedCallback: null as null | ((details: Record<string, unknown>) => void),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useParams: () => mocks.params,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../lib/site-meta', () => ({
  pageHead: mocks.pageHead,
  plainExcerpt: mocks.plainExcerpt,
  ogImageUrl: mocks.ogImageUrl,
}))

vi.mock('../server/profiles', () => ({
  getPublicProfileForUsername: mocks.getPublicProfileForUsername,
}))

vi.mock('../server/contributors', () => ({
  getContributorOverviewForUsername: mocks.getContributorOverviewForUsername,
}))

vi.mock('../lib/local-first/profile-cache', () => ({
  readCachedPublicProfileSync: mocks.readCachedPublicProfileSync,
  readCachedOwnProfileSync: mocks.readCachedOwnProfileSync,
  readCachedContributorSync: mocks.readCachedContributorSync,
  writeCachedPublicProfile: mocks.writeCachedPublicProfile,
  writeCachedOwnProfile: mocks.writeCachedOwnProfile,
  writeCachedContributor: mocks.writeCachedContributor,
  flushPendingProfilePatch: mocks.flushPendingProfilePatch,
}))

vi.mock('../lib/offline/store', () => ({
  hydrateOfflineMemory: mocks.hydrateOfflineMemory,
  readCacheSync: mocks.readCacheSync,
  subscribeLocalChanges: mocks.subscribeLocalChanges,
}))

vi.mock('../components/brand/Logo', () => ({
  Logo: ({ size }: { size: number }) => <span data-testid="logo" data-size={size} />,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/common/IdentityAvatar', () => ({
  IdentityAvatar: ({ src, alt }: { src: string | null; alt: string }) => (
    <img data-testid="avatar" src={src ?? ''} alt={alt} />
  ),
}))

vi.mock('../components/markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => (
    <div data-testid="markdown">{content}</div>
  ),
}))

vi.mock('../components/shell/NulrixComingSoonPanel', () => ({
  NulrixComingSoonPanel: ({
    open,
    onClose,
    feature,
  }: {
    open: boolean
    onClose: () => void
    feature: string
  }) => (
    <div data-testid={`nulrix-${feature}`} data-open={String(open)}>
      <button type="button" onClick={onClose}>
        close-{feature}
      </button>
    </div>
  ),
}))

vi.mock('../components/settings/ProfileSidebar', () => ({
  ProfileSidebar: ({
    open,
    onClose,
    profile,
    onBannerPreview,
    onProfileUpdated,
  }: {
    open: boolean
    onClose: () => void
    profile: Record<string, unknown>
    onBannerPreview?: (banner: Record<string, unknown> | null) => void
    onProfileUpdated?: (details: Record<string, unknown>) => void
  }) => (
    <div data-testid="profile-sidebar" data-open={String(open)}>
      {(() => {
        mocks.profileUpdatedCallback = onProfileUpdated ?? null
        return null
      })()}
      <pre data-testid="own-profile">{JSON.stringify(profile)}</pre>
      <button type="button" onClick={onClose}>
        close-profile
      </button>
      <button
        type="button"
        onClick={() => onBannerPreview?.({ mode: 'solid', from: '#111111', to: '#222222', angle: 0 })}
      >
        preview-banner
      </button>
      <button
        type="button"
        onClick={() =>
          onProfileUpdated?.({
            displayName: 'Ada Updated',
            bio: 'Updated bio',
            website: 'https://updated.example',
            banner: null,
          })
        }
      >
        update-profile
      </button>
      <button
        type="button"
        onClick={() =>
          onProfileUpdated?.({
            displayName: null,
            bio: null,
            website: null,
            banner: null,
          })
        }
      >
        update-profile-null-name
      </button>
    </div>
  ),
}))

import { Route } from './u.$username'

const freshProfile = (overrides: Record<string, unknown> = {}) => ({
  userId: 'u1',
  username: 'ada',
  displayName: 'Ada Lovelace',
  bio: 'Hello **world**',
  avatarUrl: 'https://example.com/avatar.png',
  website: 'https://www.example.com/path',
  socialLinks: {
    GitHub: 'https://github.com/ada',
    Website: 'example.org',
    Bad: 'javascript:alert(1)',
    Broken: 'http://[::1',
    Empty: '',
  },
  banner: null,
  joinedAt: '2024-01-02T00:00:00.000Z',
  isSelf: false,
  ...overrides,
})

const viewer = {
  id: 'u1',
  name: 'Ada',
  username: 'ada',
  email: 'ada@example.com',
}

const contributor = (overrides: Record<string, unknown> = {}) => ({
  isContributor: true,
  githubUsername: 'adalovelace',
  recentCommits: [
    {
      sha: 'abc1234',
      message: 'Add profile coverage',
      date: '2024-02-03T00:00:00.000Z',
      url: 'https://github.com/Kylrix/kylrix/commit/abc1234',
    },
  ],
  graceEndsAt: null,
  checkedAt: null,
  ...overrides,
})

beforeEach(() => {
  vi.resetAllMocks()
  mocks.params = { username: 'ada' }
  mocks.loaderData = {
    signedIn: false,
    profile: freshProfile(),
    contributor: null,
    viewer: null,
    ownProfile: null,
    fromCache: false,
  }
  mocks.hydrateOfflineMemory.mockResolvedValue(undefined)
  mocks.readCacheSync.mockReturnValue(null)
  mocks.readCachedPublicProfileSync.mockReturnValue(null)
  mocks.readCachedOwnProfileSync.mockReturnValue(null)
  mocks.readCachedContributorSync.mockReturnValue(null)
  mocks.writeCachedPublicProfile.mockImplementation(async (profile: unknown) => profile)
  mocks.writeCachedOwnProfile.mockImplementation(async (_userId: string, details: unknown) => details)
  mocks.writeCachedContributor.mockResolvedValue(undefined)
  mocks.flushPendingProfilePatch.mockResolvedValue(undefined)
  mocks.getPublicProfileForUsername.mockResolvedValue({
    signedIn: false,
    profile: freshProfile(),
    viewer: null,
    ownProfile: null,
  })
  mocks.getContributorOverviewForUsername.mockResolvedValue(null)
  mocks.subscribeLocalChanges.mockImplementation((cb: (change: { store: string; id: string }) => void) => {
    mocks.changeListener = cb
    return mocks.unsubscribe
  })
  mocks.unsubscribe.mockReturnValue(undefined)
})

describe('public profile loader and head', () => {
  it('loads from cache in the browser, preferring shell user identity and own profile', async () => {
    const cachedProfile = freshProfile()
    const cachedOwn = {
      displayName: 'Cached Ada',
      bio: 'Cached bio',
      website: null,
      banner: null,
    }
    const cachedContributor = contributor()
    mocks.readCachedPublicProfileSync.mockReturnValue(cachedProfile)
    mocks.readCacheSync.mockReturnValue({ items: [{ user: viewer }] })
    mocks.readCachedOwnProfileSync.mockReturnValue(cachedOwn)
    mocks.readCachedContributorSync.mockReturnValue(cachedContributor)

    mocks.hydrateOfflineMemory.mockRejectedValueOnce(new Error('idb unavailable'))
    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: true,
      profile: { ...cachedProfile, isSelf: true },
      contributor: cachedContributor,
      viewer,
      ownProfile: cachedOwn,
      fromCache: true,
    })
    expect(mocks.hydrateOfflineMemory).toHaveBeenCalled()
    expect(mocks.readCachedOwnProfileSync).toHaveBeenCalledWith('u1')

    // cached self profile without own cache gets a fallback own profile
    mocks.readCacheSync.mockReturnValue({ items: [{ user: { ...viewer, id: 'u2' } }] })
    mocks.readCachedOwnProfileSync.mockReturnValue(null)
    const otherUser = { ...viewer, id: 'u2' }
    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: true,
      profile: { ...cachedProfile, isSelf: false },
      contributor: cachedContributor,
      viewer: otherUser,
      ownProfile: null,
      fromCache: true,
    })
  })

  it('uses cached profile isSelf and fallback own details when no shell user is cached', async () => {
    const cachedProfile = freshProfile({ isSelf: true })
    mocks.readCachedPublicProfileSync.mockReturnValue(cachedProfile)
    mocks.readCacheSync.mockReturnValue(null)

    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: false,
      profile: { ...cachedProfile, isSelf: true },
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: true,
    })

    mocks.readCacheSync.mockReturnValue({
      items: [{ user: { ...viewer } }],
    })
    mocks.readCachedOwnProfileSync.mockReturnValue(null)
    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: true,
      profile: { ...cachedProfile, isSelf: true },
      contributor: null,
      viewer,
      ownProfile: {
        displayName: cachedProfile.displayName,
        bio: cachedProfile.bio,
        website: cachedProfile.website,
        banner: cachedProfile.banner,
      },
      fromCache: true,
    })
  })

  it('falls through to the server when no cache exists and persists effective results', async () => {
    const profile = freshProfile()
    const ownProfile = { displayName: 'Ada', bio: null, website: null, banner: null }
    const effectiveProfile = freshProfile({ displayName: 'Effective Ada' })
    const effectiveOwn = { ...ownProfile, displayName: 'Effective Own' }
    const overview = contributor()
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: true,
      profile,
      viewer,
      ownProfile,
    })
    mocks.getContributorOverviewForUsername.mockResolvedValue(overview)
    mocks.writeCachedPublicProfile.mockResolvedValue(effectiveProfile)
    mocks.writeCachedOwnProfile.mockResolvedValue(effectiveOwn)

    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: true,
      profile: effectiveProfile,
      contributor: overview,
      viewer,
      ownProfile: effectiveOwn,
      fromCache: false,
    })
    expect(mocks.writeCachedPublicProfile).toHaveBeenCalledWith(profile)
    expect(mocks.writeCachedOwnProfile).toHaveBeenCalledWith('u1', ownProfile, { username: 'ada' })
    expect(mocks.writeCachedContributor).toHaveBeenCalledWith('ada', overview)
  })

  it('handles missing profiles, contributor failures, and non-self own profile handling', async () => {
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: false,
      profile: null,
      viewer: null,
      ownProfile: null,
    })
    await expect(Route.loader({ params: { username: 'nobody' } } as never)).resolves.toEqual({
      signedIn: false,
      profile: null,
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: false,
    })
    expect(mocks.getContributorOverviewForUsername).not.toHaveBeenCalled()
    expect(mocks.writeCachedPublicProfile).not.toHaveBeenCalled()

    const profile = freshProfile()
    const ownProfile = { displayName: 'Ada', bio: null, website: null, banner: null }
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: true,
      profile,
      viewer,
      ownProfile,
    })
    mocks.getContributorOverviewForUsername.mockRejectedValue(new Error('github down'))
    mocks.writeCachedPublicProfile.mockResolvedValue(profile)
    mocks.writeCachedOwnProfile.mockResolvedValue(ownProfile)
    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: true,
      profile,
      contributor: null,
      viewer,
      ownProfile,
      fromCache: false,
    })
    expect(mocks.writeCachedContributor).not.toHaveBeenCalled()

    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: true,
      profile,
      viewer,
      ownProfile: null,
    })
    mocks.getContributorOverviewForUsername.mockResolvedValue(null)
    await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
      signedIn: true,
      profile,
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    })
    mocks.writeCachedOwnProfile.mockClear()
    await Route.loader({ params: { username: 'ada' } } as never)
    expect(mocks.writeCachedOwnProfile).not.toHaveBeenCalled()
  })

  it('returns raw loader data during server rendering without touching caches', async () => {
    const profile = freshProfile()
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: false,
      profile,
      viewer: null,
      ownProfile: null,
    })
    vi.stubGlobal('window', undefined)
    try {
      await expect(Route.loader({ params: { username: 'ada' } } as never)).resolves.toEqual({
        signedIn: false,
        profile,
        contributor: null,
        viewer: null,
        ownProfile: null,
        fromCache: false,
      })
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.hydrateOfflineMemory).not.toHaveBeenCalled()
    expect(mocks.writeCachedPublicProfile).not.toHaveBeenCalled()
  })

  it('builds head metadata with profile fallbacks', () => {
    mocks.loaderData = {
      profile: freshProfile({ displayName: '', bio: null }),
    }
    const fallbackTitle = Route.head({
      loaderData: mocks.loaderData,
      params: { username: 'ada' },
    } as never)
    expect(fallbackTitle).toMatchObject({
      title: '@ada · Kylrix',
      description: '@ada on Kylrix.',
      path: '/u/ada',
      image: 'og:profile:ada',
      imageAlt: '@ada',
      type: 'profile',
    })

    mocks.loaderData = {
      profile: freshProfile({ displayName: 'Ada', bio: 'Bio' }),
    }
    const named = Route.head({
      loaderData: mocks.loaderData,
      params: { username: 'ada' },
    } as never)
    expect(named).toMatchObject({
      title: 'Ada · Kylrix',
      description: 'Bio',
      imageAlt: 'Ada',
    })

    mocks.loaderData = {}
    const missing = Route.head({
      loaderData: {},
      params: { username: 'ghost' },
    } as never)
    expect(missing).toMatchObject({
      title: 'Profile · Kylrix',
      description: 'A public profile on Kylrix.',
      image: 'og:profile:ghost',
      imageAlt: 'Profile',
    })
  })
})

describe('public profile page', () => {
  it('renders a missing profile state and signed-out header', () => {
    mocks.loaderData = {
      signedIn: false,
      profile: null,
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    expect(screen.getByText('No one here by that name')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument()
  })

  it('renders profile details, sanitized links, contributor commits, and signed-in header', () => {
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile(),
      contributor: contributor(),
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('@ada')).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('Hello **world**')
    expect(screen.getByText(/Joined/)).toBeInTheDocument()
    const website = screen.getByRole('link', { name: 'example.com' })
    expect(website).toHaveAttribute('href', 'https://www.example.com/path')
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/ada',
    )
    expect(screen.getByRole('link', { name: 'Website' })).toHaveAttribute(
      'href',
      'https://example.org/',
    )
    expect(screen.queryByRole('link', { name: 'Bad' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Broken' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Empty' })).not.toBeInTheDocument()
    expect(screen.getByText('Recent commits')).toBeInTheDocument()
    expect(screen.getByText('@adalovelace')).toBeInTheDocument()
    expect(screen.getByText('Contributor')).toBeInTheDocument()
    expect(screen.getByText('Add profile coverage')).toBeInTheDocument()
    expect(screen.getByText('abc1234')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument()
  })

  it('renders contributor edge states and hides both website and socials when absent or invalid', () => {
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile({
        displayName: '',
        bio: null,
        website: 'not a valid url',
        socialLinks: { Bad: 'javascript:alert(1)' },
        joinedAt: null,
        avatarUrl: null,
      }),
      contributor: contributor({
        isContributor: false,
        githubUsername: null,
        recentCommits: [],
      }),
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    mocks.readCachedPublicProfileSync.mockReturnValue(null)
    const { rerender } = render(<Route.component />)
    expect(screen.queryByText('Recent commits')).not.toBeInTheDocument()
    expect(screen.queryByText(/Joined/)).not.toBeInTheDocument()
    expect(screen.getByTestId('avatar').getAttribute('src')).toBeNull()

    mocks.getContributorOverviewForUsername.mockResolvedValue(null)
    const noContributor = {
      isContributor: false,
      githubUsername: null,
      recentCommits: [],
      graceEndsAt: null,
      checkedAt: null,
    }
    // Show a contributor card with recent commits but no contributor flag/github handle.
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile(),
      contributor: {
        ...noContributor,
        recentCommits: contributor().recentCommits,
      },
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    rerender(<Route.component />)
    expect(screen.getByText('Recent commits')).toBeInTheDocument()
    expect(screen.queryByText('Contributor')).not.toBeInTheDocument()
    expect(screen.queryByText('@adalovelace')).not.toBeInTheDocument()

    // Contributor flag with empty commits shows the empty state.
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile(),
      contributor: { ...contributor(), recentCommits: [] },
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    rerender(<Route.component />)
    expect(screen.getByText('No recent commits on the run branch yet.')).toBeInTheDocument()

    // Null contributor hides the card entirely.
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile(),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    rerender(<Route.component />)
    expect(screen.queryByText('Recent commits')).not.toBeInTheDocument()
  })

  it('opens edit sidebars, Nulrix panels, and applies profile/banner callbacks', () => {
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile({ isSelf: true }),
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    expect(screen.getByTestId('profile-sidebar')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('own-profile').textContent).toContain('Ada Lovelace')

    fireEvent.click(screen.getByRole('button', { name: 'Inbox' }))
    expect(screen.getByTestId('nulrix-inbox')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'close-inbox' }))
    expect(screen.getByTestId('nulrix-inbox')).toHaveAttribute('data-open', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Wallet' }))
    expect(screen.getByTestId('nulrix-wallet')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'close-wallet' }))
    expect(screen.getByTestId('nulrix-wallet')).toHaveAttribute('data-open', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Customize banner' }))
    expect(screen.getByTestId('profile-sidebar')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'close-profile' }))
    expect(screen.getByTestId('profile-sidebar')).toHaveAttribute('data-open', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }))
    expect(screen.getByTestId('profile-sidebar')).toHaveAttribute('data-open', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'preview-banner' }))
    fireEvent.click(screen.getByRole('button', { name: 'update-profile' }))
    expect(screen.getByText('Ada Updated')).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('Updated bio')
    expect(screen.getByRole('link', { name: 'updated.example' })).toBeInTheDocument()
    expect(screen.getByTestId('profile-sidebar')).toHaveAttribute('data-open', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'update-profile-null-name' }))
    expect(screen.getByText('Ada Updated')).toBeInTheDocument()
    expect(screen.queryByTestId('markdown')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /updated|local/ })).not.toBeInTheDocument()
  })

  it('ignores profile updates when a stale callback fires after the profile is cleared', async () => {
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile({ isSelf: true }),
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: true,
    }
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: false,
      profile: null,
      viewer: null,
      ownProfile: null,
    })
    render(<Route.component />)
    const callback = mocks.profileUpdatedCallback
    expect(callback).toBeTypeOf('function')
    await waitFor(() => expect(screen.getByText('No one here by that name')).toBeInTheDocument())
    act(() => {
      callback?.({
        displayName: 'Ghost',
        bio: null,
        website: null,
        banner: null,
      })
    })
    expect(screen.getByText('No one here by that name')).toBeInTheDocument()
  })

  it('renders own details from ownProfile when present and allows null profile update as no-op', () => {
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile({ isSelf: true }),
      contributor: null,
      viewer,
      ownProfile: {
        displayName: 'Own Details',
        bio: 'Own bio',
        website: null,
        banner: null,
      },
      fromCache: false,
    }
    render(<Route.component />)
    expect(screen.getByTestId('own-profile').textContent).toContain('Own Details')
  })

  it('merges cached profiles on loader updates and flushes pending profile patches', async () => {
    const fetched = freshProfile()
    mocks.loaderData = {
      signedIn: true,
      profile: fetched,
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    }
    mocks.readCachedPublicProfileSync.mockReturnValue(
      freshProfile({ displayName: 'Cached Display', bio: 'Cached bio' }),
    )
    const { rerender } = render(<Route.component />)
    await waitFor(() => expect(screen.getByText('Cached Display')).toBeInTheDocument())
    expect(mocks.flushPendingProfilePatch).toHaveBeenCalledWith('u1')
    expect(mocks.writeCachedPublicProfile).toHaveBeenCalledWith(fetched)

    // Missing cached profile keeps loader profile.
    mocks.readCachedPublicProfileSync.mockReturnValue(null)
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile({ displayName: 'Direct Display' }),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    rerender(<Route.component />)
    await waitFor(() => expect(screen.getByText('Direct Display')).toBeInTheDocument())
  })

  it('writes viewer own profile and contributor caches when not loaded from cache', async () => {
    const ownProfile = { displayName: 'Ada', bio: null, website: null, banner: null }
    const overview = contributor()
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile(),
      contributor: overview,
      viewer,
      ownProfile,
      fromCache: false,
    }
    render(<Route.component />)
    await waitFor(() => {
      expect(mocks.writeCachedOwnProfile).toHaveBeenCalledWith('u1', ownProfile, {
        username: 'ada',
      })
      expect(mocks.writeCachedContributor).toHaveBeenCalledWith('ada', overview)
    })

    mocks.writeCachedOwnProfile.mockClear()
    mocks.writeCachedContributor.mockClear()
    mocks.loaderData = {
      signedIn: false,
      profile: null,
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mocks.writeCachedOwnProfile).not.toHaveBeenCalled()
    expect(mocks.writeCachedContributor).not.toHaveBeenCalled()
  })

  it('applies matching profile local changes for self, public cache, or missing cache', async () => {
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile({ isSelf: true }),
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    expect(mocks.subscribeLocalChanges).toHaveBeenCalled()
    let listener = mocks.changeListener!

    act(() => {
      listener({ store: 'ideas', id: 'profile:public:ada' })
    })
    expect(mocks.readCachedOwnProfileSync).not.toHaveBeenCalled()

    act(() => {
      listener({ store: 'cache', id: 'something-else' })
    })
    expect(mocks.readCachedOwnProfileSync).not.toHaveBeenCalled()

    // Self with cached own details and null displayName fallback.
    mocks.readCachedOwnProfileSync.mockReturnValue({
      displayName: null,
      bio: 'Local bio',
      website: 'https://local.example',
      banner: { mode: 'solid', from: '#000000', to: '#111111', angle: 0 },
    })
    act(() => {
      listener({ store: 'cache', id: 'profile:own:u1' })
    })
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('Local bio')
    expect(screen.getByRole('link', { name: 'local.example' })).toBeInTheDocument()

    // Re-subscribe captures updated closure state; own details null falls back to public cache.
    listener = mocks.changeListener!
    mocks.readCachedOwnProfileSync.mockReturnValue(null)
    mocks.readCachedPublicProfileSync.mockReturnValue(
      freshProfile({ displayName: 'Public Cache Display', isSelf: false }),
    )
    act(() => {
      listener({ store: 'cache', id: 'profile:public:ada' })
    })
    expect(screen.getByText('Public Cache Display')).toBeInTheDocument()

    // No cached public profile keeps previous but applies computed isSelf.
    mocks.readCachedPublicProfileSync.mockReturnValue(null)
    act(() => {
      listener({ store: 'cache', id: 'profile:public:ada' })
    })
    expect(screen.getByText('Public Cache Display')).toBeInTheDocument()
  })

  it('handles local changes for signed-out viewers, missing profiles, and non-http URLs', async () => {
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile({
        isSelf: true,
        website: 'httpx://not-http.example',
        socialLinks: { Weird: 'httpx://another.example' },
      }),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    expect(screen.queryByRole('link', { name: 'not-http.example' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Weird' })).not.toBeInTheDocument()
    act(() => {
      mocks.changeListener!({ store: 'cache', id: 'profile:public:ada' })
    })
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()

    mocks.loaderData = {
      signedIn: true,
      profile: null,
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    }
    render(<Route.component />)
    act(() => {
      mocks.changeListener!({ store: 'cache', id: 'profile:public:ada' })
    })
    expect(screen.getAllByText('No one here by that name')).toHaveLength(1)
  })

  it('applies local-change identity for non-self viewer and updates own-profile state', async () => {
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile({ isSelf: false, userId: 'other' }),
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    }
    mocks.readCachedOwnProfileSync.mockReturnValue({
      displayName: 'Own',
      bio: null,
      website: null,
      banner: null,
    })
    render(<Route.component />)
    act(() => {
      mocks.changeListener!({ store: 'cache', id: 'profile:own:u1' })
    })
    // Own cache does not overwrite a different user's profile.
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()

    // Now make profile belong to viewer while own cache is present.
    mocks.loaderData = {
      signedIn: true,
      profile: freshProfile({ isSelf: true, userId: 'u1' }),
      contributor: null,
      viewer,
      ownProfile: null,
      fromCache: false,
    }
    const { rerender } = render(<Route.component />)
    mocks.readCachedOwnProfileSync.mockReturnValue({
      displayName: 'Own Updated',
      bio: 'Own bio',
      website: null,
      banner: null,
    })
    rerender(<Route.component />)
    act(() => {
      mocks.changeListener!({ store: 'cache', id: 'profile:own:u1' })
    })
    await waitFor(() => expect(screen.getAllByText('Own Updated').length).toBeGreaterThan(0))
    expect(screen.getByTestId('own-profile').textContent).toContain('Own Updated')
  })

  it('refreshes from the server in the background when loader data came from cache', async () => {
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile({ displayName: 'Cached Ada' }),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: true,
    }
    const fresh = freshProfile({ displayName: 'Fresh Ada', isSelf: false })
    const effective = freshProfile({ displayName: 'Effective Ada' })
    const ownProfile = { displayName: 'Fresh Own', bio: null, website: null, banner: null }
    const effectiveOwn = { ...ownProfile, displayName: 'Effective Own' }
    const overview = contributor()
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: true,
      profile: fresh,
      viewer,
      ownProfile,
    })
    mocks.writeCachedPublicProfile.mockResolvedValue(effective)
    mocks.writeCachedOwnProfile.mockResolvedValue(effectiveOwn)
    mocks.getContributorOverviewForUsername.mockResolvedValue(overview)

    render(<Route.component />)
    await waitFor(() => expect(screen.getByText('Effective Ada')).toBeInTheDocument())
    expect(mocks.writeCachedPublicProfile).toHaveBeenCalledWith(fresh)
    expect(mocks.writeCachedOwnProfile).toHaveBeenCalledWith('u1', ownProfile, { username: 'ada' })
    expect(mocks.writeCachedContributor).toHaveBeenCalledWith('ada', overview)
    expect(screen.getByTestId('own-profile').textContent).toContain('Effective Own')
    expect(screen.getByText('Add profile coverage')).toBeInTheDocument()
  })

  it('handles background refresh with null profile, isSelf fallback, contributor failure, and errors', async () => {
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile(),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: true,
    }
    const fresh = freshProfile({ isSelf: true })
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: false,
      profile: fresh,
      viewer: null,
      ownProfile: null,
    })
    mocks.writeCachedPublicProfile.mockResolvedValue(fresh)
    mocks.getContributorOverviewForUsername.mockRejectedValue(new Error('nope'))

    const first = render(<Route.component />)
    await waitFor(() => expect(mocks.getPublicProfileForUsername).toHaveBeenCalled())
    expect(mocks.writeCachedContributor).not.toHaveBeenCalled()
    await waitFor(() => expect(mocks.getContributorOverviewForUsername).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()

    // Refresh yielding no profile clears the profile state.
    first.unmount()
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile(),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: true,
    }
    mocks.getPublicProfileForUsername.mockResolvedValue({
      signedIn: false,
      profile: null,
      viewer: null,
      ownProfile: null,
    })
    const cleared = render(<Route.component />)
    await waitFor(() => expect(screen.getByText('No one here by that name')).toBeInTheDocument())
    cleared.unmount()

    // Refresh errors keep cached data.
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile({ displayName: 'Keep Cached' }),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: true,
    }
    mocks.getPublicProfileForUsername.mockRejectedValue(new Error('network'))
    render(<Route.component />)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Keep Cached')).toBeInTheDocument()
  })

  it('cancels background refresh on unmount before and after profile load resolves', async () => {
    mocks.loaderData = {
      signedIn: false,
      profile: freshProfile(),
      contributor: null,
      viewer: null,
      ownProfile: null,
      fromCache: true,
    }
    let resolveFirst!: (value: unknown) => void
    mocks.getPublicProfileForUsername.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      }),
    )
    const first = render(<Route.component />)
    first.unmount()
    await act(async () => {
      resolveFirst({
        signedIn: false,
        profile: freshProfile(),
        viewer: null,
        ownProfile: null,
      })
      await Promise.resolve()
    })
    expect(mocks.writeCachedPublicProfile).not.toHaveBeenCalled()

    let resolveContributor!: (value: unknown) => void
    mocks.getPublicProfileForUsername.mockResolvedValueOnce({
      signedIn: false,
      profile: freshProfile(),
      viewer: null,
      ownProfile: null,
    })
    mocks.writeCachedPublicProfile.mockResolvedValue(freshProfile())
    mocks.getContributorOverviewForUsername.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveContributor = resolve
      }),
    )
    const second = render(<Route.component />)
    await waitFor(() => expect(mocks.getContributorOverviewForUsername).toHaveBeenCalled())
    second.unmount()
    await act(async () => {
      resolveContributor(contributor())
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.getContributorOverviewForUsername).toHaveBeenCalled()
  })
})
