package app

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type compatFeedRow struct {
	ID          string
	UserID      string
	ActorKind   string
	ActorID     *string
	ActorName   *string
	ActorHandle *string
	ActorAvatar *string
	Title       string
	Body        string
	Summary     *string
	Category    string
	SourceKind  *string
	SourceID    *string
	Href        *string
	CoverColor  *string
	Format      string
	Metadata    []byte
	Status      string
	IsPublished bool
	IsPinned    bool
	IsFeatured  bool
	IsDeleted   bool
	PublishedAt *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func compatSnippetPtr(raw string, max int) *string {
	text := strings.TrimSpace(raw)
	if text == "" {
		return nil
	}
	if len(text) > max {
		text = strings.TrimSpace(text[:max-1]) + "…"
	}
	return &text
}

func compatNullableString(value *string) any {
	if value == nil || strings.TrimSpace(*value) == "" {
		return nil
	}
	return *value
}

func compatJSONMapBytes(raw []byte) map[string]any {
	if len(raw) == 0 {
		return nil
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil || len(out) == 0 {
		return nil
	}
	return out
}

func (a *App) compatResolveActor(ctx context.Context, userID string, body map[string]any) (kind, actorID, name, handle, avatar string) {
	kind, actorID, name, handle, avatar = "user", userID, "Kylrix user", "", ""
	var profileUsername, displayName, avatarURL *string
	_ = a.DB.QueryRow(ctx, `SELECT username, display_name, avatar_url FROM profiles WHERE user_id = $1`, userID).Scan(&profileUsername, &displayName, &avatarURL)
	var accountName, accountUsername, image *string
	_ = a.DB.QueryRow(ctx, `SELECT name, username, image FROM users WHERE id = $1`, userID).Scan(&accountName, &accountUsername, &image)
	if displayName != nil && *displayName != "" {
		name = *displayName
	} else if accountName != nil && *accountName != "" {
		name = *accountName
	}
	if profileUsername != nil && *profileUsername != "" {
		handle = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(*profileUsername), "@"))
	} else if accountUsername != nil && *accountUsername != "" {
		handle = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(*accountUsername), "@"))
	}
	if avatarURL != nil && *avatarURL != "" {
		avatar = *avatarURL
	} else if image != nil {
		avatar = *image
	}
	if body != nil {
		if v := strings.TrimSpace(stringValue(body["actorKind"], 32)); v != "" {
			kind = v
		}
		if v := strings.TrimSpace(stringValue(body["actorId"], 120)); v != "" {
			actorID = v
		}
		if v := strings.TrimSpace(stringValue(body["actorName"], 160)); v != "" {
			name = v
		}
		if v := strings.TrimSpace(stringValue(body["actorHandle"], 64)); v != "" {
			handle = strings.ToLower(strings.TrimPrefix(v, "@"))
		}
		if v := strings.TrimSpace(stringValue(body["actorAvatarUrl"], 600)); v != "" {
			avatar = v
		}
	}
	return kind, actorID, name, handle, avatar
}

func (a *App) compatFeedScanRow(scanner interface{ Scan(...any) error }) (*compatFeedRow, error) {
	var row compatFeedRow
	err := scanner.Scan(
		&row.ID, &row.UserID, &row.ActorKind, &row.ActorID, &row.ActorName, &row.ActorHandle, &row.ActorAvatar,
		&row.Title, &row.Body, &row.Summary, &row.Category, &row.SourceKind, &row.SourceID, &row.Href,
		&row.CoverColor, &row.Format, &row.Metadata, &row.Status, &row.IsPublished, &row.IsPinned,
		&row.IsFeatured, &row.IsDeleted, &row.PublishedAt, &row.CreatedAt, &row.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if row.ActorKind == "" {
		row.ActorKind = "user"
	}
	if row.Category == "" {
		row.Category = "update"
	}
	if row.Format == "" {
		row.Format = "markdown"
	}
	if row.Status == "" {
		row.Status = "published"
	}
	return &row, nil
}

const compatFeedSelectColumns = `id, user_id, actor_kind, actor_id, actor_name, actor_handle, actor_avatar_url,
	title, body, summary, category, source_kind, source_id, href, cover_color, format, metadata, status,
	is_published, is_pinned, is_featured, is_deleted, published_at, created_at, updated_at`

func (a *App) compatFeedLoadRows(ctx context.Context, where string, args ...any) ([]compatFeedRow, error) {
	query := `SELECT ` + compatFeedSelectColumns + ` FROM feed_items WHERE ` + where
	rows, err := a.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []compatFeedRow{}
	for rows.Next() {
		row, err := a.compatFeedScanRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *row)
	}
	return out, rows.Err()
}

func (a *App) compatFeedAttach(ctx context.Context, rows []compatFeedRow, viewerID string) ([]map[string]any, error) {
	if len(rows) == 0 {
		return []map[string]any{}, nil
	}
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.ID)
	}
	objectsByFeed := map[string][]map[string]any{}
	objRows, err := a.DB.Query(ctx, `
		SELECT id, feed_item_id, entity_kind, entity_id, title, summary, href, image_url, position, metadata, created_at
		FROM feed_item_objects WHERE feed_item_id = ANY($1)
		ORDER BY position ASC, id ASC`, ids)
	if err == nil {
		for objRows.Next() {
			var objID, feedID, entityKind, entityID, title string
			var summary, href, imageURL *string
			var position int
			var metadata []byte
			var createdAt time.Time
			if scanErr := objRows.Scan(&objID, &feedID, &entityKind, &entityID, &title, &summary, &href, &imageURL, &position, &metadata, &createdAt); scanErr != nil {
				continue
			}
			objectsByFeed[feedID] = append(objectsByFeed[feedID], map[string]any{
				"id": objID, "entityKind": entityKind, "entityId": entityID, "title": title,
				"summary": summary, "href": href, "imageUrl": imageURL, "position": position,
				"metadata": compatJSONMapBytes(metadata), "createdAt": isoValue(createdAt),
			})
		}
		objRows.Close()
	}
	type counts struct {
		likes, comments, reposts int
		liked, reposted, saved   bool
	}
	stats := map[string]*counts{}
	ensure := func(feedID string) *counts {
		if stats[feedID] == nil {
			stats[feedID] = &counts{}
		}
		return stats[feedID]
	}
	if countRows, cerr := a.DB.Query(ctx, `
		SELECT feed_item_id, COUNT(*) FROM feed_likes WHERE feed_item_id = ANY($1) GROUP BY feed_item_id`, ids); cerr == nil {
		for countRows.Next() {
			var feedID string
			var total int
			if countRows.Scan(&feedID, &total) == nil {
				ensure(feedID).likes = total
			}
		}
		countRows.Close()
	}
	if countRows, cerr := a.DB.Query(ctx, `
		SELECT feed_item_id, COUNT(*) FROM feed_comments WHERE feed_item_id = ANY($1) AND is_deleted = FALSE GROUP BY feed_item_id`, ids); cerr == nil {
		for countRows.Next() {
			var feedID string
			var total int
			if countRows.Scan(&feedID, &total) == nil {
				ensure(feedID).comments = total
			}
		}
		countRows.Close()
	}
	if countRows, cerr := a.DB.Query(ctx, `
		SELECT feed_item_id, COUNT(*) FROM feed_reposts WHERE feed_item_id = ANY($1) GROUP BY feed_item_id`, ids); cerr == nil {
		for countRows.Next() {
			var feedID string
			var total int
			if countRows.Scan(&feedID, &total) == nil {
				ensure(feedID).reposts = total
			}
		}
		countRows.Close()
	}
	if viewerID != "" {
		mark := func(query string, field func(*counts)) {
			if r, qerr := a.DB.Query(ctx, query, viewerID, ids); qerr == nil {
				for r.Next() {
					var feedID string
					if r.Scan(&feedID) == nil {
						field(ensure(feedID))
					}
				}
				r.Close()
			}
		}
		mark(`SELECT feed_item_id FROM feed_likes WHERE user_id = $1 AND feed_item_id = ANY($2)`, func(c *counts) { c.liked = true })
		mark(`SELECT feed_item_id FROM feed_reposts WHERE user_id = $1 AND feed_item_id = ANY($2)`, func(c *counts) { c.reposted = true })
		mark(`SELECT feed_item_id FROM feed_saves WHERE user_id = $1 AND feed_item_id = ANY($2)`, func(c *counts) { c.saved = true })
	}
	out := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		objects := objectsByFeed[row.ID]
		if objects == nil {
			objects = []map[string]any{}
		}
		stat := ensure(row.ID)
		out = append(out, map[string]any{
			"id": row.ID, "userId": row.UserID, "actorKind": row.ActorKind, "actorId": row.ActorID,
			"actorName": row.ActorName, "actorHandle": row.ActorHandle, "actorAvatarUrl": row.ActorAvatar,
			"title": row.Title, "body": row.Body, "summary": row.Summary, "category": row.Category,
			"sourceKind": row.SourceKind, "sourceId": row.SourceID, "href": row.Href, "coverColor": row.CoverColor,
			"format": row.Format, "metadata": compatJSONMapBytes(row.Metadata), "status": row.Status,
			"isPublished": row.IsPublished, "isPinned": row.IsPinned, "isFeatured": row.IsFeatured,
			"isDeleted": row.IsDeleted, "publishedAt": isoPtr(row.PublishedAt), "createdAt": isoValue(row.CreatedAt),
			"updatedAt": isoValue(row.UpdatedAt), "objects": objects,
			"likeCount": stat.likes, "commentCount": stat.comments, "repostCount": stat.reposts,
			"likedByViewer": stat.liked, "repostedByViewer": stat.reposted, "savedByViewer": stat.saved,
		})
	}
	return out, nil
}

