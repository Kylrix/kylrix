'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Calendar } from 'lucide-react';
import { EventObjectRow } from './EventObjectRow';
import { ObjectCreateDrawer } from '@/components/objects/ObjectCreateDrawer';
import { Event } from '@/types';
import { events as eventApi } from '@/lib/kylrixflow';
import { useTask } from '@/context/TaskContext';
import { useAuth } from '@/context/auth/AuthContext';
import { permissions, EventVisibility } from '@/lib/permissions';
import toast from 'react-hot-toast';
import { MultiSectionContainer } from '@/context/SectionContext';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { useOverlay } from '@/components/ui/OverlayContext';
import { useFAB } from '@/context/FABContext';
import EventDetails from './EventDetails';
import { useWorkspaceFilteredItems } from '@/hooks/useWorkspaceFilteredItems';
import { useWorkspace } from '@/context/WorkspaceContext';
import { autonomicSyncEngine } from '@/lib/services/sync-engine';

function mapRemoteEvent(doc: any): Event {
  const startRaw = doc.startTime || doc.start_time;
  const start = startRaw ? new Date(startRaw) : new Date();
  const endRaw = doc.endTime || doc.end_time;
  const end = endRaw ? new Date(endRaw) : start;
  const userId = doc.userId || doc.creatorId || doc.creator_id || '';
  const calendarId = doc.calendarId || doc.calendar_id || doc.userId || doc.creatorId || 'default';
  return {
    id: doc.$id || doc.id,
    $id: doc.$id || doc.id,
    title: doc.title,
    description: doc.description,
    startTime: Number.isNaN(start.getTime()) ? new Date() : start,
    endTime: Number.isNaN(end.getTime()) ? start : end,
    location: doc.location,
    url: doc.meetingUrl || doc.meeting_url || doc.url || '',
    coverImage: doc.coverImageId || doc.cover_image_id || doc.coverImage || '',
    attendees: [],
    isPublic: doc.visibility === 'public' || Boolean(doc.isPublic) || Boolean(doc.is_public),
    isPinned: Boolean(doc.isPinned) || Boolean(doc.is_pinned),
    creatorId: userId,
    userId,
    calendarId,
    createdAt: new Date(doc.$createdAt || doc.createdAt || doc.created_at || Date.now()),
    updatedAt: new Date(doc.$updatedAt || doc.updatedAt || doc.updated_at || Date.now()),
    $createdAt: typeof doc.$createdAt === 'string' ? doc.$createdAt : new Date(doc.createdAt || doc.created_at || Date.now()).toISOString(),
    $updatedAt: typeof doc.$updatedAt === 'string' ? doc.$updatedAt : new Date(doc.updatedAt || doc.updated_at || Date.now()).toISOString(),
    isWorkspace: Boolean(doc.isWorkspace) || Boolean(doc.is_workspace),
  } as Event;
}

import { useEvents } from '@/context/EventsContext';

