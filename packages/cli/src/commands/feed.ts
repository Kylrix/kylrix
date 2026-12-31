import pc from 'picocolors';
import { getClient, requireAuthClient } from '../client';
import { printError, printJson, printSuccess, printTable } from '../formatter';
import { parseJsonObject } from './_helpers';

type BaseOpts = { url?: string; token?: string; workspace?: string; json?: boolean };

export async function feedListCommand(
  opts: BaseOpts & { limit?: string; category?: string; sourceKind?: string; author?: string; handle?: string },
) {
  try {
    const res = await requireAuthClient(opts).feed.list({
      limit: opts.limit ? parseInt(opts.limit, 10) : undefined,
      category: opts.category,
      sourceKind: opts.sourceKind,
      author: opts.author ?? opts.handle,
    });
    if (opts.json) return printJson(res);
    printTable((res.items || []).map((f: any) => ({
      id: f.id,
      title: f.title || f.content?.slice(0, 40) || '',
      category: f.category || f.sourceKind || '',
      author: f.authorHandle || f.author?.username || '',
      published: f.isPublished ? 'yes' : 'no',
      createdAt: (f.createdAt || '').slice(0, 10),
    })), ['id', 'title', 'category', 'author', 'published', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list feed', err);
    process.exit(1);
  }
}

export async function feedGetCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.get(id);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to get feed item "${id}"`, err);
    process.exit(1);
  }
}

export async function feedPublishCommand(jsonArg: string | undefined, opts: BaseOpts & {
  sourceKind?: string;
  sourceId?: string;
  id?: string;
  category?: string;
  title?: string;
  content?: string;
  kind?: string;
}) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'publish payload') : {};
    if (opts.sourceKind) data.sourceKind = opts.sourceKind;
    if (opts.sourceId) data.sourceId = opts.sourceId;
    if (opts.id) data.id = opts.id;
    if (opts.category) data.category = opts.category;
    if (opts.title) data.title = opts.title;
    if (opts.content) data.content = opts.content;
    if (opts.kind) data.kind = opts.kind;
    const res = await requireAuthClient(opts).feed.publish(data);
    if (opts.json) return printJson(res);
    printSuccess('Published to feed');
  } catch (err: any) {
    printError('Failed to publish to feed', err);
    process.exit(1);
  }
}

export async function feedUnpublishCommand(
  jsonArg: string | undefined,
  opts: BaseOpts & { id?: string; sourceKind?: string; sourceId?: string; feedItemId?: string },
) {
  try {
    const data: Record<string, unknown> = jsonArg ? parseJsonObject(jsonArg, 'unpublish payload') : {};
    if (opts.id) data.id = opts.id;
    if (opts.feedItemId) data.feedItemId = opts.feedItemId;
    if (opts.sourceKind) data.sourceKind = opts.sourceKind;
    if (opts.sourceId) data.sourceId = opts.sourceId;
    const res = await requireAuthClient(opts).feed.unpublish(data);
    if (opts.json) return printJson(res);
    printSuccess('Unpublished from feed');
  } catch (err: any) {
    printError('Failed to unpublish from feed', err);
    process.exit(1);
  }
}

export async function feedPublishableCommand(opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.publishable();
    if (opts.json) return printJson(res);
    const items = Array.isArray(res) ? res : [];
    printTable(items.map((i: any) => ({
      id: i.id,
      kind: i.kind || i.sourceKind || '',
      title: i.title || '',
      createdAt: (i.createdAt || '').slice(0, 10),
    })), ['id', 'kind', 'title', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list publishable objects', err);
    process.exit(1);
  }
}

export async function feedCreateCommand(jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.create(parseJsonObject(jsonArg, 'feed item'));
    if (opts.json) return printJson(res);
    printSuccess(`Created feed item ${(res as any)?.id || ''}`);
  } catch (err: any) {
    printError('Failed to create feed item', err);
    process.exit(1);
  }
}

export async function feedUpdateCommand(id: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.update(id, parseJsonObject(jsonArg, 'feed item'));
    if (opts.json) return printJson(res);
    printSuccess(`Updated feed item ${id}`);
  } catch (err: any) {
    printError(`Failed to update feed item "${id}"`, err);
    process.exit(1);
  }
}

export async function feedDeleteCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.delete(id);
    if (opts.json) return printJson(res);
    printSuccess(`Deleted feed item ${id}`);
  } catch (err: any) {
    printError(`Failed to delete feed item "${id}"`, err);
    process.exit(1);
  }
}

async function feedToggleCommand(action: 'like' | 'repost' | 'save', id: string, opts: BaseOpts, jsonArg?: string) {
  try {
    const client = requireAuthClient(opts);
    const res = action === 'repost'
      ? await client.feed.repost(id, jsonArg ? parseJsonObject(jsonArg, 'repost') : {})
      : action === 'like'
        ? await client.feed.like(id)
        : await client.feed.save(id);
    if (opts.json) return printJson(res);
    printSuccess(`${action === 'like' ? 'Toggled like on' : action === 'repost' ? 'Toggled repost of' : 'Toggled save for'} ${id}`);
  } catch (err: any) {
    printError(`Failed to ${action} feed item`, err);
    process.exit(1);
  }
}

export const feedLikeCommand = (id: string, opts: BaseOpts) => feedToggleCommand('like', id, opts);
export const feedRepostCommand = (id: string, jsonArg: string | undefined, opts: BaseOpts) => feedToggleCommand('repost', id, opts, jsonArg);
export const feedSaveCommand = (id: string, opts: BaseOpts) => feedToggleCommand('save', id, opts);

export async function feedCommentsCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.comments(id);
    if (opts.json) return printJson(res);
    printTable((res.items || []).map((c: any) => ({
      id: c.id,
      author: c.authorHandle || c.userId || '',
      content: c.content || '',
      createdAt: (c.createdAt || '').slice(0, 10),
    })), ['id', 'author', 'content', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list feed comments', err);
    process.exit(1);
  }
}

export async function feedAddCommentCommand(id: string, content: string | undefined, jsonArg: string | undefined, opts: BaseOpts) {
  try {
    const data = jsonArg ? parseJsonObject(jsonArg, 'comment') : { content };
    if (!data.content && content) data.content = content;
    const res = await requireAuthClient(opts).feed.addComment(id, data);
    if (opts.json) return printJson(res);
    printSuccess('Comment added');
  } catch (err: any) {
    printError('Failed to add feed comment', err);
    process.exit(1);
  }
}

export async function feedDeleteCommentCommand(id: string, commentId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).feed.deleteComment(id, commentId);
    if (opts.json) return printJson(res);
    printSuccess(`Deleted comment ${commentId}`);
  } catch (err: any) {
    printError('Failed to delete feed comment', err);
    process.exit(1);
  }
}

export async function feedObjectCommand(action: 'attach' | 'detach', id: string, jsonArg: string, opts: BaseOpts) {
  try {
    const data = parseJsonObject(jsonArg, 'object');
    const client = requireAuthClient(opts);
    const res = action === 'attach' ? await client.feed.attachObject(id, data) : await client.feed.detachObject(id, data);
    if (opts.json) return printJson(res);
    printSuccess(`${action === 'attach' ? 'Attached' : 'Detached'} object on feed item ${id}`);
  } catch (err: any) {
    printError(`Failed to ${action} feed object`, err);
    process.exit(1);
  }
}

// ── Articles ──
export async function articlesListCommand(opts: BaseOpts & { limit?: string; author?: string; handle?: string }) {
  try {
    const res = await requireAuthClient(opts).articles.list({
      limit: opts.limit ? parseInt(opts.limit, 10) : undefined,
      author: opts.author ?? opts.handle,
    });
    if (opts.json) return printJson(res);
    printTable((res.items || []).map((a: any) => ({
      id: a.id,
      title: a.title || '',
      status: a.status || a.isPublished ? 'published' : 'draft',
      createdAt: (a.createdAt || '').slice(0, 10),
    })), ['id', 'title', 'status', 'createdAt']);
  } catch (err: any) {
    printError('Failed to list articles', err);
    process.exit(1);
  }
}

export async function articleGetCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.get(id);
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to get article "${id}"`, err);
    process.exit(1);
  }
}

