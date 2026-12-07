import type { Metadata } from 'next';
import LandingPage from '@/components/landing/LandingPage';

export const metadata: Metadata = {
  title: 'Kylrix — Zero knowledge secrets and persistent memory for agents',
  description:
    'Install the Kylrix CLI and give Claude Code, Codex, and Cursor a private vault and one shared memory. Your keys unlock only on your machine.',
  alternates: { canonical: 'https://kylrix.space/' },
  openGraph: {
    title: 'Kylrix — Zero knowledge secrets and persistent memory for agents',
    description:
      'Install the Kylrix CLI and give Claude Code, Codex, and Cursor a private vault and one shared memory.',
    url: 'https://kylrix.space/',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630 }],
  },
};

export default function RootPage() {
  return <LandingPage />;
}
