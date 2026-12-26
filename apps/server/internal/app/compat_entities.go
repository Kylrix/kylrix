package app

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func compatTrim(value any, max int) string {
	return truncateRunes(strings.TrimSpace(stringValue(value, 0)), max)
}

func compatString(value any, max int) string {
	return truncateRunes(stringValue(value, 0), max)
}

func compatBodyID(body map[string]any) string {
	value := compatTrim(body["id"], 64)
	if value != "" {
		return value
	}
	return ""
}

func compatTagsJSON(tags []string) string {
	return string(mustJSON(tags))
}

func (a *App) compatUpsertWorkspaceLink(ctx context.Context, userID string, workspaceID *string, kind, entityID string, now time.Time) error {
	if workspaceID == nil || strings.TrimSpace(*workspaceID) == "" {
		return nil
	}
	_, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id, created_at)
		VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (workspace_id, entity_kind, entity_id) DO NOTHING`,
		id.New(), *workspaceID, kind, entityID, userID, now)
	return err
}

func (a *App) compatScopeClause(ownerCol string) string {
	return "(" + ownerCol + " = $1 OR workspace_id = ANY($2) OR (workspace_id IS NULL AND " + ownerCol + " = ANY($3)))"
}

func (a *App) compatCaps(ctx context.Context, userID string) (CompatCaps, error) {
	return a.CompatCapabilities(ctx, userID)
}

// ---- Ideas ----

func (a *App) CompatListIdeas(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	personalOwners := caps.personalReadOthers(userID)
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, title, content, summary, tags, is_pinned, is_locked, is_encrypted,
		       is_public, is_published, is_article, workspace_id, created_at, updated_at
		FROM ideas
		WHERE is_trashed = FALSE AND `+a.compatScopeClause("user_id")+`
		ORDER BY is_pinned DESC, updated_at DESC LIMIT 200`,
		userID, caps.ReadIDs, personalOwners)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var ideaID, ideaUserID, title, content string
		var summary *string
		var tagsRaw []byte
		var isPinned, isLocked, isEncrypted, isPublic, isPublished, isArticle bool
		var workspaceID *string
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&ideaID, &ideaUserID, &title, &content, &summary, &tagsRaw, &isPinned, &isLocked, &isEncrypted, &isPublic, &isPublished, &isArticle, &workspaceID, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		if !caps.canListRecord(userID, ideaUserID, workspaceID, isEncrypted) {
			continue
		}
		pub := isPublic || isPublished
		out = append(out, map[string]any{
			"id": ideaID, "userId": ideaUserID, "title": title, "content": content,
			"summary": summary, "tags": parseTagsJSON(tagsRaw), "isPinned": isPinned,
			"isLocked": isLocked, "isEncrypted": isEncrypted, "isPublic": pub, "isPublished": pub,
			"isArticle": isArticle, "workspaceId": workspaceID,
			"createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatGetIdea(ctx context.Context, userID, ideaID string) (map[string]any, error) {
	if userID == "" || ideaID == "" {
		return nil, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID, title, content string
	var summary *string
	var tagsRaw []byte
	var isPinned, isLocked, isEncrypted, isPublic, isPublished, isArticle, isTrashed bool
	var workspaceID *string
	var createdAt, updatedAt time.Time
	err = a.DB.QueryRow(ctx, `
		SELECT user_id, title, content, summary, tags, is_pinned, is_locked, is_encrypted,
		       is_public, is_published, is_article, workspace_id, is_trashed, created_at, updated_at
		FROM ideas WHERE id = $1`, ideaID).
		Scan(&ownerID, &title, &content, &summary, &tagsRaw, &isPinned, &isLocked, &isEncrypted, &isPublic, &isPublished, &isArticle, &workspaceID, &isTrashed, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if isTrashed || !caps.canListRecord(userID, ownerID, workspaceID, isEncrypted) {
		return nil, nil
	}
	pub := isPublic || isPublished
	return map[string]any{
		"id": ideaID, "userId": ownerID, "title": title, "content": content, "summary": summary,
		"tags": parseTagsJSON(tagsRaw), "isPinned": isPinned, "isPublic": pub, "isPublished": pub,
		"isArticle": isArticle, "isLocked": isLocked, "isEncrypted": isEncrypted,
		"workspaceId": workspaceID, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
	}, nil
}

func (a *App) CompatCreateIdea(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to create an idea")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	recordID := compatBodyID(body)
	title := compatTrim(body["title"], 206)
	content := compatString(body["content"], 200000)
	if title == "" && strings.TrimSpace(content) == "" {
		return nil, BadRequest("Add a title or some content first")
	}
	if title == "" {
		firstLine := strings.TrimSpace(content)
		if idx := strings.IndexByte(firstLine, '\n'); idx >= 0 {
			firstLine = firstLine[:idx]
		}
		title = truncateRunes(firstLine, 206)
	}
	tags := normalizeTags(body["tags"])
	isPinned := boolValue(body["isPinned"])
	isPublic := false
	if value, ok := body["isPublished"]; ok {
		isPublic = boolValue(value)
	} else {
		isPublic = boolValue(body["isPublic"])
	}
	isArticle := boolValue(body["isArticle"])
	var workspaceID *string
	if value, ok := pickOptionalString(body, "workspaceId", "workspace_id"); ok && value != nil && strings.TrimSpace(*value) != "" {
		ws := strings.TrimSpace(*value)
		if !caps.WriteSet[ws] {
			return nil, BadRequest("You do not have access to that workspace")
		}
		workspaceID = &ws
	}
	var existingUserID, existingWorkspaceID string
	var existingCreatedAt, existingUpdatedAt time.Time
	var existingTrashed bool
	existing := false
	if recordID != "" {
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, created_at, updated_at, is_trashed FROM ideas WHERE id = $1`, recordID).
			Scan(&existingUserID, &ws, &existingCreatedAt, &existingUpdatedAt, &existingTrashed)
		if err == nil {
			existing = true
			if ws != nil {
				existingWorkspaceID = *ws
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}
	if existing {
		if existingUserID != userID {
			return nil, BadRequest("Idea not found")
		}
		if existingWorkspaceID != "" && !caps.WriteSet[existingWorkspaceID] {
			return nil, BadRequest("You do not have access to this idea")
		}
		if existingTrashed {
			return compatConflict(recordID, "trashed", existingUpdatedAt), nil
		}
	}
	if recordID == "" {
		recordID = id.New()
	}
	now := compatNow()
	nowISO := isoValue(now)
	tagsRaw := compatTagsJSON(tags)
	var existingWS *string
	if existingWorkspaceID != "" {
		existingWS = &existingWorkspaceID
	}
	_ = existingWS
	if existing {
		_, err = a.DB.Exec(ctx, `
			UPDATE ideas SET title = $2, content = $3, tags = $4::jsonb, is_pinned = $5,
			       is_public = $6, is_published = $6, is_article = $7,
			       is_workspace = $8, workspace_id = $9, updated_at = $10
			WHERE id = $1`,
			recordID, title, content, tagsRaw, isPinned, isPublic, isArticle, workspaceID != nil, workspaceID, now)
	} else {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO ideas (id, user_id, title, content, summary, tags, is_pinned, is_locked,
			                   is_encrypted, is_public, is_published, is_article, is_workspace,
			                   workspace_id, created_at, updated_at)
			VALUES ($1,$2,$3,$4,NULL,$5::jsonb,$6,FALSE,FALSE,$7,$7,$8,$9,$10,$11,$11)`,
			recordID, userID, title, content, tagsRaw, isPinned, isPublic, isArticle, workspaceID != nil, workspaceID, now)
	}
	if err != nil {
		return nil, err
	}
	if err := a.compatUpsertWorkspaceLink(ctx, userID, workspaceID, "note", recordID, now); err != nil {
		return nil, err
	}
	createdAt := now
	action := "create"
	if existing {
		createdAt = existingCreatedAt
		action = "update"
	}
	idea := map[string]any{
		"id": recordID, "title": title, "content": content, "summary": nil, "tags": tags,
		"isPinned": isPinned, "isLocked": false, "isEncrypted": false, "isPublic": isPublic,
		"isPublished": isPublic, "isArticle": isArticle, "workspaceId": workspaceID,
		"createdAt": isoValue(createdAt), "updatedAt": nowISO,
	}
	payload := map[string]any{
		"id": recordID, "title": title, "content": content, "tags": tags, "isPinned": isPinned,
		"isPublic": isPublic, "workspaceId": workspaceID, "createdAt": isoValue(createdAt), "updatedAt": nowISO,
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "idea", recordID, action, "ideas", payload)
	return idea, nil
}

func (a *App) CompatUpdateIdea(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update an idea")
	}
	ideaID := compatBodyID(body)
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID, title, content string
	var tagsRaw []byte
	var isPinned, isLocked, isEncrypted, isPublic, isPublished, isArticle, isTrashed bool
	var workspaceID *string
	var updatedAt time.Time
	err = a.DB.QueryRow(ctx, `
		SELECT user_id, title, content, tags, is_pinned, is_locked, is_encrypted, is_public,
		       is_published, is_article, workspace_id, is_trashed, updated_at
		FROM ideas WHERE id = $1`, ideaID).
		Scan(&ownerID, &title, &content, &tagsRaw, &isPinned, &isLocked, &isEncrypted, &isPublic, &isPublished, &isArticle, &workspaceID, &isTrashed, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Idea not found")
	}
	if err != nil {
		return nil, err
	}
	if !caps.canModifyRecord(userID, ownerID, workspaceID, isEncrypted) {
		return nil, BadRequest("You do not have access to this idea")
	}
	if isTrashed {
		return compatConflict(ideaID, "trashed", updatedAt), nil
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return compatConflict(ideaID, "stale", updatedAt), nil
	}
	now := compatNow()
	nowISO := isoValue(now)
	tags := parseTagsJSON(tagsRaw)
	targetIsPublic := isPublic
	if value, ok := body["isPublished"]; ok {
		targetIsPublic = boolValue(value)
	} else if value, ok := body["isPublic"]; ok {
		targetIsPublic = boolValue(value)
	}
	if value, ok := body["isPinned"]; ok {
		isPinned = boolValue(value)
	}
	if value, ok := body["isArticle"]; ok {
		isArticle = boolValue(value)
	}
	if value, ok := body["tags"]; ok {
		tags = normalizeTags(value)
	}
	if !isEncrypted && !isLocked {
		if value, ok := body["title"]; ok {
			title = compatTrim(value, 206)
		}
		if value, ok := body["content"]; ok {
			content = compatString(value, 200000)
		}
	}
	_, err = a.DB.Exec(ctx, `
		UPDATE ideas SET title = $2, content = $3, tags = $4::jsonb, is_pinned = $5,
		       is_public = $6, is_published = $6, is_article = $7, updated_at = $8
		WHERE id = $1`,
		ideaID, title, content, compatTagsJSON(tags), isPinned, targetIsPublic, isArticle, now)
	if err != nil {
		return nil, err
	}
	payload := map[string]any{
		"id": ideaID, "title": title, "content": content, "tags": tags, "isPinned": isPinned,
		"isPublic": targetIsPublic, "isArticle": isArticle, "updatedAt": nowISO,
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "idea", ideaID, "update", "ideas", payload)
	return map[string]any{"id": ideaID, "updatedAt": nowISO}, nil
}

func (a *App) CompatDeleteIdea(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete an idea")
	}
	ideaID := compatBodyID(body)
	if ideaID == "" {
		return nil, BadRequest("Missing idea id")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID, title string
	var isEncrypted, isTrashed bool
	var workspaceID *string
	var updatedAt time.Time
	err = a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, title, is_encrypted, is_trashed, updated_at FROM ideas WHERE id = $1`, ideaID).
		Scan(&ownerID, &workspaceID, &title, &isEncrypted, &isTrashed, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Idea not found")
	}
	if err != nil {
		return nil, err
	}
	if !caps.canModifyRecord(userID, ownerID, workspaceID, isEncrypted) {
		return nil, BadRequest("You do not have access to this idea")
	}
	if isTrashed {
		return map[string]any{"id": ideaID, "updatedAt": isoValue(updatedAt)}, nil
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return compatConflict(ideaID, "stale", updatedAt), nil
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE ideas SET is_trashed = TRUE, trashed_at = $2, updated_at = $2 WHERE id = $1`, ideaID, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "idea", ideaID, "delete", "ideas", map[string]any{
		"id": ideaID, "title": title, "isTrashed": true, "updatedAt": nowISO, "deletedAt": nowISO,
	})
	return map[string]any{"id": ideaID, "updatedAt": nowISO}, nil
}

