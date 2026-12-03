'use client';

export type MarkdownImportKind = 'note' | 'goal' | 'skip';

export type MarkdownSection = {
  id: string;
  title: string;
  body: string;
  suggestedKind: MarkdownImportKind;
  confidence: 'high' | 'medium' | 'low';
  taskCount: number;
};

export type ParsedMarkdown = {
  title: string;
  sections: MarkdownSection[];
};

const GOAL_WORDS = /(\bgoals?\b|\btasks?\b|\btodos?\b|\bto-do\b|\bplan\b|\broadmap\b|\bmilestones?\b|\bobjectives?\b|\bchecklist\b)/i;
const CHECKBOX = /^\s*[-*+]\s*\[[ xX]\]\s+/gm;

function parseFrontMatter(text: string): { body: string; title: string } {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return { body: text, title: '' };
  const titleLine = /^title:\s*(.+)$/m.exec(match[1]);
  const title = titleLine ? titleLine[1].trim().replace(/^["']|["']$/g, '') : '';
  return { body: text.slice(match[0].length), title };
}

function countTasks(body: string): number {
  const matches = body.match(CHECKBOX);
  return matches ? matches.length : 0;
}

function toSection(id: string, title: string, body: string): MarkdownSection {
  const cleanBody = body.trim();
  const taskCount = countTasks(cleanBody);
  const headingIsGoal = GOAL_WORDS.test(title);
  const lineCount = cleanBody ? cleanBody.split('\n').filter((line) => line.trim()).length : 0;

  let suggestedKind: MarkdownImportKind = 'note';
  let confidence: MarkdownSection['confidence'] = 'medium';
  if (!cleanBody) {
    suggestedKind = 'skip';
    confidence = 'high';
  } else if (headingIsGoal || taskCount > 0) {
    suggestedKind = 'goal';
    confidence = headingIsGoal || taskCount >= 2 ? 'high' : 'medium';
  } else if (lineCount <= 2 && cleanBody.length < 140) {
    confidence = 'low';
  }

  return { id, title, body: cleanBody, suggestedKind, confidence, taskCount };
}

/**
 * Splits a markdown document into importable sections. Headings become the
 * natural boundaries; a document without headings stays one section.
 */
export function parseMarkdownSections(text: string, fallbackTitle = 'Imported note'): ParsedMarkdown {
  const normalized = String(text || '').replace(/\r\n?/g, '\n');
  const { body, title: frontTitle } = parseFrontMatter(normalized);
  const lines = body.split('\n');

  const sections: MarkdownSection[] = [];
  let currentTitle = '';
  let currentLines: string[] = [];
  let index = 0;

  const flush = () => {
    const content = currentLines.join('\n').trim();
    if (!currentTitle && !content) return;
    const heading = currentTitle || (sections.length === 0 ? frontTitle || fallbackTitle : `Section ${sections.length + 1}`);
    sections.push(toSection(`section-${index}`, heading, content));
    index += 1;
  };

  for (const line of lines) {
    const headingMatch = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (headingMatch) {
      flush();
      currentTitle = headingMatch[2].trim();
      currentLines = [];
      continue;
    }
    currentLines.push(line);
  }
  flush();

  const meaningful = sections.filter((section) => section.title || section.body);
  return {
    title: frontTitle || meaningful[0]?.title || fallbackTitle,
    sections: meaningful,
  };
}

export function stripTaskMarkers(body: string): string {
  return body
    .replace(/^\s*[-*+]\s*\[[ xX]\]\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .trim();
}

export function completedTaskCount(body: string): number {
  const matches = body.match(/^\s*[-*+]\s*\[[xX]\]\s+/gm);
  return matches ? matches.length : 0;
}
