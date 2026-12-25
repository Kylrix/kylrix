import { createServerFn } from '@tanstack/react-start'
import {
  __serverFn_addArticleChapter_handler,
  __serverFn_addArticleChapter_validator,
  __serverFn_createFeedItem_handler,
  __serverFn_createFeedItem_validator,
  __serverFn_deleteFeedItem_handler,
  __serverFn_deleteFeedItem_validator,
  __serverFn_getFeedItem_handler,
  __serverFn_getFeedItem_validator,
  __serverFn_listArticleChapters_handler,
  __serverFn_listArticleChapters_validator,
  __serverFn_listPublishableObjects_handler,
  __serverFn_publishObject_handler,
  __serverFn_publishObject_validator,
  __serverFn_readFeed_handler,
  __serverFn_readFeed_validator,
  __serverFn_removeArticleChapter_handler,
  __serverFn_removeArticleChapter_validator,
  __serverFn_reorderArticleChapters_handler,
  __serverFn_reorderArticleChapters_validator,
  __serverFn_unpublishObject_handler,
  __serverFn_unpublishObject_validator,
  __serverFn_updateFeedItem_handler,
  __serverFn_updateFeedItem_validator,
} from './feed.server'

export type {
  ArticleChapter,
  ArticleChapterInput,
  CreateFeedItemInput,
  FeedActorInput,
  FeedAttachmentInput,
  FeedCategory,
  FeedItem,
  FeedObjectSnapshot,
  PublishableObject,
  PublishableObjectKind,
  PublishObjectInput,
  PublicArticle,
  UpdateFeedItemInput,
} from '../lib/feed'

export const readFeed = createServerFn({ method: 'GET' })
  .validator(__serverFn_readFeed_validator)
  .handler(__serverFn_readFeed_handler)
export const getFeedItem = createServerFn({ method: 'GET' })
  .validator(__serverFn_getFeedItem_validator)
  .handler(__serverFn_getFeedItem_handler)
export const createFeedItem = createServerFn({ method: 'POST' })
  .validator(__serverFn_createFeedItem_validator)
  .handler(__serverFn_createFeedItem_handler)
export const updateFeedItem = createServerFn({ method: 'POST' })
  .validator(__serverFn_updateFeedItem_validator)
  .handler(__serverFn_updateFeedItem_handler)
export const deleteFeedItem = createServerFn({ method: 'POST' })
  .validator(__serverFn_deleteFeedItem_validator)
  .handler(__serverFn_deleteFeedItem_handler)
export const listPublishableObjects = createServerFn({ method: 'GET' }).handler(
  __serverFn_listPublishableObjects_handler,
)
export const publishObject = createServerFn({ method: 'POST' })
  .validator(__serverFn_publishObject_validator)
  .handler(__serverFn_publishObject_handler)
export const unpublishObject = createServerFn({ method: 'POST' })
  .validator(__serverFn_unpublishObject_validator)
  .handler(__serverFn_unpublishObject_handler)
export const listArticleChapters = createServerFn({ method: 'GET' })
  .validator(__serverFn_listArticleChapters_validator)
  .handler(__serverFn_listArticleChapters_handler)
export const addArticleChapter = createServerFn({ method: 'POST' })
  .validator(__serverFn_addArticleChapter_validator)
  .handler(__serverFn_addArticleChapter_handler)
export const removeArticleChapter = createServerFn({ method: 'POST' })
  .validator(__serverFn_removeArticleChapter_validator)
  .handler(__serverFn_removeArticleChapter_handler)
export const reorderArticleChapters = createServerFn({ method: 'POST' })
  .validator(__serverFn_reorderArticleChapters_validator)
  .handler(__serverFn_reorderArticleChapters_handler)
