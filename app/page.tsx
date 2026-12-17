import type { Metadata } from 'next';
import LandingPage from '@/components/landing/LandingPage';
import { getProductName, getProductSiteUrl } from '@/lib/config/product';

const productName = getProductName();
const siteUrl = getProductSiteUrl();

export const metadata: Metadata = {
  title: `${productName} — Zero knowledge secrets and persistent memory for agents`,
  description:
    `Connect the ${productName} hosted MCP endpoint and give Claude Code, Codex, and Cursor a private vault and one shared memory. Your keys unlock only on your machine.`,
  alternates: { canonical: `${siteUrl}/` },
  openGraph: {
    title: `${productName} — Zero knowledge secrets and persistent memory for agents`,
    description:
      `Connect the ${productName} hosted MCP endpoint and give Claude Code, Codex, and Cursor a private vault and one shared memory.`,
    url: `${siteUrl}/`,
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630 }],
  },
};

export default function RootPage() {
  return <LandingPage />;
}
