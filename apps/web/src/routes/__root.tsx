import { HeadContent, Link, Scripts, createRootRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'

import appCss from '../styles.css?url'
import { LoginDrawer } from '../components/auth/LoginDrawer'
import { LoginDrawerProvider, useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { NativeSidebarHost, NativeSidebarProvider } from '../components/sidebar/NativeSidebar'
import { ContextMenuProvider } from '../components/context-menu/ContextMenuProvider'
import { ObjectSidebarProvider } from '../components/sidebar/ObjectSidebarProvider'
import { ShareSidebarProvider } from '../components/share/ShareSidebarProvider'
import { VaultSessionProvider } from '../components/vault/VaultSession'
import { ensureAccountTransitionPurge } from '../lib/offline/store'
import { siteMetaImagePath, siteOrigin } from '../lib/site-meta'
import { configuredRealtimeHost } from '../lib/deployment-mode'

const THEME_BOOTSTRAP = `
(function(){
  try {
    var stored = localStorage.getItem('kylrix_theme_pref');
    var mode = (stored === 'light' || stored === 'dark' || stored === 'system') ? stored : 'system';
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved = mode === 'system' ? (dark ? 'dark' : 'light') : mode;
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.colorScheme = resolved;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#f6f3ef' : '#161412');
  } catch (e) {}
})();
`

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        title: 'Kylrix — Zero-Exposure to Agents & Persistent Memory',
      },
      {
        name: 'description',
        content:
          'Secrets kept out of agent prompts and persistent memory for agents in your terminal. A local-first workspace for Claude Code, Codex, Cursor, and VS Code; default managed accounts can be server-unwrapped until you set a master password or passkey (then zero-knowledge).',
      },
      {
        name: 'theme-color',
        content: '#f6f3ef',
      },
      {
        name: 'kylrix-realtime-host',
        content: configuredRealtimeHost() || 'none',
      },
      {
        property: 'og:type',
        content: 'website',
      },
      {
        property: 'og:site_name',
        content: 'Kylrix',
      },
      {
        property: 'og:title',
        content: 'Kylrix — Zero-Exposure to Agents & Persistent Memory',
      },
      {
        property: 'og:description',
        content:
          'Zero-exposure agent secrets (raw keys stay out of prompts and agent context) and persistent memory for coding agents. Default managed accounts can be server-unwrapped until you set a master password or passkey, then zero-knowledge.',
      },
      {
        property: 'og:url',
        content: `${siteOrigin()}/`,
      },
      {
        property: 'og:image',
        content: siteMetaImagePath(),
      },
      {
        property: 'og:image:type',
        content: 'image/png',
      },
      {
        property: 'og:image:width',
        content: '1200',
      },
      {
        property: 'og:image:height',
        content: '630',
      },
      {
        property: 'og:image:alt',
        content: 'Kylrix — secrets agents never see and persistent memory',
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
      {
        name: 'twitter:title',
        content: 'Kylrix — Zero-Exposure to Agents & Persistent Memory',
      },
      {
        name: 'twitter:description',
        content:
          'Zero-exposure agent secrets (raw keys stay out of prompts and agent context) and persistent memory for coding agents. Default managed accounts can be server-unwrapped until you set a master password or passkey, then zero-knowledge.',
      },
      {
        name: 'twitter:image',
        content: siteMetaImagePath(),
      },
      {
        name: 'apple-mobile-web-app-capable',
        content: 'yes',
      },
      {
        name: 'apple-mobile-web-app-title',
        content: 'Kylrix',
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
      {
        rel: 'stylesheet',
        href: 'https://api.fontshare.com/v2/css?f[]=clash-display@200,300,400,500,600,700&f[]=satoshi@300,400,500,700,900&display=swap',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap',
      },
      {
        rel: 'icon',
        href: '/favicon.ico',
        sizes: '16x16 32x32',
      },
      {
        rel: 'apple-touch-icon',
        href: '/apple-touch-icon.png',
      },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: NotFoundPage,
  errorComponent: RootErrorPage,
})

function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--ob-canvas)] px-6 text-center text-[var(--ob-text)]">
      <p className="text-5xl font-bold tracking-tight text-[var(--ob-text-strong)]">404</p>
      <p className="text-sm text-white">
        That page does not exist or has moved.
      </p>
      <Link
        to="/"
        className="mt-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
      >
        Back to Kylrix
      </Link>
    </div>
  )
}

function RootErrorPage({ error, reset }: { error: unknown; reset: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--ob-canvas)] px-6 text-center text-[var(--ob-text)]">
      <p className="text-lg font-semibold text-[var(--ob-text-strong)]">Something went wrong</p>
      <p className="max-w-md text-sm text-white">
        {error instanceof Error && error.message
          ? error.message
          : 'An unexpected error occurred. Please try again.'}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-semibold text-[var(--ob-text-strong)]"
        >
          Try again
        </button>
        <Link
          to="/"
          className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
        >
          Back to Kylrix
        </Link>
      </div>
    </div>
  )
}

// A real side sheet reserves its width in the layout on desktop, so the page
// narrows instead of being covered. Mobile stays fullscreen and blocking.
function RootFrame({ children }: { children: React.ReactNode }) {
  const { isOpen } = useLoginDrawer()
  return (
    <div
      className={`min-h-dvh transition-[margin-right] duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] ${
        isOpen ? 'md:mr-[480px] lg:mr-[520px]' : 'md:mr-0'
      }`}
    >
      {children}
    </div>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    void ensureAccountTransitionPurge()
  }, [])

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>
        <NativeSidebarProvider>
          <ContextMenuProvider>
            <ObjectSidebarProvider>
            <ShareSidebarProvider>
            <VaultSessionProvider>
              <LoginDrawerProvider>
                <RootFrame>{children}</RootFrame>
                <NativeSidebarHost />
                <LoginDrawer />
              </LoginDrawerProvider>
            </VaultSessionProvider>
            </ShareSidebarProvider>
            </ObjectSidebarProvider>
          </ContextMenuProvider>
        </NativeSidebarProvider>
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