// ---- Goals ----

func normalizeGoalStatus(raw string) string {
	switch raw {
	case "todo", "in_progress", "done", "blocked":
		return raw
	}
	return "todo"
}

func normalizeGoalPriority(raw string) string {
	switch raw {
	case "low", "medium", "high":
		return raw
	}
	return "medium"
}

func goalPublic(metadata map[string]any, isPublished bool) bool {
	if isPublished {
		return true
	}
	if value, ok := metadata["isPublic"].(bool); ok {
		return value
	}
	return false
}

func goalReminderEnabled(metadata map[string]any) bool {
	if value, ok := metadata["scheduled"].(bool); ok {
		return value
	}
	return true
}

func (a *App) CompatListGoals(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, title, description, status, priority, due_date, completed_at,
		       workspace_id, tags, metadata, is_encrypted, is_published, is_public, is_trashed,
		       created_at, updated_at
		FROM goals
		WHERE is_trashed = FALSE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT 300`, userID, caps.ReadIDs, caps.personalReadOthers(userID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var goalID, ownerID, title, description, status, priority string
		var dueDate *string
		var completedAt *time.Time
		var workspaceID *string
		var tagsRaw, metadataRaw []byte
		var isEncrypted, isPublished, isPublic, isTrashed bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&goalID, &ownerID, &title, &description, &status, &priority, &dueDate, &completedAt, &workspaceID, &tagsRaw, &metadataRaw, &isEncrypted, &isPublished, &isPublic, &isTrashed, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		if !caps.canListRecord(userID, ownerID, workspaceID, isEncrypted) {
			continue
		}
		meta := decodeJSONMap(metadataRaw)
		pub := goalPublic(meta, isPublished || isPublic)
		var completed any
		if completedAt != nil {
			completed = isoValue(*completedAt)
		}
		out = append(out, map[string]any{
			"id": goalID, "userId": ownerID, "title": title, "description": description,
			"status": normalizeGoalStatus(status), "priority": priority, "dueDate": dueDate,
			"completedAt": completed, "workspaceId": workspaceID, "tags": parseTagsJSON(tagsRaw),
			"isPublic": pub, "isPublished": pub, "isEncrypted": isEncrypted,
			"reminderEnabled": goalReminderEnabled(meta), "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatGetGoal(ctx context.Context, userID, goalID string) (map[string]any, error) {
	if userID == "" || goalID == "" {
		return nil, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID, title, description, status, priority string
	var dueDate *string
	var completedAt *time.Time
	var workspaceID *string
	var tagsRaw, metadataRaw []byte
	var isEncrypted, isPublished, isPublic, isTrashed bool
	var createdAt, updatedAt time.Time
	err = a.DB.QueryRow(ctx, `
		SELECT user_id, title, description, status, priority, due_date, completed_at, workspace_id,
		       tags, metadata, is_encrypted, is_published, is_public, is_trashed, created_at, updated_at
		FROM goals WHERE id = $1`, goalID).
		Scan(&ownerID, &title, &description, &status, &priority, &dueDate, &completedAt, &workspaceID, &tagsRaw, &metadataRaw, &isEncrypted, &isPublished, &isPublic, &isTrashed, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if isTrashed || !caps.canListRecord(userID, ownerID, workspaceID, isEncrypted) {
		return nil, nil
	}
	meta := decodeJSONMap(metadataRaw)
	pub := goalPublic(meta, isPublished || isPublic)
	var completed any
	if completedAt != nil {
		completed = isoValue(*completedAt)
	}
	return map[string]any{
		"id": goalID, "userId": ownerID, "title": title, "description": description,
		"status": normalizeGoalStatus(status), "priority": priority, "dueDate": dueDate,
		"completedAt": completed, "workspaceId": workspaceID, "tags": parseTagsJSON(tagsRaw),
		"isPublic": pub, "isPublished": pub, "isEncrypted": isEncrypted,
		"reminderEnabled": goalReminderEnabled(meta), "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
	}, nil
}

func (a *App) CompatCreateGoal(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to create a goal")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	recordID := compatBodyID(body)
	title := compatTrim(body["title"], 206)
	if title == "" {
		return nil, BadRequest("Give the goal a title")
	}
	description := compatString(body["description"], 20000)
	status := normalizeGoalStatus(strings.TrimSpace(stringValue(body["status"], 40)))
	if strings.TrimSpace(stringValue(body["status"], 40)) == "" {
		status = "todo"
	}
	priority := normalizeGoalPriority(strings.TrimSpace(stringValue(body["priority"], 20)))
	if strings.TrimSpace(stringValue(body["priority"], 20)) == "" {
		priority = "medium"
	}
	var dueDate *string
	if raw, ok := body["dueDate"]; ok && raw != nil {
		if text := strings.TrimSpace(stringValue(raw, 80)); text != "" {
			dueDate = &text
		}
	}
	tags := normalizeTags(body["tags"])
	var workspaceID *string
	if value, ok := pickOptionalString(body, "workspaceId", "workspace_id"); ok && value != nil && strings.TrimSpace(*value) != "" {
		ws := strings.TrimSpace(*value)
		if !caps.WriteSet[ws] {
			return nil, BadRequest("You do not have access to that workspace")
		}
		workspaceID = &ws
	}
	var existingUserID, existingWS string
	var existingCreatedAt, existingUpdatedAt, existingCompletedAt time.Time
	var existingHasCompleted, existingTrashed, existingEncrypted bool
	existing := false
	if recordID != "" {
		var ws *string
		var completed *time.Time
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, completed_at, created_at, updated_at, is_trashed, is_encrypted FROM goals WHERE id = $1`, recordID).
			Scan(&existingUserID, &ws, &completed, &existingCreatedAt, &existingUpdatedAt, &existingTrashed, &existingEncrypted)
		if err == nil {
			existing = true
			if ws != nil {
				existingWS = *ws
			}
			if completed != nil {
				existingHasCompleted = true
				existingCompletedAt = *completed
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}
	if existing {
		if existingUserID != userID {
			return nil, BadRequest("Goal not found")
		}
		if existingWS != "" && !caps.WriteSet[existingWS] {
			return nil, BadRequest("You do not have access to this goal")
		}
		if existingTrashed {
			return compatConflict(recordID, "trashed", existingUpdatedAt), nil
		}
	}
	if recordID == "" {
		recordID = id.New()
	}
	now := compatNow()
	nowISO := isoValue(now)
	var completedAt any
	var completedTime *time.Time
	if status == "done" {
		if existing && existingHasCompleted {
			completedTime = &existingCompletedAt
		} else {
			completedTime = &now
		}
		completedAt = isoValue(*completedTime)
	}
	if existing {
		_, err = a.DB.Exec(ctx, `
			UPDATE goals SET title = $2, description = $3, status = $4, priority = $5, due_date = $6,
			       completed_at = $7, tags = $8::jsonb, is_workspace = $9, workspace_id = $10, updated_at = $11
			WHERE id = $1`,
			recordID, title, description, status, priority, dueDate, completedTime, compatTagsJSON(tags), workspaceID != nil, workspaceID, now)
	} else {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO goals (id, user_id, title, description, status, priority, due_date, completed_at,
			                   tags, is_encrypted, is_workspace, workspace_id, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,FALSE,$10,$11,$12,$12)`,
			recordID, userID, title, description, status, priority, dueDate, completedTime, compatTagsJSON(tags), workspaceID != nil, workspaceID, now)
	}
	if err != nil {
		return nil, err
	}
	if err := a.compatUpsertWorkspaceLink(ctx, userID, workspaceID, "goal", recordID, now); err != nil {
		return nil, err
	}
	createdAt := now
	action := "create"
	if existing {
		createdAt = existingCreatedAt
		action = "update"
	}
	goal := map[string]any{
		"id": recordID, "title": title, "description": description, "status": status,
		"priority": priority, "dueDate": dueDate, "completedAt": completedAt,
		"workspaceId": workspaceID, "tags": tags, "isPublic": false, "isPublished": false,
		"isEncrypted": existing && existingEncrypted, "reminderEnabled": true,
		"createdAt": isoValue(createdAt), "updatedAt": nowISO,
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "goal", recordID, action, "goals", map[string]any{
		"id": recordID, "title": title, "description": description, "status": status,
		"priority": priority, "dueDate": dueDate, "completedAt": completedAt, "tags": tags,
		"workspaceId": workspaceID, "updatedAt": nowISO,
	})
	return goal, nil
}

func (a *App) compatCheckGoalMutation(ctx context.Context, userID string, body map[string]any, signInMsg string) (string, CompatCaps, *string, time.Time, error) {
	if userID == "" {
		return "", CompatCaps{}, nil, time.Time{}, BadRequest(signInMsg)
	}
	goalID := compatBodyID(body)
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return "", CompatCaps{}, nil, time.Time{}, err
	}
	var ownerID string
	var workspaceID *string
	var isEncrypted, isTrashed bool
	var updatedAt time.Time
	err = a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_encrypted, is_trashed, updated_at FROM goals WHERE id = $1`, goalID).
		Scan(&ownerID, &workspaceID, &isEncrypted, &isTrashed, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", CompatCaps{}, nil, time.Time{}, BadRequest("Goal not found")
	}
	if err != nil {
		return "", CompatCaps{}, nil, time.Time{}, err
	}
	if !caps.canModifyRecord(userID, ownerID, workspaceID, isEncrypted) {
		return "", CompatCaps{}, nil, time.Time{}, BadRequest("You do not have access to this goal")
	}
	if isTrashed {
		return goalID, caps, workspaceID, updatedAt, errors.New("__trashed__")
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return goalID, caps, workspaceID, updatedAt, errors.New("__stale__")
	}
	return goalID, caps, workspaceID, updatedAt, nil
}

