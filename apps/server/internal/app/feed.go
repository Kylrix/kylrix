package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type feedItemRecord struct {
	ID            string
	UserID        string
	ActorKind     string
	ActorID       *string
	ActorName     *string
	ActorHandle   *string
	ActorAvatar   *string
	Title         string
	Body          string
	Summary       *string
	Category      string
	SourceKind    *string
	SourceID      *string
	Href          *string
	CoverColor    *string
	Format        string
	Metadata      map[string]any
	Status        string
	IsPublished   bool
	IsPinned      bool
	IsFeatured    bool
	IsDeleted     bool
	PublishedAt   *time.Time
	CreatedAt     time.Time
	UpdatedAt     time.Time
	Likes         int
	Saves         int
	Comments      int
	Reposts       int
	LikedByViewer bool
	SavedByViewer bool
}

func (f feedItemRecord) view() map[string]any {
	return map[string]any{
		"id":             f.ID,
		"userId":         f.UserID,
		"actorKind":      f.ActorKind,
		"actorId":        f.ActorID,
		"actorName":      f.ActorName,
		"actorHandle":    f.ActorHandle,
		"actorAvatarUrl": f.ActorAvatar,
		"title":          f.Title,
		"body":           f.Body,
		"summary":        f.Summary,
		"category":       f.Category,
		"sourceKind":     f.SourceKind,
		"sourceId":       f.SourceID,
		"href":           f.Href,
		"coverColor":     f.CoverColor,
		"format":         f.Format,
		"metadata":       f.Metadata,
		"status":         f.Status,
		"isPublished":    f.IsPublished,
		"isPinned":       f.IsPinned,
		"isFeatured":     f.IsFeatured,
		"isDeleted":      f.IsDeleted,
		"publishedAt":    timeString(f.PublishedAt),
		"createdAt":      f.CreatedAt,
		"updatedAt":      f.UpdatedAt,
		"likeCount":      f.Likes,
		"saveCount":      f.Saves,
		"commentCount":   f.Comments,
		"repostCount":    f.Reposts,
		"liked":          f.LikedByViewer,
		"saved":          f.SavedByViewer,
	}
}

const feedColumns = `
	fi.id, fi.user_id, fi.actor_kind, fi.actor_id, fi.actor_name, fi.actor_handle, fi.actor_avatar_url,
	fi.title, fi.body, fi.summary, fi.category, fi.source_kind, fi.source_id, fi.href, fi.cover_color,
	fi.format, fi.metadata, fi.status, fi.is_published, fi.is_pinned, fi.is_featured, fi.is_deleted,
	fi.published_at, fi.created_at, fi.updated_at,
	(SELECT count(*) FROM feed_likes fl WHERE fl.feed_item_id = fi.id),
	(SELECT count(*) FROM feed_saves fs WHERE fs.feed_item_id = fi.id),
	(SELECT count(*) FROM feed_comments fc WHERE fc.feed_item_id = fi.id AND fc.is_deleted = FALSE),
	(SELECT count(*) FROM feed_reposts fr WHERE fr.feed_item_id = fi.id),
	EXISTS(SELECT 1 FROM feed_likes fl WHERE fl.feed_item_id = fi.id AND fl.user_id = $1),
	EXISTS(SELECT 1 FROM feed_saves fs WHERE fs.feed_item_id = fi.id AND fs.user_id = $1)
`

func scanFeedItem(scanner rowScanner) (feedItemRecord, error) {
	var f feedItemRecord
	var metadataJSON []byte
	err := scanner.Scan(&f.ID, &f.UserID, &f.ActorKind, &f.ActorID, &f.ActorName, &f.ActorHandle, &f.ActorAvatar,
		&f.Title, &f.Body, &f.Summary, &f.Category, &f.SourceKind, &f.SourceID, &f.Href, &f.CoverColor,
		&f.Format, &metadataJSON, &f.Status, &f.IsPublished, &f.IsPinned, &f.IsFeatured, &f.IsDeleted,
		&f.PublishedAt, &f.CreatedAt, &f.UpdatedAt, &f.Likes, &f.Saves, &f.Comments, &f.Reposts,
		&f.LikedByViewer, &f.SavedByViewer)
	if err != nil {
		return f, err
	}
	f.Metadata = decodeJSONMap(metadataJSON)
	return f, nil
}