export async function articleCreateCommand(jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.create(parseJsonObject(jsonArg, 'article'));
    if (opts.json) return printJson(res);
    printSuccess(`Created article ${(res as any)?.id || ''}`);
  } catch (err: any) {
    printError('Failed to create article', err);
    process.exit(1);
  }
}

export async function articleUpdateCommand(id: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.update(id, parseJsonObject(jsonArg, 'article'));
    if (opts.json) return printJson(res);
    printSuccess(`Updated article ${id}`);
  } catch (err: any) {
    printError(`Failed to update article "${id}"`, err);
    process.exit(1);
  }
}

export async function articleDeleteCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.delete(id);
    if (opts.json) return printJson(res);
    printSuccess(`Deleted article ${id}`);
  } catch (err: any) {
    printError(`Failed to delete article "${id}"`, err);
    process.exit(1);
  }
}

export async function articleChaptersCommand(id: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.chapters(id);
    if (opts.json) return printJson(res);
    printTable((res.items || []).map((c: any) => ({
      id: c.id,
      title: c.title || '',
      position: c.position ?? c.order ?? '',
    })), ['id', 'title', 'position']);
  } catch (err: any) {
    printError('Failed to list article chapters', err);
    process.exit(1);
  }
}

export async function articleAddChapterCommand(id: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.addChapter(id, parseJsonObject(jsonArg, 'chapter'));
    if (opts.json) return printJson(res);
    printSuccess(`Added chapter to article ${id}`);
  } catch (err: any) {
    printError('Failed to add chapter', err);
    process.exit(1);
  }
}

