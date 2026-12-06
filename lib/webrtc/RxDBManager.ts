import { addRxPlugin, createRxDatabase, overwritable, type RxDatabase } from 'rxdb';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { RxDBcrdtPlugin, getCRDTSchemaPart } from 'rxdb/plugins/crdt';
import { RxDBCleanupPlugin } from 'rxdb/plugins/cleanup';
import { RxDBQueryBuilderPlugin } from 'rxdb/plugins/query-builder';
import { RxDBLeaderElectionPlugin } from 'rxdb/plugins/leader-election';

const IS_DEV = process.env.NODE_ENV !== 'production';

// Add necessary plugins
if (typeof window !== 'undefined') {
    addRxPlugin(RxDBcrdtPlugin);
    addRxPlugin(RxDBCleanupPlugin);
    addRxPlugin(RxDBQueryBuilderPlugin);
    addRxPlugin(RxDBLeaderElectionPlugin);
    // RxDB only permits ignoreDuplicate when dev mode reports true; without this
    // override every createRxDatabase throws DB9 and all LocalEngine cache I/O dies.
    if (IS_DEV) overwritable.isDevMode = () => true;
}

const DB_NAME = 'kylrix_nexus_db_v3';

async function removeDatabaseSafely(dbName: string) {
    if (typeof window !== 'undefined' && window.indexedDB) {
        await new Promise<void>((resolve) => {
            const req = indexedDB.deleteDatabase(dbName);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
            req.onblocked = () => resolve();
        });
    }
}

export interface NoteDocument {
    id: string;
    title: string;
    content: string;
    userId: string;
    metadata: string;
    updatedAt: string;
    _deleted: boolean;
    crdt?: any;
}

const NoteSchema = {
    version: 0,
    primaryKey: 'id',
    type: 'object',
    properties: {
        id: { type: 'string', maxLength: 100 },
        title: { type: 'string' },
        content: { type: 'string' },
        userId: { type: 'string' },
        metadata: { type: 'string' },
        updatedAt: { type: 'string', format: 'date-time' },
        _deleted: { type: 'boolean' },
        crdt: getCRDTSchemaPart()
    },
    required: ['id', 'userId', 'updatedAt'],
    crdt: { field: 'crdt' },
    indexes: ['userId', ['userId', 'updatedAt']]
};

const GenericCacheSchema = {
    version: 0,
    primaryKey: 'id',
    type: 'object',
    properties: {
        id: { type: 'string', maxLength: 256 },
        data: { type: 'object' },
        timestamp: { type: 'number' }
    },
    required: ['id', 'data', 'timestamp']
};

const TagSchema = {
    version: 0,
    primaryKey: 'id',
    type: 'object',
    properties: {
        id: { type: 'string', maxLength: 100 },
        name: { type: 'string' },
        color: { type: 'string' },
        userId: { type: 'string' },
        timestamp: { type: 'number' }
    },
    required: ['id', 'name', 'userId']
};

const TaskSchema = {
    version: 0,
    primaryKey: 'id',
    type: 'object',
    properties: {
        id: { type: 'string', maxLength: 100 },
        title: { type: 'string' },
        description: { type: 'string' },
        status: { type: 'string' },
        priority: { type: 'string' },
        userId: { type: 'string' },
        projectId: { type: 'string' },
        labels: { type: 'array', items: { type: 'string' } },
        updatedAt: { type: 'string', format: 'date-time' },
        _deleted: { type: 'boolean' }
    },
    required: ['id', 'title', 'userId', 'projectId'],
    indexes: ['userId', 'projectId', ['userId', 'projectId']]
};

const FormSchema = {
    version: 0,
    primaryKey: 'id',
    type: 'object',
    properties: {
        id: { type: 'string', maxLength: 100 },
        title: { type: 'string' },
        description: { type: 'string' },
        schema: { type: 'string' },
        status: { type: 'string' },
        userId: { type: 'string' },
        isPublic: { type: 'boolean' },
        updatedAt: { type: 'string', format: 'date-time' }
    },
    required: ['id', 'title', 'userId']
};

