"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Chip, Drawer, IconButton, Stack, Typography, useMediaQuery } from '@/lib/openbricks/primitives';
import { Close, EmojiEmotionsOutlined } from '@/lib/openbricks/icons';

import { useAuth } from '@/context/auth/AuthContext';
import { getObjectReactionsAction, toggleObjectReactionAction } from '@/lib/actions/comments';
import { REACTION_EMOJIS } from '@/lib/comments/reactions';

export enum TargetType {
  NOTE = 'note',
  COMMENT = 'comment',
}

export interface Reactions {
  $id: string;
  userId: string;
  targetId?: string;
  targetType?: TargetType;
  resourceId?: string;
  resourceType?: string;
  emoji: string;
  createdAt?: string;
  $createdAt?: string;
}

interface ReactionsProps {
  targetId: string;
  targetType?: TargetType;
  size?: 'small' | 'medium';
  /** Kept for legacy callers; the target id is authoritative now. */
  noteId?: string;
  /** Preloaded rows (comment lists batch-load them). */
  initialRows?: Reactions[];
  /** Skip the initial fetch and trust the parent's batched rows. */
  skipInitialLoad?: boolean;
  onChange?: (rows: Reactions[]) => void;
}

const SELECTED_COLOR = '#F59E0B';

function groupReactions(rows: Reactions[], userId?: string | null) {
  const groups = new Map<string, { emoji: string; count: number; mine: boolean }>();
  for (const row of rows) {
    if (!row.emoji) continue;
    const current = groups.get(row.emoji) || { emoji: row.emoji, count: 0, mine: false };
    current.count += 1;
    if (userId && row.userId === userId) current.mine = true;
    groups.set(row.emoji, current);
  }
  return Array.from(groups.values()).sort((left, right) => right.count - left.count);
}

