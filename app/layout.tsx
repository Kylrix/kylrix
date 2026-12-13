import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { JetBrains_Mono, Outfit, Space_Grotesk } from 'next/font/google';
import { getProductName, getProductSiteUrl } from '@/lib/config/product';
import './globals.css';
import './chrome.css';
import './lists.css';
import './light.css';
import { DataNexusProvider } from '@/context/DataNexusContext';
import { LayoutProvider } from '@/context/LayoutContext';
import { ClientProviders } from './ClientProviders';
import { AuthProvider } from '@/context/auth/AuthContext';
import { AuthErrorBoundary } from '@/components/ui/ErrorBoundary';

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap"});

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap'});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap'});

import GlobalShell from '@/components/GlobalShell';

const productName = getProductName();
const productSiteUrl = getProductSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(productSiteUrl),
  title: {
    default: `${productName} — Zero-knowledge secrets and persistent memory for AI agents.`,
    template: `%s · ${productName}`},
  description: 'Let Claude Code, Cursor, and local agents use credentials and carry context without ever seeing plaintext secrets. Client-side encrypted vault, sovereign SQLite memory, and native MCP bridge.',
  keywords: ['AI agent secrets', 'zero-knowledge vault', 'MCP server', 'Claude Code', 'Cursor', 'local-first', 'persistent agent memory', 'Argon2id', 'AES-256-GCM'],
  icons: {
    icon: '/favicon.ico',
    apple: '/apple-touch-icon.png'},
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: productSiteUrl,
    siteName: productName,
    title: `${productName} — Zero-knowledge secrets and persistent memory for AI agents.`,
    description: 'Let Claude Code, Cursor, and local agents use credentials and carry context without ever seeing plaintext secrets. Client-side encrypted vault and native MCP bridge.',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: `${productName} — Zero-knowledge secrets and persistent memory for AI agents.`},
    ]},
  twitter: {
    card: 'summary_large_image',
    title: `${productName} — Zero-knowledge secrets and persistent memory for AI agents.`,
    description: 'Let Claude Code, Cursor, and local agents use credentials and carry context without ever seeing plaintext secrets. Client-side encrypted vault and native MCP bridge.',
    images: ['/opengraph-image']},
  other: {
    'ory-verify': 'orynth-9809db1def8b427d8c82b09db6ae2bac',
  }};

// Turso lives in aws-eu-west-1; run data-heavy server code beside it so DB
// roundtrips are intra-region instead of crossing the Atlantic on every query.
export const preferredRegion = 'lhr1';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F3EF' },
    { media: '(prefers-color-scheme: dark)', color: '#161412' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${mono.variable} ${outfit.variable} ${spaceGrotesk.variable}`}>
      <head>
        <Script id="kylrix-theme-bootstrap" strategy="beforeInteractive">{`
          (function() {
            try {
              var stored = localStorage.getItem('kylrix_theme_pref') || localStorage.getItem('kylrix-theme-mode');
              var mode = (stored === 'light' || stored === 'dark') ? stored : 'system';
              var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
              var resolved = mode === 'system' ? (dark ? 'dark' : 'light') : mode;
              document.documentElement.setAttribute('data-theme', resolved);
              document.documentElement.style.colorScheme = resolved;
            } catch (e) {}
          })();
        `}</Script>
        <Script id="kylrix-pulse-bootstrap" strategy="beforeInteractive">{`
          (function() {
            try {
              var match = document.cookie.match(new RegExp('(^| )kylrix_pulse_v2=([^;]+)'));
              if (match) {
                var d = JSON.parse(decodeURIComponent(match[2]));
                var storage = (typeof window !== 'undefined' && window.localStorage) ? window.localStorage : null;
                d.avatarBase64 = storage ? storage.getItem('kylrix_avatar_pulse_v2_' + d.$id) : null;
                window.__KYLRIX_PULSE__ = d;
                document.documentElement.setAttribute('data-kylrix-pulse', 'true');
                var s = document.createElement('style');
                s.innerHTML = '[data-kylrix-pulse="true"] #navbar-connect-btn { display: none !important; }';
                document.head.appendChild(s);
              }
            } catch(e) {}
          })();
        `}</Script>
        
        <link 
          href="https://api.fontshare.com/v2/css?f[]=clash-display@200,300,400,500,600,700&f[]=satoshi@300,400,500,700,900&display=swap" 
          rel="stylesheet" 
          crossOrigin="anonymous"
        />
      </head>
      <body className={mono.className}>
        <AuthErrorBoundary>
          <AuthProvider>
              <DataNexusProvider>
                <LayoutProvider>
                  <ClientProviders>
                    <GlobalShell>
                      {children}
                    </GlobalShell>
                  </ClientProviders>
                </LayoutProvider>
              </DataNexusProvider>
          </AuthProvider>
        </AuthErrorBoundary>
      </body>
    </html>
  );
}