func (a *App) ListFeed(ctx context.Context, viewerID, category, sourceKind, authorHandle string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `SELECT `+feedColumns+`
		FROM feed_items fi
		WHERE fi.is_deleted = FALSE AND fi.is_published = TRUE
			AND ($3 = '' OR fi.category = $3)
			AND ($4 = '' OR fi.source_kind = $4)
			AND ($5 = '' OR lower(coalesce(fi.actor_handle, '')) = lower($5))
		ORDER BY fi.is_pinned DESC, fi.published_at DESC NULLS LAST, fi.created_at DESC
		LIMIT $2`, viewerID, limit, category, sourceKind, authorHandle)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanFeedItem(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetFeedItem(ctx context.Context, viewerID, feedID string) (map[string]any, error) {
	rec, err := scanFeedItem(a.DB.QueryRow(ctx, `SELECT `+feedColumns+` FROM feed_items fi WHERE fi.id = $2 AND fi.is_deleted = FALSE`, viewerID, feedID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if !rec.IsPublished && rec.UserID != viewerID {
		return nil, NotFound("Feed item not found")
	}
	objects, _ := a.listFeedObjects(ctx, feedID)
	view := rec.view()
	view["objects"] = objects
	return view, nil
}

func (a *App) listFeedObjects(ctx context.Context, feedID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT id, entity_kind, entity_id, title, summary, href, image_url, position, metadata, created_at
		FROM feed_item_objects WHERE feed_item_id = $1 ORDER BY position ASC LIMIT 100`, feedID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var objectID, entityKind, entityID, title string
		var summary, href, imageURL *string
		var position int
		var metadataJSON []byte
		var createdAt time.Time
		if err := rows.Scan(&objectID, &entityKind, &entityID, &title, &summary, &href, &imageURL, &position, &metadataJSON, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": objectID, "entityKind": entityKind, "entityId": entityID, "title": title,
			"summary": summary, "href": href, "imageUrl": imageURL, "position": position,
			"metadata": decodeJSONMap(metadataJSON), "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CreateFeedItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 206))
	content := stringValue(firstPresent(body, "body", "content"), 200000)
	if title == "" && strings.TrimSpace(content) == "" {
		return nil, BadRequest("Add a title or some content first")
	}
	feedID := resolveRecordID(body)
	now := time.Now().UTC()
	category := strings.TrimSpace(stringValue(firstPresent(body, "category"), 40))
	if category == "" {
		category = "update"
	}
	format := strings.TrimSpace(stringValue(firstPresent(body, "format"), 32))
	if format == "" {
		format = "markdown"
	}
	sourceKind := optionalString(firstPresent(body, "sourceKind", "source_kind"), 60)
	sourceID := optionalString(firstPresent(body, "sourceId", "source_id"), 120)
	summary := optionalString(firstPresent(body, "summary"), 500)
	if summary == nil && content != "" {
		snippet := strings.TrimSpace(content)
		if len(snippet) > 280 {
			snippet = snippet[:280]
		}
		summary = &snippet
	}
	href := optionalString(firstPresent(body, "href"), 500)
	coverColor := optionalString(firstPresent(body, "coverColor", "cover_color"), 40)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	actorName := optionalString(firstPresent(body, "actorName", "actor_name"), 120)
	actorHandle := optionalString(firstPresent(body, "actorHandle", "actor_handle"), 64)
	actorAvatar := optionalString(firstPresent(body, "actorAvatarUrl", "actor_avatar_url"), 500)
	published := true
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
		published = value
	}
	status := "published"
	if !published {
		status = "draft"
	}
	isPinned := boolValue(firstPresent(body, "isPinned", "is_pinned"))
	isFeatured := boolValue(firstPresent(body, "isFeatured", "is_featured"))
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO feed_items (id, user_id, actor_kind, actor_id, actor_name, actor_handle, actor_avatar_url,
				title, body, summary, category, source_kind, source_id, href, cover_color, format, metadata,
				status, is_published, is_pinned, is_featured, published_at, created_at, updated_at)
			VALUES ($1,$2,'user',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$20,$20)`,
			feedID, userID, actorName, actorHandle, actorAvatar, title, content, summary, category,
			sourceKind, sourceID, href, coverColor, format, string(metadataJSON), status,
			published, isPinned, isFeatured, now); err != nil {
			return err
		}
		if objects, ok := firstPresent(body, "objects", "attachments").([]any); ok {
			if err := a.attachFeedObjectsTx(ctx, tx, feedID, objects); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "feed", EntityID: feedID, Operation: "create",
			TableID: "feed_items",
			Payload: map[string]any{
				"id": feedID, "title": title, "body": content, "summary": summary, "category": category,
				"sourceKind": sourceKind, "sourceId": sourceID, "href": href, "isPublished": published,
				"createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetFeedItem(ctx, userID, feedID)
}

func (a *App) attachFeedObjectsTx(ctx context.Context, tx pgx.Tx, feedID string, objects []any) error {
	for index, raw := range objects {
		object, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		entityKind := strings.TrimSpace(stringValue(firstPresent(object, "entityKind", "entity_kind", "kind"), 60))
		entityID := strings.TrimSpace(stringValue(firstPresent(object, "entityId", "entity_id", "id"), 120))
		if entityKind == "" || entityID == "" {
			continue
		}
		title := stringValue(firstPresent(object, "title"), 206)
		summary := optionalString(firstPresent(object, "summary"), 500)
		href := optionalString(firstPresent(object, "href"), 500)
		imageURL := optionalString(firstPresent(object, "imageUrl", "image_url"), 500)
		metadataJSON, _ := mergeMetadata(nil, firstPresent(object, "metadata"))
		if _, err := tx.Exec(ctx, `
			INSERT INTO feed_item_objects (id, feed_item_id, entity_kind, entity_id, title, summary, href, image_url, position, metadata)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
			ON CONFLICT (feed_item_id, entity_kind, entity_id) DO UPDATE
			SET title = EXCLUDED.title, summary = EXCLUDED.summary, href = EXCLUDED.href,
				image_url = EXCLUDED.image_url, position = EXCLUDED.position, metadata = EXCLUDED.metadata`,
			id.New(), feedID, entityKind, entityID, title, summary, href, imageURL, index, string(metadataJSON)); err != nil {
			return err
		}
	}
	return nil
}

func (a *App) UpdateFeedItem(ctx context.Context, userID, feedID string, body map[string]any) (map[string]any, error) {
	rec, err := scanFeedItem(a.DB.QueryRow(ctx, `SELECT `+feedColumns+` FROM feed_items fi WHERE fi.id = $2 AND fi.is_deleted = FALSE`, userID, feedID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if rec.UserID != userID {
		return nil, Forbidden("You do not own that feed item")
	}
	title := rec.Title
	if value, ok := pickString(body, "title"); ok {
		title = stringValue(value, 206)
	}
	content := rec.Body
	if value, ok := pickString(body, "body", "content"); ok {
		content = stringValue(value, 200000)
	}
	summary := rec.Summary
	if value, ok := pickOptionalString(body, "summary"); ok {
		summary = value
	}
	category := rec.Category
	if value, ok := pickString(body, "category"); ok && strings.TrimSpace(value) != "" {
		category = stringValue(strings.TrimSpace(value), 40)
	}
	coverColor := rec.CoverColor
	if value, ok := pickOptionalString(body, "coverColor", "cover_color"); ok {
		coverColor = value
	}
	href := rec.Href
	if value, ok := pickOptionalString(body, "href"); ok {
		href = value
	}
	format := rec.Format
	if value, ok := pickString(body, "format"); ok && strings.TrimSpace(value) != "" {
		format = stringValue(strings.TrimSpace(value), 32)
	}
	isPinned := rec.IsPinned
	if value, ok := pickBool(body, "isPinned", "is_pinned"); ok {
		isPinned = value
	}
	isPublished := rec.IsPublished
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
		isPublished = value
	}
	metadata := rec.Metadata
	if value, ok := pick(body, "metadata"); ok {
		merged, err := mergeMetadata(mustJSON(metadata), value)
		if err != nil {
			return nil, wrapDBError(err)
		}
		metadata = decodeJSONMap(merged)
	}
	metadataJSON, _ := json.Marshal(metadata)
	status := rec.Status
	if !isPublished {
		status = "draft"
	} else if status == "draft" {
		status = "published"
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE feed_items SET title=$2, body=$3, summary=$4, category=$5, href=$6, cover_color=$7,
				format=$8, metadata=$9::jsonb, status=$10, is_published=$11, is_pinned=$12, updated_at=$13
			WHERE id=$1`,
			feedID, title, content, summary, category, href, coverColor, format, string(metadataJSON),
			status, isPublished, isPinned, now); err != nil {
			return err
		}
		if value, ok := pick(body, "objects", "attachments"); ok {
			if _, err := tx.Exec(ctx, `DELETE FROM feed_item_objects WHERE feed_item_id = $1`, feedID); err != nil {
				return err
			}
			if list, ok := value.([]any); ok {
				if err := a.attachFeedObjectsTx(ctx, tx, feedID, list); err != nil {
					return err
				}
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "feed", EntityID: feedID, Operation: "update",
			TableID: "feed_items",
			Payload: map[string]any{
				"id": feedID, "title": title, "body": content, "summary": summary, "category": category,
				"href": href, "coverColor": coverColor, "format": format, "isPublished": isPublished,
				"isPinned": isPinned, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetFeedItem(ctx, userID, feedID)
}

func (a *App) DeleteFeedItem(ctx context.Context, userID, feedID string) (map[string]any, error) {
	var ownerID string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM feed_items WHERE id = $1 AND is_deleted = FALSE`, feedID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that feed item")
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, updated_at = $2 WHERE id = $1`, feedID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "feed", EntityID: feedID, Operation: "delete",
			TableID: "feed_items", Payload: map[string]any{"id": feedID},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": feedID, "deleted": true, "success": true}, nil
}

func (a *App) toggleFeedReaction(ctx context.Context, table, userID, feedID, column string) (map[string]any, error) {
	var exists bool
	if err := a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feed_items WHERE id = $1 AND is_deleted = FALSE)`, feedID).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, NotFound("Feed item not found")
	}
	var present bool
	if err := a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM `+table+` WHERE feed_item_id = $1 AND user_id = $2)`, feedID, userID).Scan(&present); err != nil {
		return nil, err
	}
	active := !present
	if present {
		_, err := a.DB.Exec(ctx, `DELETE FROM `+table+` WHERE feed_item_id = $1 AND user_id = $2`, feedID, userID)
		if err != nil {
			return nil, err
		}
	} else {
		_, err := a.DB.Exec(ctx, `INSERT INTO `+table+` (id, feed_item_id, user_id) VALUES ($1,$2,$3)`, id.New(), feedID, userID)
		if err != nil {
			return nil, err
		}
	}
	var count int
	if err := a.DB.QueryRow(ctx, `SELECT count(*) FROM `+table+` WHERE feed_item_id = $1`, feedID).Scan(&count); err != nil {
		return nil, err
	}
	return map[string]any{column: active, "count": count, "feedItemId": feedID}, nil
}

func (a *App) ToggleFeedLike(ctx context.Context, userID, feedID string) (map[string]any, error) {
	return a.toggleFeedReaction(ctx, "feed_likes", userID, feedID, "liked")
}

func (a *App) ToggleFeedSave(ctx context.Context, userID, feedID string) (map[string]any, error) {
	return a.toggleFeedReaction(ctx, "feed_saves", userID, feedID, "saved")
}

func (a *App) ToggleFeedRepost(ctx context.Context, userID, feedID string) (map[string]any, error) {
	return a.toggleFeedReaction(ctx, "feed_reposts", userID, feedID, "reposted")
}

func (a *App) ListFeedComments(ctx context.Context, viewerID, feedID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT fc.id, fc.feed_item_id, fc.user_id, COALESCE(u.name, ''), fc.body, fc.created_at, fc.updated_at
		FROM feed_comments fc LEFT JOIN users u ON u.id = fc.user_id
		WHERE fc.feed_item_id = $1 AND fc.is_deleted = FALSE
		ORDER BY fc.created_at ASC LIMIT 500`, feedID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var commentID, itemID, authorID, authorName, body string
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&commentID, &itemID, &authorID, &authorName, &body, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": commentID, "feedItemId": itemID, "userId": authorID, "authorName": authorName,
			"body": body, "createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) AddFeedComment(ctx context.Context, userID, feedID string, body map[string]any) (map[string]any, error) {
	text := strings.TrimSpace(stringValue(firstPresent(body, "body", "comment", "text", "content"), 4000))
	if text == "" {
		return nil, BadRequest("Write a comment first")
	}
	var exists bool
	if err := a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feed_items WHERE id = $1 AND is_deleted = FALSE)`, feedID).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, NotFound("Feed item not found")
	}
	commentID := id.New()
	now := time.Now().UTC()
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO feed_comments (id, feed_item_id, user_id, body, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$5)`,
			commentID, feedID, userID, text, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "feed_comment", EntityID: commentID, Operation: "create",
			TableID: "feed_comments", Payload: map[string]any{"id": commentID, "feedItemId": feedID, "body": text, "userId": userID, "createdAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	var authorName string
	_ = a.DB.QueryRow(ctx, `SELECT COALESCE(name, '') FROM users WHERE id = $1`, userID).Scan(&authorName)
	return map[string]any{"id": commentID, "feedItemId": feedID, "userId": userID, "authorName": authorName, "body": text, "createdAt": now, "updatedAt": now}, nil
}

func (a *App) DeleteFeedComment(ctx context.Context, userID, commentID string) (map[string]any, error) {
	var ownerID, feedID string
	err := a.DB.QueryRow(ctx, `SELECT user_id, feed_item_id FROM feed_comments WHERE id = $1 AND is_deleted = FALSE`, commentID).Scan(&ownerID, &feedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Comment not found")
	}
	if err != nil {
		return nil, err
	}
	var feedOwner string
	_ = a.DB.QueryRow(ctx, `SELECT user_id FROM feed_items WHERE id = $1`, feedID).Scan(&feedOwner)
	if ownerID != userID && feedOwner != userID {
		return nil, Forbidden("You cannot delete that comment")
	}
	_, err = a.DB.Exec(ctx, `UPDATE feed_comments SET is_deleted = TRUE, updated_at = now() WHERE id = $1`, commentID)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": commentID, "deleted": true, "success": true}, nil
}

func (a *App) AttachFeedObject(ctx context.Context, userID, feedID string, body map[string]any) (map[string]any, error) {
	var ownerID string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM feed_items WHERE id = $1 AND is_deleted = FALSE`, feedID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that feed item")
	}
	entityKind := strings.TrimSpace(stringValue(firstPresent(body, "entityKind", "entity_kind", "kind"), 60))
	entityID := strings.TrimSpace(stringValue(firstPresent(body, "entityId", "entity_id", "id", "sourceId"), 120))
	if entityKind == "" || entityID == "" {
		return nil, BadRequest("entityKind and entityId are required")
	}
	objectID := id.New()
	var nextPosition int
	_ = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(position) + 1, 0) FROM feed_item_objects WHERE feed_item_id = $1`, feedID).Scan(&nextPosition)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO feed_item_objects (id, feed_item_id, entity_kind, entity_id, title, summary, href, position, metadata)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
		ON CONFLICT (feed_item_id, entity_kind, entity_id) DO UPDATE
		SET title = EXCLUDED.title, summary = EXCLUDED.summary, href = EXCLUDED.href, metadata = EXCLUDED.metadata`,
		objectID, feedID, entityKind, entityID, stringValue(firstPresent(body, "title"), 206),
		optionalString(firstPresent(body, "summary"), 500), optionalString(firstPresent(body, "href"), 500),
		nextPosition, string(metadataJSON)); err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": objectID, "feedItemId": feedID, "entityKind": entityKind, "entityId": entityID, "success": true}, nil
}

func (a *App) DetachFeedObject(ctx context.Context, userID, feedID string, body map[string]any) (map[string]any, error) {
	var ownerID string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM feed_items WHERE id = $1 AND is_deleted = FALSE`, feedID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that feed item")
	}
	entityID := strings.TrimSpace(stringValue(firstPresent(body, "entityId", "entity_id", "id"), 120))
	if entityID == "" {
		return nil, BadRequest("entityId is required")
	}
	entityKind := strings.TrimSpace(stringValue(firstPresent(body, "entityKind", "entity_kind", "kind"), 60))
	if entityKind != "" {
		_, err = a.DB.Exec(ctx, `DELETE FROM feed_item_objects WHERE feed_item_id = $1 AND entity_kind = $2 AND entity_id = $3`, feedID, entityKind, entityID)
	} else {
		_, err = a.DB.Exec(ctx, `DELETE FROM feed_item_objects WHERE feed_item_id = $1 AND entity_id = $2`, feedID, entityID)
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"feedItemId": feedID, "entityId": entityID, "success": true}, nil
}

func (a *App) PublishToFeed(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sourceKind := normalizePublishKind(stringValue(firstPresent(body, "sourceKind", "source_kind", "kind", "resourceType"), 60))
	sourceID := strings.TrimSpace(stringValue(firstPresent(body, "sourceId", "source_id", "id", "resourceId"), 120))
	if sourceKind == "" || sourceID == "" {
		return nil, BadRequest("sourceKind and sourceId are required")
	}
	if err := a.setSourcePublished(ctx, userID, sourceKind, sourceID, true); err != nil {
		return nil, err
	}
	feedID, err := a.upsertPublishedFeedItem(ctx, userID, sourceKind, sourceID)
	if err != nil {
		return nil, err
	}
	return a.GetFeedItem(ctx, userID, feedID)
}

func (a *App) UnpublishFromFeed(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sourceKind := normalizePublishKind(stringValue(firstPresent(body, "sourceKind", "source_kind", "kind", "resourceType"), 60))
	sourceID := strings.TrimSpace(stringValue(firstPresent(body, "sourceId", "source_id", "id", "resourceId"), 120))
	if sourceKind == "" || sourceID == "" {
		return nil, BadRequest("sourceKind and sourceId are required")
	}
	if err := a.setSourcePublished(ctx, userID, sourceKind, sourceID, false); err != nil {
		return nil, err
	}
	if _, err := a.DB.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, is_published = FALSE, status = 'draft', updated_at = now() WHERE source_kind = $1 AND source_id = $2 AND is_deleted = FALSE`, sourceKind, sourceID); err != nil {
		return nil, err
	}
	return map[string]any{"sourceKind": sourceKind, "sourceId": sourceID, "unpublished": true, "success": true}, nil
}

func normalizePublishKind(kind string) string {
	kind = strings.ToLower(strings.TrimSpace(kind))
	switch kind {
	case "note", "notes", "idea", "ideas":
		return "idea"
	case "goal", "goals":
		return "goal"
	case "event", "events":
		return "event"
	case "form", "forms":
		return "form"
	case "feed", "feed_item":
		return "feed"
	default:
		return kind
	}
}

func (a *App) setSourcePublished(ctx context.Context, userID, sourceKind, sourceID string, published bool) error {
	var table, ownerCol string
	var mutable bool
	switch sourceKind {
	case "idea":
		table, ownerCol, mutable = "ideas", "user_id", true
	case "form":
		table, ownerCol, mutable = "forms", "user_id", true
	case "event":
		table, ownerCol, mutable = "events", "creator_id", true
	case "goal":
		return nil
	case "feed":
		return nil
	default:
		return BadRequest("Unsupported source kind")
	}
	if !mutable {
		return nil
	}
	var ownerID string
	var workspaceID *string
	err := a.DB.QueryRow(ctx, `SELECT `+ownerCol+`, workspace_id FROM `+table+` WHERE id = $1`, sourceID).Scan(&ownerID, &workspaceID)
	if errors.Is(err, pgx.ErrNoRows) {
		return NotFound("Source object not found")
	}
	if err != nil {
		return err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, ownerID, workspaceID, true); err != nil {
		return err
	}
	if ownerID != userID && sourceKind != "idea" {
		return Forbidden("You cannot publish that object")
	}
	if sourceKind == "idea" {
		_, err = a.DB.Exec(ctx, `UPDATE ideas SET is_published = $2, is_public = $2, updated_at = now() WHERE id = $1`, sourceID, published)
	} else if sourceKind == "form" {
		_, err = a.DB.Exec(ctx, `UPDATE forms SET is_published = $2, is_public = $2, updated_at = now() WHERE id = $1`, sourceID, published)
	} else if sourceKind == "event" {
		_, err = a.DB.Exec(ctx, `UPDATE events SET is_published = $2, is_public = $2, updated_at = now() WHERE id = $1`, sourceID, published)
	}
	return err
}

func (a *App) sourceSnapshot(ctx context.Context, userID, sourceKind, sourceID string) (map[string]any, error) {
	var title, body, category, href string
	var summary *string
	var ownerID string
	switch sourceKind {
	case "idea":
		var content string
		var isArticle, isEncrypted, isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, title, content, summary, is_article, is_encrypted, is_trashed FROM ideas WHERE id = $1`, sourceID).
			Scan(&ownerID, &title, &content, &summary, &isArticle, &isEncrypted, &isTrashed)
		if errors.Is(err, pgx.ErrNoRows) || isTrashed {
			return nil, NotFound("Idea not found")
		}
		if err != nil {
			return nil, err
		}
		if isEncrypted {
			return nil, BadRequest("Encrypted ideas cannot be published to the feed")
		}
		body = content
		category = "idea"
		href = "/idea/" + sourceID
		if isArticle {
			category = "article"
			href = "/article/" + sourceID
		}
	case "form":
		var description string
		var isTrashed bool
		var deletedAt *time.Time
		err := a.DB.QueryRow(ctx, `SELECT user_id, title, description, is_trashed, deleted_at FROM forms WHERE id = $1`, sourceID).
			Scan(&ownerID, &title, &description, &isTrashed, &deletedAt)
		if errors.Is(err, pgx.ErrNoRows) || isTrashed || deletedAt != nil {
			return nil, NotFound("Form not found")
		}
		if err != nil {
			return nil, err
		}
		body = description
		category = "form"
		href = "/form/" + sourceID
	case "event":
		var description string
		var isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT creator_id, title, description, is_trashed FROM events WHERE id = $1`, sourceID).
			Scan(&ownerID, &title, &description, &isTrashed)
		if errors.Is(err, pgx.ErrNoRows) || isTrashed {
			return nil, NotFound("Event not found")
		}
		if err != nil {
			return nil, err
		}
		body = description
		category = "event"
		href = "/events/" + sourceID
	case "goal":
		var description string
		var isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, title, description, is_trashed FROM goals WHERE id = $1`, sourceID).
			Scan(&ownerID, &title, &description, &isTrashed)
		if errors.Is(err, pgx.ErrNoRows) || isTrashed {
			return nil, NotFound("Goal not found")
		}
		if err != nil {
			return nil, err
		}
		body = description
		category = "goal"
		href = "/goal/" + sourceID
	default:
		return nil, BadRequest("Unsupported source kind")
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that object")
	}
	if title == "" {
		title = "Untitled"
	}
	if summary == nil {
		snippet := strings.TrimSpace(body)
		if len(snippet) > 320 {
			snippet = snippet[:320]
		}
		if snippet != "" {
			summary = &snippet
		}
	}
	return map[string]any{
		"title": title, "body": body, "summary": summary, "category": category, "href": href,
	}, nil
}

