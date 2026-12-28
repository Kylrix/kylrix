import { createServerFn } from '@tanstack/react-start'
import { __serverFn_getShellSnapshot_handler } from './shell.server'
import type { ShellSnapshotPayload } from './shell.server'

export type { ShellSnapshotPayload }

export const getShellSnapshot = createServerFn({ method: 'GET' }).handler(
  __serverFn_getShellSnapshot_handler,
)
