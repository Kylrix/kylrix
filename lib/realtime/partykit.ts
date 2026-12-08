/**
 * Sovereign Realtime Engine for Kylrix.
 * The browser subscribes through `realtimeRelay` (lib/realtime/client.ts) to per-user rooms on
 * the Cloudflare Durable Object worker at realtime.kylrix.space. Server actions call
 * `broadcastRealtimeEvent`, which emits a dual-shape payload (RelayMessage + channel/event lists)
 * so every existing channel-based consumer keeps working without a second transport.
 */

import { realtimeRelay } from '@/lib/realtime/client';

export type RealtimeResponse<T = any> = {
  events: string[];
  channels: string[];
  timestamp: string;
  payload: T;
};

export type RealtimeCallback<T = any> = (response: RealtimeResponse<T>) => void;

interface ChannelSubscription {
  channels: string[];
  callback: RealtimeCallback;
}

const DEFAULT_REALTIME_HOST = 'realtime.kylrix.space';

// When the relay is unreachable every mutation used to eat the full 1.5s abort
// timeout (goals broadcast twice, so 3s per row). Trip a short cooldown on
// network failure so writes stay fast and a dead relay stops being pounded.
const RELAY_COOLDOWN_MS = 30_000;
let relayCooldownUntil = 0;

export function getRealtimeHost(): string {
  if (typeof process !== 'undefined') {
    const raw =
      process.env.NEXT_PUBLIC_REALTIME_HOST ||
      process.env.NEXT_PUBLIC_PARTY_HOST ||
      process.env.NEXT_PUBLIC_PARTYKIT_HOST ||
      DEFAULT_REALTIME_HOST;
    // Only trust configured hosts that actually implement the DO worker protocol.
    if (raw.includes('kylrix-party.workers.dev')) return DEFAULT_REALTIME_HOST;
    return raw.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }
  return DEFAULT_REALTIME_HOST;
}

const TABLE_ALIASES: Record<string, string[]> = {
  ideas: ['ideas', 'notes'],
  notes: ['notes', 'ideas'],
};

function expandTables(tableId: string): string[] {
  return Array.from(new Set([tableId, ...(TABLE_ALIASES[tableId] || [])]));
}

function buildEventLists(databaseId: string, tableId: string, rowId: string, action: string) {
  const events = new Set<string>();
  const channels = new Set<string>();
  const dbIds = Array.from(new Set([databaseId, 'turso', 'passwordManagerDb']));

  for (const dbId of dbIds) {
    for (const table of expandTables(tableId)) {
      events.add(`databases.${dbId}.collections.${table}.documents.${rowId}.${action}`);
      events.add(`databases.${dbId}.tables.${table}.rows.${rowId}.${action}`);
      events.add(`databases.${dbId}.collections.${table}.documents.${action}`);
      events.add(`databases.${dbId}.tables.${table}.rows.${action}`);
      channels.add(`databases.${dbId}.collections.${table}.documents`);
      channels.add(`databases.${dbId}.tables.${table}.rows`);
      channels.add(`databases.${dbId}.collections.${table}.documents.${rowId}`);
      channels.add(`databases.${dbId}.tables.${table}.rows.${rowId}`);
      events.add(`${table}.${action}`);
      events.add(`${table}:${rowId}:${action}`);
      events.add(`${table}.${rowId}.${action}`);
      channels.add(table);
      channels.add(`${table}:${rowId}`);
      channels.add(`${table}.${rowId}`);
    }
  }

  for (const suffix of ['row', 'doc']) {
    events.add(`${suffix}:${rowId}:${action}`);
    channels.add(`${suffix}:${rowId}`);
  }

  return { events: Array.from(events), channels: Array.from(channels) };
}

class PartyKitRealtimeClient {
  private subscriptions: Set<ChannelSubscription> = new Set();
  private relayRooms = new Map<string, { unsub: () => void; refs: number }>();
  private resolvedUserId: string | null = null;
  private resolvePromise: Promise<string | null> | null = null;
  private userRoomId: string | null = null;
  private userRoomCleanup: (() => void) | null = null;

  /** Auth context already knows the id; avoid depending on a client session round-trip. */
  setUserId(userId?: string | null) {
    const next = typeof userId === 'string' ? userId.trim() : '';
    if (!next || next === 'guest' || next === this.resolvedUserId) return;
    this.resolvedUserId = next;
    this.joinUserRoom(next);
  }

  private joinUserRoom(userId: string) {
    const roomId = `user-${userId}`;
    if (this.userRoomId === roomId && this.userRoomCleanup) return;
    try { this.userRoomCleanup?.(); } catch {}
    this.userRoomId = roomId;
    this.userRoomCleanup = this.ensureRoom(roomId);
  }

  private async resolveUserId(): Promise<string | null> {
    if (this.resolvedUserId) return this.resolvedUserId;
    if (this.resolvePromise) return this.resolvePromise;
    this.resolvePromise = (async () => {
      if (typeof window === 'undefined') return null;
      try {
        const { authClient } = await import('@/lib/auth/better-auth-client');
        const session = await authClient.getSession().catch(() => null);
        this.resolvedUserId = session?.data?.user?.id || null;
      } catch {
        this.resolvedUserId = null;
      } finally {
        this.resolvePromise = null;
      }
      if (this.resolvedUserId) this.joinUserRoom(this.resolvedUserId);
      return this.resolvedUserId;
    })();
    return this.resolvePromise;
  }