func (a *App) compatReadFeedItem(ctx context.Context, itemID, viewerID string) (map[string]any, error) {
	rows, err := a.compatFeedLoadRows(ctx, `id = $1 AND is_deleted = FALSE LIMIT 1`, itemID)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	items, err := a.compatFeedAttach(ctx, rows, viewerID)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return items[0], nil
}

func (a *App) CompatReadFeed(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	limit := intValue(body["limit"], 40)
	if limit < 1 {
		limit = 1
	}
	if limit > 60 {
		limit = 60
	}
	includeUnpublished := boolValue(body["includeUnpublished"])
	if includeUnpublished && userID == "" {
		return []map[string]any{}, nil
	}
	conditions := []string{"is_deleted = FALSE"}
	args := []any{}
	add := func(query string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(query, len(args)))
	}
	if !includeUnpublished {
		conditions = append(conditions, "is_published = TRUE")
	}
	if category := strings.TrimSpace(stringValue(body["category"], 40)); category != "" {
		add("category = $%d", category)
	}
	if sourceKind := strings.TrimSpace(stringValue(body["sourceKind"], 40)); sourceKind != "" {
		add("source_kind = $%d", sourceKind)
	}
	ownerFilter := strings.TrimSpace(stringValue(body["userId"], 120))
	if includeUnpublished {
		ownerFilter = userID
	}
	if ownerFilter != "" {
		add("user_id = $%d", ownerFilter)
	}
	if handle := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(stringValue(body["authorHandle"], 64)), "@")); handle != "" {
		var profileUserID string
		if err := a.DB.QueryRow(ctx, `SELECT user_id FROM profiles WHERE lower(username) = $1 LIMIT 1`, handle).Scan(&profileUserID); err == nil && profileUserID != "" {
			add("user_id = $%d", profileUserID)
		} else {
			add("lower(actor_handle) = $%d", handle)
		}
	}
	args = append(args, limit)
	query := `SELECT ` + compatFeedSelectColumns + ` FROM feed_items WHERE ` + strings.Join(conditions, " AND ") +
		fmt.Sprintf(` ORDER BY is_pinned DESC, published_at DESC NULLS LAST, created_at DESC LIMIT $%d`, len(args))
	rows, err := a.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []compatFeedRow{}
	for rows.Next() {
		row, err := a.compatFeedScanRow(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, *row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	viewer := userID
	if includeUnpublished {
		viewer = userID
	}
	return a.compatFeedAttach(ctx, list, viewer)
}

func (a *App) CompatGetFeedItem(ctx context.Context, userID, itemID string) (map[string]any, error) {
	item, err := a.compatReadFeedItem(ctx, itemID, userID)
	if err != nil || item == nil {
		return nil, err
	}
	if boolValue(item["isPublished"]) || (userID != "" && item["userId"] == userID) {
		return item, nil
	}
	return nil, nil
}

func (a *App) compatPublishSnapshot(ctx context.Context, userID, kind, itemID string) (map[string]any, error) {
	kind = compatPublishKind(kind)
	if kind == "" {
		return nil, BadRequest("This object type cannot be published to the feed")
	}
	now := isoValue(compatNow())
	if kind == "idea" {
		var title, content string
		var summary *string
		var isPublished, isPublic, isArticle, isEncrypted, isTrashed bool
		var updatedAt time.Time
		err := a.DB.QueryRow(ctx, `
			SELECT title, content, summary, is_published, is_public, is_article, is_encrypted, is_trashed, updated_at
			FROM ideas WHERE id = $1 AND user_id = $2`, itemID, userID).
			Scan(&title, &content, &summary, &isPublished, &isPublic, &isArticle, &isEncrypted, &isTrashed, &updatedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil, BadRequest("Idea not found")
			}
			return nil, err
		}
		if isTrashed {
			return nil, BadRequest("Idea not found")
		}
		if isEncrypted {
			return nil, BadRequest("Encrypted ideas cannot be published to the feed")
		}
		if title == "" {
			title = "Untitled idea"
		}
		sum := summary
		if sum == nil || *sum == "" {
			sum = compatSnippetPtr(content, 320)
		}
		href := "/idea/" + itemID
		category := "idea"
		if isArticle {
			href = "/article/" + itemID
			category = "article"
		}
		return map[string]any{"kind": "idea", "title": title, "summary": sum, "body": content, "href": href, "category": category, "isPublished": isPublished || isPublic, "updatedAt": isoValue(updatedAt), "coverColor": nil}, nil
	}
	if kind == "goal" {
		var title string
		var description, metadata *string
		var status string
		var isPublished, isTrashed bool
		var updatedAt time.Time
		err := a.DB.QueryRow(ctx, `SELECT title, description, status, metadata, is_published, is_trashed, updated_at FROM goals WHERE id = $1 AND user_id = $2`, itemID, userID).
			Scan(&title, &description, &status, &metadata, &isPublished, &isTrashed, &updatedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil, BadRequest("Goal not found")
			}
			return nil, err
		}
		if isTrashed {
			return nil, BadRequest("Goal not found")
		}
		desc := ""
		if description != nil {
			desc = *description
		}
		published := isPublished
		if metadata != nil {
			var meta map[string]any
			if json.Unmarshal([]byte(*metadata), &meta) == nil && boolValue(meta["isPublic"]) {
				published = true
			}
		}
		if title == "" {
			title = "Untitled goal"
		}
		sum := compatSnippetPtr(desc, 320)
		if sum == nil {
			if status == "" {
				status = "todo"
			}
			s := "Goal · " + status
			sum = &s
		}
		return map[string]any{"kind": "goal", "title": title, "summary": sum, "body": desc, "href": "/goal/" + itemID, "category": "goal", "isPublished": published, "updatedAt": isoValue(updatedAt), "coverColor": nil}, nil
	}
	if kind == "event" {
		var title string
		var description, startAt *string
		var isPublished, isPublic, isDeleted, isTrashed bool
		var updatedAt time.Time
		err := a.DB.QueryRow(ctx, `
			SELECT title, description, starts_at::text, is_published, is_public, is_deleted, is_trashed, updated_at
			FROM events WHERE id = $1 AND creator_id = $2`, itemID, userID).
			Scan(&title, &description, &startAt, &isPublished, &isPublic, &isDeleted, &isTrashed, &updatedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil, BadRequest("Event not found")
			}
			return nil, err
		}
		if isDeleted || isTrashed {
			return nil, BadRequest("Event not found")
		}
		desc := ""
		if description != nil {
			desc = *description
		}
		if title == "" {
			title = "Untitled event"
		}
		sum := compatSnippetPtr(desc, 320)
		if sum == nil {
			s := "Event"
			if startAt != nil && *startAt != "" {
				s += " · " + *startAt
			}
			sum = &s
		}
		return map[string]any{"kind": "event", "title": title, "summary": sum, "body": desc, "href": "/events/" + itemID, "category": "event", "isPublished": isPublished || isPublic, "updatedAt": isoValue(updatedAt), "coverColor": nil}, nil
	}
	if kind == "form" {
		var title string
		var description *string
		var isPublished, isPublic, isTrashed bool
		var updatedAt time.Time
		var deletedAt *time.Time
		err := a.DB.QueryRow(ctx, `SELECT title, description, is_published, is_public, is_trashed, deleted_at, updated_at FROM forms WHERE id = $1 AND user_id = $2`, itemID, userID).
			Scan(&title, &description, &isPublished, &isPublic, &isTrashed, &deletedAt, &updatedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil, BadRequest("Form not found")
			}
			return nil, err
		}
		if isTrashed || deletedAt != nil {
			return nil, BadRequest("Form not found")
		}
		desc := ""
		if description != nil {
			desc = *description
		}
		if title == "" {
			title = "Untitled form"
		}
		sum := compatSnippetPtr(desc, 320)
		if sum == nil {
			s := "Form · Open for responses"
			sum = &s
		}
		return map[string]any{"kind": "form", "title": title, "summary": sum, "body": desc, "href": "/form/" + itemID, "category": "form", "isPublished": isPublished || isPublic, "updatedAt": isoValue(updatedAt), "coverColor": nil}, nil
	}
	if kind == "flow" {
		var title string
		var description *string
		var isPublished, isPublic, isTrash bool
		var updatedAt time.Time
		var deletedAt *time.Time
		err := a.DB.QueryRow(ctx, `
			SELECT name, description, is_published, is_public, is_trash, deleted_at, updated_at
			FROM workflows WHERE id = $1 AND owner_id = $2`, itemID, userID).
			Scan(&title, &description, &isPublished, &isPublic, &isTrash, &deletedAt, &updatedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil, BadRequest("Flow not found")
			}
			return nil, err
		}
		if isTrash || deletedAt != nil {
			return nil, BadRequest("Flow not found")
		}
		desc := ""
		if description != nil {
			desc = *description
		}
		if title == "" {
			title = "Untitled flow"
		}
		sum := compatSnippetPtr(desc, 320)
		if sum == nil {
			s := "Flow"
			sum = &s
		}
		return map[string]any{"kind": "flow", "title": title, "summary": sum, "body": desc, "href": "/flow/" + itemID, "category": "flow", "isPublished": isPublished || isPublic, "updatedAt": isoValue(updatedAt), "coverColor": nil}, nil
	}
	if kind == "agent_session" {
		var title, status *string
		var harness *string
		var isPublished, isPublic, isTrash bool
		var updatedAt *string
		var deletedAt *time.Time
		err := a.DB.QueryRow(ctx, `
			SELECT session_title, status, harness, is_published, is_public, is_trash, deleted_at, updated_at
			FROM agentic_sessions WHERE id = $1 AND user_id = $2`, itemID, userID).
			Scan(&title, &status, &harness, &isPublished, &isPublic, &isTrash, &deletedAt, &updatedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil, BadRequest("Agent session not found")
			}
			return nil, err
		}
		if isTrash || deletedAt != nil {
			return nil, BadRequest("Agent session not found")
		}
		name := "Agent session"
		if title != nil && *title != "" {
			name = *title
		}
		st := "active"
		if status != nil && *status != "" {
			st = *status
		}
		sumText := "Agent progress · " + st
		if harness != nil && *harness != "" {
			sumText += " · " + *harness
		}
		upd := now
		if updatedAt != nil {
			upd = *updatedAt
		}
		return map[string]any{"kind": "agent_session", "title": name, "summary": sumText, "body": "", "href": "/agents/" + itemID, "category": "progress", "isPublished": isPublished || isPublic, "updatedAt": upd, "coverColor": nil}, nil
	}
	var displayName, username, bio *string
	var isPublished, isPublic bool
	var updatedAt time.Time
	err := a.DB.QueryRow(ctx, `SELECT display_name, username, bio, is_published, is_public, updated_at FROM agents WHERE id = $1 AND owner_id = $2`, itemID, userID).
		Scan(&displayName, &username, &bio, &isPublished, &isPublic, &updatedAt)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, BadRequest("Agent not found")
		}
		return nil, err
	}
	name := "Agent"
	if displayName != nil && *displayName != "" {
		name = *displayName
	} else if username != nil && *username != "" {
		name = "@" + *username
	}
	desc := ""
	if bio != nil {
		desc = *bio
	}
	sum := compatSnippetPtr(desc, 320)
	if sum == nil {
		s := "Agent on Kylrix"
		sum = &s
	}
	return map[string]any{"kind": "agent", "title": name, "summary": sum, "body": desc, "href": "/agents/" + itemID, "category": "agent", "isPublished": isPublished || isPublic, "updatedAt": isoValue(updatedAt), "coverColor": nil}, nil
}

