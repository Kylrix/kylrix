package app

import (
	"context"
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func normalizeWorkspaceKeyScheme(raw *string) string {
	if raw != nil && (*raw == "pending" || *raw == "wdek_v1") {
		return *raw
	}
	return "legacy"
}

func normalizeAccessScope(role string, raw *string) string {
	if role == "owner" || role == "admin" {
		return "admin"
	}
	if raw != nil {
		switch *raw {
		case "read", "write", "admin":
			return *raw
		}
	}
	return "write"
}

func normalizeKeychainScope(role string, raw *bool) bool {
	if role == "owner" {
		return true
	}
	if raw == nil {
		return false
	}
	return *raw
}

func (a *App) CompatListWorkspaces(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	if err := a.CompatEnsurePersonalWorkspace(ctx, userID); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT w.id, w.name, w.description, w.is_agentic, w.key_scheme, w.creator_id, w.owner_id,
		       wm.role, wm.access_scope, wm.keychain_scope
		FROM workspaces w
		LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = $1
		WHERE w.deleted_at IS NULL
		  AND (w.creator_id = $1 OR w.owner_id = $1 OR wm.user_id IS NOT NULL)`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	owned := []map[string]any{}
	shared := []map[string]any{}
	for rows.Next() {
		var wsID, name, description, creatorID, ownerID string
		var isAgentic bool
		var keyScheme *string
		var role, accessScope *string
		var keychain *bool
		if err := rows.Scan(&wsID, &name, &description, &isAgentic, &keyScheme, &creatorID, &ownerID, &role, &accessScope, &keychain); err != nil {
			return nil, err
		}
		isPersonal := wsID == ownerID || wsID == creatorID
		isOwner := creatorID == userID || ownerID == userID
		if isOwner {
			owned = append(owned, map[string]any{
				"id": wsID, "name": name, "description": description, "isAgentic": isAgentic,
				"isPersonal": isPersonal, "role": "owner", "scope": "admin", "keychainScope": true,
				"keyScheme": normalizeWorkspaceKeyScheme(keyScheme),
			})
		} else {
			memberRole := "member"
			if role != nil {
				memberRole = *role
			}
			shared = append(shared, map[string]any{
				"id": wsID, "name": name, "description": description, "isAgentic": isAgentic,
				"isPersonal": isPersonal, "role": "member",
				"scope":         normalizeAccessScope(memberRole, accessScope),
				"keychainScope": normalizeKeychainScope(memberRole, keychain),
				"keyScheme":     normalizeWorkspaceKeyScheme(keyScheme),
			})
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out = append(out, owned...)
	out = append(out, shared...)
	sort.SliceStable(out, func(i, j int) bool {
		return strings.ToLower(out[i]["name"].(string)) < strings.ToLower(out[j]["name"].(string))
	})
	return out, nil
}

func (a *App) CompatCreateWorkspace(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to create a workspace")
	}
	name := truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 120)
	if name == "" {
		return nil, BadRequest("Give the workspace a name")
	}
	description := truncateRunes(strings.TrimSpace(stringValue(body["description"], 0)), 500)
	wsID := id.New()
	now := compatNow()
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `
		INSERT INTO workspaces (id, creator_id, owner_id, name, description, invite_code, key_scheme,
		                        is_public, is_agentic, is_locked, created_at, updated_at)
		VALUES ($1,$2,$2,$3,$4,$5,'pending',FALSE,FALSE,FALSE,$6,$6)`,
		wsID, userID, name, description, id.New(), now); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope, created_at, updated_at)
		VALUES ($1,$2,$3,'owner','admin',TRUE,$4,$4)`, id.New(), wsID, userID, now); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &wsID, "workspace", wsID, "create", "workspaces", map[string]any{
		"id": wsID, "name": name, "description": description,
	})
	return map[string]any{"id": wsID, "name": name}, nil
}

