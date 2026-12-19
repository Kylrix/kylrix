'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { Event } from '@/types';
import { subscribeToTable } from '@/lib/kylrixflow';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { autonomicSyncEngine } from '@/lib/services/sync-engine';
import { mergeServerPageWithLocalCopy } from '@/lib/sync/local-copy-sync';
import {
  MOVE_OBJECT_EVENT,
  applyWorkspaceMoveToItem,
  workspaceMoveKindsMatch,
} from '@/lib/projects/move-object-to-workspace';

function safeDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  const t = typeof val === 'number' ? val : Date.parse(String(val));
  return Number.isFinite(t) ? new Date(t) : new Date();
}

function safeIsoString(val: any): string {
  return safeDate(val).toISOString();
}

function mapRemoteEvent(doc: any): Event {
  const start = safeDate(doc.startTime || doc.start_time);
  const end = safeDate(doc.endTime || doc.end_time);
  const userId = doc.userId || doc.creatorId || doc.creator_id || '';
  const calendarId = doc.calendarId || doc.calendar_id || doc.userId || doc.creatorId || 'default';
  return {
    id: doc.$id || doc.id,
    $id: doc.$id || doc.id,
    title: doc.title || '',
    description: doc.description || '',
    startTime: start,
    endTime: end,
    location: doc.location || '',
    url: doc.meetingUrl || doc.meeting_url || doc.url || '',
    coverImage: doc.coverImageId || doc.cover_image_id || doc.coverImage || '',
    attendees: [],
    isPublic: doc.visibility === 'public' || Boolean(doc.isPublic) || Boolean(doc.is_public),
    isPinned: Boolean(doc.isPinned) || Boolean(doc.is_pinned),
    creatorId: userId,
    userId,
    calendarId,
    createdAt: safeDate(doc.$createdAt || doc.createdAt || doc.created_at),
    updatedAt: safeDate(doc.$updatedAt || doc.updatedAt || doc.updated_at),
    $createdAt: safeIsoString(doc.$createdAt || doc.createdAt || doc.created_at),
    $updatedAt: safeIsoString(doc.$updatedAt || doc.updatedAt || doc.updated_at),
    isWorkspace: Boolean(doc.isWorkspace) || Boolean(doc.is_workspace),
    isAllDay: Boolean(doc.isAllDay) || Boolean(doc.is_all_day),
    projectId: doc.projectId || doc.project_id || doc.workspaceId || doc.workspace_id || null,
    workspaceId: doc.workspaceId || doc.workspace_id || doc.projectId || doc.project_id || null,
    metadata: doc.metadata || null,
  } as Event;
}

interface EventsContextType {
  events: Event[];
  isLoading: boolean;
  pushLiveEvent: (event: Event, options?: { pending?: boolean }) => void;
  replaceDraftEventId: (draftId: string, savedEvent: Event) => void;
  removeEvent: (eventId: string) => void;
  refetchEvents: () => Promise<void>;
}

const EventsContext = createContext<EventsContextType>({
  events: [],
  isLoading: true,
  pushLiveEvent: () => {},
  replaceDraftEventId: () => {},
  removeEvent: () => {},
  refetchEvents: async () => {},
});

import { useAuth } from '@/context/auth/AuthContext';
import { registerLiveEventGetter } from '@/lib/sync/pending-sync-bridge';