func (a *App) upsertPublishedFeedItem(ctx context.Context, userID, sourceKind, sourceID string) (string, error) {
	snapshot, err := a.sourceSnapshot(ctx, userID, sourceKind, sourceID)
	if err != nil {
		return "", err
	}
	now := time.Now().UTC()
	var existingID string
	err = a.DB.QueryRow(ctx, `SELECT id FROM feed_items WHERE source_kind = $1 AND source_id = $2 AND is_deleted = FALSE`, sourceKind, sourceID).Scan(&existingID)
	if err == nil {
		title := stringValue(snapshot["title"], 206)
		body := stringValue(snapshot["body"], 200000)
		summary, _ := snapshot["summary"].(*string)
		category := stringValue(snapshot["category"], 40)
		href, _ := snapshot["href"].(string)
		if _, err := a.DB.Exec(ctx, `
			UPDATE feed_items SET title=$2, body=$3, summary=$4, category=$5, href=$6,
				is_published=TRUE, status='published', updated_at=$7 WHERE id=$1`,
			existingID, title, body, summary, category, href, now); err != nil {
			return "", err
		}
		return existingID, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	feedID := id.New()
	title := stringValue(snapshot["title"], 206)
	body := stringValue(snapshot["body"], 200000)
	summary, _ := snapshot["summary"].(*string)
	category := stringValue(snapshot["category"], 40)
	href, _ := snapshot["href"].(string)
	var actorName, actorHandle *string
	_ = a.DB.QueryRow(ctx, `SELECT nullif(name, ''), username FROM users WHERE id = $1`, userID).Scan(&actorName, &actorHandle)
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO feed_items (id, user_id, actor_kind, actor_id, actor_name, actor_handle,
				title, body, summary, category, source_kind, source_id, href, format, status,
				is_published, published_at, created_at, updated_at)
			VALUES ($1,$2,'user',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'markdown','published',TRUE,$12,$12,$12)`,
			feedID, userID, actorName, actorHandle, title, body, summary, category, sourceKind, sourceID, href, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "feed", EntityID: feedID, Operation: "create",
			TableID: "feed_items",
			Payload: map[string]any{
				"id": feedID, "title": title, "body": body, "category": category,
				"sourceKind": sourceKind, "sourceId": sourceID, "isPublished": true,
				"publishedAt": now, "createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return "", wrapDBError(err)
	}
	return feedID, nil
}

func (a *App) syncPublishedIdeaToFeed(ctx context.Context, userID, ideaID string, published bool) error {
	if published {
		_, err := a.upsertPublishedFeedItem(ctx, userID, "idea", ideaID)
		return err
	}
	_, err := a.DB.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, is_published = FALSE, status = 'draft', updated_at = now() WHERE source_kind = 'idea' AND source_id = $1 AND is_deleted = FALSE`, ideaID)
	return err
}