export default function NoteReactions({
  targetId,
  targetType = TargetType.NOTE,
  size = 'medium',
  initialRows,
  skipInitialLoad = false,
  onChange,
}: ReactionsProps) {
  const { user } = useAuth();
  const isCompact = useMediaQuery('(max-width: 600px)');
  const [reactions, setReactions] = useState<Reactions[]>(initialRows || []);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(!skipInitialLoad);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingEmoji, setPendingEmoji] = useState<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (skipInitialLoad && initialRows) setReactions(initialRows);
  }, [skipInitialLoad, initialRows]);

  const load = useCallback(async () => {
    if (!targetId) return;
    try {
      const res = await getObjectReactionsAction({ resourceType: targetType, resourceId: targetId });
      const rows = (res.rows || []) as unknown as Reactions[];
      setReactions(rows);
      setError(null);
      onChangeRef.current?.(rows);
    } catch (err: any) {
      console.error('Failed to fetch reactions:', err);
      setError(err?.message || 'Reactions are unavailable right now.');
    } finally {
      setIsLoading(false);
    }
  }, [targetId, targetType]);

  useEffect(() => {
    if (skipInitialLoad) {
      setIsLoading(false);
      return;
    }
    void load();
  }, [load, skipInitialLoad]);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void import('@/lib/services/LocalEngine')
      .then(({ LocalEngine }) =>
        LocalEngine.subscribeRealtime('reactions', (event: any) => {
          // LocalEngine hands the raw row payload to the handler; tolerate a
          // wrapped `{ payload }` envelope too.
          const payload = event?.payload && typeof event.payload === 'object' ? event.payload : event || {};
          const resourceId = String(payload.resourceId || payload.resource_id || '');
          const resourceType = String(payload.resourceType || payload.resource_type || '').toLowerCase();
          if (resourceId === targetId && (!resourceType || resourceType === targetType)) void load();
        }),
      )
      .then((unsubscribe) => {
        if (active) cleanup = unsubscribe;
        else unsubscribe?.();
      })
      .catch(() => {});
    return () => {
      active = false;
      cleanup?.();
    };
  }, [load, targetId, targetType]);

  const groups = useMemo(() => groupReactions(reactions, user?.$id), [reactions, user?.$id]);
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    groups.forEach((group) => {
      map[group.emoji] = group.count;
    });
    return map;
  }, [groups]);
  const mine = useMemo(() => reactions.find((row) => user?.$id && row.userId === user.$id) || null, [reactions, user?.$id]);

  const react = async (emoji: string) => {
    if (!user?.$id || pendingEmoji) return;
    setPendingEmoji(emoji);
    setError(null);
    const previous = reactions;
    // Optimistic toggle: one reaction per person, clicking the same emoji removes it.
    const existing = reactions.find((row) => row.userId === user.$id);
    if (existing && existing.emoji === emoji) {
      setReactions((rows) => rows.filter((row) => row !== existing));
    } else if (existing) {
      setReactions((rows) => rows.map((row) => (row === existing ? { ...row, emoji } : row)));
    } else {
      setReactions((rows) => [...rows, { $id: `optimistic-${Date.now()}`, userId: user.$id, emoji }]);
    }

    try {
      const res = await toggleObjectReactionAction({
        resourceType: targetType,
        resourceId: targetId,
        emoji,
      });
      const rows = (res.rows || []) as unknown as Reactions[];
      setReactions(rows);
      onChangeRef.current?.(rows);
      setPickerOpen(false);
    } catch (err: any) {
      console.error('Failed to update reaction:', err);
      setReactions(previous);
      setError(err?.message || 'Could not update your reaction.');
    } finally {
      setPendingEmoji(null);
    }
  };

  const canReact = Boolean(user?.$id);
  const showChips = groups.length > 0;
  if (!showChips && !canReact && size === 'small') return null;

  return (
    <Box sx={{ mt: size === 'small' ? 0.5 : 2 }}>
      {size !== 'small' && (
        <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            Reactions
          </Typography>
          {isLoading && (
            <Typography variant="caption" color="text.secondary">
              Loading…
            </Typography>
          )}
        </Stack>
      )}

      <Stack direction="row" alignItems="center" spacing={size === 'small' ? 0.5 : 1} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
        {groups.map((group) => (
          <Chip
            key={group.emoji}
            label={`${group.emoji} ${group.count}`}
            onClick={canReact ? () => void react(group.emoji) : undefined}
            clickable={canReact && !pendingEmoji}
            size={size}
            aria-pressed={group.mine}
            aria-label={`${group.emoji} reaction, ${group.count} ${group.count === 1 ? 'person' : 'people'}`}
            sx={{
              borderRadius: 3,
              bgcolor: group.mine ? SELECTED_COLOR : 'rgba(255,255,255,0.06)',
              border: group.mine ? '1px solid transparent' : '1px solid rgba(255,255,255,0.1)',
              fontWeight: 600,
              color: group.mine ? '#000000' : 'inherit',
              height: size === 'small' ? 24 : 32,
              fontSize: size === 'small' ? '0.75rem' : '0.875rem',
              opacity: pendingEmoji ? 0.7 : 1,
              '&:hover': {
                bgcolor: group.mine ? 'rgba(245, 158, 11, 0.8)' : 'rgba(255,255,255,0.12)',
              },
            }}
          />
        ))}

        {canReact && (
          <IconButton
            size="small"
            onClick={() => setPickerOpen(true)}
            aria-label="Add a reaction"
            sx={{ color: 'rgba(255,255,255,0.62)', '&:hover': { color: '#fff' } }}
          >
            <EmojiEmotionsOutlined fontSize={size === 'small' ? 'small' : 'medium'} />
          </IconButton>
        )}

        {!canReact && !showChips && size !== 'small' && (
          <Typography variant="caption" color="text.secondary">
            Sign in to react.
          </Typography>
        )}
      </Stack>

      {!canReact && showChips && size !== 'small' && (
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
          Sign in to react.
        </Typography>
      )}

      {error && (
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
          {error}
        </Typography>
      )}

      {pickerOpen && (
        <Drawer
          open
          onClose={() => setPickerOpen(false)}
          anchor={isCompact ? 'bottom' : 'right'}
          PaperProps={{ sx: { bgcolor: '#161412' } }}
        >
          <Box sx={{ p: 2.5, pb: isCompact ? 4 : 2.5 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                  Pick a reaction
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {mine ? 'Tap your current emoji to remove it.' : 'One reaction per person.'}
                </Typography>
              </Box>
              <IconButton size="small" onClick={() => setPickerOpen(false)} aria-label="Close reaction picker">
                <Close fontSize="small" />
              </IconButton>
            </Stack>

            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 1 }}>
              {REACTION_EMOJIS.map((emoji) => {
                const selected = mine?.emoji === emoji;
                const count = counts[emoji] || 0;
                return (
                  <Box
                    component="button"
                    type="button"
                    key={emoji}
                    onClick={() => void react(emoji)}
                    disabled={Boolean(pendingEmoji)}
                    aria-label={selected ? `Remove ${emoji} reaction` : `React with ${emoji}`}
                    aria-pressed={selected}
                    sx={{
                      cursor: pendingEmoji ? 'default' : 'pointer',
                      border: selected ? `1px solid ${SELECTED_COLOR}` : '1px solid rgba(255,255,255,0.1)',
                      bgcolor: selected ? 'rgba(245, 158, 11, 0.16)' : 'rgba(255,255,255,0.04)',
                      color: 'inherit',
                      borderRadius: 2,
                      p: 1.25,
                      minHeight: 62,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 0.5,
                      transition: 'background-color 120ms ease, border-color 120ms ease',
                      '&:hover': {
                        bgcolor: selected ? 'rgba(245, 158, 11, 0.24)' : 'rgba(255,255,255,0.08)',
                      },
                    }}
                  >
                    <Box component="span" sx={{ fontSize: 24, lineHeight: 1 }}>
                      {emoji}
                    </Box>
                    {count > 0 && (
                      <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1 }}>
                        {count}
                      </Typography>
                    )}
                  </Box>
                );
              })}
            </Box>
          </Box>
        </Drawer>
      )}
    </Box>
  );
}
