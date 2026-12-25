import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_exportAccountData_handler,
  __serverFn_importAccountData_validator,
  __serverFn_importAccountData_handler,
} from './data-transfer.server'

export type {
  AccountExport,
  ImportSummary,
} from './data-transfer.server'

export const exportAccountData = createServerFn({ method: 'GET' }).handler(__serverFn_exportAccountData_handler)
export const importAccountData = createServerFn({ method: 'POST' }).validator(__serverFn_importAccountData_validator).handler(__serverFn_importAccountData_handler)
