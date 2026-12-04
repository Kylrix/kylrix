/**
 * Content limits for free plans. Chosen so casual use never hits them while
 * blocking bulk-dump abuse. Enforced on write paths only — rows created before
 * these limits existed are grandfathered (edits are still allowed).
 */

export const CONTENT_LIMITS = {
  noteFree: 20_000,
  noteArticle: 1_000_000,
  goalDescription: 20_000,
  eventDescription: 20_000,
  formDescription: 10_000,
  formSchema: 100_000,
  vaultNotes: 10_000,
} as const;

export class ContentLimitError extends Error {
  code = 'CONTENT_LIMIT_EXCEEDED';
  status = 400;

  constructor(label: string, limit: number, length: number) {
    super(
      `${label} is too long (${length.toLocaleString('en-US')} characters). The limit is ${limit.toLocaleString('en-US')} characters.`,
    );
    this.name = 'ContentLimitError';
  }
}

export function assertContentLimit(value: unknown, limit: number, label: string): void {
  if (value == null) return;
  const length = String(value).length;
  if (length > limit) throw new ContentLimitError(label, limit, length);
}

export function textLength(value: unknown): number {
  return value == null ? 0 : String(value).length;
}