export default function EventList() {
  const [tabValue, setTabValue] = useState(0);
  const { events, isLoading, pushLiveEvent, replaceDraftEventId, removeEvent } = useEvents();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { userId } = useTask();
  const { openSidebar } = useDynamicSidebar();
  const { openOverlay, closeOverlay } = useOverlay();
  const { isAuthenticated } = useAuth();
  const { setConfiguration, resetConfiguration } = useFAB();
  const { activeWorkspace, attachEntityToActiveWorkspace } = useWorkspace();
  const [isDesktop, _setIsDesktop] = useState(true);
  const committedIdsRef = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    const handleOpen = () => setIsDialogOpen(true);
    window.addEventListener('kylrix:open-create-event', handleOpen);
    return () => window.removeEventListener('kylrix:open-create-event', handleOpen);
  }, []);

  useEffect(() => {
    setConfiguration({
      isVisible: true,
      mainColor: '#6366F1',
      mainIcon: <Plus size={26} strokeWidth={3} />,
      onMainClick: () => {
        setIsDialogOpen(true);
      },
      suppressWorkflow: true,
      actions: [],
    });
    return () => resetConfiguration();
  }, [setConfiguration, resetConfiguration]);

  // Live composer draft: this one *is* a user edit, so it stays pending for the engine.
  const upsertLocal = useCallback((event: Event) => {
    pushLiveEvent(event);
  }, [pushLiveEvent]);

  const handleCommitEvent = useCallback(
    async (eventData: Event & { visibility?: string; autoCreateCall?: boolean }) => {
      if (committedIdsRef.current.has(eventData.id)) return;
      committedIdsRef.current.add(eventData.id);

      try {
        const currentUserId = userId || 'guest';
        const visibility: EventVisibility =
          (eventData.visibility as EventVisibility) ||
          (eventData.isPublic ? 'public' : 'private');
        const eventPermissions = permissions.forVisibility(visibility, currentUserId);
        const meetingUrl = eventData.url || '';

        const isCustomWorkspace = Boolean(activeWorkspace && !activeWorkspace.isPersonal);
        const newDoc = await eventApi.create(
          {
            $id: eventData.id,
            id: eventData.id,
            userId: currentUserId,
            calendarId: currentUserId,
            title: eventData.title,
            description: eventData.description || '',
            startTime: new Date(eventData.startTime).toISOString(),
            endTime: new Date(eventData.endTime).toISOString(),
            location: eventData.location || '',
            meetingUrl,
            visibility,
            status: 'confirmed',
            coverImageId: eventData.coverImage || '',
            recurrenceRule: '',
            isWorkspace: isCustomWorkspace,
            projectId: isCustomWorkspace ? activeWorkspace!.id : undefined,
          } as any,
          eventPermissions,
        );

        if (isCustomWorkspace && (newDoc?.$id || (newDoc as any)?.id)) {
          void attachEntityToActiveWorkspace('event', newDoc.$id || (newDoc as any).id);
        }

        const created = mapRemoteEvent(newDoc);
        // Replace ephemeral draft ID with confirmed remote Appwrite ID (pending: false -> green dot)
        replaceDraftEventId(eventData.id, created);
      } catch (error: unknown) {
        console.error('Failed to create event', error);
        toast.error('Could not save event to database');
        committedIdsRef.current.delete(eventData.id);
        // Do NOT call ack on failure — leaves dot AMBER so UI never lies about failed sync
      }
    },
    [activeWorkspace, attachEntityToActiveWorkspace, replaceDraftEventId, userId],
  );

  // Eagerly pull custom workspace events into local state when switching workspaces
  useEffect(() => {
    if (!activeWorkspace || activeWorkspace.isPersonal) return;
    const wsId = activeWorkspace.id;
    let cancelled = false;

    void (async () => {
      try {
        const { ProjectsService } = await import('@/lib/data');
        const tagged = await ProjectsService.listTaggedResources(wsId).catch(() => null);
        if (tagged?.events && Array.isArray(tagged.events) && tagged.events.length > 0 && !cancelled) {
          tagged.events.forEach((e: any) => {
            const mapped = mapRemoteEvent({ ...e, projectId: wsId, isWorkspace: true });
            const eventId = mapped.id || (mapped as any).$id;
            // Hydration is not an edit: mirror locally and confirm. Queuing it
            // re-uploaded every tagged event on each workspace switch.
            if (eventId && autonomicSyncEngine.isPending(`event:${eventId}`)) return;
            pushLiveEvent(mapped, { pending: false });
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.id, pushLiveEvent]);

  const { filteredItems: scopedEvents } = useWorkspaceFilteredItems(events, 'event');

  const visibleEventsAll = useMemo(() => {
    let list = scopedEvents;
    if (tabValue === 1) {
      list = list.filter((e) => {
        const t = new Date(e.startTime).getTime();
        return !Number.isNaN(t) && t < Date.parse(new Date().toISOString());
      });
    } else if (tabValue === 2 && userId) {
      list = list.filter((e) => e.creatorId === userId || e.userId === userId);
    }
    return list;
  }, [scopedEvents, tabValue, userId]);

  const EVENT_PAGE_SIZE = 20;
  const [eventPage, setEventPage] = useState(1);
  const [eventSentinelNode, setEventSentinelNode] = useState<HTMLDivElement | null>(null);
  const eventSentinelRef = useCallback((node: HTMLDivElement | null) => setEventSentinelNode(node), []);
  const visibleEvents = useMemo(() => visibleEventsAll.slice(0, eventPage * EVENT_PAGE_SIZE), [visibleEventsAll, eventPage]);
  const hasMoreEvents = visibleEvents.length < visibleEventsAll.length;
  useEffect(() => {
    setEventPage(1);
  }, [visibleEventsAll.length, tabValue]);
  useEffect(() => {
    if (!eventSentinelNode || !hasMoreEvents) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setEventPage((p) => p + 1);
      },
      { rootMargin: '400px', threshold: 0.1 }
    );
    obs.observe(eventSentinelNode);
    return () => obs.disconnect();
  }, [eventSentinelNode, hasMoreEvents, visibleEventsAll.length]);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-screen bg-black">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#6366F1]" />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-screen">
      <MultiSectionContainer panels={['note', 'huddles', 'goals']} contextId="event">
        <div className="flex items-center justify-between mb-8 flex-wrap gap-4 p-1">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-3xl font-black font-clash text-white tracking-tight">Events</h1>
              {visibleEvents.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#6366F1]/10 border border-[#6366F1]/20 text-[#6366F1] text-[10px] font-black uppercase tracking-wider mt-1">
                  {visibleEvents.length} {visibleEvents.length === 1 ? 'Event' : 'Events'}
                </span>
              )}
            </div>
            <p className="text-[#8E8A86] font-semibold font-satoshi text-sm tracking-wide">
              Discover and manage your schedule
            </p>
          </div>
          <button
            type="button"
            className="flex items-center gap-2 px-5 py-3 font-bold rounded-[14px] bg-[#6366F1] hover:bg-[#4F46E5] text-white font-satoshi transition-all hover:-translate-y-0.5 cursor-pointer text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
            onClick={() => {
              setIsDialogOpen(true);
            }}
          >
            <Plus className="h-5 w-5" />
            <span>Create Event</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Filter events"
          className="mb-8 bg-[#000000] rounded-[28px] p-1 border border-white/[0.08] flex gap-1 w-fit"
        >
          {['All', 'Past', ...(isAuthenticated ? ['My Events'] : [])].map((tab, idx) => {
            const isActive = tabValue === idx;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={(e) => {
                  e.preventDefault();
                  setTabValue(idx);
                }}
                className={`rounded-full px-5 py-2 font-bold text-xs sm:text-sm font-satoshi transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                  isActive ? 'bg-[#161412] text-white border border-white/10' : 'text-white opacity-60 hover:opacity-100 hover:bg-white/[0.04]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {visibleEventsAll.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center rounded-[28px] border border-white/[0.08] bg-[#000000]/40 my-4">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-[#6366F1] mb-4">
              <Calendar className="w-7 h-7" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold font-clash text-white tracking-tight mb-1.5">
              {tabValue === 1 ? 'No past events' : tabValue === 2 ? 'No events created by you' : 'No upcoming events'}
            </h3>
            <p className="text-xs sm:text-sm text-[#8E8A86] font-satoshi max-w-sm mb-6">
              {tabValue === 1 ? 'Past events will appear here.' : 'Schedule deadlines, meetings, or milestones to stay organized.'}
            </p>
            <button
              type="button"
              onClick={() => setIsDialogOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#4F46E5] text-white font-bold text-xs sm:text-sm font-satoshi transition-all hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule an Event</span>
            </button>
          </div>
        ) : (
          <div className="grid gap-6 items-stretch [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
            {visibleEvents.map((event) => (
              <div key={event.id}>
                <EventObjectRow
                  event={event}
                  onDelete={() => removeEvent(event.id)}
                  onClick={() => {
                    if (isDesktop) {
                      openSidebar(
                        <EventDetails eventId={event.id} initialData={event} />,
                        event.id,
                        { hideHeader: true },
                      );
                    } else {
                      openOverlay(
                        <EventDetails eventId={event.id} initialData={event} onBack={closeOverlay} />,
                      );
                    }
                  }}
                />
              </div>
            ))}
          </div>
        )}
        {hasMoreEvents && (
          <div ref={eventSentinelRef} className="flex justify-center py-6">
            <span className="text-xs font-bold tracking-widest uppercase text-white/25">Loading more…</span>
          </div>
        )}
        {!hasMoreEvents && visibleEvents.length > 0 && visibleEventsAll.length > EVENT_PAGE_SIZE && (
          <div className="flex justify-center py-4">
            <span className="text-[10px] font-bold tracking-widest uppercase text-white/15">End of list</span>
          </div>
        )}

        <ObjectCreateDrawer
          open={isDialogOpen}
          kind="event"
          onClose={() => setIsDialogOpen(false)}
          onLiveEvent={upsertLocal}
          onCommitEvent={handleCommitEvent}
        />
      </MultiSectionContainer>
    </div>
  );
}