export async function articleUpdateChapterCommand(id: string, chapterId: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.updateChapter(id, chapterId, parseJsonObject(jsonArg, 'chapter'));
    if (opts.json) return printJson(res);
    printSuccess(`Updated chapter ${chapterId}`);
  } catch (err: any) {
    printError('Failed to update chapter', err);
    process.exit(1);
  }
}

export async function articleRemoveChapterCommand(id: string, chapterId: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.removeChapter(id, chapterId);
    if (opts.json) return printJson(res);
    printSuccess(`Removed chapter ${chapterId}`);
  } catch (err: any) {
    printError('Failed to remove chapter', err);
    process.exit(1);
  }
}

export async function articleReorderCommand(id: string, jsonArg: string, opts: BaseOpts) {
  try {
    const res = await requireAuthClient(opts).articles.reorder(id, parseJsonObject(jsonArg, 'reorder'));
    if (opts.json) return printJson(res);
    printSuccess(`Reordered chapters for article ${id}`);
  } catch (err: any) {
    printError('Failed to reorder chapters', err);
    process.exit(1);
  }
}

// ── Public reads ──
export async function publicGetCommand(kind: string, id: string, opts: BaseOpts & {
  format?: string;
  pure?: boolean;
  shareKey?: string;
}) {
  try {
    const client = getClient(opts);
    const api = client.publicApi;
    const headers: Record<string, string> = opts.shareKey ? { 'x-share-key': opts.shareKey } : {};
    let res: any;
    switch (kind.toLowerCase()) {
      case 'feed':
        res = await api.feedItem(id);
        break;
      case 'article':
      case 'articles':
        res = await api.article(id);
        break;
      case 'article-chapters':
        res = await api.articleChapters(id);
        break;
      case 'goal':
      case 'goals':
        res = await api.goal(id);
        break;
      case 'event':
      case 'events':
        res = await api.event(id);
        break;
      case 'flow':
      case 'flows':
        res = await api.flow(id);
        break;
      case 'idea':
      case 'ideas':
      case 'note':
      case 'notes':
        res = await api.idea(id);
        break;
      case 'form':
      case 'forms':
        res = await api.form(id);
        break;
      case 'vault':
      case 'secret':
      case 'secrets':
        res = await api.vault(id, { format: opts.format, pure: opts.pure }, headers);
        break;
      default:
        throw new Error(`Unknown public kind "${kind}"`);
    }
    if (opts.json || (typeof res === 'string' && opts.format)) {
      return printJson(res);
    }
    if (typeof res === 'string') {
      process.stdout.write(res);
      return;
    }
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError(`Failed to read public ${kind} "${id}"`, err);
    process.exit(1);
  }
}

export async function publicFeedCommand(opts: BaseOpts & { limit?: string; category?: string; sourceKind?: string; author?: string }) {
  try {
    const res = await getClient(opts).publicApi.feed({
      limit: opts.limit,
      category: opts.category,
      sourceKind: opts.sourceKind,
      author: opts.author,
    });
    if (opts.json) return printJson(res);
    console.log(JSON.stringify(res, null, 2));
  } catch (err: any) {
    printError('Failed to read public feed', err);
    process.exit(1);
  }
}

export async function publicReportVaultCommand(
  id: string,
  opts: BaseOpts & { reason?: string; details?: string },
) {
  try {
    const res = await getClient(opts).publicApi.reportVault(id, {
      reason: opts.reason,
      details: opts.details,
    });
    if (opts.json) return printJson(res);
    printSuccess('Report submitted');
  } catch (err: any) {
    printError('Failed to report public secret', err);
    process.exit(1);
  }
}
