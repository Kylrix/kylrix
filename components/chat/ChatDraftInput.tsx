'use client';
import { ulid } from '@/lib/utils/ulid';

import React, { useState, useRef, useCallback } from 'react';
import { Paperclip, Send, Loader2 } from 'lucide-react';
import { PresenceService } from '@/lib/services/presence';
import { toast } from 'react-hot-toast';
import type { ChatPendingObject } from '@/lib/chat/pending-object';
import { ChatObjectPreview } from '@/components/chat/ChatObjectPreview';

type Props = {
  pendingObject?: ChatPendingObject | null;
  sending: boolean;
  enableMentions?: boolean;
  mentionTargets?: Array<{ id: string; label: string; token: string }>;
  onAttach: (event: React.MouseEvent<HTMLElement>) => void;
  onSend: (text: string) => Promise<boolean>;
  onClearPendingObject?: () => void;
  typingUsers: string[];
  conversationId: string;
  typingTimeoutRef: React.MutableRefObject<NodeJS.Timeout | null>;
  canBroadcastTyping?: boolean;
  isDirect?: boolean;
};

/**
 * OpenBricks chat composer — single seamless bar (Telegram/Discord feel).
 * Icons sit inside one surface; no boxy chrome buttons.
 */
export const ChatDraftInput = React.memo(function ChatDraftInput({
  pendingObject = null,
  sending,
  onAttach,
  onSend,
  onClearPendingObject,
  typingUsers,
  conversationId,
  typingTimeoutRef,
  canBroadcastTyping = true,
  isDirect = true,
}: Props) {
  const [draft, setDraft] = useState('');
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  const canSend = Boolean(draft.trim() || pendingObject) && !sending;

  const submitDraft = useCallback(async () => {
    if (!canSend) return;
    const didSend = await onSend(draft);
    if (didSend) setDraft('');
  }, [canSend, draft, onSend]);

  const resize = useCallback(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, []);

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(e.target.value);
    resize();

    if (!conversationId || !isDirect || !canBroadcastTyping) return;
    // Ephemeral typing via Appwrite presence — no DB writes, muted for groups or when privacy off (mutual)
    try {
      const uid = typeof window !== 'undefined' ? (document as any).__kylrix_userId || '' : '';
      PresenceService.broadcastState(PresenceService.getChatChannel(conversationId), {
        state: 'typing' as any,
        // @ts-ignore metadata for typing
        metadata: { typing: true, userId: uid },
        activity: 'typing',
      } as any);
    } catch {}
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      try {
        PresenceService.broadcastState(PresenceService.getChatChannel(conversationId), {
          state: 'online' as any,
          // @ts-ignore
          metadata: { typing: false },
          activity: 'viewing',
        } as any);
      } catch {}
    }, 3000);
  };

  const onKeyDown = async (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'g' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const val = draft.trim();
      if (!val) {
        toast.error('Type a message first to secure it.');
        return;
      }
      setDraft('Securing message...');
      try {
        const { AppwriteService } = await import('@/lib/data');
        const { encryptThreadData } = await import('@/lib/encryption/thread-crypto');
        const threadSecret = ulid();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const titleEnc = await encryptThreadData('Secure Idea');
        const contentEnc = await encryptThreadData(val, titleEnc.key);
        const note = await (AppwriteService as any).createSendthreadObject?.({
          title: titleEnc.encrypted,
          content: contentEnc.encrypted,
          format: 'markdown',
          threadSecret,
          expiresAt,
          isEncrypted: true,
          sendObject: { kind: 'note' },
        }) || { $id: `sec_${Date.now()}` };
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const url = `${origin}/idea/${note.$id}/${titleEnc.key}`;
        try {
          const existing = JSON.parse(localStorage.getItem('kylrix_send_sparks') || '[]');
          localStorage.setItem(
            'kylrix_send_sparks',
            JSON.stringify([
              { id: note.$id, kind: 'note', title: 'Secure Idea', url, expiresAt },
              ...existing,
            ]),
          );
        } catch {
          /* ignore */
        }
        setDraft(url);
        toast.success('Message secured');
      } catch (err) {
        console.error('Failed to secure message:', err);
        setDraft(val);
        toast.error('Failed to secure message.');
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitDraft();
    }
  };

  const typingLabel =
    typingUsers.length === 0
      ? null
      : typingUsers.length === 1
        ? 'Someone is typing…'
        : `${typingUsers.length} people typing…`;

  return (
    <div className="w-full flex flex-col gap-1.5">
      {typingLabel ? (
        <p className="m-0 px-3 text-[10px] font-bold uppercase tracking-wider text-white/35 font-mono">
          {typingLabel}
        </p>
      ) : null}

      {pendingObject ? (
        <ChatObjectPreview payload={pendingObject.payload} onRemove={onClearPendingObject} />
      ) : null}

      <div className="flex items-end gap-0.5 rounded-[22px] bg-[#161412] border border-white/[0.06] pl-1.5 pr-1.5 py-1.5 transition-[border-color] focus-within:border-[#F59E0B]/45">
        <button
          type="button"
          onClick={onAttach}
          aria-label="Attach object"
          title="Attach object"
          className="shrink-0 w-9 h-9 mb-0.5 rounded-full inline-flex items-center justify-center transition-colors text-white/45 hover:text-white hover:bg-white/[0.06]"
        >
          <Paperclip size={18} strokeWidth={2} />
        </button>

        <textarea
          ref={textRef}
          rows={1}
          value={draft}
          onChange={onChange}
          onKeyDown={onKeyDown}
          placeholder="Message"
          className="flex-1 min-w-0 max-h-[120px] resize-none bg-transparent border-0 outline-none shadow-none ring-0 focus:ring-0 focus:outline-none text-[0.9375rem] leading-[1.45] text-white font-satoshi font-medium placeholder:text-white/30 py-2 px-1.5 disabled:opacity-50"
          style={{ height: 'auto' }}
        />

        <button
          type="button"
          onClick={() => void submitDraft()}
          disabled={!canSend}
          aria-label="Send"
          className={`shrink-0 w-9 h-9 mb-0.5 rounded-full inline-flex items-center justify-center transition-colors ${
            canSend
              ? 'bg-[#F59E0B] text-black hover:bg-[#FBBF24]'
              : 'text-white/20'
          }`}
        >
          {sending ? (
            <Loader2 size={16} className="animate-spin" strokeWidth={2.5} />
          ) : (
            <Send size={16} strokeWidth={2.5} className={canSend ? 'translate-x-[1px]' : ''} />
          )}
        </button>
      </div>
    </div>
  );
});
