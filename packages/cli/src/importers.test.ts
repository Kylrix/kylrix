import { describe, expect, it } from 'vitest';
import { looksLikeImportPath, parseIcsEvents, parseMarkdownImport } from './importers';

describe('markdown idea import', () => {
  it('derives the title from the first H1 and strips it from the body', () => {
    const parsed = parseMarkdownImport('# My Great Idea\n\nBody line.\n', '/tmp/notes.md');
    expect(parsed.title).toBe('My Great Idea');
    expect(parsed.content).toBe('Body line.');
  });

  it('reads frontmatter title, category, and tags', () => {
    const parsed = parseMarkdownImport(
      '---\ntitle: "Ship It"\ncategory: engineering\ntags: [alpha, beta]\n---\n\nContent\n',
      '/tmp/notes.md',
    );
    expect(parsed.title).toBe('Ship It');
    expect(parsed.category).toBe('engineering');
    expect(parsed.tags).toEqual(['alpha', 'beta']);
    expect(parsed.content).toBe('Content');
  });

  it('falls back to a humanized filename', () => {
    const parsed = parseMarkdownImport('plain text only', '/tmp/weekly_sync-notes.md');
    expect(parsed.title).toBe('Weekly Sync Notes');
    expect(parsed.content).toBe('plain text only');
  });
});

describe('ics event import', () => {
  it('parses UTC times, description, and location', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Design review',
      'DESCRIPTION:Review the new flows\\nBring notes',
      'LOCATION:Room 4',
      'DTSTART:20260925T140000Z',
      'DTEND:20260925T150000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const events = parseIcsEvents(ics);
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe('Design review');
    expect(events[0].startTime).toBe('2026-09-25T14:00:00.000Z');
    expect(events[0].endTime).toBe('2026-09-25T15:00:00.000Z');
    expect(events[0].description).toBe('Review the new flows\nBring notes');
    expect(events[0].location).toBe('Room 4');
  });

  it('unfolds folded lines and defaults a missing end time', () => {
    const ics = [
      'BEGIN:VEVENT',
      'SUMMARY:A very long title that is folded',
      ' across two lines',
      'DTSTART;VALUE=DATE:20260101',
      'END:VEVENT',
    ].join('\r\n');

    const events = parseIcsEvents(ics);
    expect(events[0].title).toBe('A very long title that is foldedacross two lines');
    const start = new Date(events[0].startTime).getTime();
    const end = new Date(events[0].endTime).getTime();
    expect(end - start).toBe(24 * 60 * 60 * 1000);
  });

  it('parses every VEVENT in a calendar', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:One',
      'DTSTART:20260101T090000Z',
      'DTEND:20260101T100000Z',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Two',
      'DTSTART:20260102T090000Z',
      'DTEND:20260102T100000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');

    expect(parseIcsEvents(ics).map((e) => e.title)).toEqual(['One', 'Two']);
  });
});

describe('import path detection', () => {
  it('detects relative, absolute, and extension-qualified paths', () => {
    expect(looksLikeImportPath('./notes.md', ['.md'])).toBe(true);
    expect(looksLikeImportPath('/tmp/notes.md', ['.md'])).toBe(true);
    expect(looksLikeImportPath('~/calendar.ics', ['.ics'])).toBe(true);
    expect(looksLikeImportPath('notes.md', ['.md'])).toBe(true);
    expect(looksLikeImportPath('A Regular Title', ['.md'])).toBe(false);
  });
});