func (a *App) CompatListWorkspaceMembers(ctx context.Context, userID, workspaceID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" || workspaceID == "" {
		return out, nil
	}
	if workspaceID == userID {
		if err := a.CompatEnsurePersonalWorkspace(ctx, userID); err != nil {
			return nil, err
		}
	} else {
		caps, err := a.compatCaps(ctx, userID)
		if err != nil {
			return nil, err
		}
		if !caps.ReadSet[workspaceID] {
			return out, nil
		}
	}
	rows, err := a.DB.Query(ctx, `
		SELECT wm.user_id, wm.role, wm.access_scope, wm.keychain_scope,
		       u.name, COALESCE(u.email, ''), u.username, u.display_username, u.image
		FROM workspace_members wm
		INNER JOIN users u ON u.id = wm.user_id
		WHERE wm.workspace_id = $1
		ORDER BY wm.created_at ASC`, workspaceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var memberID, role, name, email string
		var accessScope *string
		var keychain *bool
		var username, displayUsername, image *string
		if err := rows.Scan(&memberID, &role, &accessScope, &keychain, &name, &email, &username, &displayUsername, &image); err != nil {
			return nil, err
		}
		var resolvedUsername any
		if username != nil && *username != "" {
			resolvedUsername = *username
		} else if displayUsername != nil && *displayUsername != "" {
			resolvedUsername = *displayUsername
		}
		out = append(out, map[string]any{
			"userId": memberID, "name": name, "email": email, "username": resolvedUsername,
			"image": image, "role": role, "scope": normalizeAccessScope(role, accessScope),
			"keychainScope": normalizeKeychainScope(role, keychain), "isYou": memberID == userID,
		})
	}
	return out, rows.Err()
}

func (a *App) findCompatWorkspace(ctx context.Context, workspaceID string) (creatorID, ownerID, name, keyScheme string, exists bool, err error) {
	var scheme *string
	err = a.DB.QueryRow(ctx, `
		SELECT creator_id, owner_id, name, key_scheme FROM workspaces
		WHERE id = $1 AND deleted_at IS NULL`, workspaceID).
		Scan(&creatorID, &ownerID, &name, &scheme)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", "", false, nil
	}
	if err != nil {
		return "", "", "", "", false, err
	}
	return creatorID, ownerID, name, normalizeWorkspaceKeyScheme(scheme), true, nil
}

func (a *App) canManageCompatWorkspace(ctx context.Context, userID, workspaceID string) bool {
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return false
	}
	return caps.AdminSet[workspaceID]
}

