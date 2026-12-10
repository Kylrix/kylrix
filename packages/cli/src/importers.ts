import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const IDEA_FILE_EXTENSIONS = ['.md', '.markdown', '.mdx', '.txt', '.text'];
export const CALENDAR_FILE_EXTENSIONS = ['.ics', '.ical', '.ifb'];

export interface ImportedIdea {
  title: string;
  content: string;
  category?: string;
  tags?: string[];
}

export interface ImportedEvent {
  title: string;
  startTime: string;
  endTime: string;
  description?: string;
  location?: string;
}

export function expandHomePath(input: string): string {
  const value = input.trim();
  if (value === '~') return os.homedir();
  if (value.startsWith('~/') || value.startsWith(`~${path.sep}`)) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}

export function looksLikeImportPath(input: string | undefined, extensions: string[]): boolean {
  if (!input) return false;
  const value = input.trim();
  if (!value) return false;
  if (value.startsWith('./') || value.startsWith('../') || value.startsWith('/') || value.startsWith('~/')) {
    return true;
  }
  const lower = value.toLowerCase();
  return extensions.some((ext) => lower.endsWith(ext));
}

/**
 * Resolves a file target from an explicit --file flag or a positional path.
 * Throws when a likely path is missing so a typo never becomes an idea title.
 */
export function resolveImportPath(
  explicitFile: string | undefined,
  positional: string | undefined,
  extensions: string[],
): string | undefined {
  const candidate = explicitFile?.trim() || (looksLikeImportPath(positional, extensions) ? positional!.trim() : undefined);
  if (!candidate) return undefined;
  const resolved = path.resolve(expandHomePath(candidate));
  if (!fs.existsSync(resolved)) throw new Error(`File not found: ${candidate}`);
  if (fs.statSync(resolved).isDirectory()) throw new Error(`Expected a file but got a directory: ${candidate}`);
  return resolved;
}

function stripQuotes(value: string): string {
  return value.replace(/^["']+/, '').replace(/["']+$/, '').trim();
}

function splitList(value: string): string[] {
  return value
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(',')
    .map(stripQuotes)
    .filter(Boolean);
}

function humanizeFilename(sourcePath: string): string {
  const base = path.basename(sourcePath, path.extname(sourcePath));
  const words = base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return 'Untitled Idea';
  return words.replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseFrontmatter(raw: string): { meta: Record<string, string | string[]>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: raw };

  const meta: Record<string, string | string[]> = {};
  let currentKey: string | null = null;

  for (const line of match[1].split(/\r?\n/)) {
    const listItem = line.match(/^\s*-\s+(.+)$/);
    if (listItem && currentKey) {
      const previous = meta[currentKey];
      const values = Array.isArray(previous) ? previous : previous ? [previous] : [];
      values.push(stripQuotes(listItem[1]));
      meta[currentKey] = values;
      continue;
    }
    const pair = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!pair) {
      currentKey = null;
      continue;
    }
    currentKey = pair[1].toLowerCase();
    const value = pair[2].trim();
    meta[currentKey] = value ? (value.startsWith('[') ? splitList(value) : stripQuotes(value)) : [];
  }

  return { meta, body: raw.slice(match[0].length) };
}

export function parseMarkdownImport(raw: string, sourcePath: string): ImportedIdea {
  const { meta, body } = parseFrontmatter(raw);
  const lines = body.split(/\r?\n/);

  let headingTitle = '';
  let contentStart = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const heading = lines[i].match(/^#\s+(.+?)\s*#*\s*$/);
    if (heading) {
      headingTitle = heading[1].trim();
      contentStart = i + 1;
    }
    break;
  }

  const content = lines
    .slice(contentStart)
    .join('\n')
    .replace(/^\n+/, '')
    .replace(/\s+$/, '');

  const metaTitle = Array.isArray(meta.title) ? meta.title[0] : meta.title;
  const metaCategory = Array.isArray(meta.category) ? meta.category[0] : meta.category;
  const metaTags = meta.tags
    ? (Array.isArray(meta.tags) ? meta.tags : splitList(meta.tags))
    : [];

  return {
    title: metaTitle || headingTitle || humanizeFilename(sourcePath),
    content,
    category: metaCategory || undefined,
    tags: metaTags.length > 0 ? metaTags : undefined,
  };
}

function unfoldIcs(raw: string): string[] {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const unfolded: string[] = [];
  for (const line of lines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function parseProperty(line: string): { name: string; params: Record<string, string>; value: string } | null {
  const colon = line.indexOf(':');
  if (colon === -1) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const segments = head.split(';');
  const name = (segments.shift() || '').toUpperCase();
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const segment of segments) {
    const eq = segment.indexOf('=');
    if (eq === -1) continue;
    params[segment.slice(0, eq).toUpperCase()] = stripQuotes(segment.slice(eq + 1));
  }
  return { name, params, value };
}

function parseIcsDate(
  value: string,
  valueType: string | undefined,
): { iso: string; allDay: boolean; ms: number } | null {
  const trimmed = value.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (dateOnly || (valueType || '').toUpperCase() === 'DATE') {
    if (!dateOnly) return null;
    const [, year, month, day] = dateOnly;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    if (Number.isNaN(date.getTime())) return null;
    return { iso: date.toISOString(), allDay: true, ms: date.getTime() };
  }

  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(trimmed);
  if (dateTime) {
    const [, year, month, day, hour, minute, second, utc] = dateTime;
    const date = utc
      ? new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)))
      : new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
    if (Number.isNaN(date.getTime())) return null;
    return { iso: date.toISOString(), allDay: false, ms: date.getTime() };
  }

  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) return null;
  return { iso: fallback.toISOString(), allDay: false, ms: fallback.getTime() };
}

export function parseIcsEvents(raw: string): ImportedEvent[] {
  const events: ImportedEvent[] = [];
  let current: Record<string, { value: string; valueType?: string }> | null = null;

  for (const line of unfoldIcs(raw)) {
    const trimmed = line.trim();

    if (/^BEGIN:VEVENT$/i.test(trimmed)) {
      current = {};
      continue;
    }

    if (/^END:VEVENT$/i.test(trimmed)) {
      if (current) {
        const startProperty = current.DTSTART;
        const start = startProperty ? parseIcsDate(startProperty.value, startProperty.valueType) : null;
        if (start) {
          const endProperty = current.DTEND;
          const parsedEnd = endProperty ? parseIcsDate(endProperty.value, endProperty.valueType) : null;
          const end = parsedEnd || {
            iso: new Date(start.ms + (start.allDay ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000)).toISOString(),
          };

          const summary = current.SUMMARY ? unescapeIcsText(current.SUMMARY.value).trim() : '';
          const description = current.DESCRIPTION ? unescapeIcsText(current.DESCRIPTION.value).trim() : '';
          const location = current.LOCATION ? unescapeIcsText(current.LOCATION.value).trim() : '';

          events.push({
            title: summary || 'Untitled event',
            startTime: start.iso,
            endTime: end.iso,
            ...(description ? { description } : {}),
            ...(location ? { location } : {}),
          });
        }
      }
      current = null;
      continue;
    }

    if (!current) continue;
    const property = parseProperty(line);
    if (!property) continue;
    if (property.name === 'DTSTART' || property.name === 'DTEND' || property.name === 'SUMMARY' || property.name === 'DESCRIPTION' || property.name === 'LOCATION') {
      current[property.name] = { value: property.value, valueType: property.params.VALUE };
    }
  }

  return events;
}
