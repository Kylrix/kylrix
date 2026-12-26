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

type rowScanner interface {
	Scan(dest ...any) error
}

func (a *App) requireWorkspaceAccess(ctx context.Context, userID, workspaceID, mode string) error {
	var role, accessScope string
	err := a.DB.QueryRow(ctx, `
		SELECT wm.role, wm.access_scope
		FROM workspace_members wm
		JOIN workspaces w ON w.id = wm.workspace_id
		WHERE wm.workspace_id = $1 AND wm.user_id = $2 AND w.deleted_at IS NULL
		LIMIT 1`, workspaceID, userID).Scan(&role, &accessScope)
	if errors.Is(err, pgx.ErrNoRows) {
		return Forbidden("You do not have access to that workspace")
	}
	if err != nil {
		return err
	}
	if mode == "write" && role != "owner" && accessScope != "admin" && accessScope != "write" {
		return Forbidden("You do not have write access to that workspace")
	}
	return nil
}

func (a *App) canReadWorkspace(ctx context.Context, userID, workspaceID string) bool {
	return a.requireWorkspaceAccess(ctx, userID, workspaceID, "read") == nil
}

func (a *App) requireWorkspaceOwnerOrAdmin(ctx context.Context, userID, workspaceID string) error {
	var role, accessScope string
	err := a.DB.QueryRow(ctx, `
		SELECT wm.role, wm.access_scope
		FROM workspace_members wm
		JOIN workspaces w ON w.id = wm.workspace_id
		WHERE wm.workspace_id = $1 AND wm.user_id = $2 AND w.deleted_at IS NULL
		LIMIT 1`, workspaceID, userID).Scan(&role, &accessScope)
	if errors.Is(err, pgx.ErrNoRows) {
		return Forbidden("You do not have access to that workspace")
	}
	if err != nil {
		return err
	}
	if role != "owner" && accessScope != "admin" {
		return Forbidden("Only workspace owners or admins can do that")
	}
	return nil
}

func scanWorkspaceRow(scanner rowScanner) (map[string]any, error) {
	var idVal, name, description, visibility, keyScheme, role, accessScope string
	var isAgentic, isLocked, keychainScope bool
	var createdAt, updatedAt time.Time
	if err := scanner.Scan(&idVal, &name, &description, &visibility, &keyScheme, &isAgentic, &isLocked, &role, &accessScope, &keychainScope, &createdAt, &updatedAt); err != nil {
		return nil, err
	}
	return map[string]any{
		"id":            idVal,
		"name":          name,
		"description":   description,
		"visibility":    visibility,
		"keyScheme":     keyScheme,
		"isAgentic":     isAgentic,
		"isLocked":      isLocked,
		"role":          role,
		"accessScope":   accessScope,
		"keychainScope": keychainScope,
		"createdAt":     createdAt,
		"updatedAt":     updatedAt,
	}, nil
}

const workspaceSelect = `
	SELECT w.id, w.name, w.description, w.visibility, w.key_scheme, w.is_agentic, w.is_locked,
		wm.role, wm.access_scope, wm.keychain_scope, w.created_at, w.updated_at
	FROM workspaces w
	JOIN workspace_members wm ON wm.workspace_id = w.id
`