func compatPublishKind(raw any) string {
	value := strings.ToLower(strings.TrimSpace(stringValue(raw, 40)))
	switch value {
	case "vault", "vault_item", "secret", "totp", "auth_code", "password":
		return ""
	case "note", "notes", "article", "idea":
		return "idea"
	case "task", "tasks", "goal":
		return "goal"
	case "workflow", "workflows", "flow":
		return "flow"
	case "agent_session", "agentic_session", "agentic_sessions", "session", "sessions", "agent":
		if value == "agent" {
			return "agent"
		}
		return "agent_session"
	case "event", "form":
		return value
	case "feed_item", "post", "feed":
		return ""
	}
	return ""
}

func (a *App) compatSetObjectPublication(ctx context.Context, userID, kind, itemID string, published bool, now time.Time) error {
	nowISO := isoValue(now)
	switch kind {
	case "idea":
		_, err := a.DB.Exec(ctx, `UPDATE ideas SET is_published = $3, is_public = $3, updated_at = $4 WHERE id = $1 AND user_id = $2`, itemID, userID, published, nowISO)
		return err
	case "goal":
		var raw *string
		_ = a.DB.QueryRow(ctx, `SELECT metadata FROM goals WHERE id = $1 AND user_id = $2`, itemID, userID).Scan(&raw)
		meta := map[string]any{}
		if raw != nil {
			_ = json.Unmarshal([]byte(*raw), &meta)
		}
		meta["isPublic"] = published
		encoded, _ := json.Marshal(meta)
		_, err := a.DB.Exec(ctx, `UPDATE goals SET metadata = $3, is_published = $4, updated_at = $5 WHERE id = $1 AND user_id = $2`, itemID, userID, string(encoded), published, nowISO)
		return err
	case "event":
		_, err := a.DB.Exec(ctx, `UPDATE events SET is_published = $3, is_public = $3, updated_at = $4 WHERE id = $1 AND creator_id = $2`, itemID, userID, published, nowISO)
		return err
	case "form":
		status := "draft"
		if published {
			status = "published"
		}
		_, err := a.DB.Exec(ctx, `UPDATE forms SET is_published = $3, is_public = $3, status = $4, updated_at = $5 WHERE id = $1 AND user_id = $2`, itemID, userID, published, status, nowISO)
		return err
	case "flow":
		_, err := a.DB.Exec(ctx, `UPDATE workflows SET is_published = $3, is_public = $3, updated_at = $4 WHERE id = $1 AND owner_id = $2`, itemID, userID, published, nowISO)
		return err
	case "agent_session":
		_, err := a.DB.Exec(ctx, `UPDATE agentic_sessions SET is_published = $3, is_public = $3, is_guest = $3, updated_at = $4 WHERE id = $1 AND user_id = $2`, itemID, userID, published, nowISO)
		return err
	case "agent":
		_, err := a.DB.Exec(ctx, `UPDATE agents SET is_published = $3, is_public = $3, updated_at = $4 WHERE id = $1 AND owner_id = $2`, itemID, userID, published, nowISO)
		return err
	}
	return nil
}

func (a *App) compatSyncPublishedToFeed(ctx context.Context, userID, kind, sourceID string, published bool, body map[string]any, now time.Time) (map[string]any, error) {
	existingID := ""
	_ = a.DB.QueryRow(ctx, `SELECT id FROM feed_items WHERE user_id = $1 AND source_kind = $2 AND source_id = $3 LIMIT 1`, userID, kind, sourceID).Scan(&existingID)
	nowISO := isoValue(now)
	if !published {
		if existingID == "" {
			return nil, nil
		}
		if _, err := a.DB.Exec(ctx, `UPDATE feed_items SET is_published = FALSE, status = 'draft', updated_at = $2 WHERE id = $1`, existingID, nowISO); err != nil {
			return nil, err
		}
		item, err := a.compatReadFeedItem(ctx, existingID, userID)
		if item != nil {
			_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", existingID, "update", "feed_items", map[string]any{"id": existingID, "isPublished": false, "updatedAt": nowISO})
		}
		return item, err
	}
	snapshot, err := a.compatPublishSnapshot(ctx, userID, kind, sourceID)
	if err != nil {
		return nil, err
	}
	actorKind, actorID, actorName, actorHandle, actorAvatar := a.compatResolveActor(ctx, userID, body)
	title := stringValue(snapshot["title"], 206)
	if v := strings.TrimSpace(stringValue(body["title"], 206)); v != "" {
		title = v
	}
	bodyText := stringValue(snapshot["body"], 0)
	if b, ok := pickString(body, "body"); ok {
		bodyText = b
	}
	summary := snapshot["summary"]
	if v, ok := pick(body, "summary"); ok {
		if v == nil {
			summary = nil
		} else {
			s := stringValue(v, 500)
			summary = s
		}
	} else if _, hasTitle := pick(body, "title"); hasTitle || body["body"] != nil {
		summary = compatSnippetPtr(bodyText, 280)
	}
	category := stringValue(snapshot["category"], 40)
	if v := strings.TrimSpace(stringValue(body["category"], 40)); v != "" {
		category = v
	}
	href := stringValue(snapshot["href"], 500)
	if v, ok := pickString(body, "href"); ok && v != "" {
		href = v
	}
	cover := snapshot["coverColor"]
	if v, ok := pick(body, "coverColor"); ok {
		if v == nil {
			cover = nil
		} else {
			cover = stringValue(v, 40)
		}
	}
	var summaryArg any
	if summary != nil {
		summaryArg = summary
	}
	if existingID != "" {
		_, err := a.DB.Exec(ctx, `
			UPDATE feed_items SET actor_kind=$2, actor_id=$3, actor_name=$4, actor_handle=$5, actor_avatar_url=$6,
				title=$7, body=$8, summary=$9, category=$10, href=$11, cover_color=$12, is_published=TRUE,
				is_deleted=FALSE, status='published', published_at=$13, updated_at=$13 WHERE id=$1`,
			existingID, actorKind, actorID, actorName, nullableString(actorHandle), actorAvatar, title, bodyText, summaryArg, category, href, cover, nowISO)
		if err != nil {
			return nil, err
		}
		item, rerr := a.compatReadFeedItem(ctx, existingID, userID)
		if item != nil {
			_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", existingID, "update", "feed_items", item)
		}
		return item, rerr
	}
	feedID := id.New()
	_, err = a.DB.Exec(ctx, `
		INSERT INTO feed_items (id, user_id, actor_kind, actor_id, actor_name, actor_handle, actor_avatar_url,
			title, body, summary, category, source_kind, source_id, href, cover_color, format, status,
			is_published, is_pinned, is_featured, is_deleted, published_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'markdown','published',TRUE,FALSE,FALSE,FALSE,$16,$16,$16)`,
		feedID, userID, actorKind, actorID, actorName, nullableString(actorHandle), actorAvatar, title, bodyText,
		summaryArg, category, kind, sourceID, href, cover, nowISO)
	if err != nil {
		return nil, err
	}
	item, rerr := a.compatReadFeedItem(ctx, feedID, userID)
	if item != nil {
		_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", feedID, "create", "feed_items", item)
	}
	return item, rerr
}

