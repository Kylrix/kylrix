import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_getAdminGate_handler,
  __serverFn_getAdminStats_handler,
  __serverFn_listAdminUsers_validator,
  __serverFn_listAdminUsers_handler,
  __serverFn_listAdminCoupons_handler,
  __serverFn_createAdminCoupon_validator,
  __serverFn_createAdminCoupon_handler,
  __serverFn_revokeAdminCoupon_validator,
  __serverFn_revokeAdminCoupon_handler,
  __serverFn_deleteAdminCoupon_validator,
  __serverFn_deleteAdminCoupon_handler,
  __serverFn_getAdminAuditLogs_validator,
  __serverFn_getAdminAuditLogs_handler,
  __serverFn_sendAdminEmails_validator,
  __serverFn_sendAdminEmails_handler,
  __serverFn_getSealKeyStatus_handler,
  __serverFn_getAdminBillingOverview_validator,
  __serverFn_getAdminBillingOverview_handler,
  __serverFn_generateAdminExport_validator,
  __serverFn_generateAdminExport_handler,
  __serverFn_generateAdminDocument_validator,
  __serverFn_generateAdminDocument_handler,
  __serverFn_runAdminAiAnalysis_validator,
  __serverFn_runAdminAiAnalysis_handler,
} from './admin.server'

export type {
  AdminSession,
  AdminGateResult,
  AdminAnalyticsDay,
  AdminStats,
  AdminUserRow,
  AdminUserListResult,
  AdminCouponRow,
  AdminAuditEntry,
  SealKeyStatus,
  AdminBillingTransaction,
  AdminWebhookRow,
  AdminBillingSummary,
  AdminBillingOverview,
  AdminExportKind,
  AdminExportFormat,
  AdminExportResult,
  AdminDocumentKind,
  AdminDocumentResult,
  AdminAiResult,
  AdminOperation,
} from './admin.server'

export const getAdminGate = createServerFn({ method: 'GET' }).handler(__serverFn_getAdminGate_handler)
export const getAdminStats = createServerFn({ method: 'GET' }).handler(__serverFn_getAdminStats_handler)
export const listAdminUsers = createServerFn({ method: 'POST' }).validator(__serverFn_listAdminUsers_validator).handler(__serverFn_listAdminUsers_handler)
export const listAdminCoupons = createServerFn({ method: 'GET' }).handler(__serverFn_listAdminCoupons_handler)
export const createAdminCoupon = createServerFn({ method: 'POST' }).validator(__serverFn_createAdminCoupon_validator).handler(__serverFn_createAdminCoupon_handler)
export const revokeAdminCoupon = createServerFn({ method: 'POST' }).validator(__serverFn_revokeAdminCoupon_validator).handler(__serverFn_revokeAdminCoupon_handler)
export const deleteAdminCoupon = createServerFn({ method: 'POST' }).validator(__serverFn_deleteAdminCoupon_validator).handler(__serverFn_deleteAdminCoupon_handler)
export const getAdminAuditLogs = createServerFn({ method: 'POST' }).validator(__serverFn_getAdminAuditLogs_validator).handler(__serverFn_getAdminAuditLogs_handler)
export const sendAdminEmails = createServerFn({ method: 'POST' }).validator(__serverFn_sendAdminEmails_validator).handler(__serverFn_sendAdminEmails_handler)
export const getSealKeyStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getSealKeyStatus_handler)
export const getAdminBillingOverview = createServerFn({ method: 'POST' }).validator(__serverFn_getAdminBillingOverview_validator).handler(__serverFn_getAdminBillingOverview_handler)
export const generateAdminExport = createServerFn({ method: 'POST' }).validator(__serverFn_generateAdminExport_validator).handler(__serverFn_generateAdminExport_handler)
export const generateAdminDocument = createServerFn({ method: 'POST' }).validator(__serverFn_generateAdminDocument_validator).handler(__serverFn_generateAdminDocument_handler)
export const runAdminAiAnalysis = createServerFn({ method: 'POST' }).validator(__serverFn_runAdminAiAnalysis_validator).handler(__serverFn_runAdminAiAnalysis_handler)
