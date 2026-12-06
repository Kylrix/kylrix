'use client';

import { useEffect, useRef, useState } from 'react';
import { realtimeRelay } from '@/lib/realtime/client';
import { useAuth } from '@/context/auth/AuthContext';

export interface PresencePeer {
  userId: string;
  name: string;
  lastSeen: number;
}

const HEARTBEAT_MS = 20_000;
const EXPIRE_MS = 70_000;

/**
 * Lightweight workspace presence over the existing realtime relay.
 * Every member heartbeats to `presence-<workspaceId>`; peers that go
 * silent for >70s drop off. No server changes required.
 */
export function useWorkspacePresence(workspaceId?: string | null): PresencePeer[] {
  const { user } = useAuth();
  const userId = (user as any)?.$id || (user as any)?.id || null;
  const [peers, setPeers] = useState<PresencePeer[]>([]);
  const peersRef = useRef(new Map<string, PresencePeer>());

  useEffect(() => {
    if (!workspaceId || !userId || workspaceId === 'personal') return;

    const roomId = `presence-${workspaceId}`;
    const selfName = String((user as any)?.name || (user as any)?.email || 'Member');

    const flush = () => {
      const now = Date.now();
      const map = peersRef.current;
      for (const [key, peer] of map) {
        if (now - peer.lastSeen > EXPIRE_MS) map.delete(key);
      }
      setPeers(Array.from(map.values()));
    };

    const handleMessage = (msg: any) => {
      if (!msg || msg.type !== 'presence' || !msg.userId) return;
      if (msg.userId === userId) return; // self is implied
      peersRef.current.set(msg.userId, {
        userId: msg.userId,
        name: String(msg.name || 'Member'),
        lastSeen: Date.now(),
      });
      flush();
    };

    const unsub = realtimeRelay.subscribe(roomId, handleMessage);
    const beat = () => {
      try {
        realtimeRelay.send(roomId, { type: 'presence', userId, name: selfName });
      } catch {}
    };
    beat();
    const heartbeat = setInterval(beat, HEARTBEAT_MS);
    const prune = setInterval(flush, 15_000);

    return () => {
      unsub();
      clearInterval(heartbeat);
      clearInterval(prune);
      peersRef.current.clear();
      setPeers([]);
    };
  }, [workspaceId, userId, user]);

  return peers;
}
