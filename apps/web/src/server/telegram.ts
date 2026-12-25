import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getTelegramStatus_handler,
  __serverFn_initializeTelegramConnection_validator,
  __serverFn_initializeTelegramConnection_handler,
  __serverFn_disconnectTelegram_handler,
  __serverFn_syncTelegramBotCommands_handler,
  __serverFn_getTelegramNotificationPreferences_handler,
  __serverFn_updateTelegramNotificationPreferences_validator,
  __serverFn_updateTelegramNotificationPreferences_handler,
} from './telegram.server'

export type {
  TelegramDispatchContext,
  TelegramStatus,
  InitializeTelegramResult,
  TelegramNotificationPreferencesResult,
} from './telegram.server'

export const getTelegramStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getTelegramStatus_handler)
export const initializeTelegramConnection = createServerFn({ method: 'POST' }).validator(__serverFn_initializeTelegramConnection_validator).handler(__serverFn_initializeTelegramConnection_handler)
export const disconnectTelegram = createServerFn({ method: 'POST' }).handler(__serverFn_disconnectTelegram_handler)
export const syncTelegramBotCommands = createServerFn({ method: 'POST' }).handler(__serverFn_syncTelegramBotCommands_handler)
export const getTelegramNotificationPreferences = createServerFn({
  method: 'GET',
}).handler(__serverFn_getTelegramNotificationPreferences_handler)
export const updateTelegramNotificationPreferences = createServerFn({ method: 'POST' }).validator(__serverFn_updateTelegramNotificationPreferences_validator).handler(__serverFn_updateTelegramNotificationPreferences_handler)