func (a *App) CompatAddWorkspaceMember(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage members")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	identifier := strings.TrimSpace(stringValue(body["identifier"], 0))
	if identifier == "" {
		return nil, BadRequest("Enter an email or username")
	}
	if !a.canManageCompatWorkspace(ctx, userID, workspaceID) {
		return nil, BadRequest("Only workspace admins can add members")
	}
	creatorID, _, wsName, keyScheme, exists, err := a.findCompatWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, BadRequest("Workspace not found")
	}
	_ = creatorID
	if keyScheme == "legacy" {
		return nil, BadRequest("Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.")
	}
	lowered := strings.ToLower(identifier)
	handle := strings.ToLower(strings.TrimLeft(identifier, "@"))
	var targetID, name, email string
	var username, displayUsername, image *string
	err = a.DB.QueryRow(ctx, `
		SELECT id, name, COALESCE(email, ''), username, display_username, image
		FROM users
		WHERE id = $1 OR lower(trim(COALESCE(email, ''))) = $2
		   OR lower(trim(COALESCE(username, ''))) = $3
		   OR lower(trim(COALESCE(display_username, ''))) = $3
		LIMIT 1`, identifier, lowered, handle).
		Scan(&targetID, &name, &email, &username, &displayUsername, &image)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("No Kylrix account matches that email or username")
	}
	if err != nil {
		return nil, err
	}
	if targetID == userID {
		return nil, BadRequest("You are already in this workspace")
	}
	var existingID string
	err = a.DB.QueryRow(ctx, `SELECT id FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID).Scan(&existingID)
	if err == nil {
		return nil, BadRequest("That person is already a member")
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	keychainScope := boolValue(body["keychainScope"])
	if keychainScope {
		var active int
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM workspace_keys WHERE workspace_id = $1 AND status = 'active'`, workspaceID).Scan(&active)
		if active == 0 {
			return nil, BadRequest("This workspace has no active workspace key yet. Initialize workspace keys before granting keychain access.")
		}
	}
	now := compatNow()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope, created_at, updated_at)
		VALUES ($1,$2,$3,'member','write',$4,$5,$5)`, id.New(), workspaceID, targetID, keychainScope, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &workspaceID, "workspace", workspaceID, "update", "workspaces", map[string]any{
		"id": workspaceID, "workspaceId": workspaceID, "name": wsName, "memberUserId": targetID,
		"added": true, "scope": "write", "keychainScope": keychainScope,
	})
	var resolvedUsername any
	if username != nil && *username != "" {
		resolvedUsername = *username
	} else if displayUsername != nil && *displayUsername != "" {
		resolvedUsername = *displayUsername
	}
	return map[string]any{
		"userId": targetID, "name": name, "email": email, "username": resolvedUsername,
		"image": image, "role": "member", "scope": "write", "keychainScope": keychainScope, "isYou": false,
	}, nil
}

func (a *App) CompatUpdateWorkspaceMember(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage members")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	targetID := strings.TrimSpace(stringValue(body["userId"], 0))
	scopeRaw := strings.TrimSpace(stringValue(body["scope"], 0))
	if scopeRaw != "read" && scopeRaw != "write" && scopeRaw != "admin" {
		return nil, BadRequest("Choose read, write, or admin access")
	}
	if targetID == "" {
		return nil, BadRequest("Choose a collaborator")
	}
	if workspaceID == userID {
		_ = a.CompatEnsurePersonalWorkspace(ctx, userID)
	}
	if !a.canManageCompatWorkspace(ctx, userID, workspaceID) {
		return nil, BadRequest("Only workspace admins can change member permissions")
	}
	creatorID, ownerID, _, keyScheme, exists, err := a.findCompatWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, BadRequest("Workspace not found")
	}
	if keyScheme == "legacy" {
		return nil, BadRequest("Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.")
	}
	if targetID == creatorID || targetID == ownerID {
		return nil, BadRequest("The workspace owner's permissions cannot be changed")
	}
	var name, email string
	var username, image *string
	err = a.DB.QueryRow(ctx, `
		SELECT u.name, COALESCE(u.email, ''), u.username, u.image
		FROM workspace_members wm INNER JOIN users u ON u.id = wm.user_id
		WHERE wm.workspace_id = $1 AND wm.user_id = $2`, workspaceID, targetID).
		Scan(&name, &email, &username, &image)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("That person is not a member of this workspace")
	}
	if err != nil {
		return nil, err
	}
	keychainScope := boolValue(body["keychainScope"])
	if keychainScope {
		var active int
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM workspace_keys WHERE workspace_id = $1 AND status = 'active'`, workspaceID).Scan(&active)
		if active == 0 {
			return nil, BadRequest("This workspace has no active workspace key yet. Initialize workspace keys before granting keychain access.")
		}
	}
	role := "member"
	if scopeRaw == "admin" {
		role = "admin"
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE workspace_members SET role = $3, access_scope = $4, keychain_scope = $5, updated_at = $6
		WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID, role, scopeRaw, keychainScope, compatNow()); err != nil {
		return nil, err
	}
	if !keychainScope {
		_, _ = a.DB.Exec(ctx, `UPDATE workspace_key_envelopes SET revoked_at = $3 WHERE workspace_id = $1 AND recipient_user_id = $2 AND revoked_at IS NULL`, workspaceID, targetID, compatNow())
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &workspaceID, "workspace", workspaceID, "update", "workspaces", map[string]any{
		"id": workspaceID, "workspaceId": workspaceID, "memberUserId": targetID,
		"scope": scopeRaw, "keychainScope": keychainScope, "permissionsUpdated": true,
	})
	var resolvedUsername any
	if username != nil && *username != "" {
		resolvedUsername = *username
	}
	return map[string]any{
		"userId": targetID, "name": name, "email": email, "username": resolvedUsername,
		"image": image, "role": role, "scope": scopeRaw, "keychainScope": keychainScope, "isYou": targetID == userID,
	}, nil
}