const EventSchema = {
    version: 0,
    primaryKey: 'id',
    type: 'object',
    properties: {
        id: { type: 'string', maxLength: 100 },
        title: { type: 'string' },
        startTime: { type: 'string' },
        endTime: { type: 'string' },
        location: { type: 'string' },
        userId: { type: 'string' },
        isPublic: { type: 'boolean' },
        updatedAt: { type: 'string', format: 'date-time' }
    },
    required: ['id', 'title', 'startTime', 'userId']
};

let dbPromise: Promise<RxDatabase> | null = null;
export async function getRxDB(): Promise<RxDatabase> {
    if (typeof window === 'undefined') {
        throw new Error('RxDB can only be initialized on the client.');
    }

    if (dbPromise) return dbPromise;

    dbPromise = (async () => {
        // ignoreDuplicate: dev hot-reload re-executes this module while the rxdb core
        // registry still holds the pre-reload instance; without this flag every
        // createRxDatabase throws DB8. The flag is dev-only because RxDB throws DB9
        // for ignoreDuplicate outside dev mode (see overwritable.isDevMode above).
        const db = await createRxDatabase({
            name: DB_NAME,
            storage: getRxStorageDexie(),
            ignoreDuplicate: IS_DEV
        });

        try {
            await db.addCollections({
                notes: { schema: NoteSchema },
                tags: { schema: TagSchema },
                tasks: { schema: TaskSchema },
                forms: { schema: FormSchema },
                events: { schema: EventSchema },
                cache: { schema: GenericCacheSchema }
            });
        } catch (addErr: any) {
            console.warn('[RxDBManager] Schema mismatch or DB6 error, purging outdated partition DB:', DB_NAME, addErr?.message);
            if (db && typeof (db as any).remove === 'function') {
                await (db as any).remove().catch(() => {});
            } else if (db && typeof (db as any).destroy === 'function') {
                await (db as any).destroy().catch(() => {});
            }
            await removeDatabaseSafely(DB_NAME);
            await removeDatabaseSafely(`kylrix_nexus_db_v2`);

            const freshDb = await createRxDatabase({
                name: DB_NAME,
                storage: getRxStorageDexie(),
                ignoreDuplicate: IS_DEV
            });
            try {
                await freshDb.addCollections({
                    notes: { schema: NoteSchema },
                    tags: { schema: TagSchema },
                    tasks: { schema: TaskSchema },
                    forms: { schema: FormSchema },
                    events: { schema: EventSchema },
                    cache: { schema: GenericCacheSchema }
                });
            } catch {
                // If secondary addCollections fails, return fresh database instance
            }
            return freshDb;
        }

        return db;
    })();

    // Self-heal: if creation still fails, drop the rejected promise so the next caller
    // recreates instead of every LocalEngine cache read failing forever.
    dbPromise.catch(() => {
        dbPromise = null;
    });

    return dbPromise;
}

export async function purgeRxDB(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
        if (dbPromise) {
            const db = await dbPromise.catch(() => null);
            if (db) {
                if (typeof (db as any).remove === 'function') {
                    await (db as any).remove().catch(() => {});
                } else if (typeof (db as any).destroy === 'function') {
                    await (db as any).destroy().catch(() => {});
                }
            }
        }
    } catch {}
    dbPromise = null;
    await removeDatabaseSafely(DB_NAME).catch(() => {});
    await removeDatabaseSafely('kylrix_nexus_db_v2').catch(() => {});
}

/**
 * Migration helper: Moves localStorage keys to RxDB cache.
 */
export async function migrateLocalStorageToRxDB() {
    if (typeof window === 'undefined') return;
    
    const db = await getRxDB();
    const cache = db.cache;
    
    const keys = Object.keys(localStorage);
    const migrateKeys = keys.filter(k => 
        k.startsWith('k_nexus_') || 
        k.startsWith('kylrix_flow_draft_') ||
        k.startsWith('kylrix_connect_cached_')
    );

    for (const key of migrateKeys) {
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                await cache.upsert({
                    id: key,
                    data: parsed.data || parsed,
                    timestamp: parsed.timestamp || Date.now()
                });
                localStorage.removeItem(key);
            }
        } catch (e) {
            console.warn(`[RxDB Migration] Failed for key: ${key}`, e);
        }
    }
}