func (a *App) ListWorkspaces(ctx context.Context, userID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, workspaceSelect+`
		WHERE wm.user_id = $1 AND w.deleted_at IS NULL
		ORDER BY w.updated_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		item, err := scanWorkspaceRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (a *App) GetWorkspace(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	item, err := scanWorkspaceRow(a.DB.QueryRow(ctx, workspaceSelect+`
		WHERE wm.user_id = $1 AND w.id = $2 AND w.deleted_at IS NULL LIMIT 1`, userID, workspaceID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Workspace not found")
	}
	if err != nil {
		return nil, err
	}
	members, err := a.ListWorkspaceCollaborators(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	item["members"] = members
	item["memberCount"] = len(members)
	return item, nil
}

func (a *App) CreateWorkspace(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	name := strings.TrimSpace(stringValue(firstPresent(body, "name", "title"), 120))
	if name == "" {
		return nil, BadRequest("Give the workspace a name")
	}
	description := strings.TrimSpace(stringValue(firstPresent(body, "description", "summary"), 500))
	visibility := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "visibility"), 20)))
	if visibility == "" {
		visibility = "private"
	}
	if visibility != "private" && visibility != "public" && visibility != "team" {
		return nil, BadRequest("Visibility must be private, public, or team")
	}
	workspaceID := id.New()
	now := time.Now().UTC()
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO workspaces (id, creator_id, owner_id, name, description, invite_code, visibility, is_public, is_agentic)
			VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8)`,
			workspaceID, userID, name, description, id.New(), visibility, visibility == "public", boolValue(body["isAgentic"])); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope)
			VALUES ($1, $2, $3, 'owner', 'admin', TRUE)`, id.New(), workspaceID, userID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID:      userID,
			WorkspaceID: &workspaceID,
			EntityKind:  "workspace",
			EntityID:    workspaceID,
			Operation:   "create",
			TableID:     "workspaces",
			Payload:     map[string]any{"id": workspaceID, "name": name, "description": description, "createdAt": now, "updatedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetWorkspace(ctx, userID, workspaceID)
}

func (a *App) UpdateWorkspace(ctx context.Context, userID, workspaceID string, body map[string]any) (map[string]any, error) {
	if err := a.requireWorkspaceAccess(ctx, userID, workspaceID, "write"); err != nil {
		return nil, err
	}
	var currentName, currentDescription, currentVisibility string
	var currentLocked bool
	err := a.DB.QueryRow(ctx, `SELECT name, description, visibility, is_locked FROM workspaces WHERE id = $1 AND deleted_at IS NULL`, workspaceID).
		Scan(&currentName, &currentDescription, &currentVisibility, &currentLocked)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Workspace not found")
	}
	if err != nil {
		return nil, err
	}
	name := currentName
	if value, ok := pickString(body, "name", "title"); ok && strings.TrimSpace(value) != "" {
		name = stringValue(strings.TrimSpace(value), 120)
	}
	description := currentDescription
	if value, ok := pickString(body, "description", "summary"); ok {
		description = stringValue(strings.TrimSpace(value), 500)
	}
	visibility := currentVisibility
	if value, ok := pickString(body, "visibility"); ok {
		visibility = strings.ToLower(strings.TrimSpace(value))
		if visibility != "private" && visibility != "public" && visibility != "team" {
			return nil, BadRequest("Visibility must be private, public, or team")
		}
	}
	isLocked := currentLocked
	if value, ok := pickBool(body, "isLocked", "is_locked"); ok {
		isLocked = value
	}
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE workspaces SET name = $2, description = $3, visibility = $4, is_public = $5, is_locked = $6, updated_at = now()
			WHERE id = $1`,
			workspaceID, name, description, visibility, visibility == "public", isLocked); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID:      userID,
			WorkspaceID: &workspaceID,
			EntityKind:  "workspace",
			EntityID:    workspaceID,
			Operation:   "update",
			TableID:     "workspaces",
			Payload:     map[string]any{"id": workspaceID, "name": name, "description": description, "visibility": visibility, "isLocked": isLocked},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetWorkspace(ctx, userID, workspaceID)
}

func (a *App) DeleteWorkspace(ctx context.Context, userID, workspaceID string) error {
	var role string
	err := a.DB.QueryRow(ctx, `SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && role != "owner") {
		return Forbidden("Only the workspace owner can delete it")
	}
	if err != nil {
		return err
	}
	return a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE workspaces SET deleted_at = now(), updated_at = now() WHERE id = $1`, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID:      userID,
			WorkspaceID: &workspaceID,
			EntityKind:  "workspace",
			EntityID:    workspaceID,
			Operation:   "delete",
			TableID:     "workspaces",
			Payload:     map[string]any{"id": workspaceID},
		})
	})
}

