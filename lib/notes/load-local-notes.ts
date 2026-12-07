/**
 * Notes local-copy hydration — same cascade spirit as attach-object drawer / goals.
 * Context notes → RxDB notes → LocalEngine f_notes_list → Nexus initial_notes_{userId}.
 */

import type { Notes } from '@/lib/data';
import { LocalEngine } from '@/lib/services/LocalEngine';

export type InitialNotesCachePayload = {
  notes: Notes[];
  totalNotes: number;
  cursor: string | null;
  hasMore: boolean;
};

function asNotesArray(value: unknown): Notes[] {
  if (!value) return [];
  if (Array.isArray(value)) return value as Notes[];
  if (typeof value === 'object' && Array.isArray((value as any).notes)) {
    return (value as any).notes as Notes[];
  }
  if (typeof value === 'object' && Array.isArray((value as any).rows)) {
    return (value as any).rows as Notes[];
  }
  return [];
}

function normalizeNoteRow(row: any, userId?: string): Notes | null {
  if (!row || typeof row !== 'object') return null;
  if (row.isTrash === true || row.isDeleted === true || String(row.isTrash) === 'true' || String(row.isDeleted) === 'true') {
    return null;
  }
  const id = String(row.$id || row.id || '').trim();
  if (!id) return null;
  if (LocalEngine.isDeleted(id, userId)) {
    return null;
  }
  return {
    ...row,
    $id: id} as Notes;
}

function rowTimestamp(row: Notes): number {
  const candidates = [row.updatedAt, row.$updatedAt, row.createdAt, row.$createdAt];
  for (const value of candidates) {
    if (!value) continue;
    const parsed = Date.parse(String(value));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export async function loadNotesFromLocalCopy(opts: {
  userId: string;
  existingNotes?: Notes[];
  getCachedDataSync?: (key: string) => unknown;
  getCachedDataAsync?: (key: string) => Promise<unknown>;
}): Promise<InitialNotesCachePayload | null> {
  const userId = String(opts.userId || '').trim() || 'guest';
  const nexusKeys = [`initial_notes_${userId}`];

  // Union every local source instead of returning the first non-empty one.
  // Returning RxDB alone flashed a single delta-synced note before the real list.
  const byId = new Map<string, Notes>();
  const liveIds = new Set<string>();
  const addRows = (rows: unknown[]) => {
    for (const raw of rows) {
      const note = normalizeNoteRow(raw, userId);
      if (!note) continue;
      // Already-painted live rows win over every cached copy.
      if (liveIds.has(note.$id)) continue;
      const existing = byId.get(note.$id);
      if (!existing || rowTimestamp(note) > rowTimestamp(existing)) {
        byId.set(note.$id, note);
      }
    }
  };

  if (opts.existingNotes?.length) {
    for (const note of opts.existingNotes) {
      if (!note?.$id) continue;
      if (LocalEngine.isDeleted(note.$id, userId)) continue;
      if (note.isTrash === true || note.isDeleted === true) continue;
      byId.set(note.$id, note);
      liveIds.add(note.$id);
    }
  }

  // 1) Sync Nexus memory (0ms)
  for (const key of nexusKeys) {
    addRows(asNotesArray(opts.getCachedDataSync?.(key)));
  }

  // 2) RxDB notes collection — active user, guest, and unclaimed local creations
  try {
    const { getRxDB } = await import('@/lib/webrtc/RxDBManager');
    const db = await getRxDB().catch(() => null);
    if (db?.notes) {
      const selector: any = { _deleted: { $ne: true } };
      if (userId && userId !== 'guest') {
        // Never hydrate another account's guest rows into a signed-in session. Rows with no
        // owner are unclaimed local drafts and may still be claimed by this user.
        selector.$or = [{ userId: { $eq: userId } }, { userId: { $exists: false } }];
      }
      const rxRows = (await db.notes.find({ selector }).exec().catch(() => []))
        .map((d: any) => (d.toJSON ? d.toJSON() : d));
      addRows(rxRows);
    }
  } catch {
    /* non-fatal */
  }

  // 3) LocalEngine flat list — user-scoped pockets only for signed-in sessions.
  try {
    const [userList, userIdeasObj] = await Promise.all([
      LocalEngine.cacheGet<any[]>(`f_notes_list_${userId}`).catch(() => null),
      LocalEngine.cacheGet<{ rows?: any[] } | any[]>(`f_ideas_${userId}`).catch(() => null),
    ]);
    const userIdeasList = Array.isArray(userIdeasObj) ? userIdeasObj : userIdeasObj?.rows;
    if (userList?.length) addRows(userList);
    if (userIdeasList?.length) addRows(userIdeasList);
    if (byId.size === 0 && userId === 'guest') {
      const [unPrefixedList, guestList, guestIdeasObj] = await Promise.all([
        LocalEngine.cacheGet<any[]>('f_notes_list').catch(() => null),
        LocalEngine.cacheGet<any[]>('f_notes_list_guest').catch(() => null),
        LocalEngine.cacheGet<{ rows?: any[] } | any[]>('f_ideas_guest').catch(() => null),
      ]);
      const guestIdeasList = Array.isArray(guestIdeasObj) ? guestIdeasObj : guestIdeasObj?.rows;
      addRows(unPrefixedList || []);
      addRows(guestList || []);
      addRows(guestIdeasList || []);
    }
  } catch {
    /* non-fatal */
  }

  // 4) Async Nexus / RxDB cache bag
  if (opts.getCachedDataAsync) {
    for (const key of nexusKeys) {
      try {
        addRows(asNotesArray(await opts.getCachedDataAsync(key)));
      } catch {
        /* try next key */
      }
    }
  }

  if (byId.size === 0) return null;
  const notes = Array.from(byId.values());
  return {
    notes,
    totalNotes: notes.length,
    cursor: null,
    hasMore: true};
}

/** Warm LocalEngine so attach-object drawer / other surfaces hit the same SoT. */
export async function warmNotesLocalCopy(userId: string, notes: Notes[]): Promise<void> {
  if (!userId || !notes?.length) return;
  try {
    const { LocalEngine } = await import('@/lib/services/LocalEngine');
    // Only write to userId-keyed cache — never write to shared 'f_notes_list' to prevent cross-account bleed
    const cacheKey = `f_notes_list_${userId}`;
    const existing = await LocalEngine.cacheGet<Notes[]>(cacheKey).catch(() => null);
    let next = notes;
    // A partial server page must never shrink the local cache; keep the larger union so
    // a one-row response cannot make the "only one idea" collapse permanent.
    if (Array.isArray(existing) && existing.length > notes.length) {
      const byId = new Map<string, Notes>();
      existing.forEach((note) => note?.$id && byId.set(note.$id, note));
      notes.forEach((note) => note?.$id && byId.set(note.$id, note));
      next = Array.from(byId.values());
    }
    await LocalEngine.cacheSet(cacheKey, next);
  } catch {
    /* non-fatal */
  }
}
