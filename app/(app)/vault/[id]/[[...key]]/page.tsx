import React from 'react';
import { ApiResources } from '@/lib/api/resources';

async function validatePublicVaultAccess(id: string) {
  return ApiResources.getPublicVaultItem(id).catch(() => null);
}
import SharedVaultClient from '../../SharedVaultClient';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; key?: string[] }>;
}): Promise<Metadata> {
  const { id } = await params;
  return buildShareOgMetadata('vault', id);
}

export const dynamic = 'force-dynamic';

export default async function SharedVaultPage({
  params}: {
  params: Promise<{ id: string; key?: string[] }>;
}) {
  const { id, key } = await params;

  // Server-side validation: if not public, show not-found
  const credential = await validatePublicVaultAccess(id);
  if (!credential) return notFound();

  const dekFragment = key?.[0] ?? undefined;

  // Pass the raw encrypted credential to the client for client-side decryption
  return (
    <SharedVaultClient
      credentialId={id}
      dekFragment={dekFragment}
      rawCredential={JSON.parse(JSON.stringify(credential))}
    />
  );
}
