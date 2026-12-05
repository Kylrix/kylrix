import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { listScheduledJobs, createScheduledJob, cancelScheduledJob } = vi.hoisted(() => ({
  listScheduledJobs: vi.fn(),
  createScheduledJob: vi.fn(),
  cancelScheduledJob: vi.fn(),
}));

vi.mock('./service', () => ({
  listScheduledJobs: (...args: any[]) => listScheduledJobs(...args),
  createScheduledJob: (...args: any[]) => createScheduledJob(...args),
  cancelScheduledJob: (...args: any[]) => cancelScheduledJob(...args),
}));

import { syncGoalReminder } from './reminders';

const NOW = Date.parse('2026-12-05T12:00:00.000Z');
const IN_ONE_HOUR = new Date(NOW + 60 * 60 * 1000).toISOString();

function metaFrom(result: { metadata?: string }) {
  return result.metadata ? JSON.parse(result.metadata) : {};
}

describe('syncGoalReminder', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    listScheduledJobs.mockReset().mockResolvedValue([]);
    createScheduledJob.mockReset().mockImplementation(async (input: any) => ({
      id: 'job-1',
      userId: input.userId,
      toolId: input.toolId,
      params: input.params,
      status: 'pending',
      nextRunAt: new Date(input.runAt).getTime(),
      intervalSeconds: null,
      attempts: 0,
      maxAttempts: 5,
      leaseUntil: null,
      lastError: null,
      result: null,
      createdAt: NOW,
      updatedAt: NOW,
      completedAt: null,
    }));
    cancelScheduledJob.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('schedules one notify.user job ten minutes before the deadline', async () => {
    const result = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'todo',
    });

    expect(createScheduledJob).toHaveBeenCalledTimes(1);
    const input = createScheduledJob.mock.calls[0][0];
    expect(input.toolId).toBe('notify.user');
    expect(input.params.reminderKey).toBe('goal:goal-1');
    expect(input.params.title).toBe('Goal due soon');
    expect(input.params.body).toContain('Ship cron');
    expect(input.params.body).toMatch(/is due .* UTC\./);
    expect(input.params.ctaText).toBe('Open goal');
    expect(input.params.ctaUrl).toMatch(/^https:\/\/www\.kylrix\.space\/goal\/goal-1$/);
    expect(new Date(input.runAt).getTime()).toBe(Date.parse(IN_ONE_HOUR) - 10 * 60 * 1000);

    const meta = metaFrom(result);
    expect(meta.scheduled).toBe(true);
    expect(meta.reminderJobId).toBe('job-1');
    expect(meta.reminderSource).toBe('auto');
    expect(result.jobId).toBe('job-1');
  });

  it('does not reschedule when the same deadline and title are already tracked', async () => {
    const first = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'todo',
    });
    createScheduledJob.mockClear();

    const second = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'in_progress',
      metadata: first.metadata,
    });

    expect(createScheduledJob).not.toHaveBeenCalled();
    expect(second.jobId).toBe('job-1');
    expect(second.metadata).toBeUndefined();
  });

  it('replaces the reminder when the deadline moves', async () => {
    const first = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'todo',
    });
    createScheduledJob.mockClear();

    const moved = new Date(NOW + 2 * 60 * 60 * 1000).toISOString();
    const second = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: moved,
      status: 'todo',
      metadata: first.metadata,
    });

    expect(createScheduledJob).toHaveBeenCalledTimes(1);
    expect(new Date(createScheduledJob.mock.calls[0][0].runAt).getTime()).toBe(
      Date.parse(moved) - 10 * 60 * 1000,
    );
    expect(metaFrom(second).reminderDueMs).toBe(Date.parse(moved));
  });

  it('cancels the reminder and clears tracking when the goal completes', async () => {
    const first = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'todo',
    });
    listScheduledJobs.mockResolvedValue([
      {
        id: 'job-1',
        toolId: 'notify.user',
        status: 'pending',
        params: { reminderKey: 'goal:goal-1' },
        nextRunAt: NOW,
      },
    ]);

    const result = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'done',
      metadata: first.metadata,
    });

    expect(cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-1');
    const meta = metaFrom(result);
    expect(meta.scheduled).toBe(false);
    expect(meta.reminderJobId).toBeUndefined();
    expect(meta.reminderSource).toBeUndefined();
  });

  it('preserves a manual reminder when a goal has no deadline', async () => {
    const result = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'No deadline',
      dueDate: null,
      status: 'todo',
      metadata: JSON.stringify({ scheduled: true, reminderJobId: 'manual-job' }),
    });

    expect(cancelScheduledJob).not.toHaveBeenCalled();
    expect(createScheduledJob).not.toHaveBeenCalled();
    expect(result).toEqual({ jobId: null, runAt: null });
  });

  it('clears an auto reminder when the deadline is removed', async () => {
    const first = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'todo',
    });
    listScheduledJobs.mockResolvedValue([
      {
        id: 'job-1',
        toolId: 'notify.user',
        status: 'pending',
        params: { reminderKey: 'goal:goal-1' },
        nextRunAt: NOW,
      },
    ]);

    const result = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: null,
      status: 'todo',
      metadata: first.metadata,
    });

    expect(cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-1');
    expect(metaFrom(result).scheduled).toBe(false);
  });

  it('does not hot-loop a reminder for an overdue goal', async () => {
    const result = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Overdue',
      dueDate: new Date(NOW - 60 * 60 * 1000).toISOString(),
      status: 'todo',
    });

    expect(createScheduledJob).not.toHaveBeenCalled();
    expect(result.jobId).toBeNull();
  });

  it('honors the explicit reminder-off flag', async () => {
    const result = await syncGoalReminder({
      userId: 'user-1',
      goalId: 'goal-1',
      title: 'Ship cron',
      dueDate: IN_ONE_HOUR,
      status: 'todo',
      metadata: JSON.stringify({ scheduled: false }),
    });

    expect(createScheduledJob).not.toHaveBeenCalled();
    expect(result.jobId).toBeNull();
  });
});
