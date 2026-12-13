/**
 * Shared reaction vocabulary. Kept outside `lib/actions/comments.ts` because
 * "use server" modules may only export async functions.
 */
export const REACTION_EMOJIS = [
  '❤️',
  '🔥',
  '👏',
  '😂',
  '👍',
  '😮',
  '🎉',
  '🙌',
  '💡',
  '🤝',
] as const;

export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const REACTION_EMOJI_SET: ReadonlySet<string> = new Set(REACTION_EMOJIS);
