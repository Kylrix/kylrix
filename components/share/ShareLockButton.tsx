'use client';

import React, { useState } from 'react';
import { Share2 } from 'lucide-react';
import { PublicResourceType } from '@/lib/share/resource-types';
import { useToast } from '@/hooks/useToast';
import { IconButton } from '@/lib/openbricks/primitives';
import { buildInstantShareUrl, ensureSharePublished } from '@/lib/share/instant-share';
import { isSecureVaultShareType } from '@/lib/share/vault-share';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useAuth } from '@/context/auth/AuthContext';

interface ShareLockButtonProps {
  resourceType: PublicResourceType;
  resourceId: string;
  isPublic: boolean;
  isGuest: boolean;
  accentColor?: string;
  projectId?: string;
  resourceTitle?: string;
  dek?: string | null;
  onPublished?: (result: { isPublic: boolean; isGuest: boolean; publicUrl: string }) => void;
  canPublish?: boolean;
  blockReason?: string;
  getCustomShareUrl?: () => Promise<string>;
}

/**
 * One-tap share: open drawer instantly with offline URL; confirm publish in background.
 */
export function ShareLockButton({
  resourceType,
  resourceId,
  isPublic,
  isGuest,
  accentColor = '#6366F1',
  projectId,
  resourceTitle,
  dek,
  onPublished,
  canPublish = true,
  blockReason,
  getCustomShareUrl,
}: ShareLockButtonProps) {
  const { showError } = useToast();
  const { open } = useUnifiedDrawer();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [localIsPublic, setLocalIsPublic] = useState(Boolean(isPublic));
  const [localIsGuest, setLocalIsGuest] = useState(Boolean(isGuest));

  React.useEffect(() => {
    setLocalIsPublic(Boolean(isPublic));
  }, [isPublic]);

  React.useEffect(() => {
    setLocalIsGuest(Boolean(isGuest));
  }, [isGuest]);

  // Realtime settle listener: when a share publish event settles for resourceId, update local state optimistically
  React.useEffect(() => {
    if (!resourceId || typeof window === 'undefined') return;
    const handleSettled = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      if (detail.resourceId === resourceId && detail.ok !== false) {
        setLocalIsPublic(true);
        setLocalIsGuest(true);
      }
    };
    window.addEventListener('kylrix:share-published', handleSettled);
    return () => {
      window.removeEventListener('kylrix:share-published', handleSettled);
    };
  }, [resourceId]);

  const handleToggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;

    if (!user?.$id) {
      const friendlyName = resourceTitle ? `"${resourceTitle}"` : resourceType;
      open('login', {
        title: `Share ${resourceType.charAt(0).toUpperCase() + resourceType.slice(1)}`,
        subtitle: `Create an account or log in to share ${friendlyName} with others.`,
        objectKind: resourceType,
      });
      return;
    }

    const effectiveIsPublic = localIsPublic || isPublic;
    const effectiveIsGuest = localIsGuest || isGuest;

    if (!canPublish && !effectiveIsPublic) {
      showError('Cannot share: ' + (blockReason || 'This resource cannot be shared publicly.'));
      return;
    }

    // Encrypted vault items need DEK in the URI (/vault/[id]/[dek]) — never ship bare public id.
    const secureVault = isSecureVaultShareType(resourceType);
    let instantUrl = secureVault ? '' : buildInstantShareUrl(resourceType, resourceId, { projectId });
    try {
      if (getCustomShareUrl) {
        instantUrl = await getCustomShareUrl();
      } else if (dek) {
        const { buildInstantShareUrlWithDek } = await import('@/lib/share/instant-share');
        const withDek = await buildInstantShareUrlWithDek(resourceType, resourceId, {
          projectId,
          dek,
          openMasterpassPrompt: () => open('masterpass'),
        });
        if (withDek.requiresMasterpass) return;
        instantUrl = withDek.url;
      } else if (secureVault) {
        showError('Unlock your vault to create a secure share link.');
        return;
      }
    } catch (err: any) {
      showError(err?.message || 'Could not build share link');
      return;
    }
    const alreadyLive = effectiveIsPublic && effectiveIsGuest;

    // Happy-go-lucky: drawer + URL first
    open('share-context', {
      resourceType,
      resourceId,
      resourceTitle,
      isPublic: true,
      isGuest: true,
      dek,
      projectId,
      accentColor,
      instantUrl,
      confirmPending: !alreadyLive,
    });

    if (alreadyLive) {
      onPublished?.({ isPublic: true, isGuest: true, publicUrl: instantUrl });
      return;
    }

    setBusy(true);
    try {
      const res = await ensureSharePublished(resourceType, resourceId, { projectId });
      if (!res.success || !res.published) {
        showError(res.error || 'Sharing did not save. Try again.');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('kylrix:share-published', {
              detail: { resourceType, resourceId, ok: false, error: res.error },
            }),
          );
        }
        return;
      }
      setLocalIsPublic(true);
      setLocalIsGuest(true);
      onPublished?.({
        isPublic: true,
        isGuest: true,
        publicUrl: res.url || instantUrl,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('kylrix:share-published', {
            detail: {
              resourceType,
              resourceId,
              url: res.url || instantUrl,
              ok: true,
            },
          }),
        );
      }
    } catch (err: any) {
      showError(err?.message || 'Sharing did not save. Try again.');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('kylrix:share-published', {
            detail: { resourceType, resourceId, ok: false, error: err?.message },
          }),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const isShared = Boolean(localIsPublic || localIsGuest || isPublic || isGuest);
  const tip = busy
    ? 'Confirming share…'
    : !canPublish && !isShared
      ? (blockReason || 'Cannot share')
      : isShared
        ? 'Copy public link'
        : 'Share publicly';

  return (
    <IconButton
      onClick={handleToggle}
      title={tip}
      aria-label={tip}
      disabled={busy}
      sx={{
        width: 32,
        height: 32,
        color: isShared ? accentColor : 'rgba(255, 255, 255, 0.4)',
        bgcolor: isShared ? `color-mix(in srgb, ${accentColor} 15%, transparent)` : 'transparent',
        border: isShared ? `1px solid color-mix(in srgb, ${accentColor} 30%, transparent)` : '1px solid transparent',
        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        opacity: busy ? 0.5 : 1,
        '&:hover': {
          color: isShared ? accentColor : '#FFFFFF',
          bgcolor: isShared ? `color-mix(in srgb, ${accentColor} 25%, transparent)` : 'rgba(255, 255, 255, 0.08)',
          transform: 'scale(1.1)'},
        '&.ob-disabled': {
           color: 'rgba(255, 255, 255, 0.1)'}
      }}
    >
      <Share2 size={14} />
    </IconButton>
  );
}
