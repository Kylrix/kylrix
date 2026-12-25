import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listAgentSessions_handler,
  __serverFn_listAgentMessages_validator,
  __serverFn_listAgentMessages_handler,
  __serverFn_postAgentMessage_validator,
  __serverFn_postAgentMessage_handler,
  __serverFn_runAgentTurn_validator,
  __serverFn_runAgentTurn_handler,
  __serverFn_getAgentSession_validator,
  __serverFn_getAgentSession_handler,
  __serverFn_createAgentSession_validator,
  __serverFn_createAgentSession_handler,
  __serverFn_updateAgentSession_validator,
  __serverFn_updateAgentSession_handler,
  __serverFn_setAgentSessionPublic_validator,
  __serverFn_setAgentSessionPublic_handler,
  __serverFn_getPublicAgentSession_validator,
  __serverFn_getPublicAgentSession_handler,
  __serverFn_setAgentMessagePublic_validator,
  __serverFn_setAgentMessagePublic_handler,
  __serverFn_getPublicAgentMessage_validator,
  __serverFn_getPublicAgentMessage_handler,
  __serverFn_deleteAgentSession_validator,
  __serverFn_deleteAgentSession_handler,
  __serverFn_getAgentSessionHandoff_validator,
  __serverFn_getAgentSessionHandoff_handler,
  __serverFn_addAgentCheckpoint_validator,
  __serverFn_addAgentCheckpoint_handler,
} from './agents.server'

export type {
  AgentSession,
  AgentMessage,
  PublicAgentSession,
  PublicAgentMessage,
  AgentSessionHandoff,
} from './agents.server'

export const listAgentSessions = createServerFn({ method: 'GET' }).handler(__serverFn_listAgentSessions_handler)
export const listAgentMessages = createServerFn({ method: 'GET' }).validator(__serverFn_listAgentMessages_validator).handler(__serverFn_listAgentMessages_handler)
export const postAgentMessage = createServerFn({ method: 'POST' }).validator(__serverFn_postAgentMessage_validator).handler(__serverFn_postAgentMessage_handler)
export const runAgentTurn = createServerFn({ method: 'POST' }).validator(__serverFn_runAgentTurn_validator).handler(__serverFn_runAgentTurn_handler)
export const getAgentSession = createServerFn({ method: 'GET' }).validator(__serverFn_getAgentSession_validator).handler(__serverFn_getAgentSession_handler)
export const createAgentSession = createServerFn({ method: 'POST' }).validator(__serverFn_createAgentSession_validator).handler(__serverFn_createAgentSession_handler)
export const updateAgentSession = createServerFn({ method: 'POST' }).validator(__serverFn_updateAgentSession_validator).handler(__serverFn_updateAgentSession_handler)
export const setAgentSessionPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setAgentSessionPublic_validator).handler(__serverFn_setAgentSessionPublic_handler)
export const getPublicAgentSession = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicAgentSession_validator).handler(__serverFn_getPublicAgentSession_handler)
export const setAgentMessagePublic = createServerFn({ method: 'POST' }).validator(__serverFn_setAgentMessagePublic_validator).handler(__serverFn_setAgentMessagePublic_handler)
export const getPublicAgentMessage = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicAgentMessage_validator).handler(__serverFn_getPublicAgentMessage_handler)
export const deleteAgentSession = createServerFn({ method: 'POST' }).validator(__serverFn_deleteAgentSession_validator).handler(__serverFn_deleteAgentSession_handler)
export const getAgentSessionHandoff = createServerFn({ method: 'GET' }).validator(__serverFn_getAgentSessionHandoff_validator).handler(__serverFn_getAgentSessionHandoff_handler)
export const addAgentCheckpoint = createServerFn({ method: 'POST' }).validator(__serverFn_addAgentCheckpoint_validator).handler(__serverFn_addAgentCheckpoint_handler)