func (a *App) compatFeedWriteObjects(ctx context.Context, userID, feedID string, raw any, now string) error {
	inputs, ok := raw.([]any)
	if !ok {
		return nil
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM feed_item_objects WHERE feed_item_id = $1`, feedID); err != nil {
		return err
	}
	position := 0
	for _, entry := range inputs {
		if position >= 24 {
			break
		}
		m, ok := entry.(map[string]any)
		if !ok {
			continue
		}
		entityID := strings.TrimSpace(stringValue(m["entityId"], 120))
		if entityID == "" {
			continue
		}
		entityKind := compatAttachKind(stringValue(m["entityKind"], 40))
		if entityKind == "" {
			continue
		}
		title := strings.TrimSpace(stringValue(m["title"], 206))
		summary := nullableString(stringValue(m["summary"], 500))
		href := nullableString(stringValue(m["href"], 500))
		if title == "" || summary == nil || href == nil {
			if kindResolved := compatPublishKind(entityKind); kindResolved != "" {
				if snap, serr := a.compatPublishSnapshot(ctx, userID, kindResolved, entityID); serr == nil {
					if title == "" {
						title = stringValue(snap["title"], 206)
					}
					if summary == nil {
						if v, ok := snap["summary"]; ok && v != nil {
							tmp := stringValue(v, 500)
							summary = &tmp
						}
					}
					if href == nil {
						href = nullableString(stringValue(snap["href"], 500))
					}
				}
			}
		}
		if title == "" {
			title = entityID
		}
		_, err := a.DB.Exec(ctx, `
			INSERT INTO feed_item_objects (id, feed_item_id, entity_kind, entity_id, title, summary, href, image_url, position, metadata, created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,$8,'{}'::jsonb,$9)
			ON CONFLICT (feed_item_id, entity_kind, entity_id) DO UPDATE SET title=EXCLUDED.title, summary=EXCLUDED.summary, href=EXCLUDED.href, position=EXCLUDED.position`,
			id.New(), feedID, entityKind, entityID, title, summary, href, position, now)
		if err != nil {
			return err
		}
		position++
	}
	return nil
}

func compatAttachKind(raw string) string {
	value := strings.ToLower(strings.TrimSpace(raw))
	switch value {
	case "article", "note", "notes", "idea":
		return "idea"
	case "task", "tasks", "goal":
		return "goal"
	case "workflow", "workflows", "flow":
		return "flow"
	case "session", "sessions", "agent_session", "agentic_session", "agentic_sessions":
		return "agent_session"
	case "feed_item", "post", "feed":
		return "feed"
	case "event", "form", "agent":
		return value
	}
	return ""
}

func (a *App) CompatCreateFeedItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to post to the feed")
	}
	actorKind, actorID, actorName, actorHandle, actorAvatar := a.compatResolveActor(ctx, userID, body)
	bodyText := stringValue(body["body"], 200_000)
	title := strings.TrimSpace(stringValue(body["title"], 206))
	if title == "" {
		if snip := compatSnippetPtr(bodyText, 120); snip != nil {
			title = *snip
		} else {
			title = "Untitled update"
		}
	}
	if title == "" && strings.TrimSpace(bodyText) == "" {
		return nil, BadRequest("Add a title or some content first")
	}
	now := compatNow()
	nowISO := isoValue(now)
	feedID := strings.TrimSpace(stringValue(body["id"], 64))
	if feedID == "" {
		feedID = id.New()
	}
	category := strings.TrimSpace(stringValue(body["category"], 40))
	if category == "" {
		category = "update"
	}
	format := strings.TrimSpace(stringValue(body["format"], 32))
	if format == "" {
		format = "markdown"
	}
	summary := nullableString(stringValue(body["summary"], 500))
	if summary == nil {
		if snip := compatSnippetPtr(bodyText, 280); snip != nil {
			summary = snip
		}
	}
	href := nullableString(stringValue(body["href"], 500))
	cover := nullableString(stringValue(body["coverColor"], 40))
	var existingUser string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM feed_items WHERE id = $1`, feedID).Scan(&existingUser)
	if err == nil && existingUser != userID {
		return nil, BadRequest("Feed item not found")
	}
	if err == nil {
		_, err = a.DB.Exec(ctx, `
			UPDATE feed_items SET actor_kind=$2, actor_id=$3, actor_name=$4, actor_handle=$5, actor_avatar_url=$6,
				title=$7, body=$8, summary=$9, category=$10, cover_color=$11, href=$12, format=$13,
				is_published=TRUE, status='published', published_at=$14, updated_at=$14 WHERE id=$1`,
			feedID, actorKind, actorID, actorName, nullableString(actorHandle), actorAvatar, title, bodyText, summary, category, cover, href, format, nowISO)
	} else if err == pgx.ErrNoRows {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO feed_items (id, user_id, actor_kind, actor_id, actor_name, actor_handle, actor_avatar_url,
				title, body, summary, category, source_kind, source_id, href, cover_color, format, status,
				is_published, is_pinned, is_featured, is_deleted, published_at, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'feed',NULL,$12,$13,$14,'published',TRUE,FALSE,FALSE,FALSE,$15,$15,$15)`,
			feedID, userID, actorKind, actorID, actorName, nullableString(actorHandle), actorAvatar, title, bodyText,
			summary, category, href, cover, format, nowISO)
	}
	if err != nil {
		return nil, err
	}
	if raw, ok := body["objects"]; ok {
		if err := a.compatFeedWriteObjects(ctx, userID, feedID, raw, nowISO); err != nil {
			return nil, err
		}
	}
	item, err := a.compatReadFeedItem(ctx, feedID, userID)
	if err != nil {
		return nil, err
	}
	action := "create"
	if existingUser == userID {
		action = "update"
	}
	if item != nil {
		_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", feedID, action, "feed_items", item)
	}
	return item, nil
}

func (a *App) CompatUpdateFeedItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update this feed item")
	}
	feedID := strings.TrimSpace(stringValue(body["id"], 120))
	var ownerID string
	var isDeleted bool
	var updatedAt time.Time
	err := a.DB.QueryRow(ctx, `SELECT user_id, is_deleted, updated_at FROM feed_items WHERE id = $1`, feedID).Scan(&ownerID, &isDeleted, &updatedAt)
	if err == pgx.ErrNoRows {
		return nil, BadRequest("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, BadRequest("You do not have access to this feed item")
	}
	if isDeleted {
		return compatConflict(feedID, "trashed", updatedAt), nil
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return compatConflict(feedID, "stale", updatedAt), nil
	}
	now := compatNow()
	nowISO := isoValue(now)
	sets := []string{"updated_at = $2"}
	args := []any{feedID, nowISO}
	add := func(col string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if value, ok := pick(body, "title"); ok {
		title := strings.TrimSpace(stringValue(value, 206))
		if title == "" {
			title = "Untitled update"
		}
		add("title", title)
	}
	if value, ok := pick(body, "body"); ok {
		text := stringValue(value, 200_000)
		add("body", text)
		if _, hasSummary := pick(body, "summary"); !hasSummary {
			add("summary", compatSnippetPtr(text, 280))
		}
	}
	if value, ok := pick(body, "summary"); ok {
		if value == nil {
			add("summary", nil)
		} else {
			add("summary", stringValue(value, 500))
		}
	}
	if value, ok := pick(body, "category"); ok {
		cat := strings.TrimSpace(stringValue(value, 40))
		if cat == "" {
			cat = "update"
		}
		add("category", cat)
	}
	if value, ok := pick(body, "coverColor"); ok {
		if value == nil {
			add("cover_color", nil)
		} else {
			add("cover_color", stringValue(value, 40))
		}
	}
	if value, ok := pick(body, "format"); ok {
		format := strings.TrimSpace(stringValue(value, 32))
		if format == "" {
			format = "markdown"
		}
		add("format", format)
	}
	if value, ok := pick(body, "isPinned"); ok {
		add("is_pinned", boolValue(value))
	}
	if value, ok := pick(body, "isPublished"); ok {
		published := boolValue(value)
		add("is_published", published)
		if published {
			add("status", "published")
		} else {
			add("status", "draft")
		}
	}
	if value, ok := pick(body, "href"); ok {
		if value == nil {
			add("href", nil)
		} else {
			add("href", stringValue(value, 500))
		}
	}
	query := `UPDATE feed_items SET ` + strings.Join(sets, ", ") + ` WHERE id = $1`
	if _, err := a.DB.Exec(ctx, query, args...); err != nil {
		return nil, err
	}
	if raw, ok := body["objects"]; ok {
		if err := a.compatFeedWriteObjects(ctx, userID, feedID, raw, nowISO); err != nil {
			return nil, err
		}
	}
	item, err := a.compatReadFeedItem(ctx, feedID, userID)
	if err != nil {
		return nil, err
	}
	if item != nil {
		_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", feedID, "update", "feed_items", item)
	}
	return map[string]any{"id": feedID, "updatedAt": nowISO, "item": item}, nil
}

func (a *App) CompatDeleteFeedItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete this feed item")
	}
	feedID := strings.TrimSpace(stringValue(body["id"], 120))
	var ownerID string
	var isDeleted bool
	var updatedAt time.Time
	err := a.DB.QueryRow(ctx, `SELECT user_id, is_deleted, updated_at FROM feed_items WHERE id = $1`, feedID).Scan(&ownerID, &isDeleted, &updatedAt)
	if err == pgx.ErrNoRows {
		return nil, BadRequest("Feed item not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		return nil, BadRequest("You do not have access to this feed item")
	}
	if isDeleted {
		return map[string]any{"id": feedID, "updatedAt": isoValue(updatedAt)}, nil
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return compatConflict(feedID, "stale", updatedAt), nil
	}
	nowISO := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, is_published = FALSE, status = 'deleted', updated_at = $2 WHERE id = $1`, feedID, nowISO); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", feedID, "delete", "feed_items", map[string]any{"id": feedID, "isDeleted": true, "updatedAt": nowISO})
	return map[string]any{"id": feedID, "updatedAt": nowISO}, nil
}

