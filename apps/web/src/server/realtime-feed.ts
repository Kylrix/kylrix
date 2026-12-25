import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getRealtimeAuth_handler,
  __serverFn_pollRealtimeEvents_validator,
  __serverFn_pollRealtimeEvents_handler,
} from './realtime-feed.server'

export type {
  PolledRealtimeEvent,
  PollRealtimeResult,
  RealtimeAuth,
} from './realtime-feed.server'

export const getRealtimeAuth = createServerFn({ method: 'GET' }).handler(__serverFn_getRealtimeAuth_handler)
export const pollRealtimeEvents = createServerFn({ method: 'GET' }).validator(__serverFn_pollRealtimeEvents_validator).handler(__serverFn_pollRealtimeEvents_handler)
