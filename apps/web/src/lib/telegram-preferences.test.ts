import { describe, expect, it } from 'vitest'
import {
  defaultTelegramNotificationPreferences,
  parseTelegramNotificationPreferences,
  resolveTelegramAction,
  shouldDeliverTelegramNotification,
} from './telegram-preferences'

describe('parseTelegramNotificationPreferences', () => {
  it('returns defaults for missing or invalid input', () => {
    expect(parseTelegramNotificationPreferences(null)).toEqual(
      defaultTelegramNotificationPreferences(),
    )
    expect(parseTelegramNotificationPreferences('bad')).toEqual(
      defaultTelegramNotificationPreferences(),
    )
  })

  it('keeps explicit booleans and filters watched resource ids', () => {
    const parsed = parseTelegramNotificationPreferences({
      enabled: false,
      actions: { invites: false, messages: true, mentions: 'yes' },
      objects: { note: false, task: true, event: 1 },
      watchedResourceIds: [' r1 ', '', 42, null],
    })
    expect(parsed.enabled).toBe(false)
    expect(parsed.actions).toMatchObject({ invites: false, messages: true, mentions: true })
    expect(parsed.objects).toMatchObject({ note: false, task: true, event: true })
    expect(parsed.watchedResourceIds).toEqual(['r1', '42'])
  })

  it('normalizes full explicit preferences and missing collections', () => {
    const explicit = parseTelegramNotificationPreferences({
      enabled: true,
      actions: {
        invites: false,
        calls: false,
        messages: false,
        mentions: false,
        task_updates: false,
        general: false,
      },
      objects: {
        note: false,
        project: false,
        task: false,
        secret: false,
        totp: false,
        call: false,
        huddle: false,
        event: false,
        form: false,
      },
      watchedResourceIds: 'not-an-array',
    })
    expect(explicit.enabled).toBe(true)
    expect(Object.values(explicit.actions)).toEqual([false, false, false, false, false, false])
    expect(Object.values(explicit.objects)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ])
    expect(explicit.watchedResourceIds).toEqual([])

    expect(parseTelegramNotificationPreferences({})).toEqual(
      defaultTelegramNotificationPreferences(),
    )
    expect(
      parseTelegramNotificationPreferences({ actions: null, objects: 'bad' }),
    ).toEqual(defaultTelegramNotificationPreferences())
  })
})

describe('resolveTelegramAction', () => {
  it('maps invite, title keywords, resource types and fallback', () => {
    expect(resolveTelegramAction({ type: 'invite' })).toBe('invites')
    expect(resolveTelegramAction({ title: 'Incoming CALL' })).toBe('calls')
    expect(resolveTelegramAction({ title: 'New mention' })).toBe('mentions')
    expect(resolveTelegramAction({ title: 'Chat message' })).toBe('messages')
    expect(resolveTelegramAction({ title: 'Task updated' })).toBe('task_updates')
    expect(resolveTelegramAction({ resourceType: 'goal' })).toBe('task_updates')
    expect(resolveTelegramAction({ resourceType: 'huddle' })).toBe('calls')
    expect(resolveTelegramAction({ resourceType: 'form' })).toBe('general')
    expect(resolveTelegramAction({})).toBe('general')

    for (const resourceType of ['idea', 'workspace', 'credential', 'password', 'vault', 'event']) {
      expect(resolveTelegramAction({ resourceType })).toBe('general')
    }
    expect(resolveTelegramAction({ resourceType: 'totp' })).toBe('general')
    expect(resolveTelegramAction({ resourceType: 'call' })).toBe('calls')
    expect(resolveTelegramAction({ resourceType: 'note' })).toBe('general')
    expect(resolveTelegramAction({ resourceType: 'project' })).toBe('general')
    expect(resolveTelegramAction({ resourceType: 'task' })).toBe('task_updates')
    expect(resolveTelegramAction({ resourceType: 'secret' })).toBe('general')
  })
})

describe('shouldDeliverTelegramNotification', () => {
  it('respects enabled, actions, object type and watch list', () => {
    const prefs = defaultTelegramNotificationPreferences()
    expect(shouldDeliverTelegramNotification(prefs, { action: 'general' })).toBe(true)
    expect(
      shouldDeliverTelegramNotification({ ...prefs, enabled: false }, { action: 'general' }),
    ).toBe(false)
    expect(
      shouldDeliverTelegramNotification(
        { ...prefs, actions: { ...prefs.actions, general: false } },
        { action: 'general' },
      ),
    ).toBe(false)
    expect(
      shouldDeliverTelegramNotification(
        { ...prefs, objects: { ...prefs.objects, form: false } },
        { action: 'general', resourceType: 'form' },
      ),
    ).toBe(false)
    expect(
      shouldDeliverTelegramNotification(
        { ...prefs, watchedResourceIds: ['r1'] },
        { action: 'general', resourceId: 'r1' },
      ),
    ).toBe(true)
    expect(
      shouldDeliverTelegramNotification(
        { ...prefs, watchedResourceIds: ['r1'] },
        { action: 'general', resourceId: 'r2' },
      ),
    ).toBe(false)
    expect(
      shouldDeliverTelegramNotification(
        { ...prefs, watchedResourceIds: ['r1'] },
        { action: 'invites', resourceId: 'r2' },
      ),
    ).toBe(true)
    expect(
      shouldDeliverTelegramNotification(
        { ...prefs, watchedResourceIds: ['r1'] },
        { action: 'general' },
      ),
    ).toBe(true)
  })
})
