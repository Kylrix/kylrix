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
  __serverFn_listAdminEmailTemplates_handler,
  __serverFn_createAdminEmailTemplate_validator,
  __serverFn_createAdminEmailTemplate_handler,
  __serverFn_updateAdminEmailTemplate_validator,
  __serverFn_updateAdminEmailTemplate_handler,
  __serverFn_deleteAdminEmailTemplate_validator,
  __serverFn_deleteAdminEmailTemplate_handler,
  __serverFn_listAdminEmailRecipients_validator,
  __serverFn_listAdminEmailRecipients_handler,
  __serverFn_getAdminEmailLoopsStatus_handler,
  __serverFn_createAdminEmailList_validator,
  __serverFn_createAdminEmailList_handler,
  __serverFn_syncAdminEmailContacts_validator,
  __serverFn_syncAdminEmailContacts_handler,
  __serverFn_prepareAdminEmailCampaign_validator,
  __serverFn_prepareAdminEmailCampaign_handler,
  __serverFn_syncAdminEmailCampaign_validator,
  __serverFn_syncAdminEmailCampaign_handler,
  __serverFn_renderAdminEmailCampaign_validator,
  __serverFn_renderAdminEmailCampaign_handler,
  __serverFn_previewAdminEmailCampaign_validator,
  __serverFn_previewAdminEmailCampaign_handler,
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
  AdminEmailUsernameSource,
  AdminEmailRecipientIdentity,
  AdminEmailTemplate,
  AdminEmailTemplateDraft,
  AdminEmailRecipient,
  AdminEmailRecipientList,
  AdminEmailMailingList,
  AdminEmailContactProperty,
  AdminEmailLoopsStatus,
  AdminEmailContactSyncEntry,
  AdminEmailContactSyncResult,
  AdminEmailCampaignPrepareResult,
  AdminEmailCampaignSyncResult,
  AdminEmailCampaignRenderResult,
  AdminEmailCampaignPreviewResult,
  AdminEmailTemplateDeleteResult,
} from '../lib/admin-email'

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
export const listAdminEmailTemplates = createServerFn({ method: 'GET' }).handler(__serverFn_listAdminEmailTemplates_handler)
export const createAdminEmailTemplate = createServerFn({ method: 'POST' }).validator(__serverFn_createAdminEmailTemplate_validator).handler(__serverFn_createAdminEmailTemplate_handler)
export const updateAdminEmailTemplate = createServerFn({ method: 'POST' }).validator(__serverFn_updateAdminEmailTemplate_validator).handler(__serverFn_updateAdminEmailTemplate_handler)
export const deleteAdminEmailTemplate = createServerFn({ method: 'POST' }).validator(__serverFn_deleteAdminEmailTemplate_validator).handler(__serverFn_deleteAdminEmailTemplate_handler)
export const listAdminEmailRecipients = createServerFn({ method: 'POST' }).validator(__serverFn_listAdminEmailRecipients_validator).handler(__serverFn_listAdminEmailRecipients_handler)
export const getAdminEmailLoopsStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getAdminEmailLoopsStatus_handler)
export const createAdminEmailList = createServerFn({ method: 'POST' }).validator(__serverFn_createAdminEmailList_validator).handler(__serverFn_createAdminEmailList_handler)
export const syncAdminEmailContacts = createServerFn({ method: 'POST' }).validator(__serverFn_syncAdminEmailContacts_validator).handler(__serverFn_syncAdminEmailContacts_handler)
export const prepareAdminEmailCampaign = createServerFn({ method: 'POST' }).validator(__serverFn_prepareAdminEmailCampaign_validator).handler(__serverFn_prepareAdminEmailCampaign_handler)
export const syncAdminEmailCampaign = createServerFn({ method: 'POST' }).validator(__serverFn_syncAdminEmailCampaign_validator).handler(__serverFn_syncAdminEmailCampaign_handler)
export const renderAdminEmailCampaign = createServerFn({ method: 'POST' }).validator(__serverFn_renderAdminEmailCampaign_validator).handler(__serverFn_renderAdminEmailCampaign_handler)
export const previewAdminEmailCampaign = createServerFn({ method: 'POST' }).validator(__serverFn_previewAdminEmailCampaign_validator).handler(__serverFn_previewAdminEmailCampaign_handler)
export const getSealKeyStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getSealKeyStatus_handler)
export const getAdminBillingOverview = createServerFn({ method: 'POST' }).validator(__serverFn_getAdminBillingOverview_validator).handler(__serverFn_getAdminBillingOverview_handler)
export const generateAdminExport = createServerFn({ method: 'POST' }).validator(__serverFn_generateAdminExport_validator).handler(__serverFn_generateAdminExport_handler)
export const generateAdminDocument = createServerFn({ method: 'POST' }).validator(__serverFn_generateAdminDocument_validator).handler(__serverFn_generateAdminDocument_handler)
export const runAdminAiAnalysis = createServerFn({ method: 'POST' }).validator(__serverFn_runAdminAiAnalysis_validator).handler(__serverFn_runAdminAiAnalysis_handler)