export function EventsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const authUserId = (user as any)?.id || user?.$id || null;
  const userId = authUserId || 'guest';
  const [events, setEvents] = useState<Event[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Guards every async event load against a user change mid-flight.
  const activeUserIdRef = useRef(userId);
  activeUserIdRef.current = userId;

  useEffect(() => {
    // A genuine user change must never carry the previous account's list.
    setEvents([]);
    if (authUserId) setIsLoading(true);
  }, [authUserId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleLogout = () => {
      setEvents([]);
      setIsLoading(false);
    };
    window.addEventListener('kylrix:auth:logout', handleLogout);
    return () => window.removeEventListener('kylrix:auth:logout', handleLogout);
  }, [userId]);

  useEffect(() => {
    registerLiveEventGetter((id) => {
      return events.find((e) => e.id === id || (e as any).$id === id) || null;
    });
    return () => {
      registerLiveEventGetter(null);
    };
  }, [events]);

  const loadEvents = useCallback(async () => {
    // Auth not resolved yet: running with the guest uid paints an empty list,
    // then refetches when the real user lands. Keep the skeleton instead.
    if (!authUserId) return;
    try {
      // 1. Instant local copy hydration — LocalEngine cache first (memory-hot),
      // then the RxDB events store only if the cache has nothing.
      const cacheKey = `f_events_list_${userId}`;
      let localItems: any[] = [];
      try {
        localItems = (await LocalEngine.cacheGet<any[]>(cacheKey).catch(() => null)) || [];
      } catch {}

      if (localItems.length === 0) {
        try {
          const { getRxDB } = await import('@/lib/webrtc/RxDBManager');
          const db = await getRxDB();
          const selector = userId !== 'guest' ? { selector: { userId: { $eq: userId } } } : undefined;
          localItems = (await db.events.find(selector).exec()).map((d: any) => d.toJSON());
        } catch {
          localItems = [];
        }
      }

      if (activeUserIdRef.current !== userId) return;

      if (localItems.length > 0) {
        setEvents(localItems.map(mapRemoteEvent));
        setIsLoading(false);
      }

      // Local-first: a copy younger than a minute is authoritative — no DB read.
      const fresh = await LocalEngine.cacheGet<any[]>(cacheKey, 60_000).catch(() => null);
      if (activeUserIdRef.current !== userId) return;
      if (Array.isArray(fresh)) {
        if (fresh.length > 0) setEvents(fresh.map(mapRemoteEvent));
        setIsLoading(false);
        return;
      }

      // 2. Fetch remote and merge using timestamp comparison & pending guards
      let remoteItems: any[] = [];
      try {
        const { listEventsTurso } = await import('@/lib/actions/turso-ops');
        const res = await listEventsTurso(userId);
        remoteItems = res?.rows || [];
      } catch {
        /* keep local */
      }

      if (activeUserIdRef.current !== userId) return;

      const mappedLocal = localItems.map(mapRemoteEvent);
      if (remoteItems.length > 0) {
        const mappedRemote = remoteItems.map(mapRemoteEvent);
        const merged = mergeServerPageWithLocalCopy<any>({
          serverBatch: mappedRemote,
          localNotes: mappedLocal,
        });
        setEvents(merged);
        void LocalEngine.cacheSet(cacheKey, merged);
      } else if (localItems.length > 0) {
        setEvents(mappedLocal);
        void LocalEngine.cacheSet(cacheKey, localItems);
      }
    } catch (err) {
      console.error('Failed to load events in EventsProvider:', err);
    } finally {
      setIsLoading(false);
    }
  }, [authUserId, userId]);

  useEffect(() => {
    void loadEvents();

    let unsub: any;
    try {
      unsub = subscribeToTable<any>('events', ({ type, payload }) => {
        if (!payload?.$id) return;
        if (activeUserIdRef.current !== userId) return;
        const normalized = mapRemoteEvent(payload);

        if (type === 'create') {
          if (payload.isTrash === true) {
            setEvents((prev) => prev.filter((e) => (e.id || (e as any).$id) !== payload.$id));
            return;
          }
          setEvents((prev) => {
            const filtered = prev.filter((e) => (e.id || (e as any).$id) !== payload.$id);
            const nextList = [normalized, ...filtered];
            void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
            return nextList;
          });
        } else if (type === 'update') {
          if (payload.isTrash === true) {
            setEvents((prev) => prev.filter((e) => (e.id || (e as any).$id) !== payload.$id));
            return;
          }
          setEvents((prev) => {
            const nextList = prev.map((e) => ((e.id || (e as any).$id) === payload.$id ? normalized : e));
            void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
            return nextList;
          });
        } else if (type === 'delete') {
          setEvents((prev) => {
            const nextList = prev.filter((e) => (e.id || (e as any).$id) !== payload.$id);
            void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
            return nextList;
          });
        }
      });
    } catch {}

    return () => {
      if (typeof unsub === 'function') unsub();
      else if (unsub?.unsubscribe) unsub.unsubscribe();
    };
  }, [loadEvents, userId]);

  useEffect(() => {
    const onObjectMoved = (event: Event) => {
      const detail = (event as CustomEvent<any>)?.detail;
      if (!detail?.entityId) return;
      if (!workspaceMoveKindsMatch(detail.entityKind, 'event')) return;
      setEvents((prev) => {
        let changed = false;
        const nextList = prev.map((live: any) => {
          const id = live?.id || live?.$id;
          if (String(id) !== String(detail.entityId)) return live;
          changed = true;
          const moved: any = applyWorkspaceMoveToItem(live, detail);
          moved.updatedAt = safeDate(detail.updatedAt);
          if ('$updatedAt' in moved || moved.$updatedAt !== undefined) {
            moved.$updatedAt = safeIsoString(detail.updatedAt);
          }
          return moved;
        });
        if (!changed) return prev;
        void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
        return nextList;
      });
    };
    window.addEventListener(MOVE_OBJECT_EVENT, onObjectMoved as EventListener);
    return () => window.removeEventListener(MOVE_OBJECT_EVENT, onObjectMoved as EventListener);
  }, [userId]);

  const pushLiveEvent = useCallback((event: Event, options?: { pending?: boolean }) => {
    const eventId = event.id || (event as any).$id;
    if (!eventId) return;

    const normalized = mapRemoteEvent({
      ...event,
      updatedAt: new Date(),
      $updatedAt: new Date().toISOString(),
    });

    setEvents((prev) => {
      const filtered = prev.filter((e) => {
        const eId = e.id || (e as any).$id;
        return eId !== eventId && eId !== (event as any).$id && e.id !== event.id;
      });
      const nextList = [normalized, ...filtered];
      void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
      return nextList;
    });

    const resourceId = `event:${eventId}`;
    if (options?.pending !== false) {
      autonomicSyncEngine.markPending(resourceId, new Date().toISOString(), normalized);
      autonomicSyncEngine.nudge(true);
    } else {
      autonomicSyncEngine.markConfirmed(resourceId);
      autonomicSyncEngine.markConfirmed(eventId);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kylrix:event-updated', { detail: normalized }));
    }
  }, [userId]);

  const replaceDraftEventId = useCallback((draftId: string, savedEvent: Event) => {
    const savedId = savedEvent.id || (savedEvent as any).$id;
    const normalized = mapRemoteEvent({
      ...savedEvent,
      updatedAt: new Date(),
      $updatedAt: new Date().toISOString(),
    });

    setEvents((prev) => {
      const filtered = prev.filter((e) => {
        const id = e.id || (e as any).$id;
        return id !== draftId && id !== savedId;
      });
      const nextList = [normalized, ...filtered];
      void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
      return nextList;
    });

    autonomicSyncEngine.ack(`event:${draftId}`);
    autonomicSyncEngine.ack(`event:${savedId}`);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kylrix:event-updated', { detail: normalized }));
    }
  }, []);

  const removeEvent = useCallback((eventId: string) => {
    autonomicSyncEngine.cancelPending(eventId);
    autonomicSyncEngine.cancelPending(`event:${eventId}`);
    setEvents((prev) => {
      const nextList = prev.filter((e) => (e.id || (e as any).$id) !== eventId);
      void LocalEngine.cacheSet(`f_events_list_${userId}`, nextList);
      return nextList;
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kylrix:event-deleted', { detail: { id: eventId } }));
    }
  }, [userId]);

  return (
    <EventsContext.Provider
      value={{
        events,
        isLoading,
        pushLiveEvent,
        replaceDraftEventId,
        removeEvent,
        refetchEvents: loadEvents,
      }}
    >
      {children}
    </EventsContext.Provider>
  );
}

export function useEvents() {
  return useContext(EventsContext);
}