func (a *App) AttachWorkspaceObject(ctx context.Context, userID, workspaceID string, body map[string]any) (map[string]any, error) {
	if err := a.requireWorkspaceAccess(ctx, userID, workspaceID, "write"); err != nil {
		return nil, err
	}
	kind := normalizeEntityKind(stringValue(firstPresent(body, "entityKind", "kind", "entity_kind", "type"), 60))
	entityID := strings.TrimSpace(stringValue(firstPresent(body, "entityId", "id", "entity_id"), 120))
	if entityID == "" {
		return nil, BadRequest("entityId is required")
	}
	if err := a.verifyWorkspaceObject(ctx, userID, workspaceID, kind, entityID); err != nil {
		return nil, err
	}
	joinID := id.New()
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (workspace_id, entity_kind, entity_id) DO NOTHING`,
			joinID, workspaceID, kind, entityID, userID); err != nil {
			return err
		}
		if table, ok := workspaceEntityTable(kind); ok {
			if _, err := tx.Exec(ctx, `UPDATE `+table+` SET workspace_id = $2, is_workspace = TRUE, updated_at = now() WHERE id = $1`, entityID, workspaceID); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID:      userID,
			WorkspaceID: &workspaceID,
			EntityKind:  "workspace_object",
			EntityID:    entityID,
			Operation:   "create",
			TableID:     "workspace_objects",
			Payload:     map[string]any{"workspaceId": workspaceID, "entityKind": kind, "entityId": entityID},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": joinID, "workspaceId": workspaceID, "entityKind": kind, "entityId": entityID}, nil
}

func workspaceEntityTable(kind string) (string, bool) {
	switch kind {
	case "note":
		return "ideas", true
	case "goal":
		return "goals", true
	case "event":
		return "events", true
	case "form":
		return "forms", true
	case "flow":
		return "workflows", true
	case "agent_session":
		return "agent_sessions", true
	default:
		return "", false
	}
}

func (a *App) verifyWorkspaceObject(ctx context.Context, userID, targetWorkspaceID, kind, entityID string) error {
	table, ok := workspaceEntityTable(kind)
	if !ok {
		return nil
	}
	ownerCol := "user_id"
	if kind == "event" {
		ownerCol = "creator_id"
	}
	var ownerID string
	var workspaceID *string
	err := a.DB.QueryRow(ctx, `SELECT `+ownerCol+`, workspace_id FROM `+table+` WHERE id = $1`, entityID).Scan(&ownerID, &workspaceID)
	if errors.Is(err, pgx.ErrNoRows) {
		return NotFound("Object not found")
	}
	if err != nil {
		return err
	}
	if ownerID == userID || (workspaceID != nil && *workspaceID == targetWorkspaceID) {
		return nil
	}
	if workspaceID != nil && a.requireWorkspaceAccess(ctx, userID, *workspaceID, "write") == nil {
		return nil
	}
	return Forbidden("You cannot attach that object")
}

func (a *App) ListWorkspaceCollaborators(ctx context.Context, userID, workspaceID string) ([]map[string]any, error) {
	if err := a.requireWorkspaceAccess(ctx, userID, workspaceID, "read"); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT wm.user_id, COALESCE(u.name, ''), u.email, wm.role, wm.access_scope, wm.keychain_scope, wm.created_at
		FROM workspace_members wm
		JOIN users u ON u.id = wm.user_id
		WHERE wm.workspace_id = $1
		ORDER BY wm.created_at ASC LIMIT 500`, workspaceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var memberID, name, role, scope string
		var email *string
		var keychain bool
		var createdAt time.Time
		if err := rows.Scan(&memberID, &name, &email, &role, &scope, &keychain, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"userId": memberID, "name": name, "email": email, "role": role, "accessScope": scope,
			"keychainScope": keychain, "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) AddWorkspaceCollaborator(ctx context.Context, userID, workspaceID string, body map[string]any) (map[string]any, error) {
	if err := a.requireWorkspaceOwnerOrAdmin(ctx, userID, workspaceID); err != nil {
		return nil, err
	}
	target := strings.TrimSpace(stringValue(firstPresent(body, "userId", "user_id", "email"), 320))
	if target == "" {
		return nil, BadRequest("userId or email is required")
	}
	var targetID, name string
	var email *string
	err := a.DB.QueryRow(ctx, `
		SELECT id, name, email FROM users
		WHERE id = $1 OR lower(email) = lower($1) LIMIT 1`, target).Scan(&targetID, &name, &email)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("User not found")
	}
	if err != nil {
		return nil, err
	}
	role := strings.ToLower(strings.TrimSpace(stringValue(body["role"], 30)))
	if role == "" {
		role = "member"
	}
	scope := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "accessScope", "access_scope", "scope"), 30)))
	if scope == "" {
		scope = "write"
	}
	if scope != "read" && scope != "write" && scope != "admin" {
		return nil, BadRequest("accessScope must be read, write, or admin")
	}
	keychain := boolValue(firstPresent(body, "keychainScope", "keychain_scope"))
	memberID := id.New()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (workspace_id, user_id) DO UPDATE
			SET role = EXCLUDED.role, access_scope = EXCLUDED.access_scope, keychain_scope = EXCLUDED.keychain_scope, updated_at = now()`,
			memberID, workspaceID, targetID, role, scope, keychain); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID:      userID,
			WorkspaceID: &workspaceID,
			EntityKind:  "workspace_member",
			EntityID:    targetID,
			Operation:   "create",
			TableID:     "workspace_members",
			Payload:     map[string]any{"workspaceId": workspaceID, "userId": targetID, "role": role, "accessScope": scope},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"workspaceId": workspaceID, "userId": targetID, "name": name, "email": email,
		"role": role, "accessScope": scope, "keychainScope": keychain,
	}, nil
}

func (a *App) UpdateWorkspaceCollaborator(ctx context.Context, userID, workspaceID, targetID string, body map[string]any) (map[string]any, error) {
	if err := a.requireWorkspaceOwnerOrAdmin(ctx, userID, workspaceID); err != nil {
		return nil, err
	}
	var role, scope string
	var keychain bool
	err := a.DB.QueryRow(ctx, `SELECT role, access_scope, keychain_scope FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID).
		Scan(&role, &scope, &keychain)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Collaborator not found")
	}
	if err != nil {
		return nil, err
	}
	if value, ok := pickString(body, "role"); ok && strings.TrimSpace(value) != "" {
		role = strings.ToLower(strings.TrimSpace(value))
	}
	if value, ok := pickString(body, "accessScope", "access_scope", "scope"); ok && strings.TrimSpace(value) != "" {
		scope = strings.ToLower(strings.TrimSpace(value))
	}
	if value, ok := pickBool(body, "keychainScope", "keychain_scope"); ok {
		keychain = value
	}
	if scope != "read" && scope != "write" && scope != "admin" {
		return nil, BadRequest("accessScope must be read, write, or admin")
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE workspace_members SET role = $3, access_scope = $4, keychain_scope = $5, updated_at = now()
		WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID, role, scope, keychain); err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"workspaceId": workspaceID, "userId": targetID, "role": role, "accessScope": scope, "keychainScope": keychain}, nil
}

