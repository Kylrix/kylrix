/** Non-column goal/task fields persisted inside goals.metadata JSON. */
export const GOAL_META_KEYS = [
  'parentTaskId', 'startDate', 'estimatedTime', 'actualTime', 'recurrence',
  'isArchived', 'isPinned', 'isPublic', 'isGuest', 'discussionId', 'isLocked',
  'linkedNotes', 'linkedEvents', 'linkedMeetings', 'linkedCalendarEvents',
  'scheduled', 'isAgentic', 'dek', 'subtasks', 'comments', 'attachments',
  'reminders', 'timeEntries', 'assigneeIds', 'position', 'labels',
] as const;

export function buildGoalMetadata(data: any): Record<string, any> | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const out: Record<string, any> = {};
  for (const key of GOAL_META_KEYS) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function parseGoalMetadata(value: any): Record<string, any> {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
