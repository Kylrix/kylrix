import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listGoals_handler,
  __serverFn_createGoal_validator,
  __serverFn_createGoal_handler,
  __serverFn_updateGoalStatus_validator,
  __serverFn_updateGoalStatus_handler,
  __serverFn_deleteGoal_validator,
  __serverFn_deleteGoal_handler,
  __serverFn_getGoal_validator,
  __serverFn_getGoal_handler,
  __serverFn_updateGoal_validator,
  __serverFn_updateGoal_handler,
  __serverFn_setGoalPublic_validator,
  __serverFn_setGoalPublic_handler,
  __serverFn_getPublicGoal_validator,
  __serverFn_getPublicGoal_handler,
  __serverFn_setGoalReminderEnabled_validator,
  __serverFn_setGoalReminderEnabled_handler,
} from './goals.server'

export type {
  GoalStatus,
  Goal,
  PublicGoal,
} from './goals.server'

export const listGoals = createServerFn({ method: 'GET' }).handler(__serverFn_listGoals_handler)
export const createGoal = createServerFn({ method: 'POST' }).validator(__serverFn_createGoal_validator).handler(__serverFn_createGoal_handler)
export const updateGoalStatus = createServerFn({ method: 'POST' }).validator(__serverFn_updateGoalStatus_validator).handler(__serverFn_updateGoalStatus_handler)
export const deleteGoal = createServerFn({ method: 'POST' }).validator(__serverFn_deleteGoal_validator).handler(__serverFn_deleteGoal_handler)
export const getGoal = createServerFn({ method: 'GET' }).validator(__serverFn_getGoal_validator).handler(__serverFn_getGoal_handler)
export const updateGoal = createServerFn({ method: 'POST' }).validator(__serverFn_updateGoal_validator).handler(__serverFn_updateGoal_handler)
export const setGoalPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setGoalPublic_validator).handler(__serverFn_setGoalPublic_handler)
export const getPublicGoal = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicGoal_validator).handler(__serverFn_getPublicGoal_handler)
export const setGoalReminderEnabled = createServerFn({ method: 'POST' }).validator(__serverFn_setGoalReminderEnabled_validator).handler(__serverFn_setGoalReminderEnabled_handler)
