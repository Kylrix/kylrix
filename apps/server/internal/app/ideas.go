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

type ideaRecord struct {
	ID          string
	UserID      string
	Title       string
	Content     string
	Summary     *string
	Category    *string
	Tags        []string
	Format      string
	Metadata    map[string]any
	IsPinned    bool
	IsLocked    bool
	IsEncrypted bool
	IsPublic    bool
	IsPublished bool
	IsArticle   bool
	IsWorkspace bool
	WorkspaceID *string
	IsTrashed   bool
	TrashedAt   *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (r ideaRecord) view() map[string]any {
	return map[string]any{
		"id":          r.ID,
		"userId":      r.UserID,
		"title":       r.Title,
		"content":     r.Content,
		"summary":     r.Summary,
		"category":    r.Category,
		"tags":        r.Tags,
		"format":      r.Format,
		"metadata":    r.Metadata,
		"isPinned":    r.IsPinned,
		"isLocked":    r.IsLocked,
		"isEncrypted": r.IsEncrypted,
		"isPublic":    r.IsPublic || r.IsPublished,
		"isPublished": r.IsPublished || r.IsPublic,
		"isArticle":   r.IsArticle,
		"isWorkspace": r.IsWorkspace,
		"workspaceId": r.WorkspaceID,
		"isTrashed":   r.IsTrashed,
		"trashedAt":   timeString(r.TrashedAt),
		"createdAt":   r.CreatedAt,
		"updatedAt":   r.UpdatedAt,
	}
}

const ideaColumns = `id, user_id, title, content, summary, category, tags, format, metadata,
	is_pinned, is_locked, is_encrypted, is_public, is_published, is_article, is_workspace,
	workspace_id, is_trashed, trashed_at, created_at, updated_at`

func scanIdea(scanner rowScanner) (ideaRecord, error) {
	var r ideaRecord
	var tagsJSON, metadataJSON []byte
	err := scanner.Scan(&r.ID, &r.UserID, &r.Title, &r.Content, &r.Summary, &r.Category, &tagsJSON, &r.Format, &metadataJSON,
		&r.IsPinned, &r.IsLocked, &r.IsEncrypted, &r.IsPublic, &r.IsPublished, &r.IsArticle, &r.IsWorkspace,
		&r.WorkspaceID, &r.IsTrashed, &r.TrashedAt, &r.CreatedAt, &r.UpdatedAt)
	if err != nil {
		return r, err
	}
	r.Tags = []string{}
	if len(tagsJSON) > 0 {
		_ = json.Unmarshal(tagsJSON, &r.Tags)
	}
	r.Metadata = decodeJSONMap(metadataJSON)
	return r, nil
}

func (a *App) ListIdeas(ctx context.Context, userID string, workspaceID *string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `SELECT `+ideaColumns+` FROM ideas i
			WHERE i.is_trashed = FALSE AND (
				i.workspace_id = $2 OR EXISTS (
					SELECT 1 FROM workspace_objects wo
					WHERE wo.entity_kind = 'note' AND wo.entity_id = i.id AND wo.workspace_id = $2
				)
			)
			ORDER BY i.is_pinned DESC, i.updated_at DESC LIMIT $1`, limit, *ws)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+ideaColumns+` FROM ideas i
			WHERE i.user_id = $1 AND i.workspace_id IS NULL AND i.is_workspace = FALSE AND i.is_trashed = FALSE
			ORDER BY i.is_pinned DESC, i.updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanIdea(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetIdea(ctx context.Context, userID, ideaID string) (map[string]any, error) {
	rec, err := scanIdea(a.DB.QueryRow(ctx, `SELECT `+ideaColumns+` FROM ideas WHERE id = $1 AND is_trashed = FALSE`, ideaID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Idea not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func resolveRecordID(body map[string]any) string {
	if value, ok := pickString(body, "id"); ok {
		trimmed := strings.TrimSpace(value)
		if trimmed != "" && len(trimmed) <= 120 {
			return trimmed
		}
	}
	return id.New()
}

func (a *App) CreateIdea(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 206))
	content := stringValue(firstPresent(body, "content", "body"), 0)
	if title == "" && strings.TrimSpace(content) == "" {
		return nil, BadRequest("Add a title or some content first")
	}
	if title == "" {
		firstLine := strings.TrimSpace(strings.Split(content, "\n")[0])
		title = stringValue(firstLine, 206)
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	tags := stringSlice(firstPresent(body, "tags"))
	tagsJSON, _ := json.Marshal(tags)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	format := strings.TrimSpace(stringValue(firstPresent(body, "format"), 40))
	if format == "" {
		format = "markdown"
	}
	published := boolValue(firstPresent(body, "isPublished", "is_published"))
	if _, present := pick(body, "isPublished", "is_published"); !present {
		published = boolValue(firstPresent(body, "isPublic", "is_public"))
	}
	isEncrypted := boolValue(firstPresent(body, "isEncrypted", "is_encrypted"))
	isArticle := boolValue(firstPresent(body, "isArticle", "is_article"))
	isPinned := boolValue(firstPresent(body, "isPinned", "is_pinned"))
	isLocked := boolValue(firstPresent(body, "isLocked", "is_locked"))
	summary := optionalString(firstPresent(body, "summary"), 2000)
	category := optionalString(firstPresent(body, "category"), 120)
	ideaID := resolveRecordID(body)
	now := time.Now().UTC()

	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO ideas (id, user_id, title, content, summary, category, tags, format, metadata,
				is_pinned, is_locked, is_encrypted, is_public, is_published, is_article, is_workspace, workspace_id,
				created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10,$11,$12,$13,$13,$14,$15,$16,$17,$17)`,
			ideaID, userID, title, content, summary, category, string(tagsJSON), format, string(metadataJSON),
			isPinned, isLocked, isEncrypted, published, isArticle, workspaceID != nil, workspaceID, now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "note", ideaID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "note", EntityID: ideaID,
			Operation: "create", TableID: "ideas",
			Payload: map[string]any{
				"id": ideaID, "title": title, "content": content, "summary": summary, "category": category,
				"tags": tags, "format": format, "metadata": decodeJSONMap(metadataJSON),
				"isPinned": isPinned, "isLocked": isLocked, "isEncrypted": isEncrypted,
				"isPublic": published, "isPublished": published, "isArticle": isArticle,
				"isWorkspace": workspaceID != nil, "workspaceId": workspaceID, "createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if published {
		_ = a.syncPublishedIdeaToFeed(ctx, userID, ideaID, true)
	}
	return a.GetIdea(ctx, userID, ideaID)
}

