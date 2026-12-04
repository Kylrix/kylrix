'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronUp, Copy, Crown, MessageSquare, X, ExternalLink, MapPin, Wallet, Check } from 'lucide-react';
import { useSubscription } from '@/context/subscription/SubscriptionContext';
import { billingTierLabel } from '@/lib/subscription/tier-resolution';
import { IdentityAvatar } from '@/components/IdentityBadge';
import { UsersService } from '@/lib/services/users';
import { fetchProfilePreview } from '@/lib/profile-preview';
import { getCachedIdentityById } from '@/lib/identity-cache';
import { useAuth } from '@/lib/auth';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { getUserBadgesAction } from '@/lib/actions/sponsor-actions';
import { BadgeChip } from '@/components/sponsor/SponsorBadges';
import { ProfilePublishedTabs, renderProfileLinkIcon } from './UnifiedProfileView';
import { extractNormalizedProfile, NormalizedProfileLink } from '@/lib/profile-utils';

import toast from 'react-hot-toast';

/**
 * Native right-sidebar profile peek — same data as ProfilePeekDrawer
 * but rendered as embedded sidebar content (opaque openbricks, stackable).
 * Mobile callers can still use ProfilePeekDrawer via openOverlay.
 */
export function ProfileSidebar({
  userId,
  username,
  conversationId: _conversationId,
  conversation,
  seed,
  isExpanded,
  onToggleExpand,
  onClose,
}: {
  userId?: string | null;
  username?: string | null;
  conversationId?: string | null;
  conversation?: any;
  seed?: { displayName?: string; username?: string; bio?: string; avatar?: string } | null;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onClose?: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { currentTier, isLoading: subscriptionLoading } = useSubscription();
  const { open: openUnified } = useUnifiedDrawer();
  const [profile, setProfile] = useState<any>(seed || null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    seed?.avatar?.startsWith?.('http') ? seed.avatar : null,
  );
  const [groupTab, setGroupTab] = useState<'overview' | 'members' | 'media'>('overview');
  const [copiedWallet, setCopiedWallet] = useState(false);

  const isGroup = Boolean(conversation?.type === 'group' || conversation?.type === 'channel');
  const uid = profile?.userId || profile?.$id || userId;
  const [badges, setBadges] = useState<any[]>([]);

  const normalized = isGroup ? null : extractNormalizedProfile({
    ...profile,
    displayName: seed?.displayName || profile?.displayName || profile?.name,
    username: seed?.username || profile?.username || username,
    bio: seed?.bio || profile?.bio,
    avatar: seed?.avatar || profile?.avatar,
  });

  useEffect(() => {
    if (!uid || isGroup) return;
    getUserBadgesAction(uid)
      .then((res) => {
        if (res) setBadges(res);
      })
      .catch(() => {});
  }, [uid, isGroup]);

  useEffect(() => {
    if (isGroup) return;
    setProfile(seed || null);
    setAvatarUrl(seed?.avatar?.startsWith?.('http') ? seed.avatar : null);
  }, [seed?.displayName, seed?.username, seed?.bio, seed?.avatar, username, userId, isGroup]);

  useEffect(() => {
    if (isGroup) return;
    let cancelled = false;
    const cached = userId ? getCachedIdentityById(userId) : null;
    if (cached && !cancelled) setProfile((prev: any) => prev || cached);

    void (async () => {
      try {
        const key = userId ? `profile_${userId}` : (typeof username === 'string' && username ? `profile_${username.replace(/^@/, '').toLowerCase()}` : null);
        if (key) {
          const { LocalEngine } = await import('@/lib/services/LocalEngine');
          const localCopy = await LocalEngine.cacheGet<any>(key).catch(() => null);
          if (localCopy && !cancelled) setProfile((prev: any) => prev || localCopy);
        }

        let row: any = null;
        if (username) row = await UsersService.getProfile(username);
        else if (userId) row = await UsersService.getProfileById(userId);
        if (cancelled || !row) return;
        setProfile(row);
        const avatar = row.avatar;
        if (avatar?.startsWith?.('http')) setAvatarUrl(avatar);
        else if (avatar) {
          try {
            const url = await fetchProfilePreview(avatar, 96, 96);
            if (!cancelled) setAvatarUrl(url as unknown as string);
          } catch {}
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, username, isGroup]);

  const name = isGroup
    ? conversation?.name || 'Group Hangout'
    : normalized?.displayName || 'User';
  const handle = isGroup ? null : normalized?.username || username || '';
  const bio = isGroup ? (conversation?.description || 'Group hangout channel').trim() : (normalized?.bio || '').trim();
  const shortBio = bio.length > 140 ? `${bio.slice(0, 139).trim()}…` : bio;
  const isOwn = Boolean(!isGroup && user?.$id && uid && user.$id === uid);
  const currentUserTier = isOwn ? currentTier : null;
  const displayName = name.replace(/\s*\(You\)\s*/gi, '').trim() || name;

  const handleExpandToggle = useCallback(() => {
    if (onToggleExpand) {
      onToggleExpand();
    } else if (onClose && !isGroup && handle) {
      onClose();
      router.push(`/u/${handle}`);
    }
  }, [handle, isGroup, onClose, onToggleExpand, router]);

  const goMessage = () => {
    if (onClose) onClose();
    if (isGroup) return;
    if (!uid) return;
    openUnified('hangouts');
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#161412] text-white font-satoshi overflow-hidden">
      {/* Top Header Navigation — Arrow toggles full height expand */}
      <div className="flex items-center justify-between px-4 py-3 bg-[#161412] border-b border-white/20 shrink-0 z-20">
        <button
          type="button"
          onClick={handleExpandToggle}
          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-all flex items-center gap-1.5 text-xs font-bold font-clash"
          title={isExpanded ? 'Collapse' : 'Expand full screen'}
        >
          <ChevronUp size={16} className={`text-[#6366F1] transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-all"
          aria-label="Close"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 space-y-4 pb-6">
        {/* Banner Header matching ProfileRedesign */}
        <div className="relative h-24 md:h-28 w-full shrink-0 bg-gradient-to-r from-[#6366F1]/40 via-[#FBBF24]/20 to-[#6366F1]/30">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent" />
        </div>

        {/* Profile Details Container (Pitch Black Outlined Card) */}
        <div className="relative z-10 bg-[#000000] border border-white/20 rounded-2xl mx-4 p-5 -mt-10 space-y-4 shadow-xl">
          <div className="flex items-end gap-3 -mt-12">
            <div className="border-3 border-[#000000] rounded-[24px] overflow-hidden shadow-2xl bg-[#000000] shrink-0">
              <IdentityAvatar
                userId={isGroup ? undefined : uid || undefined}
                src={isGroup ? (conversation?.avatarUrl?.startsWith?.('http') ? conversation.avatarUrl : null) : (avatarUrl?.startsWith?.('http') ? avatarUrl : null)}
                fileId={isGroup ? (conversation?.avatar || conversation?.avatarUrl || null) : (avatarUrl?.startsWith?.('http') ? null : avatarUrl || profile?.avatar || null)}
                alt={displayName}
                fallback={displayName.replace(/^@/, '').charAt(0).toUpperCase() || '?'}
                size={64}
                borderRadius="20px"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-white text-lg font-black tracking-tight leading-none truncate font-clash m-0">
                  {displayName}
                  {isOwn ? <span className="text-[#6366F1] font-bold text-xs ml-1.5">(You)</span> : null}
                </h2>
                {isOwn && (subscriptionLoading || currentUserTier) && (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black tracking-wider uppercase font-mono border ${
                    subscriptionLoading
                      ? 'bg-white/10 text-white/60 border-white/20'
                      : currentUserTier === 'TEAMS' || currentUserTier === 'ORG'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : currentUserTier === 'PRO' || currentUserTier === 'LIFETIME'
                      ? 'bg-[#6366F1]/15 text-[#818CF8] border-[#6366F1]/30'
                      : 'bg-white/10 text-white/60 border-white/20'
                  }`}>
                    <Crown size={10} className={subscriptionLoading || currentUserTier === 'FREE' ? 'text-white/40' : 'text-amber-400'} />
                    <span>{subscriptionLoading ? 'RESOLVING…' : billingTierLabel(currentUserTier)}</span>
                  </span>
                )}
              </div>
              {handle ? (
                <div className="flex items-center gap-1.5">
                  <p className="text-[#6366F1] font-mono text-xs tracking-wide truncate">@{handle}</p>
                  <button
                    type="button"
                    onClick={() => {
                      const profileUrl = `${window.location.origin}/u/${handle}`;
                      navigator.clipboard.writeText(profileUrl);
                      toast.success('Profile URL copied!');
                    }}
                    className="p-1 rounded bg-white/2 hover:bg-white/5 text-white/40 hover:text-white transition-all"
                    title="Copy Profile URL"
                  >
                    <Copy size={11} />
                  </button>
                </div>
              ) : isGroup ? (
                <p className="text-xs font-mono text-white/45 truncate">
                  {conversation?.participants?.length || 0} members
                </p>
              ) : null}
            </div>
          </div>

          {/* Bio text */}
          {shortBio ? (
            <p className="text-xs text-white/70 font-satoshi leading-relaxed break-words [overflow-wrap:anywhere] m-0">
              {shortBio}
            </p>
          ) : (
            <p className="text-xs text-white/35 font-satoshi italic m-0">
              {isGroup ? 'Group hangout' : 'No bio yet'}
            </p>
          )}

          {/* Location & Wallet Pill strip */}
          {!isGroup && normalized && (normalized.location || normalized.walletAddress) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {normalized.location && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#161412] border border-white/15 text-[11px] font-medium text-white/80">
                  <MapPin size={11} className="text-rose-400 shrink-0" />
                  <span>{normalized.location}</span>
                </span>
              )}
              {normalized.walletAddress && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(normalized.walletAddress!);
                    setCopiedWallet(true);
                    toast.success('Wallet address copied');
                    setTimeout(() => setCopiedWallet(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#161412] border border-white/15 hover:border-white/30 text-[11px] font-mono text-emerald-400 transition-colors cursor-pointer"
                  title="Copy Wallet Address"
                >
                  <Wallet size={11} className="shrink-0" />
                  <span>{normalized.walletAddress.slice(0, 6)}…{normalized.walletAddress.slice(-4)}</span>
                  {copiedWallet ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} className="text-white/40" />}
                </button>
              )}
            </div>
          )}

          {/* User Badges & Tags */}
          {!isGroup && (badges.length > 0 || (normalized?.tags && normalized.tags.length > 0)) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {badges.map((b) => (
                <BadgeChip key={b.$id} badge={b} size="sm" />
              ))}
              {normalized?.tags?.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#161412] border border-white/10 text-[11px] font-mono text-zinc-300"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}

          {/* Socials & Custom Links */}
          {!isGroup && normalized?.links && normalized.links.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {normalized.links.map((link: NormalizedProfileLink, idx: number) => (
                <a
                  key={idx}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#161412] border border-white/15 hover:border-white/30 text-[11px] font-bold text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  {renderProfileLinkIcon(link.type)}
                  <span className="truncate max-w-[120px]">{link.title}</span>
                  <ExternalLink size={10} className="text-white/40 shrink-0" />
                </a>
              ))}
            </div>
          )}

          {/* Group Tabs vs User Stats */}
          {isGroup ? (
            <div className="space-y-3">
              <div className="flex border-b border-white/8 gap-4">
                <button
                  type="button"
                  onClick={() => setGroupTab('overview')}
                  className={`pb-2 text-xs font-bold font-clash border-b-2 transition-all ${groupTab === 'overview' ? 'border-[#6366F1] text-white' : 'border-transparent text-white/40 hover:text-white/70'}`}
                >
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => setGroupTab('members')}
                  className={`pb-2 text-xs font-bold font-clash border-b-2 transition-all ${groupTab === 'members' ? 'border-[#6366F1] text-white' : 'border-transparent text-white/40 hover:text-white/70'}`}
                >
                  Members ({conversation?.participants?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setGroupTab('media')}
                  className={`pb-2 text-xs font-bold font-clash border-b-2 transition-all ${groupTab === 'media' ? 'border-[#6366F1] text-white' : 'border-transparent text-white/40 hover:text-white/70'}`}
                >
                  Media
                </button>
              </div>

              {groupTab === 'overview' && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[#161412] border border-white/20 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/50 m-0">Members</p>
                    <p className="text-xs font-extrabold text-white m-0 mt-0.5 tabular-nums">
                      {conversation?.participants?.length || 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#161412] border border-white/20 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/50 m-0">Security</p>
                    <p className="text-xs font-extrabold text-emerald-400 m-0 mt-0.5">
                      {conversation?.isEncrypted ? 'E2EE' : 'Private'}
                    </p>
                  </div>
                </div>
              )}

              {groupTab === 'members' && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {(conversation?.participants || []).map((memberId: string) => (
                    <div key={memberId} className="flex items-center gap-2.5 p-2 rounded-xl bg-[#161412] border border-white/20">
                      <IdentityAvatar userId={memberId} size={28} borderRadius="8px" />
                      <span className="text-xs font-bold text-white truncate">
                        {memberId === user?.$id ? 'You' : `@${memberId.slice(0, 8)}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {groupTab === 'media' && (
                <div className="p-4 text-center rounded-xl bg-[#161412] border border-white/20 text-xs text-white/50 font-mono">
                  Shared attachments and media appear here
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  openUnified('follow-list', {
                    userId: uid,
                    type: 'following',
                    targetName: displayName,
                  });
                }}
                className="rounded-xl bg-[#161412] border border-white/20 px-3 py-2 hover:border-white/40 transition-all cursor-pointer text-left"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/50 m-0">Following</p>
                <p className="text-xs font-extrabold text-white m-0 mt-0.5 tabular-nums">
                  {profile?.followingCount ?? profile?.stats?.following ?? '—'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  openUnified('follow-list', {
                    userId: uid,
                    type: 'followers',
                    targetName: displayName,
                  });
                }}
                className="rounded-xl bg-[#161412] border border-white/20 px-3 py-2 hover:border-white/40 transition-all cursor-pointer text-left"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/50 m-0">Followers</p>
                <p className="text-xs font-extrabold text-white m-0 mt-0.5 tabular-nums">
                  {profile?.followerCount ?? profile?.stats?.followers ?? '—'}
                </p>
              </button>
            </div>
          )}

          {/* Action buttons */}
          {!isGroup ? (
            <div className="pt-1">
              <button
                type="button"
                onClick={goMessage}
                className="w-full h-9 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-all shadow-md"
              >
                <MessageSquare size={13} strokeWidth={2.5} />
                <span>{isOwn ? 'Notes to self' : 'Message'}</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Published Content Tabs Section for user profile */}
        {!isGroup && (
          <div className="mx-4">
            <ProfilePublishedTabs targetUid={uid} username={handle} />
          </div>
        )}
      </div>
    </div>
  );
}
