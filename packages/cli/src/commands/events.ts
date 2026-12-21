import * as fs from 'node:fs';
import * as path from 'node:path';
import pc from 'picocolors';
import { getClient, hasAuth } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import {
  CALENDAR_FILE_EXTENSIONS,
  looksLikeImportPath,
  parseIcsEvents,
  resolveImportPath,
} from '../importers';
import { LocalStore } from '../local/store';

function resolveCloudId(id: string): string {
  try {
    return LocalStore.getEvent(id)?.cloudId || id;
  } catch {
    return id;
  }
}

export async function listEventsCommand(opts: {
  url?: string;
  token?: string;
  workspace?: string;
  json?: boolean;
  limit?: string;
  all?: boolean;
}) {
  try {
    const isAuthed = hasAuth(opts);
    const limit = opts.all || opts.limit === '0' ? 0 : (opts.limit ? parseInt(opts.limit, 10) : 50);
    const res = isAuthed
      ? await getClient(opts).events.list({ limit: limit || 100, workspaceId: opts.workspace })
      : LocalStore.listEvents();

    if (opts.json) {
      printJson(res);
      return;
    }

    const allItems = res.items || [];
    const sliced = limit > 0 ? allItems.slice(0, limit) : allItems;
    const rows = sliced.map((e: any) => ({
      id: e.id,
      title: e.title,
      startTime: e.startTime || '',
      endTime: e.endTime || '',
      mode: isAuthed ? (e.workspaceId || 'cloud') : pc.dim('local'),
    }));

    printTable(rows, ['id', 'title', 'startTime', 'endTime', 'mode']);
    if (allItems.length > rows.length) {
      console.log(pc.dim(`\nShowing ${rows.length} of ${allItems.length} events. Use --limit <number> or --all to view more.`));
    }
    if (!isAuthed) {
      console.log(pc.dim('💡 Local-first mode. Run `kylrix login` to sync calendar events with cloud.'));
    }
  } catch (err: any) {
    printError('Failed to list events', err);
    process.exit(1);
  }
}

export async function createEventCommand(
  title: string | undefined,
  opts: {
    url?: string;
    token?: string;
    workspace?: string;
    startTime?: string;
    endTime?: string;
    description?: string;
    location?: string;
    json?: boolean;
    file?: string;
  }
) {
  try {
    const isAuthed = hasAuth(opts);
    const importPath = resolveImportPath(opts.file, title, CALENDAR_FILE_EXTENSIONS);
    const positionalIsPath = looksLikeImportPath(title, CALENDAR_FILE_EXTENSIONS);
    const explicitTitle = title && !positionalIsPath ? title.trim() : undefined;

    let eventsToCreate: Array<{
      title: string;
      startTime: string;
      endTime: string;
      description?: string;
      location?: string;
    }>;

    if (importPath) {
      const parsed = parseIcsEvents(fs.readFileSync(importPath, 'utf-8'));
      if (parsed.length === 0) {
        throw new Error(`No calendar events found in ${path.basename(importPath)}`);
      }
      if (parsed.length === 1) {
        const event = parsed[0];
        eventsToCreate = [
          {
            title: explicitTitle || event.title,
            startTime: opts.startTime || event.startTime,
            endTime: opts.endTime || event.endTime,
            description: opts.description !== undefined ? opts.description : event.description,
            location: opts.location !== undefined ? opts.location : event.location,
          },
        ];
      } else {
        if (explicitTitle || opts.startTime || opts.endTime) {
          throw new Error(
            `${path.basename(importPath)} contains ${parsed.length} events; a title or --start/--end cannot override all of them.`,
          );
        }
        eventsToCreate = parsed.map((event) => ({
          ...event,
          description: opts.description !== undefined ? opts.description : event.description,
          location: opts.location !== undefined ? opts.location : event.location,
        }));
      }
    } else {
      if (!explicitTitle) {
        throw new Error('Provide a title or a calendar file, e.g. `kylrix events create ./meeting.ics`');
      }
      if (!opts.startTime || !opts.endTime) {
        throw new Error('Both --start and --end are required to create an event from the command line');
      }
      eventsToCreate = [
        {
          title: explicitTitle,
          startTime: opts.startTime,
          endTime: opts.endTime,
          description: opts.description,
          location: opts.location,
        },
      ];
    }

    const syncStatus = isAuthed ? 'unsynced' : 'local';
    const client = isAuthed ? getClient(opts) : null;
    const created: any[] = [];

    for (const event of eventsToCreate) {
      const payload = { ...event, workspaceId: opts.workspace };

      // 1. Create locally first
      const item = LocalStore.createEvent({
        ...payload,
        syncStatus,
      });

      // 2. If authed, push to cloud immediately
      if (client) {
        try {
          const cloudItem = await client.events.create({ ...payload, id: item.id });
          LocalStore.markEventSynced(item.id, cloudItem.id);
          item.syncStatus = 'synced';
          item.cloudId = cloudItem.id;
          item.location = cloudItem.location ?? item.location;
        } catch {}
      }

      created.push(item);
    }

    if (opts.json) {
      printJson(created.length === 1 ? created[0] : { items: created, count: created.length });
      return;
    }

    if (created.length === 1) {
      printSuccess(`Created event "${pc.bold(created[0].title)}" (ID: ${created[0].id}) [${isAuthed ? 'Cloud' : 'Local'}]`);
    } else {
      printSuccess(
        `Imported ${created.length} events from ${pc.bold(path.basename(importPath!))} [${isAuthed ? 'Cloud' : 'Local'}]`,
      );
    }
  } catch (err: any) {
    printError('Failed to create event', err);
    process.exit(1);
  }
}

export async function deleteEventCommand(id: string, opts: { url?: string; token?: string; json?: boolean }) {
  try {
    const isAuthed = hasAuth(opts);
    if (isAuthed) {
      await getClient(opts).events.delete(resolveCloudId(id));
    }
    LocalStore.deleteEvent(id);

    if (opts.json) {
      printJson({ success: true, id });
      return;
    }

    printSuccess(`Deleted event "${id}"`);
  } catch (err: any) {
    printError(`Failed to delete event "${id}"`, err);
    process.exit(1);
  }
}
