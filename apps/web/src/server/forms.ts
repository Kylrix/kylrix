import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listForms_handler,
  __serverFn_createForm_validator,
  __serverFn_createForm_handler,
  __serverFn_getFormDetail_validator,
  __serverFn_getFormDetail_handler,
  __serverFn_listFormResponses_validator,
  __serverFn_listFormResponses_handler,
  __serverFn_getFormResponse_validator,
  __serverFn_getFormResponse_handler,
  __serverFn_deleteForm_validator,
  __serverFn_deleteForm_handler,
  __serverFn_setFormPublished_validator,
  __serverFn_setFormPublished_handler,
  __serverFn_setFormPublic_validator,
  __serverFn_setFormPublic_handler,
  __serverFn_updateForm_validator,
  __serverFn_updateForm_handler,
  __serverFn_setFormClosed_validator,
  __serverFn_setFormClosed_handler,
  __serverFn_getPublicForm_validator,
  __serverFn_getPublicForm_handler,
  __serverFn_getPublicFormSubmission_validator,
  __serverFn_getPublicFormSubmission_handler,
  __serverFn_submitFormResponse_validator,
  __serverFn_submitFormResponse_handler,
} from './forms.server'

export type {
  Form,
  FormField,
  FormDetail,
  FormResponse,
  FormFieldInput,
  PublicForm,
  PublicFormSubmission,
  PollResults,
} from './forms.server'

export const listForms = createServerFn({ method: 'GET' }).handler(__serverFn_listForms_handler)
export const createForm = createServerFn({ method: 'POST' }).validator(__serverFn_createForm_validator).handler(__serverFn_createForm_handler)
export const getFormDetail = createServerFn({ method: 'GET' }).validator(__serverFn_getFormDetail_validator).handler(__serverFn_getFormDetail_handler)
export const listFormResponses = createServerFn({ method: 'GET' }).validator(__serverFn_listFormResponses_validator).handler(__serverFn_listFormResponses_handler)
export const getFormResponse = createServerFn({ method: 'GET' }).validator(__serverFn_getFormResponse_validator).handler(__serverFn_getFormResponse_handler)
export const deleteForm = createServerFn({ method: 'POST' }).validator(__serverFn_deleteForm_validator).handler(__serverFn_deleteForm_handler)
export const setFormPublished = createServerFn({ method: 'POST' }).validator(__serverFn_setFormPublished_validator).handler(__serverFn_setFormPublished_handler)
export const setFormPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setFormPublic_validator).handler(__serverFn_setFormPublic_handler)
export const updateForm = createServerFn({ method: 'POST' }).validator(__serverFn_updateForm_validator).handler(__serverFn_updateForm_handler)
export const setFormClosed = createServerFn({ method: 'POST' }).validator(__serverFn_setFormClosed_validator).handler(__serverFn_setFormClosed_handler)
export const getPublicForm = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicForm_validator).handler(__serverFn_getPublicForm_handler)
export const getPublicFormSubmission = createServerFn({ method: 'POST' }).validator(__serverFn_getPublicFormSubmission_validator).handler(__serverFn_getPublicFormSubmission_handler)
export const submitFormResponse = createServerFn({ method: 'POST' }).validator(__serverFn_submitFormResponse_validator).handler(__serverFn_submitFormResponse_handler)