func (a *App) UpdateIdea(ctx context.Context, userID, ideaID string, body map[string]any) (map[string]any, error) {
	rec, err := scanIdea(a.DB.QueryRow(ctx, `SELECT `+ideaColumns+` FROM ideas WHERE id = $1 AND is_trashed = FALSE`, ideaID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Idea not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	newWorkspace, workspaceChanged, err := a.applyWorkspaceFields(ctx, body, rec.WorkspaceID)
	if err != nil {
		return nil, err
	}
	if workspaceChanged {
		newWorkspace, err = a.resolveWriteWorkspace(ctx, userID, newWorkspace)
		if err != nil {
			return nil, err
		}
	}
	title := rec.Title
	if value, ok := pickString(body, "title"); ok {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			title = stringValue(trimmed, 206)
		}
	}
	content := rec.Content
	if value, ok := pickString(body, "content", "body"); ok {
		content = value
	}
	summary := rec.Summary
	if value, ok := pickOptionalString(body, "summary"); ok {
		summary = value
	}
	category := rec.Category
	if value, ok := pickOptionalString(body, "category"); ok {
		category = value
	}
	tags := rec.Tags
	if value, ok := pickStringSlice(body, "tags"); ok {
		tags = value
	}
	tagsJSON, _ := json.Marshal(tags)
	metadata := rec.Metadata
	if value, ok := pick(body, "metadata"); ok {
		merged, err := mergeMetadata(mustJSON(metadata), value)
		if err != nil {
			return nil, wrapDBError(err)
		}
		metadata = decodeJSONMap(merged)
	}
	metadataJSON, _ := json.Marshal(metadata)
	isPinned := rec.IsPinned
	if value, ok := pickBool(body, "isPinned", "is_pinned"); ok {
		isPinned = value
	}
	isLocked := rec.IsLocked
	if value, ok := pickBool(body, "isLocked", "is_locked"); ok {
		isLocked = value
	}
	isEncrypted := rec.IsEncrypted
	if value, ok := pickBool(body, "isEncrypted", "is_encrypted"); ok {
		isEncrypted = value
	}
	isArticle := rec.IsArticle
	if value, ok := pickBool(body, "isArticle", "is_article"); ok {
		isArticle = value
	}
	published := rec.IsPublished || rec.IsPublic
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
		published = value
	} else if value, ok := pickBool(body, "isPublic", "is_public"); ok {
		published = value
	}
	format := rec.Format
	if value, ok := pickString(body, "format"); ok && strings.TrimSpace(value) != "" {
		format = stringValue(strings.TrimSpace(value), 40)
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE ideas SET title=$2, content=$3, summary=$4, category=$5, tags=$6::jsonb, format=$7,
				metadata=$8::jsonb, is_pinned=$9, is_locked=$10, is_encrypted=$11, is_public=$12,
				is_published=$12, is_article=$13, is_workspace=$14, workspace_id=$15, updated_at=$16
			WHERE id=$1`,
			ideaID, title, content, summary, category, string(tagsJSON), format, string(metadataJSON),
			isPinned, isLocked, isEncrypted, published, isArticle, newWorkspace != nil, newWorkspace, now); err != nil {
			return err
		}
		if workspaceChanged {
			if err := a.setWorkspaceLinkTx(ctx, tx, rec.UserID, "note", ideaID, newWorkspace); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: newWorkspace, EntityKind: "note", EntityID: ideaID,
			Operation: "update", TableID: "ideas",
			Payload: map[string]any{
				"id": ideaID, "title": title, "content": content, "summary": summary, "category": category,
				"tags": tags, "format": format, "metadata": metadata, "isPinned": isPinned,
				"isLocked": isLocked, "isEncrypted": isEncrypted, "isPublic": published,
				"isPublished": published, "isArticle": isArticle, "isWorkspace": newWorkspace != nil,
				"workspaceId": newWorkspace, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if published || rec.IsPublished || rec.IsPublic {
		_ = a.syncPublishedIdeaToFeed(ctx, rec.UserID, ideaID, published)
	}
	return a.GetIdea(ctx, userID, ideaID)
}

func (a *App) DeleteIdea(ctx context.Context, userID, ideaID string) (map[string]any, error) {
	rec, err := scanIdea(a.DB.QueryRow(ctx, `SELECT `+ideaColumns+` FROM ideas WHERE id = $1 AND is_trashed = FALSE`, ideaID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Idea not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE ideas SET is_trashed = TRUE, trashed_at = $2, updated_at = $2 WHERE id = $1`, ideaID, now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE feed_items SET is_deleted = TRUE, updated_at = $2 WHERE source_kind = 'idea' AND source_id = $1`, ideaID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: rec.WorkspaceID, EntityKind: "note", EntityID: ideaID,
			Operation: "delete", TableID: "ideas", Payload: map[string]any{"id": ideaID, "trashedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": ideaID, "success": true, "trashedAt": now}, nil
}

func mustJSON(value any) []byte {
	raw, _ := json.Marshal(value)
	return raw
}
