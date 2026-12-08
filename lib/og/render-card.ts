import { ImageResponse } from 'next/og';
import { fallbackOgCard, resolveOgCard, type OgCardData, type OgKind } from './resolve-card';
import { renderKylrixShareCard } from './share-card';

export const OG_SIZE = { width: 1200, height: 630 } as const;

const OG_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
};

// Legacy per-route image URLs have no version token, so keep them fresh enough
// that a share toggle is reflected quickly instead of serving a private card.
const OG_LEGACY_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=600',
};

export async function ogImageResponse(
  kind: OgKind,
  id: string,
  opts: { temp?: boolean; cache?: 'long' | 'short' } = {},
): Promise<ImageResponse> {
  let card: OgCardData;
  try {
    card = await resolveOgCard(kind, id, { includeOwner: true, temp: opts.temp });
  } catch {
    card = fallbackOgCard(kind);
  }

  return new ImageResponse(
    renderKylrixShareCard({
      productLabel: card.productLabel,
      eyebrow: card.eyebrow,
      title: card.title,
      description: card.description,
      accent: card.accent,
      ownerName: card.ownerName,
      ownerAvatarDataUrl: card.ownerAvatarDataUrl,
      chips: card.chips,
      cardType: card.cardType,
      userId: card.userId,
      objectIcon: card.objectIcon,
      objectColor: card.objectColor,
      mediaDataUrl: card.mediaDataUrl,
    }),
    {
      ...OG_SIZE,
      headers: opts.cache === 'short' ? OG_LEGACY_CACHE_HEADERS : OG_CACHE_HEADERS,
    },
  );
}