func (a *App) compatAssertFeedInteractive(ctx context.Context, feedID, viewerID string) (compatFeedRow, error) {
	rows, err := a.compatFeedLoadRows(ctx, `id = $1 AND is_deleted = FALSE LIMIT 1`, feedID)
	if err != nil {
		return compatFeedRow{}, err
	}
	if len(rows) == 0 || (!rows[0].IsPublished && rows[0].UserID != viewerID) {
		return compatFeedRow{}, BadRequest("Feed item not found")
	}
	return rows[0], nil
}

func (a *App) compatInteractionState(ctx context.Context, feedID, userID string) (map[string]any, error) {
	var likes, comments, reposts int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM feed_likes WHERE feed_item_id = $1`, feedID).Scan(&likes)
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM feed_comments WHERE feed_item_id = $1 AND is_deleted = FALSE`, feedID).Scan(&comments)
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM feed_reposts WHERE feed_item_id = $1`, feedID).Scan(&reposts)
	var liked, reposted, saved bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feed_likes WHERE feed_item_id = $1 AND user_id = $2)`, feedID, userID).Scan(&liked)
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feed_reposts WHERE feed_item_id = $1 AND user_id = $2)`, feedID, userID).Scan(&reposted)
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feed_saves WHERE feed_item_id = $1 AND user_id = $2)`, feedID, userID).Scan(&saved)
	return map[string]any{
		"feedItemId": feedID, "likeCount": likes, "commentCount": comments, "repostCount": reposts,
		"liked": liked, "reposted": reposted, "saved": saved,
	}, nil
}

func (a *App) compatToggleFeedTable(ctx context.Context, userID, feedID, table string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to interact with feed posts")
	}
	if _, err := a.compatAssertFeedInteractive(ctx, feedID, userID); err != nil {
		return nil, err
	}
	var existing string
	var err error
	if table == "feed_reposts" {
		err = a.DB.QueryRow(ctx, `SELECT id FROM feed_reposts WHERE feed_item_id = $1 AND user_id = $2 LIMIT 1`, feedID, userID).Scan(&existing)
	} else {
		err = a.DB.QueryRow(ctx, `SELECT id FROM `+table+` WHERE feed_item_id = $1 AND user_id = $2 LIMIT 1`, feedID, userID).Scan(&existing)
	}
	if err == nil && existing != "" {
		_, err = a.DB.Exec(ctx, `DELETE FROM `+table+` WHERE id = $1`, existing)
	} else if err == pgx.ErrNoRows {
		_, err = a.DB.Exec(ctx, `INSERT INTO `+table+` (id, feed_item_id, user_id, created_at) VALUES ($1,$2,$3,now())`, id.New(), feedID, userID)
	}
	if err != nil {
		return nil, err
	}
	return a.compatInteractionState(ctx, feedID, userID)
}

func (a *App) CompatToggleFeedLike(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	return a.compatToggleFeedTable(ctx, userID, stringValue(body["feedItemId"], 120), "feed_likes")
}

func (a *App) CompatToggleFeedSave(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	return a.compatToggleFeedTable(ctx, userID, stringValue(body["feedItemId"], 120), "feed_saves")
}