func (a *App) RemoveWorkspaceCollaborator(ctx context.Context, userID, workspaceID, targetID string) error {
	if err := a.requireWorkspaceOwnerOrAdmin(ctx, userID, workspaceID); err != nil {
		return err
	}
	var role string
	err := a.DB.QueryRow(ctx, `SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return NotFound("Collaborator not found")
	}
	if err != nil {
		return err
	}
	if role == "owner" {
		return BadRequest("The workspace owner cannot be removed")
	}
	_, err = a.DB.Exec(ctx, `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID)
	return err
}

func (a *App) ListWorkspaceInvites(ctx context.Context, userID, workspaceID string) ([]map[string]any, error) {
	if err := a.requireWorkspaceAccess(ctx, userID, workspaceID, "read"); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, code, label, access_scope, keychain_scope, revoked_at, expires_at, created_at, updated_at
		FROM workspace_invites WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 200`, workspaceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var inviteID, code, scope string
		var label *string
		var keychain bool
		var revokedAt, expiresAt *time.Time
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&inviteID, &code, &label, &scope, &keychain, &revokedAt, &expiresAt, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": inviteID, "workspaceId": workspaceID, "code": code, "label": label,
			"accessScope": scope, "keychainScope": keychain, "revokedAt": revokedAt,
			"expiresAt": expiresAt, "createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CreateWorkspaceInvite(ctx context.Context, userID, workspaceID string, body map[string]any) (map[string]any, error) {
	if err := a.requireWorkspaceOwnerOrAdmin(ctx, userID, workspaceID); err != nil {
		return nil, err
	}
	scope := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "accessScope", "access_scope", "scope"), 20)))
	if scope == "" {
		scope = "read"
	}
	if scope != "read" && scope != "write" && scope != "admin" {
		return nil, BadRequest("accessScope must be read, write, or admin")
	}
	expiresAt, err := parseTimeValue(firstPresent(body, "expiresAt", "expires_at"))
	if err != nil {
		return nil, BadRequest(err.Error())
	}
	label := optionalString(firstPresent(body, "label"), 160)
	code := id.New()
	inviteID := id.New()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_invites (id, workspace_id, code, label, access_scope, keychain_scope, created_by, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		inviteID, workspaceID, code, label, scope, boolValue(firstPresent(body, "keychainScope", "keychain_scope")), userID, expiresAt); err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"id": inviteID, "workspaceId": workspaceID, "code": code, "label": label,
		"accessScope": scope, "keychainScope": boolValue(firstPresent(body, "keychainScope", "keychain_scope")),
		"expiresAt": expiresAt,
	}, nil
}

func (a *App) UpdateWorkspaceInvite(ctx context.Context, userID, workspaceID, inviteID string, body map[string]any) (map[string]any, error) {
	if err := a.requireWorkspaceOwnerOrAdmin(ctx, userID, workspaceID); err != nil {
		return nil, err
	}
	var scope string
	var keychain bool
	var label *string
	var expiresAt *time.Time
	err := a.DB.QueryRow(ctx, `
		SELECT access_scope, keychain_scope, label, expires_at FROM workspace_invites
		WHERE id = $1 AND workspace_id = $2`, inviteID, workspaceID).Scan(&scope, &keychain, &label, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Invite not found")
	}
	if err != nil {
		return nil, err
	}
	if value, ok := pickString(body, "accessScope", "access_scope", "scope"); ok && strings.TrimSpace(value) != "" {
		scope = strings.ToLower(strings.TrimSpace(value))
	}
	if value, ok := pickBool(body, "keychainScope", "keychain_scope"); ok {
		keychain = value
	}
	if value, ok := pickOptionalString(body, "label"); ok {
		label = value
	}
	if value, present := pick(body, "expiresAt", "expires_at"); present {
		parsed, err := parseTimeValue(value)
		if err != nil {
			return nil, BadRequest(err.Error())
		}
		expiresAt = parsed
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE workspace_invites SET access_scope = $3, keychain_scope = $4, label = $5, expires_at = $6, updated_at = now()
		WHERE id = $1 AND workspace_id = $2`, inviteID, workspaceID, scope, keychain, label, expiresAt); err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": inviteID, "workspaceId": workspaceID, "accessScope": scope, "keychainScope": keychain, "label": label, "expiresAt": expiresAt}, nil
}

func (a *App) RevokeWorkspaceInvite(ctx context.Context, userID, workspaceID, inviteID string) error {
	if err := a.requireWorkspaceOwnerOrAdmin(ctx, userID, workspaceID); err != nil {
		return err
	}
	tag, err := a.DB.Exec(ctx, `
		UPDATE workspace_invites SET revoked_at = now(), updated_at = now()
		WHERE id = $1 AND workspace_id = $2 AND revoked_at IS NULL`, inviteID, workspaceID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return NotFound("Invite not found")
	}
	return nil
}

func firstPresent(body map[string]any, keys ...string) any {
	for _, key := range keys {
		if value, ok := body[key]; ok {
			return value
		}
	}
	return nil
}

// Keep encoding/json referenced for future structured metadata helpers.
var _ = json.Valid
