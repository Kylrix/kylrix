import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listIdeas_handler,
  __serverFn_createIdea_validator,
  __serverFn_createIdea_handler,
  __serverFn_getIdea_validator,
  __serverFn_getIdea_handler,
  __serverFn_updateIdea_validator,
  __serverFn_updateIdea_handler,
  __serverFn_deleteIdea_validator,
  __serverFn_deleteIdea_handler,
} from './ideas.server'

export type {
  Idea,
} from './ideas.server'

export const listIdeas = createServerFn({ method: 'GET' }).handler(__serverFn_listIdeas_handler)
export const createIdea = createServerFn({ method: 'POST' }).validator(__serverFn_createIdea_validator).handler(__serverFn_createIdea_handler)
export const getIdea = createServerFn({ method: 'GET' }).validator(__serverFn_getIdea_validator).handler(__serverFn_getIdea_handler)
export const updateIdea = createServerFn({ method: 'POST' }).validator(__serverFn_updateIdea_validator).handler(__serverFn_updateIdea_handler)
export const deleteIdea = createServerFn({ method: 'POST' }).validator(__serverFn_deleteIdea_validator).handler(__serverFn_deleteIdea_handler)
