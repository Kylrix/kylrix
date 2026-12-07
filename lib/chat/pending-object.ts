import { type SecondaryObjectPayload } from '@/lib/note-object-secondary';

export type ChatPendingObject = {
  block: string;
  payload: SecondaryObjectPayload;
};

export function composeChatMessageText(text: string, pending?: ChatPendingObject | null): string {
  const trimmed = text.trim();
  if (!pending?.block) return trimmed;
  return trimmed ? `${pending.block}\n\n${trimmed}` : pending.block;
}