func (a *App) CompatToggleFeedRepost(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	feedID := stringValue(body["feedItemId"], 120)
	if userID == "" {
		return nil, BadRequest("Sign in to repost feed posts")
	}
	target, err := a.compatAssertFeedInteractive(ctx, feedID, userID)
	if err != nil {
		return nil, err
	}
	var existingID string
	var repostItemID *string
	err = a.DB.QueryRow(ctx, `SELECT id, repost_item_id FROM feed_reposts WHERE feed_item_id = $1 AND user_id = $2 LIMIT 1`, feedID, userID).Scan(&existingID, &repostItemID)
	now := compatNow()
	nowISO := isoValue(now)
	if err == nil {
		if _, err := a.DB.Exec(ctx, `DELETE FROM feed_reposts WHERE id = $1`, existingID); err != nil {
			return nil, err
		}
		if repostItemID != nil && *repostItemID != "" {
			_, _ = a.DB.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, is_published = FALSE, status = 'deleted', updated_at = $3 WHERE id = $1 AND user_id = $2`, *repostItemID, userID, nowISO)
			_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", *repostItemID, "delete", "feed_items", map[string]any{"id": *repostItemID, "isDeleted": true, "updatedAt": nowISO})
		}
	} else if err == pgx.ErrNoRows {
		kind, actorID, actorName, actorHandle, actorAvatar := a.compatResolveActor(ctx, userID, nil)
		repostID := id.New()
		category := target.Category
		if category == "article" {
			category = "update"
		}
		title := target.Title
		if title == "" {
			title = "Repost"
		}
		summary := target.Summary
		if summary == nil || *summary == "" {
			summary = compatSnippetPtr(target.Body, 280)
		}
		href := target.Href
		if href == nil || *href == "" {
			h := "/feed/" + target.ID
			href = &h
		}
		metadata, _ := json.Marshal(map[string]any{
			"repostOf": target.ID, "repostOfTitle": target.Title, "repostOfAuthor": target.ActorName,
			"repostOfHandle": target.ActorHandle, "repostOfCategory": target.Category, "repostOfHref": target.Href,
		})
		_, err := a.DB.Exec(ctx, `
			INSERT INTO feed_items (id, user_id, actor_kind, actor_id, actor_name, actor_handle, actor_avatar_url,
				title, body, summary, category, source_kind, source_id, href, cover_color, format, metadata, status,
				is_published, is_pinned, is_featured, is_deleted, published_at, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'',$9,$10,'feed_repost',$11,$12,$13,'markdown',$14::jsonb,'published',TRUE,FALSE,FALSE,FALSE,$15,$15,$15)`,
			repostID, userID, kind, actorID, actorName, nullableString(actorHandle), actorAvatar, title, summary,
			category, target.ID+":"+userID, href, target.CoverColor, string(metadata), nowISO)
		if err != nil {
			return nil, err
		}
		if _, err := a.DB.Exec(ctx, `INSERT INTO feed_reposts (id, feed_item_id, user_id, repost_item_id, created_at) VALUES ($1,$2,$3,$4,now())`, id.New(), feedID, userID, repostID); err != nil {
			return nil, err
		}
		_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "feed", repostID, "create", "feed_items", map[string]any{"id": repostID})
	} else {
		return nil, err
	}
	return a.compatInteractionState(ctx, feedID, userID)
}

// ---- Feed comments ----

func (a *App) compatFeedCommentView(ctx context.Context, commentID, feedID, userID, body string, createdAt, updatedAt interface{}) map[string]any {
	displayName, username, avatarURL, accountName, accountUsername, image := "", "", "", "", "", ""
	var dn, un, av *string
	_ = a.DB.QueryRow(ctx, `SELECT display_name, username, avatar_url FROM profiles WHERE user_id = $1`, userID).Scan(&dn, &un, &av)
	_ = a.DB.QueryRow(ctx, `SELECT name, username, image FROM users WHERE id = $1`, userID).Scan(&accountName, &accountUsername, &image)
	if dn != nil {
		displayName = *dn
	}
	if un != nil {
		username = *un
	}
	if av != nil {
		avatarURL = *av
	}
	name := displayName
	if name == "" {
		name = accountName
	}
	if name == "" {
		name = "Kylrix user"
	}
	handle := username
	if handle == "" {
		handle = accountUsername
	}
	if avatarURL == "" {
		avatarURL = image
	}
	return map[string]any{
		"id": commentID, "feedItemId": feedID, "userId": userID, "authorName": name,
		"authorHandle": nullableString(handle), "authorAvatarUrl": nullableString(avatarURL),
		"body": body, "createdAt": createdAt, "updatedAt": updatedAt,
	}
}

func (a *App) CompatListFeedComments(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	feedID := stringValue(body["feedItemId"], 120)
	if _, err := a.compatAssertFeedInteractive(ctx, feedID, userID); err != nil {
		return []map[string]any{}, err
	}
	rows, err := a.DB.Query(ctx, `SELECT id, feed_item_id, user_id, body, created_at, updated_at FROM feed_comments WHERE feed_item_id = $1 AND is_deleted = FALSE ORDER BY created_at ASC`, feedID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var cid, fid, uid, body string
		var created, updated time.Time
		if err := rows.Scan(&cid, &fid, &uid, &body, &created, &updated); err != nil {
			return nil, err
		}
		out = append(out, a.compatFeedCommentView(ctx, cid, fid, uid, body, isoValue(created), isoValue(updated)))
	}
	return out, rows.Err()
}

func (a *App) CompatAddFeedComment(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to comment on feed posts")
	}
	feedID := stringValue(body["feedItemId"], 120)
	if _, err := a.compatAssertFeedInteractive(ctx, feedID, userID); err != nil {
		return nil, err
	}
	text := strings.TrimSpace(stringValue(body["body"], 4000))
	if text == "" {
		return nil, BadRequest("Write a comment first")
	}
	now := compatNow()
	nowISO := isoValue(now)
	commentID := id.New()
	if _, err := a.DB.Exec(ctx, `INSERT INTO feed_comments (id, feed_item_id, user_id, body, is_deleted, created_at, updated_at) VALUES ($1,$2,$3,$4,FALSE,$5,$5)`, commentID, feedID, userID, text, nowISO); err != nil {
		return nil, err
	}
	return a.compatFeedCommentView(ctx, commentID, feedID, userID, text, nowISO, nowISO), nil
}

func (a *App) CompatDeleteFeedComment(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete comments")
	}
	commentID := stringValue(body["id"], 120)
	var feedID, ownerID string
	err := a.DB.QueryRow(ctx, `SELECT feed_item_id, user_id FROM feed_comments WHERE id = $1`, commentID).Scan(&feedID, &ownerID)
	if err == pgx.ErrNoRows {
		return nil, BadRequest("Comment not found")
	}
	if err != nil {
		return nil, err
	}
	if ownerID != userID {
		var feedOwner string
		_ = a.DB.QueryRow(ctx, `SELECT user_id FROM feed_items WHERE id = $1`, feedID).Scan(&feedOwner)
		if feedOwner != userID {
			return nil, BadRequest("You do not have access to this comment")
		}
	}
	if _, err := a.DB.Exec(ctx, `UPDATE feed_comments SET is_deleted = TRUE, updated_at = $2 WHERE id = $1`, commentID, isoValue(compatNow())); err != nil {
		return nil, err
	}
	return map[string]any{"id": commentID, "deleted": true}, nil
}

// ---- Publishable objects and publication ----

func (a *App) CompatListPublishableObjects(ctx context.Context, userID string) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	out := []map[string]any{}
	// Queries are separate to keep SQL simple and bounded.
	type pObj struct {
		id, kind, title string
		summary         *string
		href            string
		published       bool
		updated         time.Time
	}
	items := []pObj{}
	readRows := func(kind, query string, scan func(scanner interface{ Scan(...any) error }) (pObj, error), args ...any) {
		rows, err := a.DB.Query(ctx, query, args...)
		if err != nil {
			return
		}
		defer rows.Close()
		for rows.Next() {
			if item, err := scan(rows); err == nil {
				item.kind = kind
				items = append(items, item)
			}
		}
	}
	readRows("idea", `SELECT id, title, COALESCE(summary, content), is_article, is_published OR is_public, updated_at FROM ideas WHERE user_id = $1 AND is_trashed = FALSE AND is_encrypted = FALSE ORDER BY updated_at DESC LIMIT 40`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		var isArticle bool
		err := s.Scan(&item.id, &item.title, &item.summary, &isArticle, &item.published, &item.updated)
		item.title = strings.TrimSpace(item.title)
		if item.title == "" {
			item.title = "Untitled idea"
		}
		item.href = "/idea/" + item.id
		if isArticle {
			item.href = "/article/" + item.id
		}
		if item.summary != nil {
			text := *item.summary
			item.summary = compatSnippetPtr(text, 180)
		}
		return item, err
	}, userID)
	readRows("goal", `SELECT id, title, description, is_published, updated_at FROM goals WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 30`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		var desc *string
		err := s.Scan(&item.id, &item.title, &desc, &item.published, &item.updated)
		if item.title == "" {
			item.title = "Untitled goal"
		}
		if desc != nil {
			item.summary = compatSnippetPtr(*desc, 180)
		}
		item.href = "/goal/" + item.id
		return item, err
	}, userID)
	readRows("event", `SELECT id, title, description, is_published OR is_public, updated_at FROM events WHERE creator_id = $1 AND is_trashed = FALSE AND is_deleted = FALSE ORDER BY updated_at DESC LIMIT 30`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		var desc *string
		err := s.Scan(&item.id, &item.title, &desc, &item.published, &item.updated)
		if item.title == "" {
			item.title = "Untitled event"
		}
		if desc != nil {
			item.summary = compatSnippetPtr(*desc, 180)
		}
		item.href = "/events/" + item.id
		return item, err
	}, userID)
	readRows("form", `SELECT id, title, description, is_published OR is_public, updated_at FROM forms WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 30`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		var desc *string
		err := s.Scan(&item.id, &item.title, &desc, &item.published, &item.updated)
		if item.title == "" {
			item.title = "Untitled form"
		}
		if desc != nil {
			item.summary = compatSnippetPtr(*desc, 180)
		}
		item.href = "/form/" + item.id
		return item, err
	}, userID)
	readRows("flow", `SELECT id, name, description, is_published OR is_public, updated_at FROM workflows WHERE owner_id = $1 AND is_trash = FALSE ORDER BY updated_at DESC LIMIT 25`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		var desc *string
		err := s.Scan(&item.id, &item.title, &desc, &item.published, &item.updated)
		if item.title == "" {
			item.title = "Untitled flow"
		}
		if desc != nil {
			item.summary = compatSnippetPtr(*desc, 180)
		}
		item.href = "/flow/" + item.id
		return item, err
	}, userID)
	readRows("agent_session", `SELECT id, COALESCE(session_title, ''), is_published OR is_public, updated_at FROM agentic_sessions WHERE user_id = $1 AND is_trash = FALSE ORDER BY updated_at DESC LIMIT 25`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		err := s.Scan(&item.id, &item.title, &item.published, &item.updated)
		if item.title == "" {
			item.title = "Agent session"
		}
		item.href = "/agents/" + item.id
		return item, err
	}, userID)
	readRows("agent", `SELECT id, COALESCE(NULLIF(display_name, ''), CASE WHEN username IS NOT NULL AND username <> '' THEN '@' || username ELSE 'Agent' END), bio, is_published OR is_public, updated_at FROM agents WHERE owner_id = $1 ORDER BY updated_at DESC LIMIT 25`, func(s interface{ Scan(...any) error }) (pObj, error) {
		var item pObj
		var bio *string
		err := s.Scan(&item.id, &item.title, &bio, &item.published, &item.updated)
		if bio != nil {
			item.summary = compatSnippetPtr(*bio, 180)
		}
		item.href = "/agents/" + item.id
		return item, err
	}, userID)
	sort.Slice(items, func(i, j int) bool { return items[i].updated.After(items[j].updated) })
	if len(items) > 120 {
		items = items[:120]
	}
	for _, item := range items {
		out = append(out, map[string]any{"id": item.id, "kind": item.kind, "title": item.title, "summary": item.summary, "href": item.href, "isPublished": item.published, "updatedAt": isoValue(item.updated)})
	}
	return out, nil
}

func (a *App) CompatPublishObject(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to publish to the feed")
	}
	kind := compatPublishKind(body["sourceKind"])
	sourceID := strings.TrimSpace(stringValue(body["sourceId"], 120))
	if kind == "" || sourceID == "" {
		return nil, BadRequest("This object type cannot be published to the feed")
	}
	now := compatNow()
	if _, err := a.compatPublishSnapshot(ctx, userID, kind, sourceID); err != nil {
		return nil, err
	}
	if err := a.compatSetObjectPublication(ctx, userID, kind, sourceID, true, now); err != nil {
		return nil, err
	}
	return a.compatSyncPublishedToFeed(ctx, userID, kind, sourceID, true, body, now)
}

func (a *App) CompatUnpublishObject(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update the feed")
	}
	kind := compatPublishKind(body["sourceKind"])
	sourceID := strings.TrimSpace(stringValue(body["sourceId"], 120))
	if kind == "" || sourceID == "" {
		return nil, BadRequest("This object type cannot be unpublished")
	}
	if _, err := a.compatPublishSnapshot(ctx, userID, kind, sourceID); err != nil {
		return nil, err
	}
	now := compatNow()
	if err := a.compatSetObjectPublication(ctx, userID, kind, sourceID, false, now); err != nil {
		return nil, err
	}
	if _, err := a.compatSyncPublishedToFeed(ctx, userID, kind, sourceID, false, nil, now); err != nil {
		return nil, err
	}
	return map[string]any{"id": sourceID, "published": false}, nil
}

// ---- Article chapters ----

func (a *App) compatOwnedArticle(ctx context.Context, userID, articleID string) (string, *string, bool, error) {
	var ownerID string
	var workspaceID *string
	var isArticle, isTrashed bool
	err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_article, is_trashed FROM ideas WHERE id = $1`, articleID).Scan(&ownerID, &workspaceID, &isArticle, &isTrashed)
	if err != nil {
		if err == pgx.ErrNoRows {
			return "", nil, false, BadRequest("Article not found")
		}
		return "", nil, false, err
	}
	if ownerID != userID || isTrashed {
		return "", nil, false, BadRequest("Article not found")
	}
	return ownerID, workspaceID, isArticle, nil
}

func (a *App) CompatListArticleChapters(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	articleID := stringValue(body["articleId"], 120)
	var ownerID string
	var isPublished, isPublic, isTrashed bool
	err := a.DB.QueryRow(ctx, `SELECT user_id, is_published, is_public, is_trashed FROM ideas WHERE id = $1`, articleID).Scan(&ownerID, &isPublished, &isPublic, &isTrashed)
	if err == pgx.ErrNoRows || isTrashed {
		return []map[string]any{}, nil
	}
	if err != nil {
		return nil, err
	}
	if !isPublished && !isPublic && (userID == "" || ownerID != userID) {
		return []map[string]any{}, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT ac.id, ac.chapter_id, ac.label, ac.position, i.title, i.summary, i.content, i.is_encrypted, i.updated_at
		FROM article_chapters ac INNER JOIN ideas i ON i.id = ac.chapter_id
		WHERE ac.article_id = $1 AND i.is_trashed = FALSE ORDER BY ac.position ASC`, articleID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var rowID, chapterID, title, content string
		var label, summary *string
		var position int
		var encrypted bool
		var updated time.Time
		if err := rows.Scan(&rowID, &chapterID, &label, &position, &title, &summary, &content, &encrypted, &updated); err != nil {
			return nil, err
		}
		if encrypted && (userID == "" || ownerID != userID) {
			continue
		}
		displayTitle := strings.TrimSpace(title)
		if displayTitle == "" {
			if label != nil && *label != "" {
				displayTitle = *label
			} else {
				displayTitle = "Untitled chapter"
			}
		}
		src := content
		if summary != nil && *summary != "" {
			src = *summary
		}
		out = append(out, map[string]any{
			"id": rowID, "chapterId": chapterID, "label": label, "position": position,
			"title": displayTitle, "summary": compatSnippetPtr(src, 240), "content": content,
			"updatedAt": isoValue(updated), "href": "/article/" + articleID + "?chapter=" + chapterID,
		})
	}
	return out, rows.Err()
}

func (a *App) CompatAddArticleChapter(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to edit this article")
	}
	articleID := stringValue(body["articleId"], 120)
	_, workspaceID, _, err := a.compatOwnedArticle(ctx, userID, articleID)
	if err != nil {
		return nil, err
	}
	now := compatNow()
	nowISO := isoValue(now)
	chapterID := strings.TrimSpace(stringValue(body["chapterId"], 64))
	if chapterID != "" {
		var ownerID string
		var trashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, is_trashed FROM ideas WHERE id = $1`, chapterID).Scan(&ownerID, &trashed)
		if err != nil || ownerID != userID || trashed {
			return nil, BadRequest("Chapter idea not found")
		}
		if chapterID == articleID {
			return nil, BadRequest("An article cannot be its own chapter")
		}
	} else {
		title := strings.TrimSpace(stringValue(body["title"], 206))
		if title == "" {
			title = "Untitled chapter"
		}
		content := stringValue(body["content"], 200_000)
		if title == "" && strings.TrimSpace(content) == "" {
			return nil, BadRequest("Add a chapter title or content")
		}
		chapterID = id.New()
		summary := nullableString(stringValue(body["summary"], 500))
		if summary == nil {
			summary = compatSnippetPtr(content, 280)
		}
		var summaryArg any
		if summary != nil {
			summaryArg = *summary
		}
		_, err := a.DB.Exec(ctx, `
			INSERT INTO ideas (id, user_id, title, content, summary, is_pinned, is_locked, is_published, is_public,
				is_article, is_workspace, workspace_id, is_trashed, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,FALSE,FALSE,FALSE,FALSE,FALSE,$6,$7,FALSE,$8,$8)`,
			chapterID, userID, title, content, summaryArg, workspaceID != nil, workspaceID, nowISO)
		if err != nil {
			return nil, err
		}
		_, _ = a.DB.Exec(ctx, `UPDATE ideas SET is_article = TRUE, updated_at = $2 WHERE id = $1`, articleID, nowISO)
		if workspaceID != nil && *workspaceID != "" {
			_, _ = a.DB.Exec(ctx, `INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id, created_at) VALUES ($1,$2,'note',$3,$4,now()) ON CONFLICT DO NOTHING`, id.New(), *workspaceID, chapterID, userID)
		}
		_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "idea", chapterID, "create", "ideas", map[string]any{"id": chapterID, "title": title, "content": content})
	}
	var existing string
	err = a.DB.QueryRow(ctx, `SELECT id FROM article_chapters WHERE article_id = $1 AND chapter_id = $2`, articleID, chapterID).Scan(&existing)
	if err == pgx.ErrNoRows {
		var maxPosition int
		_ = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(position), 0) FROM article_chapters WHERE article_id = $1`, articleID).Scan(&maxPosition)
		label := nullableString(stringValue(body["label"], 120))
		_, err = a.DB.Exec(ctx, `INSERT INTO article_chapters (id, article_id, chapter_id, user_id, position, label, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,now(),now())`, id.New(), articleID, chapterID, userID, maxPosition+1, label)
		if err != nil {
			return nil, err
		}
	}
	return a.CompatListArticleChapters(ctx, userID, map[string]any{"articleId": articleID})
}

func (a *App) CompatRemoveArticleChapter(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to edit this article")
	}
	articleID := stringValue(body["articleId"], 120)
	_, _, _, err := a.compatOwnedArticle(ctx, userID, articleID)
	if err != nil {
		return nil, err
	}
	chapterID := stringValue(body["chapterId"], 120)
	_, _ = a.DB.Exec(ctx, `DELETE FROM article_chapters WHERE article_id = $1 AND chapter_id = $2 AND user_id = $3`, articleID, chapterID, userID)
	return a.CompatListArticleChapters(ctx, userID, map[string]any{"articleId": articleID})
}

func (a *App) CompatReorderArticleChapters(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to edit this article")
	}
	articleID := stringValue(body["articleId"], 120)
	_, _, _, err := a.compatOwnedArticle(ctx, userID, articleID)
	if err != nil {
		return nil, err
	}
	nowISO := isoValue(compatNow())
	for position, chapterID := range stringSlice(body["chapterIds"]) {
		if position >= 100 {
			break
		}
		_, _ = a.DB.Exec(ctx, `UPDATE article_chapters SET position = $4, updated_at = $5 WHERE article_id = $1 AND chapter_id = $2 AND user_id = $3`, articleID, chapterID, userID, position, nowISO)
	}
	return a.CompatListArticleChapters(ctx, userID, map[string]any{"articleId": articleID})
}

// ---- Generic comments (note/object) ----

func (a *App) compatCanReadCommentTarget(ctx context.Context, userID, targetType, targetID string) bool {
	switch targetType {
	case "note", "idea":
		var ownerID string
		var isPublished, isPublic, isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, is_published, is_public, is_trashed FROM ideas WHERE id = $1`, targetID).Scan(&ownerID, &isPublished, &isPublic, &isTrashed)
		return err == nil && !isTrashed && (isPublished || isPublic || (userID != "" && ownerID == userID))
	case "vault":
		var ownerID string
		var metadata *string
		var trashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, metadata::text, is_trashed FROM vault_items WHERE id = $1`, targetID).Scan(&ownerID, &metadata, &trashed)
		if err != nil || trashed {
			return false
		}
		if metadata != nil {
			var m map[string]any
			if json.Unmarshal([]byte(*metadata), &m) == nil && (boolValue(m["isPublic"]) || boolValue(m["isGuest"])) {
				return true
			}
		}
		return userID != "" && ownerID == userID
	case "totp":
		var ownerID string
		var metadata *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, metadata::text FROM totp_secrets WHERE id = $1`, targetID).Scan(&ownerID, &metadata)
		if err != nil {
			return false
		}
		if metadata != nil {
			var m map[string]any
			if json.Unmarshal([]byte(*metadata), &m) == nil && (boolValue(m["isPublic"]) || boolValue(m["isGuest"])) {
				return true
			}
		}
		return userID != "" && ownerID == userID
	case "form":
		var ownerID string
		var isPublic, isPublished, isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, is_public, is_published, is_trashed FROM forms WHERE id = $1`, targetID).Scan(&ownerID, &isPublic, &isPublished, &isTrashed)
		return err == nil && !isTrashed && (isPublic || isPublished || (userID != "" && ownerID == userID))
	case "agent_session":
		var ownerID string
		var isPublic, isGuest bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, is_public, is_guest FROM agentic_sessions WHERE id = $1`, targetID).Scan(&ownerID, &isPublic, &isGuest)
		return err == nil && (isPublic || isGuest || (userID != "" && ownerID == userID))
	case "flow":
		var ownerID string
		var isPublic bool
		err := a.DB.QueryRow(ctx, `SELECT owner_id, is_public FROM workflows WHERE id = $1`, targetID).Scan(&ownerID, &isPublic)
		return err == nil && (isPublic || (userID != "" && ownerID == userID))
	case "event":
		var ownerID string
		var isPublic, isDeleted, isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT creator_id, is_public, is_deleted, is_trashed FROM events WHERE id = $1`, targetID).Scan(&ownerID, &isPublic, &isDeleted, &isTrashed)
		return err == nil && !isDeleted && !isTrashed && (isPublic || (userID != "" && ownerID == userID))
	default: // goal
		var ownerID string
		var metadata *string
		var isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, metadata::text, is_trashed FROM goals WHERE id = $1`, targetID).Scan(&ownerID, &metadata, &isTrashed)
		if err != nil || isTrashed {
			return false
		}
		if userID != "" && ownerID == userID {
			return true
		}
		if metadata != nil {
			var m map[string]any
			if json.Unmarshal([]byte(*metadata), &m) == nil && boolValue(m["isPublic"]) {
				return true
			}
		}
		return false
	}
}

