package app

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func normalizeWorkspaceID(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	switch strings.ToLower(trimmed) {
	case "personal", "inbox", "default":
		return nil
	}
	return &trimmed
}

func (a *App) resolveWriteWorkspace(ctx context.Context, userID string, workspaceID *string) (*string, error) {
	workspaceID = normalizeWorkspaceID(workspaceID)
	if workspaceID == nil {
		return nil, nil
	}
	if err := a.requireWorkspaceAccess(ctx, userID, *workspaceID, "write"); err != nil {
		return nil, Forbidden("You do not have write access to that workspace")
	}
	return workspaceID, nil
}

func (a *App) canReadRecord(ctx context.Context, userID, ownerID string, workspaceID *string) bool {
	if userID == ownerID {
		return true
	}
	if workspaceID == nil || *workspaceID == "" {
		return false
	}
	return a.requireWorkspaceAccess(ctx, userID, *workspaceID, "read") == nil
}

func (a *App) canWriteRecord(ctx context.Context, userID, ownerID string, workspaceID *string) bool {
	if userID == ownerID {
		return true
	}
	if workspaceID == nil || *workspaceID == "" {
		return false
	}
	return a.requireWorkspaceAccess(ctx, userID, *workspaceID, "write") == nil
}

func (a *App) applyWorkspaceFields(ctx context.Context, body map[string]any, currentWorkspace *string) (*string, bool, error) {
	raw, ok := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	if !ok {
		return currentWorkspace, false, nil
	}
	trimmed := ""
	if raw != nil {
		trimmed = strings.TrimSpace(*raw)
	}
	if trimmed == "" || trimmed == "personal" || trimmed == "inbox" || trimmed == "default" {
		return nil, true, nil
	}
	return &trimmed, true, nil
}

func (a *App) setWorkspaceLinkTx(ctx context.Context, tx pgx.Tx, userID, entityKind, entityID string, workspaceID *string) error {
	if workspaceID == nil || *workspaceID == "" {
		_, err := tx.Exec(ctx, `
			DELETE FROM workspace_objects WHERE entity_kind = $1 AND entity_id = $2 AND user_id = $3`,
			entityKind, entityID, userID)
		return err
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (workspace_id, entity_kind, entity_id) DO NOTHING`,
		id.New(), *workspaceID, entityKind, entityID, userID)
	return err
}

func (a *App) entityWorkspaceAccess(ctx context.Context, userID string, ownerID string, workspaceID *string, write bool) error {
	if userID == ownerID {
		return nil
	}
	if workspaceID == nil || *workspaceID == "" {
		if write {
			return Forbidden("You do not have access to that object")
		}
		return NotFound("Object not found")
	}
	mode := "read"
	if write {
		mode = "write"
	}
	if err := a.requireWorkspaceAccess(ctx, userID, *workspaceID, mode); err != nil {
		if write {
			return err
		}
		return NotFound("Object not found")
	}
	return nil
}

func (a *App) loadOwnedOrWorkspace(ctx context.Context, table, ownerCol, recordID string) (ownerID string, workspaceID *string, isTrashed bool, err error) {
	err = a.DB.QueryRow(ctx, `SELECT `+ownerCol+`, workspace_id, is_trashed FROM `+table+` WHERE id = $1`, recordID).
		Scan(&ownerID, &workspaceID, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, false, NotFound("Object not found")
	}
	if err != nil {
		return "", nil, false, err
	}
	return ownerID, workspaceID, isTrashed, nil
}