  private ensureRoom(roomId: string) {
    let entry = this.relayRooms.get(roomId);
    if (!entry) {
      const unsub = realtimeRelay.subscribe(roomId, (msg: any) => this.handleRelayMessage(msg));
      entry = { unsub, refs: 0 };
      this.relayRooms.set(roomId, entry);
    }
    entry.refs += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.relayRooms.get(roomId);
      if (!current) return;
      current.refs -= 1;
      if (current.refs <= 0) {
        try { current.unsub?.(); } catch {}
        this.relayRooms.delete(roomId);
      }
    };
  }

  private handleRelayMessage(msg: any) {
    if (!msg || !msg.data) return;
    const events: string[] = Array.isArray(msg.events)
      ? msg.events
      : [msg.action ? `${msg.channel || msg.kind || 'object'}.${msg.action}` : 'mutation'];
    const chans: string[] = Array.isArray(msg.channels)
      ? msg.channels
      : [msg.channel, msg.kind].filter(Boolean);
    this.dispatchToSubscribers({
      events,
      channels: chans,
      timestamp: msg.timestamp ? new Date(msg.timestamp).toISOString() : new Date().toISOString(),
      payload: msg.data,
    });
  }

  private dispatchToSubscribers(data: {
    events: string[];
    channels?: string[];
    timestamp: string;
    payload: any;
  }) {
    for (const sub of this.subscriptions) {
      const isMatch = sub.channels.some((subChan) => {
        if (subChan === 'all' || subChan === '*') return true;
        if (data.channels && data.channels.includes(subChan)) return true;
        return data.events.some((evt) => {
          if (evt === subChan) return true;
          if (subChan.endsWith('.documents') && evt.includes(subChan)) return true;
          if (subChan.endsWith('.rows') && evt.includes(subChan)) return true;
          if (evt.startsWith(subChan)) return true;
          const prefix = subChan.replace(/\.(documents|rows)$/, '');
          return evt.startsWith(prefix);
        });
      });

      if (isMatch) {
        try {
          sub.callback({
            events: data.events,
            channels: data.channels || sub.channels,
            timestamp: data.timestamp || new Date().toISOString(),
            payload: data.payload,
          });
        } catch (err) {
          console.error('[Realtime] Error in subscriber callback:', err);
        }
      }
    }
  }

  subscribe(channels: string | string[], callback: RealtimeCallback): () => void {
    const list = Array.isArray(channels) ? channels : [channels];
    const sub: ChannelSubscription = { channels: list, callback };
    this.subscriptions.add(sub);

    const cleanups: Array<() => void> = [this.ensureRoom('global')];
    void this.resolveUserId().then((uid) => {
      if (!uid || uid === 'guest' || !this.subscriptions.has(sub)) return;
      this.joinUserRoom(uid);
    });

    return () => {
      this.subscriptions.delete(sub);
      for (const cleanup of cleanups.splice(0)) {
        try { cleanup(); } catch {}
      }
    };
  }

  broadcast(event: {
    events: string[];
    channels?: string[];
    payload: any;
    timestamp?: string;
  }) {
    void this.resolveUserId().then((uid) => {
      try {
        realtimeRelay.send(uid && uid !== 'guest' ? `user-${uid}` : 'global', {
          type: 'mutation',
          channel: event.channels?.[0],
          data: event.payload,
          timestamp: Date.now(),
        });
      } catch {}
    });
  }
}

export const partyRealtime = new PartyKitRealtimeClient();

/**
 * Server-side broadcaster: POSTs a unified payload to the Cloudflare Durable Object room.
 * User-scoped events go to `user-<id>`; legacy callers without an owner fall back to `global`.
 */
export async function broadcastRealtimeEvent(params: {
  databaseId?: string;
  tableId: string;
  rowId: string;
  action: 'create' | 'update' | 'delete';
  payload: any;
  userId?: string | null;
}): Promise<void> {
  if (Date.now() < relayCooldownUntil) return;

  const host = getRealtimeHost();
  const dbId = params.databaseId || 'passwordManagerDb';
  const tableId = params.tableId;
  const rowId = params.rowId;
  const action = params.action;

  const normalizedPayload = typeof params.payload === 'object' && params.payload !== null
    ? {
        ...params.payload,
        $id: params.payload.$id || rowId,
        id: params.payload.id || rowId,
      }
    : {
        $id: rowId,
        id: rowId,
        data: params.payload,
      };

  const { events, channels } = buildEventLists(dbId, tableId, rowId, action);
  const userId = String(params.userId || normalizedPayload.userId || '').trim() || null;
  const timestamp = new Date().toISOString();

  const eventPayload = {
    type: action === 'delete' ? 'delete' : 'mutation',
    action,
    channel: tableId,
    kind: tableId,
    id: rowId,
    userId,
    projectId: normalizedPayload.projectId || normalizedPayload.workspaceId || undefined,
    events,
    channels,
    timestamp,
    payload: normalizedPayload,
    data: normalizedPayload,
  };

  const body = JSON.stringify(eventPayload);
  const protocol = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http:' : 'https:';
  const room = userId && userId !== 'guest' ? `user-${userId}` : 'global';

  try {
    await fetch(`${protocol}//${host}/room/${encodeURIComponent(room)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(1500),
    });
    relayCooldownUntil = 0;
  } catch {
    relayCooldownUntil = Date.now() + RELAY_COOLDOWN_MS;
  }
}
