import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listFlows_handler,
  __serverFn_getFlow_validator,
  __serverFn_getFlow_handler,
  __serverFn_getPublicFlow_validator,
  __serverFn_getPublicFlow_handler,
  __serverFn_createFlow_validator,
  __serverFn_createFlow_handler,
  __serverFn_updateFlow_validator,
  __serverFn_updateFlow_handler,
  __serverFn_deleteFlow_validator,
  __serverFn_deleteFlow_handler,
  __serverFn_setFlowPublic_validator,
  __serverFn_setFlowPublic_handler,
  __serverFn_listInstalledFlowIds_handler,
  __serverFn_getFlowActivation_validator,
  __serverFn_getFlowActivation_handler,
  __serverFn_installFlow_validator,
  __serverFn_installFlow_handler,
  __serverFn_uninstallFlow_validator,
  __serverFn_uninstallFlow_handler,
  __serverFn_updateFlowActivation_validator,
  __serverFn_updateFlowActivation_handler,
  __serverFn_runFlowNow_validator,
  __serverFn_runFlowNow_handler,
  __serverFn_listFlowRuns_validator,
  __serverFn_listFlowRuns_handler,
  __serverFn_listSharedFlows_handler,
  __serverFn_installSharedFlow_validator,
  __serverFn_installSharedFlow_handler,
  __serverFn_uninstallSharedFlow_validator,
  __serverFn_uninstallSharedFlow_handler,
  __serverFn_getObjectFlows_validator,
  __serverFn_getObjectFlows_handler,
  __serverFn_setObjectFlowEnabled_validator,
  __serverFn_setObjectFlowEnabled_handler,
} from './flows.server'

export type {
  Flow,
  FlowStep,
  FlowDetail,
  FlowPatch,
  FlowActivation,
  FlowRun,
  ObjectFlowToggle,
} from './flows.server'

export const listFlows = createServerFn({ method: 'GET' }).handler(__serverFn_listFlows_handler)
export const getFlow = createServerFn({ method: 'GET' }).validator(__serverFn_getFlow_validator).handler(__serverFn_getFlow_handler)
export const getPublicFlow = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicFlow_validator).handler(__serverFn_getPublicFlow_handler)
export const createFlow = createServerFn({ method: 'POST' }).validator(__serverFn_createFlow_validator).handler(__serverFn_createFlow_handler)
export const updateFlow = createServerFn({ method: 'POST' }).validator(__serverFn_updateFlow_validator).handler(__serverFn_updateFlow_handler)
export const deleteFlow = createServerFn({ method: 'POST' }).validator(__serverFn_deleteFlow_validator).handler(__serverFn_deleteFlow_handler)
export const setFlowPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setFlowPublic_validator).handler(__serverFn_setFlowPublic_handler)
export const listInstalledFlowIds = createServerFn({ method: 'GET' }).handler(__serverFn_listInstalledFlowIds_handler)
export const getFlowActivation = createServerFn({ method: 'GET' }).validator(__serverFn_getFlowActivation_validator).handler(__serverFn_getFlowActivation_handler)
export const installFlow = createServerFn({ method: 'POST' }).validator(__serverFn_installFlow_validator).handler(__serverFn_installFlow_handler)
export const uninstallFlow = createServerFn({ method: 'POST' }).validator(__serverFn_uninstallFlow_validator).handler(__serverFn_uninstallFlow_handler)
export const updateFlowActivation = createServerFn({ method: 'POST' }).validator(__serverFn_updateFlowActivation_validator).handler(__serverFn_updateFlowActivation_handler)
export const runFlowNow = createServerFn({ method: 'POST' }).validator(__serverFn_runFlowNow_validator).handler(__serverFn_runFlowNow_handler)
export const listFlowRuns = createServerFn({ method: 'GET' }).validator(__serverFn_listFlowRuns_validator).handler(__serverFn_listFlowRuns_handler)
export const listSharedFlows = createServerFn({ method: 'GET' }).handler(__serverFn_listSharedFlows_handler)
export const installSharedFlow = createServerFn({ method: 'POST' }).validator(__serverFn_installSharedFlow_validator).handler(__serverFn_installSharedFlow_handler)
export const uninstallSharedFlow = createServerFn({ method: 'POST' }).validator(__serverFn_uninstallSharedFlow_validator).handler(__serverFn_uninstallSharedFlow_handler)
export const getObjectFlows = createServerFn({ method: 'GET' }).validator(__serverFn_getObjectFlows_validator).handler(__serverFn_getObjectFlows_handler)
export const setObjectFlowEnabled = createServerFn({ method: 'POST' }).validator(__serverFn_setObjectFlowEnabled_validator).handler(__serverFn_setObjectFlowEnabled_handler)
