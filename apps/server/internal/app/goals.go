package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type goalRecord struct {
	ID          string
	UserID      string
	Title       string
	Description string
	Status      string
	Priority    string
	DueDate     *string
	CompletedAt *time.Time
	Tags        []string
	Metadata    map[string]any
	IsEncrypted bool
	IsWorkspace bool
	WorkspaceID *string
	IsTrashed   bool
	TrashedAt   *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (g goalRecord) view() map[string]any {
	return map[string]any{
		"id":          g.ID,
		"userId":      g.UserID,
		"title":       g.Title,
		"description": g.Description,
		"status":      g.Status,
		"priority":    g.Priority,
		"dueDate":     g.DueDate,
		"completedAt": timeString(g.CompletedAt),
		"tags":        g.Tags,
		"metadata":    g.Metadata,
		"isEncrypted": g.IsEncrypted,
		"isWorkspace": g.IsWorkspace,
		"workspaceId": g.WorkspaceID,
		"isTrashed":   g.IsTrashed,
		"trashedAt":   timeString(g.TrashedAt),
		"createdAt":   g.CreatedAt,
		"updatedAt":   g.UpdatedAt,
	}
}

const goalColumns = `id, user_id, title, description, status, priority, due_date, completed_at,
	tags, metadata, is_encrypted, is_workspace, workspace_id, is_trashed, trashed_at, created_at, updated_at`

func scanGoal(scanner rowScanner) (goalRecord, error) {
	var g goalRecord
	var tagsJSON, metadataJSON []byte
	err := scanner.Scan(&g.ID, &g.UserID, &g.Title, &g.Description, &g.Status, &g.Priority, &g.DueDate, &g.CompletedAt,
		&tagsJSON, &metadataJSON, &g.IsEncrypted, &g.IsWorkspace, &g.WorkspaceID, &g.IsTrashed, &g.TrashedAt, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		return g, err
	}
	g.Tags = []string{}
	if len(tagsJSON) > 0 {
		_ = json.Unmarshal(tagsJSON, &g.Tags)
	}
	g.Metadata = decodeJSONMap(metadataJSON)
	return g, nil
}

func validGoalStatus(status string) bool {
	switch status {
	case "todo", "in_progress", "done", "blocked":
		return true
	}
	return false
}

func validGoalPriority(priority string) bool {
	switch priority {
	case "low", "medium", "high":
		return true
	}
	return false
}

func (a *App) ListGoals(ctx context.Context, userID string, workspaceID *string, status string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	status = strings.TrimSpace(status)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		if status != "" {
			rows, err = a.DB.Query(ctx, `SELECT `+goalColumns+` FROM goals g
				WHERE g.is_trashed = FALSE AND g.status = $3 AND (
					g.workspace_id = $2 OR EXISTS (
						SELECT 1 FROM workspace_objects wo
						WHERE wo.entity_kind = 'goal' AND wo.entity_id = g.id AND wo.workspace_id = $2
					)
				) ORDER BY g.updated_at DESC LIMIT $1`, limit, *ws, status)
		} else {
			rows, err = a.DB.Query(ctx, `SELECT `+goalColumns+` FROM goals g
				WHERE g.is_trashed = FALSE AND (
					g.workspace_id = $2 OR EXISTS (
						SELECT 1 FROM workspace_objects wo
						WHERE wo.entity_kind = 'goal' AND wo.entity_id = g.id AND wo.workspace_id = $2
					)
				) ORDER BY g.updated_at DESC LIMIT $1`, limit, *ws)
		}
	} else if status != "" {
		rows, err = a.DB.Query(ctx, `SELECT `+goalColumns+` FROM goals
			WHERE user_id = $1 AND workspace_id IS NULL AND is_workspace = FALSE AND is_trashed = FALSE AND status = $3
			ORDER BY updated_at DESC LIMIT $2`, userID, limit, status)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+goalColumns+` FROM goals
			WHERE user_id = $1 AND workspace_id IS NULL AND is_workspace = FALSE AND is_trashed = FALSE
			ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanGoal(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetGoal(ctx context.Context, userID, goalID string) (map[string]any, error) {
	rec, err := scanGoal(a.DB.QueryRow(ctx, `SELECT `+goalColumns+` FROM goals WHERE id = $1 AND is_trashed = FALSE`, goalID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Goal not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func (a *App) CreateGoal(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 206))
	if title == "" {
		return nil, BadRequest("Give the goal a title")
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	status := strings.TrimSpace(stringValue(firstPresent(body, "status"), 30))
	if !validGoalStatus(status) {
		status = "todo"
	}
	priority := strings.TrimSpace(stringValue(firstPresent(body, "priority"), 30))
	if !validGoalPriority(priority) {
		priority = "medium"
	}
	description := stringValue(firstPresent(body, "description", "content"), 20000)
	dueDate := optionalString(firstPresent(body, "dueDate", "due_date"), 60)
	tags := stringSlice(firstPresent(body, "tags"))
	tagsJSON, _ := json.Marshal(tags)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	goalID := resolveRecordID(body)
	now := time.Now().UTC()
	var completedAt *time.Time
	if status == "done" {
		completedAt = &now
	}
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO goals (id, user_id, title, description, status, priority, due_date, completed_at,
				tags, metadata, is_encrypted, is_workspace, workspace_id, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$14)`,
			goalID, userID, title, description, status, priority, dueDate, completedAt,
			string(tagsJSON), string(metadataJSON), boolValue(firstPresent(body, "isEncrypted", "is_encrypted")),
			workspaceID != nil, workspaceID, now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "goal", goalID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "goal", EntityID: goalID,
			Operation: "create", TableID: "goals", QueueJob: true,
			Payload: map[string]any{
				"id": goalID, "title": title, "description": description, "status": status,
				"priority": priority, "dueDate": dueDate, "completedAt": timeString(completedAt),
				"tags": tags, "isWorkspace": workspaceID != nil, "workspaceId": workspaceID,
				"createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetGoal(ctx, userID, goalID)
}

func (a *App) UpdateGoal(ctx context.Context, userID, goalID string, body map[string]any) (map[string]any, error) {
	rec, err := scanGoal(a.DB.QueryRow(ctx, `SELECT `+goalColumns+` FROM goals WHERE id = $1 AND is_trashed = FALSE`, goalID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Goal not found")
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
	if value, ok := pickString(body, "title"); ok && strings.TrimSpace(value) != "" {
		title = stringValue(strings.TrimSpace(value), 206)
	}
	description := rec.Description
	if value, ok := pickString(body, "description", "content"); ok {
		description = stringValue(value, 20000)
	}
	status := rec.Status
	if value, ok := pickString(body, "status"); ok && validGoalStatus(strings.TrimSpace(value)) {
		status = strings.TrimSpace(value)
	}
	priority := rec.Priority
	if value, ok := pickString(body, "priority"); ok && validGoalPriority(strings.TrimSpace(value)) {
		priority = strings.TrimSpace(value)
	}
	dueDate := rec.DueDate
	if value, ok := pickOptionalString(body, "dueDate", "due_date"); ok {
		dueDate = value
	}
	completedAt := rec.CompletedAt
	if status == "done" && completedAt == nil {
		now := time.Now().UTC()
		completedAt = &now
	} else if status != "done" {
		completedAt = nil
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
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE goals SET title=$2, description=$3, status=$4, priority=$5, due_date=$6, completed_at=$7,
				tags=$8::jsonb, metadata=$9::jsonb, is_workspace=$10, workspace_id=$11, updated_at=$12
			WHERE id=$1`,
			goalID, title, description, status, priority, dueDate, completedAt,
			string(tagsJSON), string(metadataJSON), newWorkspace != nil, newWorkspace, now); err != nil {
			return err
		}
		if workspaceChanged {
			if err := a.setWorkspaceLinkTx(ctx, tx, rec.UserID, "goal", goalID, newWorkspace); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: newWorkspace, EntityKind: "goal", EntityID: goalID,
			Operation: "update", TableID: "goals", QueueJob: true,
			Payload: map[string]any{
				"id": goalID, "title": title, "description": description, "status": status,
				"priority": priority, "dueDate": dueDate, "completedAt": timeString(completedAt),
				"tags": tags, "isWorkspace": newWorkspace != nil, "workspaceId": newWorkspace, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetGoal(ctx, userID, goalID)
}

func (a *App) DeleteGoal(ctx context.Context, userID, goalID string) (map[string]any, error) {
	rec, err := scanGoal(a.DB.QueryRow(ctx, `SELECT `+goalColumns+` FROM goals WHERE id = $1 AND is_trashed = FALSE`, goalID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Goal not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE goals SET is_trashed = TRUE, trashed_at = $2, updated_at = $2 WHERE id = $1`, goalID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: rec.WorkspaceID, EntityKind: "goal", EntityID: goalID,
			Operation: "delete", TableID: "goals", Payload: map[string]any{"id": goalID, "trashedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": goalID, "success": true}, nil
}