func (a *App) syncPublishedFormToFeed(ctx context.Context, userID, formID string, published bool) error {
	if published {
		_, err := a.upsertPublishedFeedItem(ctx, userID, "form", formID)
		return err
	}
	_, err := a.DB.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, is_published = FALSE, status = 'draft', updated_at = now() WHERE source_kind = 'form' AND source_id = $1 AND is_deleted = FALSE`, formID)
	return err
}

func (a *App) CreateArticle(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 206))
	if title == "" {
		return nil, BadRequest("Give the article a title")
	}
	content := stringValue(firstPresent(body, "content", "body"), 200000)
	summary := optionalString(firstPresent(body, "summary"), 500)
	if summary == nil {
		snippet := strings.TrimSpace(content)
		if len(snippet) > 280 {
			snippet = snippet[:280]
		}
		if snippet != "" {
			summary = &snippet
		}
	}
	tags := stringSlice(firstPresent(body, "tags"))
	tagsJSON, _ := json.Marshal(tags)
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	published := true
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
		published = value
	}
	articleID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO ideas (id, user_id, title, content, summary, tags, is_public, is_published, is_article,
				is_workspace, workspace_id, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$7,TRUE,$8,$9,$10,$10)`,
			articleID, userID, title, content, summary, string(tagsJSON), published, workspaceID != nil, workspaceID, now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "note", articleID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "note", EntityID: articleID,
			Operation: "create", TableID: "ideas",
			Payload: map[string]any{
				"id": articleID, "title": title, "content": content, "summary": summary, "tags": tags,
				"isArticle": true, "isPublished": published, "isPublic": published,
				"workspaceId": workspaceID, "createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if published {
		_, _ = a.upsertPublishedFeedItem(ctx, userID, "idea", articleID)
	}
	return a.GetIdea(ctx, userID, articleID)
}