func compatCommentTarget(raw string) string {
	switch raw {
	case "event", "form", "flow", "agent_session", "vault", "totp", "goal":
		return raw
	default:
		return "goal"
	}
}

func (a *App) compatListComments(ctx context.Context, resourceType, resourceID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT c.id, c.content, c.created_at, u.name, COALESCE(p.username, u.username)
		FROM comments c
		LEFT JOIN users u ON u.id = c.user_id
		LEFT JOIN profiles p ON p.user_id = c.user_id
		WHERE c.resource_id = $1 AND c.resource_type = $2 AND COALESCE(c.is_trash, FALSE) = FALSE
		ORDER BY c.created_at ASC LIMIT 500`, resourceID, resourceType)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var cid string
		var content, createdAt *string
		var name, handle *string
		if err := rows.Scan(&cid, &content, &createdAt, &name, &handle); err != nil {
			return nil, err
		}
		author := "Someone"
		if name != nil && *name != "" {
			author = *name
		}
		c := ""
		if content != nil {
			c = *content
		}
		ts := ""
		if createdAt != nil {
			ts = *createdAt
		}
		out = append(out, map[string]any{"id": cid, "author": author, "authorUsername": handle, "content": c, "createdAt": ts})
	}
	return out, rows.Err()
}

func (a *App) CompatListNoteComments(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	noteID := stringValue(body["noteId"], 120)
	if !a.compatCanReadCommentTarget(ctx, userID, "note", noteID) {
		return []map[string]any{}, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, content, created_at, user_id FROM comments
		WHERE (resource_id = $1 OR note_id = $1 OR target_id = $1)
			AND (resource_type IS NULL OR resource_type IN ('note','idea')) AND COALESCE(is_trash, FALSE) = FALSE
		ORDER BY created_at ASC LIMIT 500`, noteID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var cid string
		var content, createdAt, uid *string
		if err := rows.Scan(&cid, &content, &createdAt, &uid); err != nil {
			return nil, err
		}
		author, handle := "Someone", ""
		if uid != nil {
			var name string
			var uh *string
			_ = a.DB.QueryRow(ctx, `SELECT COALESCE(p.display_name, u.name, 'Someone'), COALESCE(p.username, u.username) FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, *uid).Scan(&name, &uh)
			if name != "" {
				author = name
			}
			if uh != nil {
				handle = *uh
			}
		}
		c, ts := "", ""
		if content != nil {
			c = *content
		}
		if createdAt != nil {
			ts = *createdAt
		}
		out = append(out, map[string]any{"id": cid, "author": author, "authorUsername": nullableString(handle), "content": c, "createdAt": ts})
	}
	return out, rows.Err()
}

func (a *App) CompatAddNoteComment(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to comment")
	}
	noteID := stringValue(body["noteId"], 120)
	content := strings.TrimSpace(stringValue(body["content"], 10_000))
	if content == "" {
		return nil, BadRequest("Write a comment first")
	}
	if !a.compatCanReadCommentTarget(ctx, userID, "note", noteID) {
		return nil, BadRequest("This note is not open for comments")
	}
	nowISO := isoValue(compatNow())
	commentID := id.New()
	_, err := a.DB.Exec(ctx, `
		INSERT INTO comments (id, target_id, target_type, note_id, resource_id, resource_type, user_id, content,
			is_public, is_guest, is_trash, created_at, updated_at)
		VALUES ($1,$2,'note',$2,$2,'note',$3,$4,TRUE,FALSE,FALSE,$5,$5)`,
		commentID, noteID, userID, content, nowISO)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": commentID, "createdAt": nowISO}, nil
}

func (a *App) CompatListObjectComments(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	targetType := compatCommentTarget(stringValue(body["targetType"], 40))
	targetID := stringValue(body["targetId"], 120)
	if !a.compatCanReadCommentTarget(ctx, userID, targetType, targetID) {
		return []map[string]any{}, nil
	}
	return a.compatListComments(ctx, targetType, targetID)
}

func (a *App) CompatAddObjectComment(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to comment")
	}
	targetType := compatCommentTarget(stringValue(body["targetType"], 40))
	targetID := stringValue(body["targetId"], 120)
	content := strings.TrimSpace(stringValue(body["content"], 10_000))
	if content == "" {
		return nil, BadRequest("Write a comment first")
	}
	if !a.compatCanReadCommentTarget(ctx, userID, targetType, targetID) {
		return nil, BadRequest("This item is not open for comments")
	}
	nowISO := isoValue(compatNow())
	commentID := id.New()
	_, err := a.DB.Exec(ctx, `
		INSERT INTO comments (id, target_id, target_type, resource_id, resource_type, user_id, content,
			is_public, is_guest, is_trash, created_at, updated_at)
		VALUES ($1,$2,$3,$2,$3,$4,$5,TRUE,FALSE,FALSE,$6,$6)`,
		commentID, targetID, targetType, userID, content, nowISO)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": commentID, "createdAt": nowISO}, nil
}

// Keep pgx import used if queries are simplified later.
var _ = pgx.ErrNoRows
