import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listEvents_handler,
  __serverFn_createEvent_validator,
  __serverFn_createEvent_handler,
  __serverFn_deleteEvent_validator,
  __serverFn_deleteEvent_handler,
  __serverFn_getEvent_validator,
  __serverFn_getEvent_handler,
  __serverFn_updateEvent_validator,
  __serverFn_updateEvent_handler,
  __serverFn_setEventPublic_validator,
  __serverFn_setEventPublic_handler,
  __serverFn_getPublicEvent_validator,
  __serverFn_getPublicEvent_handler,
  __serverFn_setEventReminderEnabled_validator,
  __serverFn_setEventReminderEnabled_handler,
} from './events.server'

export type {
  EventItem,
  PublicEvent,
} from './events.server'

export const listEvents = createServerFn({ method: 'GET' }).handler(__serverFn_listEvents_handler)
export const createEvent = createServerFn({ method: 'POST' }).validator(__serverFn_createEvent_validator).handler(__serverFn_createEvent_handler)
export const deleteEvent = createServerFn({ method: 'POST' }).validator(__serverFn_deleteEvent_validator).handler(__serverFn_deleteEvent_handler)
export const getEvent = createServerFn({ method: 'GET' }).validator(__serverFn_getEvent_validator).handler(__serverFn_getEvent_handler)
export const updateEvent = createServerFn({ method: 'POST' }).validator(__serverFn_updateEvent_validator).handler(__serverFn_updateEvent_handler)
export const setEventPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setEventPublic_validator).handler(__serverFn_setEventPublic_handler)
export const getPublicEvent = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicEvent_validator).handler(__serverFn_getPublicEvent_handler)
export const setEventReminderEnabled = createServerFn({ method: 'POST' }).validator(__serverFn_setEventReminderEnabled_validator).handler(__serverFn_setEventReminderEnabled_handler)