func (a *App) ListArticleChapters(ctx context.Context, viewerID, articleID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT ac.id, ac.chapter_id, ac.label, ac.position, i.title, i.summary, i.content, i.updated_at
		FROM article_chapters ac
		JOIN ideas i ON i.id = ac.chapter_id AND i.is_trashed = FALSE
		JOIN ideas a ON a.id = ac.article_id AND a.is_trashed = FALSE
		WHERE ac.article_id = $1
			AND (a.is_public = TRUE OR a.is_published = TRUE OR a.user_id = $2)
		ORDER BY ac.position ASC LIMIT 200`, articleID, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var chapterRowID, chapterID, title, content string
		var label, summary *string
		var position int
		var updatedAt time.Time
		if err := rows.Scan(&chapterRowID, &chapterID, &label, &position, &title, &summary, &content, &updatedAt); err != nil {
			return nil, err
		}
		displayTitle := title
		if displayTitle == "" && label != nil {
			displayTitle = *label
		}
		if displayTitle == "" {
			displayTitle = "Untitled chapter"
		}
		out = append(out, map[string]any{
			"id": chapterRowID, "chapterId": chapterID, "label": label, "position": position,
			"title": displayTitle, "summary": summary, "content": content, "updatedAt": updatedAt,
			"href": "/article/" + articleID + "?chapter=" + chapterID,
		})
	}
	return out, rows.Err()
}

func (a *App) AddArticleChapter(ctx context.Context, userID, articleID string, body map[string]any) ([]map[string]any, error) {
	var ownerID string
	var isArticle, isTrashed bool
	err := a.DB.QueryRow(ctx, `SELECT user_id, is_article, is_trashed FROM ideas WHERE id = $1`, articleID).Scan(&ownerID, &isArticle, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) || isTrashed || !isArticle {
		return nil, NotFound("Article not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that article")
	}
	chapterID := strings.TrimSpace(stringValue(firstPresent(body, "chapterId", "chapter_id"), 120))
	if chapterID == "" {
		title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 206))
		content := stringValue(firstPresent(body, "content", "body"), 200000)
		if title == "" && strings.TrimSpace(content) == "" {
			return nil, BadRequest("Add a chapter title or content")
		}
		if title == "" {
			title = "Untitled chapter"
		}
		chapterID = resolveRecordID(map[string]any{"id": firstPresent(body, "chapterId")})
		if chapterID == articleID {
			return nil, BadRequest("An article cannot be its own chapter")
		}
		summary := optionalString(firstPresent(body, "summary"), 500)
		if summary == nil {
			snippet := strings.TrimSpace(content)
			if len(snippet) > 280 {
				snippet = snippet[:280]
			}
			summary = &snippet
		}
		now := time.Now().UTC()
		if _, err := a.DB.Exec(ctx, `
			INSERT INTO ideas (id, user_id, title, content, summary, is_published, is_public, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,FALSE,FALSE,$6,$6)`, chapterID, userID, title, content, summary, now); err != nil {
			return nil, wrapDBError(err)
		}
	} else {
		var chapterOwner string
		var chapterTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, is_trashed FROM ideas WHERE id = $1`, chapterID).Scan(&chapterOwner, &chapterTrashed)
		if errors.Is(err, pgx.ErrNoRows) || chapterTrashed {
			return nil, NotFound("Chapter idea not found")
		}
		if err != nil {
			return nil, err
		}
		if chapterOwner != userID {
			return nil, Forbidden("Chapter idea not found")
		}
	}
	var nextPosition int
	_ = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(position) + 1, 0) FROM article_chapters WHERE article_id = $1`, articleID).Scan(&nextPosition)
	label := optionalString(firstPresent(body, "label"), 120)
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO article_chapters (id, article_id, chapter_id, user_id, position, label)
		VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (article_id, chapter_id) DO UPDATE SET label = EXCLUDED.label, position = EXCLUDED.position`,
		id.New(), articleID, chapterID, userID, nextPosition, label); err != nil {
		return nil, wrapDBError(err)
	}
	return a.ListArticleChapters(ctx, userID, articleID)
}

func (a *App) RemoveArticleChapter(ctx context.Context, userID, articleID, chapterID string) ([]map[string]any, error) {
	var ownerID string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM ideas WHERE id = $1 AND is_trashed = FALSE`, articleID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Article not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that article")
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM article_chapters WHERE article_id = $1 AND chapter_id = $2`, articleID, chapterID); err != nil {
		return nil, err
	}
	return a.ListArticleChapters(ctx, userID, articleID)
}

func (a *App) ReorderArticleChapters(ctx context.Context, userID, articleID string, body map[string]any) ([]map[string]any, error) {
	var ownerID string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM ideas WHERE id = $1 AND is_trashed = FALSE`, articleID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Article not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, Forbidden("You do not own that article")
	}
	chapterIDs := stringSlice(firstPresent(body, "chapterIds", "chapter_ids"))
	for index, chapterID := range chapterIDs {
		if _, err := a.DB.Exec(ctx, `UPDATE article_chapters SET position = $3, updated_at = now() WHERE article_id = $1 AND chapter_id = $2`, articleID, chapterID, index); err != nil {
			return nil, err
		}
	}
	return a.ListArticleChapters(ctx, userID, articleID)
}
