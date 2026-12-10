import { ApiResources } from '@/lib/api/resources';

async function validatePublicTotpAccess(id: string) {
  // Guest read backed by the metadata share flags; ciphertext is returned so the
  // client can decrypt with the DEK fragment from the URL.
  return ApiResources.getPublicTotpSecret(id).catch(() => null);
}
import SharedTotpClient from '../../../SharedTotpClient';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

/**
 * Shared TOTP page.
 *
 * URL patterns:
 *  /vault/totp/[id]                  → seed share, no DEK (shows placeholder)
 *  /vault/totp/[id]/[dekBase64]      → seed share with DEK → live TOTP
 *  /vault/totp/[id]/temp/[b64params] → 90-second temp token (no decryption)
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; key?: string[] }>;
}): Promise<Metadata> {
  const { id, key } = await params;
  return buildShareOgMetadata('totp', id, { temp: key?.[0] === 'temp' });
}

export const dynamic = 'force-dynamic';

export default async function SharedTotpPage({
  params}: {
  params: Promise<{ id: string; key?: string[] }>;
}) {
  const { id, key } = await params;

  // Server-side validation: if not public and not temp parameters, load to verify
  const isTemp = key?.[0] === 'temp';
  let rawTotp = null;

  if (!isTemp) {
    const totp = await validatePublicTotpAccess(id);
    if (!totp) return notFound();
    rawTotp = JSON.parse(JSON.stringify(totp));
  }

  return (
    <SharedTotpClient
      totpId={id}
      keySegments={key}
      rawTotp={rawTotp}
    />
  );
}
