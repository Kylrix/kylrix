import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_moveObjectToWorkspace_validator,
  __serverFn_moveObjectToWorkspace_handler,
} from './move.server'

export type {
  CanonicalObjectKind,
  PreparedVaultMove,
  PreparedTotpMove,
  MoveObjectInput,
  MoveObjectResult,
} from './move.server'

export const moveObjectToWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_moveObjectToWorkspace_validator).handler(__serverFn_moveObjectToWorkspace_handler)
