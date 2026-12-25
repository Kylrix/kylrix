import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getDiscordStatus_handler,
  __serverFn_disconnectDiscordConnection_validator,
  __serverFn_disconnectDiscordConnection_handler,
} from './discord-status.server'

export type {
  DiscordConnection,
  DiscordStatus,
} from './discord-status.server'

export const getDiscordStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getDiscordStatus_handler)
export const disconnectDiscordConnection = createServerFn({ method: 'POST' }).validator(__serverFn_disconnectDiscordConnection_validator).handler(__serverFn_disconnectDiscordConnection_handler)
