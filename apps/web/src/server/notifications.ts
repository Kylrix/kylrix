import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listNotifications_handler,
  __serverFn_countUnreadNotifications_handler,
  __serverFn_markNotificationRead_validator,
  __serverFn_markNotificationRead_handler,
  __serverFn_markAllNotificationsRead_handler,
} from './notifications.server'

export type {
  Notification,
} from './notifications.server'

export const listNotifications = createServerFn({ method: 'GET' }).handler(__serverFn_listNotifications_handler)
export const countUnreadNotifications = createServerFn({ method: 'GET' }).handler(__serverFn_countUnreadNotifications_handler)
export const markNotificationRead = createServerFn({ method: 'POST' }).validator(__serverFn_markNotificationRead_validator).handler(__serverFn_markNotificationRead_handler)
export const markAllNotificationsRead = createServerFn({ method: 'POST' }).handler(__serverFn_markAllNotificationsRead_handler)
