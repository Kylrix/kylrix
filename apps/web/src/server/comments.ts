import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_listNoteComments_validator,
  __serverFn_listNoteComments_handler,
  __serverFn_addNoteComment_validator,
  __serverFn_addNoteComment_handler,
  __serverFn_listObjectComments_validator,
  __serverFn_listObjectComments_handler,
  __serverFn_addObjectComment_validator,
  __serverFn_addObjectComment_handler,
} from './comments.server'

export type {
  NoteComment,
  CommentTargetType,
} from './comments.server'

export const listNoteComments = createServerFn({ method: 'GET' }).validator(__serverFn_listNoteComments_validator).handler(__serverFn_listNoteComments_handler)
export const addNoteComment = createServerFn({ method: 'POST' }).validator(__serverFn_addNoteComment_validator).handler(__serverFn_addNoteComment_handler)
export const listObjectComments = createServerFn({ method: 'GET' }).validator(__serverFn_listObjectComments_validator).handler(__serverFn_listObjectComments_handler)
export const addObjectComment = createServerFn({ method: 'POST' }).validator(__serverFn_addObjectComment_validator).handler(__serverFn_addObjectComment_handler)