func (a *App) CompatRemoveWorkspaceMember(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage members")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	targetID := strings.TrimSpace(stringValue(body["userId"], 0))
	if !a.canManageCompatWorkspace(ctx, userID, workspaceID) {
		return nil, BadRequest("Only workspace admins can remove members")
	}
	creatorID, ownerID, _, _, exists, err := a.findCompatWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, BadRequest("Workspace not found")
	}
	if targetID == creatorID || targetID == ownerID {
		return nil, BadRequest("The workspace owner cannot be removed")
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, targetID); err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM collaborators WHERE user_id = $1 AND resource_id = $2`, targetID, workspaceID)
	_, _ = a.DB.Exec(ctx, `UPDATE workspace_key_envelopes SET revoked_at = $3 WHERE workspace_id = $1 AND recipient_user_id = $2 AND revoked_at IS NULL`, workspaceID, targetID, compatNow())
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &workspaceID, "workspace", workspaceID, "update", "workspaces", map[string]any{
		"id": workspaceID, "workspaceId": workspaceID, "memberUserId": targetID, "removed": true,
	})
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatUpdateWorkspace(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update a workspace")
	}
	workspaceID := strings.TrimSpace(stringValue(body["id"], 0))
	if workspaceID == userID {
		if err := a.CompatEnsurePersonalWorkspace(ctx, userID); err != nil {
			return nil, err
		}
	}
	creatorID, ownerID, name, _, exists, err := a.findCompatWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	if !exists || (creatorID != userID && ownerID != userID) {
		return nil, BadRequest("Only the workspace owner can change its details")
	}
	var description string
	_ = a.DB.QueryRow(ctx, `SELECT description FROM workspaces WHERE id = $1`, workspaceID).Scan(&description)
	payload := map[string]any{"id": workspaceID, "workspaceId": workspaceID}
	if raw, ok := body["name"]; ok {
		candidate := truncateRunes(strings.TrimSpace(stringValue(raw, 0)), 120)
		if candidate == "" {
			return nil, BadRequest("Give the workspace a name")
		}
		name = candidate
		payload["name"] = name
	}
	if raw, ok := body["description"]; ok {
		description = truncateRunes(strings.TrimSpace(stringValue(raw, 0)), 500)
		payload["description"] = description
	}
	now := compatNow()
	nowISO := isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE workspaces SET name = $2, description = $3, updated_at = $4 WHERE id = $1`, workspaceID, name, description, now); err != nil {
		return nil, err
	}
	payload["updatedAt"] = nowISO
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &workspaceID, "workspace", workspaceID, "update", "workspaces", payload)
	return map[string]any{"id": workspaceID}, nil
}

func (a *App) CompatDeleteWorkspace(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete a workspace")
	}
	workspaceID := strings.TrimSpace(stringValue(body["id"], 0))
	if workspaceID == userID {
		return nil, BadRequest("Your personal workspace cannot be deleted")
	}
	creatorID, ownerID, _, _, exists, err := a.findCompatWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	if !exists || (creatorID != userID && ownerID != userID) {
		return nil, BadRequest("Only the workspace owner can delete it")
	}
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	for _, stmt := range []string{
		`DELETE FROM workspace_invite_uses WHERE workspace_id = $1`,
		`DELETE FROM workspace_scoped_invites WHERE workspace_id = $1`,
		`DELETE FROM workspace_members WHERE workspace_id = $1`,
		`DELETE FROM workspace_objects WHERE workspace_id = $1`,
		`DELETE FROM collaborators WHERE resource_id = $1`,
		`DELETE FROM workspaces WHERE id = $1`,
	} {
		if _, err := tx.Exec(ctx, stmt, workspaceID); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &workspaceID, "workspace", workspaceID, "delete", "workspaces", map[string]any{
		"id": workspaceID, "workspaceId": workspaceID, "deleted": true,
	})
	return map[string]any{"id": workspaceID}, nil
}

func (a *App) CompatLeaveWorkspace(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to leave a workspace")
	}
	workspaceID := strings.TrimSpace(stringValue(body["id"], 0))
	creatorID, ownerID, _, _, exists, err := a.findCompatWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	if exists && (creatorID == userID || ownerID == userID) {
		return nil, BadRequest("Owners must delete the workspace instead of leaving it")
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, workspaceID, userID); err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM collaborators WHERE user_id = $1 AND resource_id = $2`, userID, workspaceID)
	_, _ = a.DB.Exec(ctx, `UPDATE workspace_key_envelopes SET revoked_at = $3 WHERE workspace_id = $1 AND recipient_user_id = $2 AND revoked_at IS NULL`, workspaceID, userID, compatNow())
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &workspaceID, "workspace", workspaceID, "update", "workspaces", map[string]any{
		"id": workspaceID, "workspaceId": workspaceID, "memberUserId": userID, "removed": true, "left": true,
	})
	return map[string]any{"id": workspaceID}, nil
}

// CompatGetWorkspace resolves a workspace for the signed-in user.
func (a *App) CompatGetWorkspace(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	if userID == "" || workspaceID == "" {
		return nil, nil
	}
	if workspaceID == userID {
		if err := a.CompatEnsurePersonalWorkspace(ctx, userID); err != nil {
			return nil, err
		}
	}
	list, err := a.CompatListWorkspaces(ctx, userID)
	if err != nil {
		return nil, err
	}
	for _, item := range list {
		if item["id"] == workspaceID {
			return item, nil
		}
	}
	return nil, nil
}

var _ = time.Now