func (a *App) CompatUpdateGoal(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	goalID, _, workspaceID, updatedAt, checkErr := a.compatCheckGoalMutation(ctx, userID, body, "Sign in to update a goal")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(goalID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(goalID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	var title, description, status, priority string
	var dueDate *string
	var tagsRaw []byte
	var completedAt *time.Time
	var isTrashed bool
	if err := a.DB.QueryRow(ctx, `SELECT title, description, status, priority, due_date, tags, completed_at, is_trashed FROM goals WHERE id = $1`, goalID).
		Scan(&title, &description, &status, &priority, &dueDate, &tagsRaw, &completedAt, &isTrashed); err != nil {
		return nil, err
	}
	if value, ok := body["title"]; ok {
		candidate := compatTrim(value, 206)
		if candidate != "" {
			title = candidate
		}
	}
	if value, ok := body["description"]; ok {
		description = compatString(value, 20000)
	}
	if value, ok := body["priority"]; ok {
		priority = normalizeGoalPriority(strings.TrimSpace(stringValue(value, 20)))
	}
	if value, ok := body["tags"]; ok {
		tagsRaw = []byte(compatTagsJSON(normalizeTags(value)))
	}
	if value, ok := body["dueDate"]; ok {
		if value == nil {
			dueDate = nil
		} else if text := strings.TrimSpace(stringValue(value, 80)); text == "" {
			dueDate = nil
		} else {
			dueDate = &text
		}
	}
	now := compatNow()
	nowISO := isoValue(now)
	if value, ok := body["status"]; ok {
		status = normalizeGoalStatus(strings.TrimSpace(stringValue(value, 40)))
		if status == "done" {
			completedAt = &now
		} else {
			completedAt = nil
		}
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE goals SET title = $2, description = $3, priority = $4, due_date = $5, tags = $6::jsonb,
		       status = $7, completed_at = $8, updated_at = $9 WHERE id = $1`,
		goalID, title, description, priority, dueDate, string(tagsRaw), status, completedAt, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "goal", goalID, "update", "goals", map[string]any{
		"id": goalID, "title": title, "description": description, "status": status, "priority": priority,
		"dueDate": dueDate, "tags": parseTagsJSON(tagsRaw), "updatedAt": nowISO,
	})
	return map[string]any{"id": goalID, "updatedAt": nowISO}, nil
}

func (a *App) CompatUpdateGoalStatus(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	goalID, _, workspaceID, updatedAt, checkErr := a.compatCheckGoalMutation(ctx, userID, body, "Sign in to update a goal")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(goalID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(goalID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	status := normalizeGoalStatus(strings.TrimSpace(stringValue(body["status"], 40)))
	now := compatNow()
	nowISO := isoValue(now)
	var completed any
	var completedTime *time.Time
	if status == "done" {
		completedTime = &now
		completed = nowISO
	}
	if _, err := a.DB.Exec(ctx, `UPDATE goals SET status = $2, completed_at = $3, updated_at = $4 WHERE id = $1`, goalID, status, completedTime, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "goal", goalID, "update", "goals", map[string]any{
		"id": goalID, "status": status, "completedAt": completed, "updatedAt": nowISO,
	})
	return map[string]any{"id": goalID, "status": status, "updatedAt": nowISO}, nil
}

func (a *App) CompatDeleteGoal(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	goalID, _, workspaceID, updatedAt, checkErr := a.compatCheckGoalMutation(ctx, userID, body, "Sign in to delete a goal")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return map[string]any{"id": goalID, "updatedAt": isoValue(updatedAt)}, nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(goalID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	var title string
	_ = a.DB.QueryRow(ctx, `SELECT title FROM goals WHERE id = $1`, goalID).Scan(&title)
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE goals SET is_trashed = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1`, goalID, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "goal", goalID, "delete", "goals", map[string]any{
		"id": goalID, "title": title, "isTrashed": true, "updatedAt": nowISO, "deletedAt": nowISO,
	})
	return map[string]any{"id": goalID, "updatedAt": nowISO}, nil
}

func (a *App) CompatSetGoalPublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	goalID, _, workspaceID, updatedAt, checkErr := a.compatCheckGoalMutation(ctx, userID, body, "Sign in to share a goal")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(goalID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(goalID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	isPublic := boolValue(body["isPublic"])
	var metadataRaw []byte
	_ = a.DB.QueryRow(ctx, `SELECT metadata FROM goals WHERE id = $1`, goalID).Scan(&metadataRaw)
	meta := decodeJSONMap(metadataRaw)
	meta["isPublic"] = isPublic
	now := compatNow()
	nowISO := isoValue(now)
	metadataJSON := string(mustJSON(meta))
	if _, err := a.DB.Exec(ctx, `UPDATE goals SET metadata = $2::jsonb, is_public = $3, is_published = $3, updated_at = $4 WHERE id = $1`, goalID, metadataJSON, isPublic, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "goal", goalID, "update", "goals", map[string]any{
		"id": goalID, "isPublic": isPublic, "isPublished": isPublic, "metadata": metadataJSON, "updatedAt": nowISO,
	})
	return map[string]any{"id": goalID, "isPublic": isPublic, "isPublished": isPublic, "updatedAt": nowISO}, nil
}

func (a *App) CompatSetGoalReminderEnabled(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	goalID, _, workspaceID, updatedAt, checkErr := a.compatCheckGoalMutation(ctx, userID, body, "Sign in to change this goal reminder")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(goalID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(goalID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	enabled := boolValue(body["enabled"])
	var metadataRaw []byte
	_ = a.DB.QueryRow(ctx, `SELECT metadata FROM goals WHERE id = $1`, goalID).Scan(&metadataRaw)
	meta := decodeJSONMap(metadataRaw)
	delete(meta, "reminderJobId")
	delete(meta, "scheduled")
	if !enabled {
		meta["scheduled"] = false
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE goals SET metadata = $2::jsonb, updated_at = $3 WHERE id = $1`, goalID, string(mustJSON(meta)), now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "goal", goalID, "update", "goals", map[string]any{
		"id": goalID, "reminderEnabled": enabled, "updatedAt": nowISO,
	})
	return map[string]any{"id": goalID, "reminderEnabled": enabled, "updatedAt": nowISO}, nil
}

func (a *App) CompatGetPublicGoal(ctx context.Context, goalID string) (map[string]any, error) {
	var title, description, status, priority string
	var dueDate *string
	var tagsRaw, metadataRaw []byte
	err := a.DB.QueryRow(ctx, `
		SELECT title, description, status, priority, due_date, tags, metadata
		FROM goals WHERE id = $1 AND is_trashed = FALSE`, goalID).
		Scan(&title, &description, &status, &priority, &dueDate, &tagsRaw, &metadataRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	meta := decodeJSONMap(metadataRaw)
	if value, ok := meta["isPublic"].(bool); !ok || !value {
		return nil, nil
	}
	return map[string]any{
		"id": goalID, "title": title, "description": description, "status": normalizeGoalStatus(status),
		"priority": priority, "dueDate": dueDate, "tags": parseTagsJSON(tagsRaw),
	}, nil
}

// ---- Events ----

func sanitizeMeetingURL(raw string) *string {
	trimmed := truncateRunes(strings.TrimSpace(raw), 500)
	if trimmed == "" {
		return nil
	}
	hasScheme := false
	if idx := strings.Index(trimmed, ":"); idx > 0 {
		prefix := trimmed[:idx]
		valid := true
		for i, r := range prefix {
			if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (i > 0 && ((r >= '0' && r <= '9') || r == '+' || r == '-' || r == '.')) {
				continue
			}
			valid = false
			break
		}
		hasScheme = valid
	}
	lower := strings.ToLower(trimmed)
	if hasScheme && !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return nil
	}
	if strings.HasPrefix(trimmed, "//") {
		return nil
	}
	candidate := trimmed
	if !hasScheme {
		candidate = "https://" + trimmed
	}
	parsed, err := url.Parse(candidate)
	if err != nil || parsed.Host == "" {
		return nil
	}
	out := truncateRunes(parsed.String(), 500)
	return &out
}

func eventTimeString(t *time.Time) string {
	if t == nil {
		return ""
	}
	return isoValue(*t)
}

func (a *App) CompatListEvents(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, creator_id, title, description, starts_at, ends_at, location, meeting_url, all_day,
		       is_public, is_published, workspace_id, status, metadata, is_trashed, is_deleted, created_at, updated_at
		FROM events
		WHERE is_trashed = FALSE AND is_deleted = FALSE AND `+a.compatScopeClause("creator_id")+`
		ORDER BY starts_at ASC NULLS LAST LIMIT 300`, userID, caps.ReadIDs, caps.personalReadOthers(userID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var eventID, ownerID, title, description string
		var startsAt, endsAt *time.Time
		var location, meetingURL *string
		var allDay, isPublic, isPublished, isTrashed, isDeleted bool
		var workspaceID *string
		var status *string
		var metadataRaw []byte
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&eventID, &ownerID, &title, &description, &startsAt, &endsAt, &location, &meetingURL, &allDay, &isPublic, &isPublished, &workspaceID, &status, &metadataRaw, &isTrashed, &isDeleted, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		if !caps.canListRecord(userID, ownerID, workspaceID, false) {
			continue
		}
		pub := isPublic || isPublished
		out = append(out, map[string]any{
			"id": eventID, "creatorId": ownerID, "title": title, "description": description,
			"startTime": eventTimeString(startsAt), "endTime": eventTimeString(endsAt),
			"location": location, "meetingUrl": meetingURL, "isAllDay": allDay,
			"isPublic": pub, "isPublished": pub, "workspaceId": workspaceID, "status": status,
			"reminderEnabled": goalReminderEnabled(decodeJSONMap(metadataRaw)),
			"createdAt":       isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatCreateEvent(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to create an event")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	recordID := compatBodyID(body)
	title := compatTrim(body["title"], 206)
	if title == "" {
		return nil, BadRequest("Give the event a title")
	}
	description := compatString(body["description"], 20000)
	startRaw := stringValue(body["startTime"], 80)
	startTime, ok := parseISO(startRaw)
	if !ok {
		return nil, BadRequest("Pick a valid start time")
	}
	endRaw := stringValue(body["endTime"], 80)
	endTime := startTime
	if strings.TrimSpace(endRaw) != "" {
		if parsed, ok := parseISO(endRaw); ok {
			endTime = parsed
		}
	}
	var location *string
	if raw := strings.TrimSpace(stringValue(body["location"], 0)); raw != "" {
		loc := truncateRunes(raw, 300)
		location = &loc
	}
	meetingURL := sanitizeMeetingURL(stringValue(body["meetingUrl"], 0))
	isAllDay := boolValue(body["isAllDay"])
	var workspaceID *string
	if value, ok := pickOptionalString(body, "workspaceId", "workspace_id"); ok && value != nil && strings.TrimSpace(*value) != "" {
		ws := strings.TrimSpace(*value)
		if !caps.WriteSet[ws] {
			return nil, BadRequest("You do not have access to that workspace")
		}
		workspaceID = &ws
	}
	var existingCreator string
	var existingWS string
	var existingIsPublic, existingTrashed, existingDeleted bool
	var existingCreatedAt, existingUpdatedAt time.Time
	existing := false
	if recordID != "" {
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT creator_id, workspace_id, is_public, created_at, updated_at, is_trashed, is_deleted FROM events WHERE id = $1`, recordID).
			Scan(&existingCreator, &ws, &existingIsPublic, &existingCreatedAt, &existingUpdatedAt, &existingTrashed, &existingDeleted)
		if err == nil {
			existing = true
			if ws != nil {
				existingWS = *ws
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}
	if existing {
		if existingCreator != userID {
			return nil, BadRequest("Event not found")
		}
		if existingWS != "" && !caps.WriteSet[existingWS] {
			return nil, BadRequest("You do not have access to this event")
		}
		if existingTrashed || existingDeleted {
			return compatConflict(recordID, "trashed", existingUpdatedAt), nil
		}
	}
	if recordID == "" {
		recordID = id.New()
	}
	now := compatNow()
	nowISO := isoValue(now)
	if existing {
		_, err = a.DB.Exec(ctx, `
			UPDATE events SET title = $2, description = $3, starts_at = $4, ends_at = $5, location = $6,
			       meeting_url = $7, all_day = $8, is_workspace = $9, workspace_id = $10, updated_at = $11
			WHERE id = $1`,
			recordID, title, description, startTime, endTime, location, meetingURL, isAllDay, workspaceID != nil, workspaceID, now)
	} else {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO events (id, creator_id, title, description, starts_at, ends_at, all_day, location,
			                    meeting_url, workspace_id, is_public, is_published, is_trashed, is_deleted, is_workspace, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,FALSE,FALSE,FALSE,FALSE,$11,$12,$12)`,
			recordID, userID, title, description, startTime, endTime, isAllDay, location, meetingURL, workspaceID, workspaceID != nil, now)
	}
	if err != nil {
		return nil, err
	}
	if err := a.compatUpsertWorkspaceLink(ctx, userID, workspaceID, "event", recordID, now); err != nil {
		return nil, err
	}
	createdAt := now
	action := "create"
	if existing {
		createdAt = existingCreatedAt
		action = "update"
	}
	pub := existing && existingIsPublic
	event := map[string]any{
		"id": recordID, "title": title, "description": description, "startTime": isoValue(*startTime),
		"endTime": isoValue(*endTime), "location": location, "meetingUrl": meetingURL, "isAllDay": isAllDay,
		"isPublic": pub, "isPublished": pub, "workspaceId": workspaceID, "status": nil,
		"reminderEnabled": true, "createdAt": isoValue(createdAt), "updatedAt": nowISO,
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "event", recordID, action, "events", map[string]any{
		"id": recordID, "title": title, "description": description, "startTime": isoValue(*startTime),
		"endTime": isoValue(*endTime), "location": location, "meetingUrl": meetingURL, "isAllDay": isAllDay,
		"isPublic": pub, "workspaceId": workspaceID, "createdAt": isoValue(createdAt), "updatedAt": nowISO,
	})
	return event, nil
}

func (a *App) compatCheckEventMutation(ctx context.Context, userID string, body map[string]any, signInMsg string) (string, *string, time.Time, error) {
	if userID == "" {
		return "", nil, time.Time{}, BadRequest(signInMsg)
	}
	eventID := compatBodyID(body)
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return "", nil, time.Time{}, err
	}
	var ownerID string
	var workspaceID *string
	var isTrashed, isDeleted bool
	var updatedAt time.Time
	err = a.DB.QueryRow(ctx, `SELECT creator_id, workspace_id, is_trashed, is_deleted, updated_at FROM events WHERE id = $1`, eventID).
		Scan(&ownerID, &workspaceID, &isTrashed, &isDeleted, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, time.Time{}, BadRequest("Event not found")
	}
	if err != nil {
		return "", nil, time.Time{}, err
	}
	if !caps.canModifyRecord(userID, ownerID, workspaceID, false) {
		return "", nil, time.Time{}, BadRequest("You do not have access to this event")
	}
	if isTrashed || isDeleted {
		return eventID, workspaceID, updatedAt, errors.New("__trashed__")
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return eventID, workspaceID, updatedAt, errors.New("__stale__")
	}
	return eventID, workspaceID, updatedAt, nil
}

func (a *App) CompatUpdateEvent(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	eventID, workspaceID, updatedAt, checkErr := a.compatCheckEventMutation(ctx, userID, body, "Sign in to update an event")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(eventID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(eventID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	var title, description string
	var startsAt, endsAt *time.Time
	var location, meetingURL *string
	var allDay bool
	if err := a.DB.QueryRow(ctx, `SELECT title, description, starts_at, ends_at, location, meeting_url, all_day FROM events WHERE id = $1`, eventID).
		Scan(&title, &description, &startsAt, &endsAt, &location, &meetingURL, &allDay); err != nil {
		return nil, err
	}
	if value, ok := body["title"]; ok {
		candidate := compatTrim(value, 206)
		if candidate != "" {
			title = candidate
		}
	}
	if value, ok := body["description"]; ok {
		description = compatString(value, 20000)
	}
	if value, ok := body["startTime"]; ok {
		parsed, valid := parseISO(value)
		if !valid {
			return nil, BadRequest("Pick a valid start time")
		}
		startsAt = parsed
	}
	if value, ok := body["endTime"]; ok {
		if parsed, valid := parseISO(value); valid {
			endsAt = parsed
		}
	}
	if value, ok := body["location"]; ok {
		if value == nil {
			location = nil
		} else if text := truncateRunes(strings.TrimSpace(stringValue(value, 0)), 300); text == "" {
			location = nil
		} else {
			location = &text
		}
	}
	if value, ok := body["meetingUrl"]; ok {
		if value == nil {
			meetingURL = nil
		} else {
			meetingURL = sanitizeMeetingURL(stringValue(value, 0))
		}
	}
	if value, ok := body["isAllDay"]; ok {
		allDay = boolValue(value)
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `
		UPDATE events SET title = $2, description = $3, starts_at = $4, ends_at = $5, location = $6,
		       meeting_url = $7, all_day = $8, updated_at = $9 WHERE id = $1`,
		eventID, title, description, startsAt, endsAt, location, meetingURL, allDay, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "event", eventID, "update", "events", map[string]any{
		"id": eventID, "title": title, "description": description, "startTime": eventTimeString(startsAt),
		"endTime": eventTimeString(endsAt), "location": location, "meetingUrl": meetingURL,
		"isAllDay": allDay, "updatedAt": nowISO,
	})
	return map[string]any{"id": eventID, "updatedAt": nowISO}, nil
}

func (a *App) CompatDeleteEvent(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	eventID, workspaceID, updatedAt, checkErr := a.compatCheckEventMutation(ctx, userID, body, "Sign in to delete an event")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return map[string]any{"id": eventID, "updatedAt": isoValue(updatedAt)}, nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(eventID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	var title string
	_ = a.DB.QueryRow(ctx, `SELECT title FROM events WHERE id = $1`, eventID).Scan(&title)
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE events SET is_trashed = TRUE, is_deleted = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1`, eventID, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "event", eventID, "delete", "events", map[string]any{
		"id": eventID, "title": title, "isTrashed": true, "updatedAt": nowISO, "deletedAt": nowISO,
	})
	return map[string]any{"id": eventID, "updatedAt": nowISO}, nil
}

func (a *App) CompatSetEventPublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	eventID, workspaceID, updatedAt, checkErr := a.compatCheckEventMutation(ctx, userID, body, "Sign in to share an event")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(eventID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(eventID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	isPublic := boolValue(body["isPublic"])
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE events SET is_public = $2, is_published = $2, updated_at = $3 WHERE id = $1`, eventID, isPublic, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "event", eventID, "update", "events", map[string]any{
		"id": eventID, "isPublic": isPublic, "isPublished": isPublic, "updatedAt": nowISO,
	})
	return map[string]any{"id": eventID, "isPublic": isPublic, "isPublished": isPublic, "updatedAt": nowISO}, nil
}

func (a *App) CompatSetEventReminderEnabled(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	eventID, workspaceID, updatedAt, checkErr := a.compatCheckEventMutation(ctx, userID, body, "Sign in to change this event reminder")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(eventID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(eventID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	enabled := boolValue(body["enabled"])
	var metadataRaw []byte
	_ = a.DB.QueryRow(ctx, `SELECT metadata FROM events WHERE id = $1`, eventID).Scan(&metadataRaw)
	meta := decodeJSONMap(metadataRaw)
	delete(meta, "reminderJobId")
	delete(meta, "scheduled")
	if !enabled {
		meta["scheduled"] = false
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE events SET metadata = $2::jsonb, updated_at = $3 WHERE id = $1`, eventID, string(mustJSON(meta)), now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "event", eventID, "update", "events", map[string]any{
		"id": eventID, "reminderEnabled": enabled, "updatedAt": nowISO,
	})
	return map[string]any{"id": eventID, "reminderEnabled": enabled, "updatedAt": nowISO}, nil
}

func (a *App) CompatGetPublicEvent(ctx context.Context, eventID string) (map[string]any, error) {
	var title, description string
	var startsAt, endsAt *time.Time
	var location, meetingURL *string
	var allDay, isPublic bool
	err := a.DB.QueryRow(ctx, `
		SELECT title, description, starts_at, ends_at, location, meeting_url, all_day, is_public
		FROM events WHERE id = $1 AND is_trashed = FALSE AND is_deleted = FALSE`, eventID).
		Scan(&title, &description, &startsAt, &endsAt, &location, &meetingURL, &allDay, &isPublic)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !isPublic {
		return nil, nil
	}
	return map[string]any{
		"id": eventID, "title": title, "description": description,
		"startTime": eventTimeString(startsAt), "endTime": eventTimeString(endsAt),
		"location": location, "meetingUrl": meetingURL, "isAllDay": allDay,
	}, nil
}

// ---- Forms ----

type compatFormField struct {
	ID       string   `json:"id"`
	Label    string   `json:"label"`
	Type     string   `json:"type"`
	Required bool     `json:"required"`
	Options  []string `json:"options"`
}

func parseFormFields(fieldsRaw, schemaRaw []byte) []compatFormField {
	for _, raw := range [][]byte{fieldsRaw, schemaRaw} {
		if len(raw) == 0 {
			continue
		}
		var anyValue any
		if err := json.Unmarshal(raw, &anyValue); err != nil {
			continue
		}
		list, ok := anyValue.([]any)
		if !ok {
			if record, isMap := anyValue.(map[string]any); isMap {
				if inner, exists := record["fields"].([]any); exists {
					list = inner
				}
			}
		}
		if list == nil {
			continue
		}
		out := make([]compatFormField, 0, len(list))
		for _, entry := range list {
			record, isMap := entry.(map[string]any)
			if !isMap {
				continue
			}
			options := []string{}
			if rawOptions, ok := record["options"].([]any); ok {
				for _, option := range rawOptions {
					if text, ok := option.(string); ok {
						options = append(options, text)
					}
				}
			}
			label := "Question"
			if value, ok := record["label"].(string); ok {
				label = value
			}
			typ := "text"
			if value, ok := record["type"].(string); ok {
				typ = value
			}
			out = append(out, compatFormField{
				ID: stringValue(record["id"], 0), Label: label, Type: typ,
				Required: boolValue(record["required"]), Options: options,
			})
		}
		return out
	}
	return []compatFormField{}
}

func normalizeFormFields(raw any, strictTypes bool, maxFields int) []compatFormField {
	list, ok := raw.([]any)
	if !ok {
		if slices, okSlice := raw.([]string); okSlice {
			list = make([]any, len(slices))
			for i, s := range slices {
				list[i] = s
			}
		} else {
			return []compatFormField{}
		}
	}
	allowed := map[string]bool{"text": true, "textarea": true, "long_text": true, "email": true, "number": true, "select": true, "radio": true, "checkbox": true}
	out := make([]compatFormField, 0, len(list))
	for _, entry := range list {
		var field compatFormField
		if text, isString := entry.(string); isString {
			label := truncateRunes(strings.TrimSpace(text), 200)
			if label == "" {
				continue
			}
			field = compatFormField{Label: label, Type: "text", Options: []string{}}
		} else if record, isMap := entry.(map[string]any); isMap {
			label := truncateRunes(strings.TrimSpace(stringValue(record["label"], 0)), 200)
			if label == "" {
				label = truncateRunes(strings.TrimSpace(stringValue(record["title"], 0)), 200)
			}
			if label == "" {
				continue
			}
			typ := truncateRunes(strings.TrimSpace(stringValue(record["type"], 0)), 40)
			if strictTypes {
				if !allowed[typ] {
					typ = "text"
				}
			} else if typ == "" {
				typ = "text"
			}
			options := []string{}
			if rawOptions, ok := record["options"].([]any); ok {
				for _, option := range rawOptions {
					if text, ok := option.(string); ok {
						if trimmed := truncateRunes(strings.TrimSpace(text), 200); trimmed != "" {
							options = append(options, trimmed)
						}
						if len(options) >= 20 {
							break
						}
					}
				}
			}
			field = compatFormField{
				ID: truncateRunes(strings.TrimSpace(stringValue(record["id"], 0)), 64), Label: label,
				Type: typ, Required: boolValue(record["required"]), Options: options,
			}
		} else {
			continue
		}
		out = append(out, field)
		if len(out) >= maxFields {
			break
		}
	}
	return out
}

func compatFormMap(formID, ownerID, title, description string, isPublished, isClosed bool, status *string, workspaceID *string, fieldCount, responseCount int, createdAt, updatedAt time.Time) map[string]any {
	return map[string]any{
		"id": formID, "userId": ownerID, "title": title, "description": description,
		"isPublished": isPublished, "isClosed": isClosed, "status": status, "workspaceId": workspaceID,
		"fieldCount": fieldCount, "responseCount": responseCount,
		"createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
	}
}

func (a *App) CompatListForms(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, title, description, fields, schema_json, is_published, is_closed, status,
		       workspace_id, created_at, updated_at, is_trashed
		FROM forms
		WHERE is_trashed = FALSE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT 200`, userID, caps.ReadIDs, caps.personalReadOthers(userID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var formID, ownerID, title, description string
		var fieldsRaw, schemaRaw []byte
		var isPublished, isClosed, isTrashed bool
		var status *string
		var workspaceID *string
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&formID, &ownerID, &title, &description, &fieldsRaw, &schemaRaw, &isPublished, &isClosed, &status, &workspaceID, &createdAt, &updatedAt, &isTrashed); err != nil {
			return nil, err
		}
		if !caps.canListRecord(userID, ownerID, workspaceID, false) {
			continue
		}
		fields := parseFormFields(fieldsRaw, schemaRaw)
		var responseCount int
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM form_responses WHERE form_id = $1`, formID).Scan(&responseCount)
		out = append(out, compatFormMap(formID, ownerID, title, description, isPublished, isClosed, status, workspaceID, len(fields), responseCount, createdAt, updatedAt))
	}
	return out, rows.Err()
}

func (a *App) CompatGetFormDetail(ctx context.Context, userID, formID string) (map[string]any, error) {
	if userID == "" || formID == "" {
		return nil, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID, title, description string
	var fieldsRaw, schemaRaw []byte
	var isPublished, isClosed, isTrashed bool
	var status *string
	var workspaceID *string
	var createdAt, updatedAt time.Time
	err = a.DB.QueryRow(ctx, `
		SELECT user_id, title, description, fields, schema_json, is_published, is_closed, status,
		       workspace_id, created_at, updated_at, is_trashed
		FROM forms WHERE id = $1`, formID).
		Scan(&ownerID, &title, &description, &fieldsRaw, &schemaRaw, &isPublished, &isClosed, &status, &workspaceID, &createdAt, &updatedAt, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if isTrashed || !caps.canListRecord(userID, ownerID, workspaceID, false) {
		return nil, nil
	}
	fields := parseFormFields(fieldsRaw, schemaRaw)
	var responseCount int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM form_responses WHERE form_id = $1`, formID).Scan(&responseCount)
	out := compatFormMap(formID, ownerID, title, description, isPublished, isClosed, status, workspaceID, len(fields), responseCount, createdAt, updatedAt)
	out["fields"] = fields
	return out, nil
}

func (a *App) CompatCreateForm(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to create a form")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	recordID := compatBodyID(body)
	title := compatTrim(body["title"], 200)
	if title == "" {
		return nil, BadRequest("Give the form a title")
	}
	description := truncateRunes(strings.TrimSpace(stringValue(body["description"], 0)), 2000)
	fields := normalizeFormFields(body["fields"], false, 50)
	if len(fields) == 0 {
		return nil, BadRequest("Add at least one question")
	}
	var workspaceID *string
	if value, ok := pickOptionalString(body, "workspaceId", "workspace_id"); ok && value != nil && strings.TrimSpace(*value) != "" {
		ws := strings.TrimSpace(*value)
		if !caps.WriteSet[ws] {
			return nil, BadRequest("You do not have access to that workspace")
		}
		workspaceID = &ws
	}
	var existingOwner, existingWS string
	var existingPublished, existingClosed, existingTrashed bool
	var existingStatus *string
	var existingCreatedAt, existingUpdatedAt time.Time
	var existingFields, existingSchema []byte
	existing := false
	if recordID != "" {
		var ws *string
		err := a.DB.QueryRow(ctx, `
			SELECT user_id, workspace_id, is_published, is_closed, status, created_at, updated_at,
			       is_trashed, fields, schema_json FROM forms WHERE id = $1`, recordID).
			Scan(&existingOwner, &ws, &existingPublished, &existingClosed, &existingStatus, &existingCreatedAt, &existingUpdatedAt, &existingTrashed, &existingFields, &existingSchema)
		if err == nil {
			existing = true
			if ws != nil {
				existingWS = *ws
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}
	if existing {
		if existingOwner != userID {
			return nil, BadRequest("Form not found")
		}
		if existingWS != "" && !caps.WriteSet[existingWS] {
			return nil, BadRequest("You do not have access to this form")
		}
		if existingTrashed {
			return compatConflict(recordID, "trashed", existingUpdatedAt), nil
		}
	}
	if recordID == "" {
		recordID = id.New()
	}
	for i := range fields {
		if fields[i].ID == "" {
			fields[i].ID = id.New()
		}
	}
	now := compatNow()
	nowISO := isoValue(now)
	fieldsJSON := string(mustJSON(fields))
	schemaJSON := string(mustJSON(map[string]any{"fields": fields}))
	if existing {
		_, err = a.DB.Exec(ctx, `
			UPDATE forms SET title = $2, description = $3, is_workspace = $4, workspace_id = $5, updated_at = $6
			WHERE id = $1`, recordID, title, description, workspaceID != nil, workspaceID, now)
	} else {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO forms (id, user_id, title, description, fields, schema_json, is_public, is_published,
			                   is_closed, is_workspace, workspace_id, status, is_trashed, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,FALSE,FALSE,FALSE,$7,$8,'draft',FALSE,$9,$9)`,
			recordID, userID, title, description, fieldsJSON, schemaJSON, workspaceID != nil, workspaceID, now)
	}
	if err != nil {
		return nil, err
	}
	if err := a.compatUpsertWorkspaceLink(ctx, userID, workspaceID, "form", recordID, now); err != nil {
		return nil, err
	}
	createdAt := now
	action := "create"
	status := "draft"
	fieldCount := len(fields)
	var responseCount int
	if existing {
		createdAt = existingCreatedAt
		action = "update"
		if existingStatus != nil && *existingStatus != "" {
			status = *existingStatus
		}
		fieldCount = len(parseFormFields(existingFields, existingSchema))
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM form_responses WHERE form_id = $1`, recordID).Scan(&responseCount)
	}
	statusPtr := &status
	form := compatFormMap(recordID, userID, title, description, existing && existingPublished, existing && existingClosed, statusPtr, workspaceID, fieldCount, responseCount, createdAt, now)
	delete(form, "userId")
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "form", recordID, action, "forms", map[string]any{
		"id": recordID, "title": title, "description": description, "isPublished": existing && existingPublished,
		"isClosed": existing && existingClosed, "status": status, "workspaceId": workspaceID,
		"fieldCount": fieldCount, "responseCount": responseCount, "createdAt": isoValue(createdAt), "updatedAt": nowISO,
	})
	return form, nil
}

func (a *App) compatCheckFormMutation(ctx context.Context, userID string, body map[string]any, signInMsg string) (string, *string, time.Time, error) {
	if userID == "" {
		return "", nil, time.Time{}, BadRequest(signInMsg)
	}
	formID := compatBodyID(body)
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return "", nil, time.Time{}, err
	}
	var ownerID string
	var workspaceID *string
	var isTrashed bool
	var updatedAt time.Time
	err = a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_trashed, updated_at FROM forms WHERE id = $1`, formID).
		Scan(&ownerID, &workspaceID, &isTrashed, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, time.Time{}, BadRequest("Form not found")
	}
	if err != nil {
		return "", nil, time.Time{}, err
	}
	if !caps.canModifyRecord(userID, ownerID, workspaceID, false) {
		return "", nil, time.Time{}, BadRequest("You do not have access to this form")
	}
	if isTrashed {
		return formID, workspaceID, updatedAt, errors.New("__trashed__")
	}
	if expectedStale(compatExpected(body), updatedAt) {
		return formID, workspaceID, updatedAt, errors.New("__stale__")
	}
	return formID, workspaceID, updatedAt, nil
}

func (a *App) CompatUpdateForm(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	formID, workspaceID, updatedAt, checkErr := a.compatCheckFormMutation(ctx, userID, body, "Sign in to edit a form")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(formID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(formID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	var title, description string
	var fieldsRaw, schemaRaw []byte
	if err := a.DB.QueryRow(ctx, `SELECT title, description, fields, schema_json FROM forms WHERE id = $1`, formID).
		Scan(&title, &description, &fieldsRaw, &schemaRaw); err != nil {
		return nil, err
	}
	if value, ok := body["title"]; ok {
		candidate := compatTrim(value, 200)
		if candidate == "" {
			return nil, BadRequest("Give the form a title")
		}
		title = candidate
	}
	if value, ok := body["description"]; ok {
		description = truncateRunes(strings.TrimSpace(stringValue(value, 0)), 2000)
	}
	if value, ok := body["fields"]; ok {
		fields := normalizeFormFields(value, true, 50)
		if len(fields) == 0 {
			return nil, BadRequest("Add at least one question")
		}
		for i := range fields {
			if fields[i].ID == "" {
				fields[i].ID = id.New()
			}
		}
		fieldsRaw = mustJSON(fields)
		schemaRaw = mustJSON(map[string]any{"fields": fields})
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE forms SET title = $2, description = $3, fields = $4::jsonb, schema_json = $5::jsonb, updated_at = $6 WHERE id = $1`,
		formID, title, description, string(fieldsRaw), string(schemaRaw), now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "form", formID, "update", "forms", map[string]any{
		"id": formID, "title": title, "description": description, "updatedAt": nowISO,
	})
	return map[string]any{"id": formID, "updatedAt": nowISO}, nil
}

func (a *App) CompatDeleteForm(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	formID, workspaceID, updatedAt, checkErr := a.compatCheckFormMutation(ctx, userID, body, "Sign in to delete a form")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return map[string]any{"id": formID, "updatedAt": isoValue(updatedAt)}, nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(formID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	var title string
	_ = a.DB.QueryRow(ctx, `SELECT title FROM forms WHERE id = $1`, formID).Scan(&title)
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE forms SET is_trashed = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1`, formID, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "form", formID, "delete", "forms", map[string]any{
		"id": formID, "title": title, "isTrashed": true, "updatedAt": nowISO, "deletedAt": nowISO,
	})
	return map[string]any{"id": formID, "updatedAt": nowISO}, nil
}

func (a *App) CompatSetFormPublished(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	formID, workspaceID, updatedAt, checkErr := a.compatCheckFormMutation(ctx, userID, body, "Sign in to publish a form")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(formID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(formID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	published := boolValue(body["published"])
	status := "draft"
	if published {
		status = "published"
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE forms SET is_published = $2, is_public = $2, status = $3, updated_at = $4 WHERE id = $1`, formID, published, status, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "form", formID, "update", "forms", map[string]any{
		"id": formID, "published": published, "isPublished": published, "isPublic": published,
		"status": status, "updatedAt": nowISO,
	})
	return map[string]any{"id": formID, "published": published, "updatedAt": nowISO}, nil
}

func (a *App) CompatSetFormClosed(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	formID, workspaceID, updatedAt, checkErr := a.compatCheckFormMutation(ctx, userID, body, "Sign in to change this form")
	if checkErr != nil {
		if checkErr.Error() == "__trashed__" {
			return compatConflict(formID, "trashed", updatedAt), nil
		}
		if checkErr.Error() == "__stale__" {
			return compatConflict(formID, "stale", updatedAt), nil
		}
		return nil, checkErr
	}
	closed := boolValue(body["closed"])
	var isPublished bool
	_ = a.DB.QueryRow(ctx, `SELECT is_published FROM forms WHERE id = $1`, formID).Scan(&isPublished)
	status := "draft"
	if closed {
		status = "closed"
	} else if isPublished {
		status = "published"
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE forms SET is_closed = $2, status = $3, updated_at = $4 WHERE id = $1`, formID, closed, status, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "form", formID, "update", "forms", map[string]any{
		"id": formID, "isClosed": closed, "closed": closed, "status": status, "updatedAt": nowISO,
	})
	return map[string]any{"id": formID, "closed": closed, "updatedAt": nowISO}, nil
}

func (a *App) CompatListFormResponses(ctx context.Context, userID, formID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" || formID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID string
	var workspaceID *string
	if err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id FROM forms WHERE id = $1`, formID).Scan(&ownerID, &workspaceID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return out, nil
		}
		return nil, err
	}
	if !caps.canListRecord(userID, ownerID, workspaceID, false) {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `SELECT id, data, created_at FROM form_responses WHERE form_id = $1 ORDER BY created_at DESC LIMIT 200`, formID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var responseID string
		var dataRaw []byte
		var createdAt time.Time
		if err := rows.Scan(&responseID, &dataRaw, &createdAt); err != nil {
			return nil, err
		}
		answers := map[string]string{}
		var raw map[string]any
		if json.Unmarshal(dataRaw, &raw) == nil {
			for k, v := range raw {
				switch value := v.(type) {
				case string:
					answers[k] = value
				case bool:
					if value {
						answers[k] = "true"
					} else {
						answers[k] = "false"
					}
				case float64:
					answers[k] = strings.TrimSuffix(strings.TrimSuffix(strings.TrimSpace(string(mustJSON(value))), ".0"), ".00")
				case []any:
					parts := make([]string, 0, len(value))
					for _, item := range value {
						parts = append(parts, stringValue(item, 0))
					}
					answers[k] = strings.Join(parts, ", ")
				default:
					answers[k] = string(mustJSON(value))
				}
			}
		}
		out = append(out, map[string]any{"id": responseID, "createdAt": isoValue(createdAt), "answers": answers})
	}
	return out, rows.Err()
}

func (a *App) CompatGetPublicForm(ctx context.Context, formID string) (map[string]any, error) {
	var title, description string
	var fieldsRaw, schemaRaw []byte
	var isPublic, isPublished, isClosed, isTrashed bool
	err := a.DB.QueryRow(ctx, `SELECT title, description, fields, schema_json, is_public, is_published, is_closed, is_trashed FROM forms WHERE id = $1`, formID).
		Scan(&title, &description, &fieldsRaw, &schemaRaw, &isPublic, &isPublished, &isClosed, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if isTrashed || (!isPublic && !isPublished) {
		return nil, nil
	}
	if title == "" {
		title = "Untitled form"
	}
	return map[string]any{
		"id": formID, "title": title, "description": description, "isClosed": isClosed,
		"fields": parseFormFields(fieldsRaw, schemaRaw),
	}, nil
}

var compatSubmitMu sync.Mutex
var compatSubmitAttempts = map[string]struct {
	Count   int
	ResetAt time.Time
}{}

func compatThrottleSubmit(formID, ip string) error {
	now := time.Now()
	key := formID + ":" + ip
	compatSubmitMu.Lock()
	defer compatSubmitMu.Unlock()
	if len(compatSubmitAttempts) > 5000 {
		compatSubmitAttempts = map[string]struct {
			Count   int
			ResetAt time.Time
		}{}
	}
	entry, ok := compatSubmitAttempts[key]
	if !ok || !entry.ResetAt.After(now) {
		compatSubmitAttempts[key] = struct {
			Count   int
			ResetAt time.Time
		}{Count: 1, ResetAt: now.Add(10 * time.Minute)}
		return nil
	}
	if entry.Count >= 20 {
		return BadRequest("Too many responses submitted. Please wait a few minutes and try again.")
	}
	entry.Count++
	compatSubmitAttempts[key] = entry
	return nil
}

func (a *App) CompatSubmitFormResponse(ctx context.Context, userID, formID, ip string, rawAnswers any) (map[string]any, error) {
	if err := compatThrottleSubmit(formID, ip); err != nil {
		return nil, err
	}
	var ownerID string
	var workspaceID *string
	var fieldsRaw, schemaRaw []byte
	var isPublic, isPublished, isClosed, isTrashed bool
	err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, fields, schema_json, is_public, is_published, is_closed, is_trashed FROM forms WHERE id = $1`, formID).
		Scan(&ownerID, &workspaceID, &fieldsRaw, &schemaRaw, &isPublic, &isPublished, &isClosed, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Form not found")
	}
	if err != nil {
		return nil, err
	}
	if isTrashed {
		return nil, BadRequest("Form not found")
	}
	if !isPublic && !isPublished {
		return nil, BadRequest("This form is not open")
	}
	if isClosed {
		return nil, BadRequest("This form is closed")
	}
	answers := map[string]string{}
	if record, ok := rawAnswers.(map[string]any); ok {
		count := 0
		for key, value := range record {
			if count >= 200 {
				break
			}
			cleanKey := truncateRunes(key, 100)
			cleanValue := truncateRunes(stringValue(value, 0), 5000)
			if strings.TrimSpace(cleanValue) != "" {
				answers[cleanKey] = cleanValue
			}
			count++
		}
	}
	fields := parseFormFields(fieldsRaw, schemaRaw)
	missing := []string{}
	for _, field := range fields {
		if field.Required && strings.TrimSpace(answers[field.ID]) == "" {
			label := field.Label
			if label == "" {
				label = "Question"
			}
			missing = append(missing, label)
		}
	}
	if len(missing) > 0 {
		return nil, BadRequest("Please answer: " + strings.Join(missing, ", "))
	}
	now := compatNow()
	responseID := id.New()
	var respondent *string
	if userID != "" {
		respondent = &userID
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO form_responses (id, form_id, user_id, data, created_at)
		VALUES ($1,$2,$3,$4::jsonb,$5)`, responseID, formID, respondent, string(mustJSON(answers)), now); err != nil {
		return nil, err
	}
	var total int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM form_responses WHERE form_id = $1`, formID).Scan(&total)
	_ = a.insertRealtimeEvent(ctx, a.DB, ownerID, workspaceID, "form", formID, "update", "forms", map[string]any{
		"id": formID, "responseCount": total, "responseAdded": true,
	})
	return map[string]any{"ok": true}, nil
}

// ---- Public idea ----

func (a *App) CompatGetPublicIdea(ctx context.Context, ideaID string) (map[string]any, error) {
	var title, content string
	var tagsRaw []byte
	var isEncrypted, isTrashed, isPublic, isPublished bool
	var updatedAt time.Time
	err := a.DB.QueryRow(ctx, `
		SELECT title, content, tags, is_encrypted, is_trashed, is_public, is_published, updated_at
		FROM ideas WHERE id = $1`, ideaID).
		Scan(&title, &content, &tagsRaw, &isEncrypted, &isTrashed, &isPublic, &isPublished, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if isTrashed || isEncrypted || (!isPublished && !isPublic) {
		return nil, nil
	}
	if title == "" {
		title = "Untitled idea"
	}
	return map[string]any{
		"id": ideaID, "title": title, "content": content, "tags": parseTagsJSON(tagsRaw),
		"updatedAt": isoValue(updatedAt),
	}, nil
}

var _ = sort.Strings
var _ = utf8.RuneCountInString

func (a *App) CompatGetEvent(ctx context.Context, userID, eventID string) (map[string]any, error) {
	if userID == "" || eventID == "" {
		return nil, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	var ownerID, title, description string
	var startsAt, endsAt *time.Time
	var location, meetingURL *string
	var allDay, isPublic, isPublished, isTrashed, isDeleted bool
	var workspaceID *string
	var status *string
	var metadataRaw []byte
	var createdAt, updatedAt time.Time
	err = a.DB.QueryRow(ctx, `
		SELECT creator_id, title, description, starts_at, ends_at, location, meeting_url, all_day,
		       is_public, is_published, workspace_id, status, metadata, is_trashed, is_deleted,
		       created_at, updated_at
		FROM events WHERE id = $1`, eventID).
		Scan(&ownerID, &title, &description, &startsAt, &endsAt, &location, &meetingURL, &allDay, &isPublic, &isPublished, &workspaceID, &status, &metadataRaw, &isTrashed, &isDeleted, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if isTrashed || isDeleted || !caps.canListRecord(userID, ownerID, workspaceID, false) {
		return nil, nil
	}
	pub := isPublic || isPublished
	return map[string]any{
		"id": eventID, "creatorId": ownerID, "title": title, "description": description,
		"startTime": eventTimeString(startsAt), "endTime": eventTimeString(endsAt),
		"location": location, "meetingUrl": meetingURL, "isAllDay": allDay,
		"isPublic": pub, "isPublished": pub, "workspaceId": workspaceID, "status": status,
		"reminderEnabled": goalReminderEnabled(decodeJSONMap(metadataRaw)),
		"createdAt":       isoValue(createdAt), "updatedAt": isoValue(updatedAt),
	}, nil
}
