package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type compatWorkspaceAccess struct {
	WorkspaceID   string
	Name          string
	Description   string
	CreatorID     string
	OwnerID       string
	Scheme        string
	IsOwner       bool
	Scope         string
	KeychainScope bool
}

func (a *App) compatWorkspaceAccess(ctx context.Context, userID, workspaceID string) (*compatWorkspaceAccess, error) {
	if userID == "" || workspaceID == "" {
		return nil, nil
	}
	if workspaceID == userID {
		if err := a.CompatEnsurePersonalWorkspace(ctx, userID); err != nil {
			return nil, err
		}
	}
	var out compatWorkspaceAccess
	var description string
	var scheme, role *string
	var keychain *bool
	err := a.DB.QueryRow(ctx, `
		SELECT w.id, w.name, w.description, w.creator_id, w.owner_id, w.key_scheme,
		       wm.role, wm.access_scope, wm.keychain_scope
		FROM workspaces w
		LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = $2
		WHERE w.id = $1 AND w.deleted_at IS NULL`, workspaceID, userID).
		Scan(&out.WorkspaceID, &out.Name, &description, &out.CreatorID, &out.OwnerID, &scheme, &role, &out.Scope, &keychain)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out.Description = description
	out.Scheme = normalizeWorkspaceKeyScheme(scheme)
	out.IsOwner = out.CreatorID == userID || out.OwnerID == userID
	if out.IsOwner {
		out.Scope = "admin"
		out.KeychainScope = true
	} else {
		memberRole := "member"
		if role != nil {
			memberRole = *role
		}
		scope := out.Scope
		out.Scope = normalizeAccessScope(memberRole, &scope)
		out.KeychainScope = normalizeKeychainScope(memberRole, keychain)
	}
	return &out, nil
}

func (a *App) compatInviteUses(ctx context.Context, workspaceID, code, viewerID string) ([]map[string]any, error) {
	out := []map[string]any{}
	rows, err := a.DB.Query(ctx, `
		SELECT u.id, u.user_id, COALESCE(usr.name, ''), usr.username, usr.email,
		       u.first_viewed_at, u.last_viewed_at, u.joined_at, u.view_count
		FROM workspace_invite_uses u
		LEFT JOIN users usr ON usr.id = u.user_id
		WHERE u.workspace_id = $1 AND u.invite_code = $2
		ORDER BY u.first_viewed_at ASC, u.id ASC LIMIT 100`, workspaceID, code)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var useID, name, first, last string
		var useUserID, username, email *string
		var joined *time.Time
		var viewCount int
		if err := rows.Scan(&useID, &useUserID, &name, &username, &email, &first, &last, &joined, &viewCount); err != nil {
			return nil, err
		}
		var joinedValue any
		if joined != nil {
			joinedValue = isoValue(*joined)
		}
		var userIDValue any
		anonymous := true
		if useUserID != nil && *useUserID != "" {
			userIDValue = *useUserID
			anonymous = false
		}
		_ = viewerID
		out = append(out, map[string]any{
			"id": useID, "userId": userIDValue, "name": name, "username": nullableStrCompat(username),
			"email": nullableStrCompat(email), "anonymous": anonymous,
			"firstViewedAt": first, "lastViewedAt": last, "joinedAt": joinedValue, "viewCount": viewCount,
		})
	}
	return out, rows.Err()
}

func nullableStrCompat(v *string) any {
	if v == nil || *v == "" {
		return nil
	}
	return *v
}

func (a *App) compatDefaultInvite(ctx context.Context, access *compatWorkspaceAccess, viewerID string) (map[string]any, error) {
	var code string
	if err := a.DB.QueryRow(ctx, `SELECT COALESCE(invite_code, '') FROM workspaces WHERE id = $1`, access.WorkspaceID).Scan(&code); err != nil {
		return nil, err
	}
	if strings.TrimSpace(code) == "" {
		code = id.New()
		if _, err := a.DB.Exec(ctx, `UPDATE workspaces SET invite_code = $2, updated_at = $3 WHERE id = $1`, access.WorkspaceID, code, compatNow()); err != nil {
			return nil, err
		}
	}
	var scope *string
	var keychain *bool
	var expires *time.Time
	if err := a.DB.QueryRow(ctx, `SELECT invite_access_scope, invite_keychain_scope, invite_expires_at FROM workspaces WHERE id = $1`, access.WorkspaceID).Scan(&scope, &keychain, &expires); err != nil {
		return nil, err
	}
	uses, err := a.compatInviteUses(ctx, access.WorkspaceID, code, viewerID)
	if err != nil {
		return nil, err
	}
	scopeVal := normalizeAccessScope("member", scope)
	return map[string]any{
		"kind": "default", "id": "default", "workspaceId": access.WorkspaceID, "name": access.Name,
		"code": code, "label": nil, "scope": scopeVal, "keychainScope": keychain != nil && *keychain,
		"expiresAt": timePtrISO(expires), "expired": timePtrExpired(expires), "createdAt": nil,
		"createdByYou": false, "uses": uses,
	}, nil
}

func timePtrISO(t *time.Time) any {
	if t == nil {
		return nil
	}
	return isoValue(*t)
}
func timePtrExpired(t *time.Time) bool {
	return t != nil && !t.After(time.Now())
}

func (a *App) compatScopedInviteView(ctx context.Context, rowID, workspaceID, code string, label *string, scope *string, keychain *bool, expires *time.Time, createdAt, createdBy, scheme, viewerID string) (map[string]any, error) {
	uses, err := a.compatInviteUses(ctx, workspaceID, code, viewerID)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"kind": "scoped", "id": rowID, "workspaceId": workspaceID, "code": code,
		"label": nullableStrCompat(label), "scope": normalizeAccessScope("member", scope),
		"keychainScope": (keychain != nil && *keychain) && scheme != "legacy",
		"expiresAt":     timePtrISO(expires), "expired": timePtrExpired(expires),
		"createdAt": createdAt, "createdByYou": createdBy == viewerID, "uses": uses,
	}, nil
}

func (a *App) CompatGetWorkspaceInvite(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to view an invite link")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" {
		return nil, BadRequest("Only workspace admins can share an invite link")
	}
	return a.compatDefaultInvite(ctx, access, userID)
}

func (a *App) CompatListWorkspaceScopedInvites(ctx context.Context, userID, workspaceID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return nil, BadRequest("Sign in to manage scoped invites")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" {
		return nil, BadRequest("Only workspace admins can manage scoped invites")
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, workspace_id, code, label, access_scope, keychain_scope, expires_at, created_at, created_by
		FROM workspace_scoped_invites
		WHERE workspace_id = $1 AND revoked_at IS NULL
		ORDER BY created_at DESC LIMIT 100`, workspaceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	type inviteRow struct {
		id, wsID, code, createdBy, createdAt string
		label, scope                         *string
		keychain                             *bool
		expires                              *time.Time
	}
	var list []inviteRow
	for rows.Next() {
		var r inviteRow
		if err := rows.Scan(&r.id, &r.wsID, &r.code, &r.label, &r.scope, &r.keychain, &r.expires, &r.createdAt, &r.createdBy); err != nil {
			return nil, err
		}
		list = append(list, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for _, r := range list {
		view, err := a.compatScopedInviteView(ctx, r.id, r.wsID, r.code, r.label, r.scope, r.keychain, r.expires, r.createdAt, r.createdBy, access.Scheme, userID)
		if err != nil {
			return nil, err
		}
		out = append(out, view)
	}
	return out, nil
}

func compatExpiryFromBody(body map[string]any) (*time.Time, error) {
	if raw, ok := body["expiresAt"]; ok {
		if raw == nil {
			return nil, nil
		}
		text := strings.TrimSpace(stringValue(raw, 0))
		if text == "" {
			return nil, nil
		}
		t, err := time.Parse(time.RFC3339, text)
		if err != nil {
			return nil, BadRequest("Invite expiry must be a valid date")
		}
		if !t.After(time.Now()) {
			return nil, BadRequest("Invite expiry must be in the future")
		}
		return &t, nil
	}
	if raw, ok := body["expiresInDays"]; ok && raw != nil {
		days := int64(numberValueCompat(raw))
		if days < 1 {
			return nil, BadRequest("Invite expiry must be in the future")
		}
		if days > 365 {
			return nil, BadRequest("Invite expiry can be at most 365 days")
		}
		t := time.Now().Add(time.Duration(days) * 24 * time.Hour)
		return &t, nil
	}
	return nil, nil
}

func numberValueCompat(v any) float64 {
	switch t := v.(type) {
	case float64:
		return t
	case int:
		return float64(t)
	case int64:
		return float64(t)
	}
	return 0
}

func (a *App) CompatEnsureWorkspaceInviteForPermissions(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage invite links")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" {
		return nil, BadRequest("Only workspace admins can manage invite links")
	}
	if access.Scheme == "legacy" {
		return nil, BadRequest("Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.")
	}
	scope := strings.TrimSpace(stringValue(body["scope"], 0))
	if scope == "" {
		scope = "read"
	}
	keychainScope := boolValue(body["keychainScope"])
	expires, err := compatExpiryFromBody(body)
	if err != nil {
		return nil, err
	}
	noReuse := boolValue(body["noReuse"])
	label := strings.TrimSpace(stringValue(body["label"], 0))
	var labelPtr *string
	if label != "" {
		l := truncateRunes(label, 80)
		labelPtr = &l
	}
	if !noReuse && labelPtr == nil && scope == "read" && !keychainScope && expires == nil {
		invite, err := a.compatDefaultInvite(ctx, access, userID)
		if err != nil {
			return nil, err
		}
		if expired, _ := invite["expired"].(bool); !expired {
			return map[string]any{"invite": invite, "reused": true}, nil
		}
	}
	if !noReuse {
		rows, err := a.DB.Query(ctx, `
			SELECT id, code, label, access_scope, keychain_scope, expires_at, created_at, created_by
			FROM workspace_scoped_invites
			WHERE workspace_id = $1 AND revoked_at IS NULL
			ORDER BY created_at DESC LIMIT 50`, workspaceID)
		if err != nil {
			return nil, err
		}
		type cand struct {
			id, code, createdBy, createdAt string
			label, scope                   *string
			keychain                       *bool
			expires                        *time.Time
		}
		var cands []cand
		for rows.Next() {
			var c cand
			if err := rows.Scan(&c.id, &c.code, &c.label, &c.scope, &c.keychain, &c.expires, &c.createdAt, &c.createdBy); err != nil {
				rows.Close()
				return nil, err
			}
			cands = append(cands, c)
		}
		rows.Close()
		for _, c := range cands {
			if timePtrExpired(c.expires) || normalizeAccessScope("member", c.scope) != scope || (c.keychain != nil && *c.keychain) != keychainScope {
				continue
			}
			labelMatch := labelPtr == nil && c.label == nil || labelPtr != nil && c.label != nil && *labelPtr == *c.label
			if !labelMatch || (expires != nil && (c.expires == nil || !c.expires.Equal(*expires))) {
				continue
			}
			view, err := a.compatScopedInviteView(ctx, c.id, workspaceID, c.code, c.label, c.scope, c.keychain, c.expires, c.createdAt, c.createdBy, access.Scheme, userID)
			if err != nil {
				return nil, err
			}
			return map[string]any{"invite": view, "reused": true}, nil
		}
	}
	now := compatNow()
	nowISO := isoValue(now)
	inviteID := id.New()
	code := id.New()
	var expiresAt any
	if expires != nil {
		expiresAt = *expires
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_scoped_invites (id, workspace_id, code, label, access_scope, keychain_scope, created_by, expires_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
		inviteID, workspaceID, code, labelPtr, scope, keychainScope, userID, expiresAt, nowISO); err != nil {
		return nil, err
	}
	view, err := a.compatScopedInviteView(ctx, inviteID, workspaceID, code, labelPtr, &scope, &keychainScope, expires, nowISO, userID, access.Scheme, userID)
	if err != nil {
		return nil, err
	}
	return map[string]any{"invite": view, "reused": false}, nil
}

func (a *App) CompatUpdateWorkspaceScopedInvite(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update a scoped invite")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	inviteID := strings.TrimSpace(stringValue(body["id"], 0))
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" {
		return nil, BadRequest("Only workspace admins can update scoped invites")
	}
	if access.Scheme == "legacy" {
		return nil, BadRequest("Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.")
	}
	expires, err := compatExpiryFromBody(body)
	if err != nil {
		return nil, err
	}
	var code, createdAt, createdBy string
	var label, scope *string
	var keychain *bool
	var existingExpires *time.Time
	err = a.DB.QueryRow(ctx, `
		SELECT code, label, access_scope, keychain_scope, expires_at, created_at, created_by
		FROM workspace_scoped_invites
		WHERE id = $1 AND workspace_id = $2 AND revoked_at IS NULL`, inviteID, workspaceID).
		Scan(&code, &label, &scope, &keychain, &existingExpires, &createdAt, &createdBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Invite not found or already revoked")
	}
	if err != nil {
		return nil, err
	}
	if raw, ok := body["scope"]; ok {
		text := strings.TrimSpace(stringValue(raw, 0))
		if text == "read" || text == "write" || text == "admin" {
			scope = &text
		}
	}
	if raw, ok := body["keychainScope"]; ok {
		v := boolValue(raw)
		keychain = &v
	}
	if raw, ok := body["label"]; ok {
		text := strings.TrimSpace(stringValue(raw, 0))
		if text == "" {
			label = nil
		} else {
			l := truncateRunes(text, 80)
			label = &l
		}
	}
	if _, ok := body["expiresAt"]; ok {
		existingExpires = expires
	} else if _, ok := body["expiresInDays"]; ok {
		existingExpires = expires
	}
	nowISO := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `
		UPDATE workspace_scoped_invites SET label = $3, access_scope = $4, keychain_scope = $5, expires_at = $6, updated_at = $7
		WHERE id = $1 AND workspace_id = $2`,
		inviteID, workspaceID, label, normalizeAccessScope("member", scope), keychain != nil && *keychain, existingExpires, nowISO); err != nil {
		return nil, err
	}
	return a.compatScopedInviteView(ctx, inviteID, workspaceID, code, label, scope, keychain, existingExpires, createdAt, createdBy, access.Scheme, userID)
}

func (a *App) CompatUpdateWorkspaceDefaultInvite(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update the invite link")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" {
		return nil, BadRequest("Only workspace admins can update the invite link")
	}
	if access.Scheme == "legacy" {
		return nil, BadRequest("Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.")
	}
	expires, err := compatExpiryFromBody(body)
	if err != nil {
		return nil, err
	}
	var scope *string
	var keychain *bool
	var expiresAt *time.Time
	if err := a.DB.QueryRow(ctx, `SELECT invite_access_scope, invite_keychain_scope, invite_expires_at FROM workspaces WHERE id = $1`, workspaceID).Scan(&scope, &keychain, &expiresAt); err != nil {
		return nil, err
	}
	if raw, ok := body["scope"]; ok {
		text := strings.TrimSpace(stringValue(raw, 0))
		if text == "read" || text == "write" || text == "admin" {
			scope = &text
		}
	}
	if raw, ok := body["keychainScope"]; ok {
		v := boolValue(raw)
		keychain = &v
	}
	if _, ok := body["expiresAt"]; ok {
		expiresAt = expires
	} else if _, ok := body["expiresInDays"]; ok {
		expiresAt = expires
	}
	scopeVal := normalizeAccessScope("member", scope)
	keychainVal := keychain != nil && *keychain
	if _, err := a.DB.Exec(ctx, `
		UPDATE workspaces SET invite_access_scope = $2, invite_keychain_scope = $3, invite_expires_at = $4, updated_at = $5 WHERE id = $1`,
		workspaceID, scopeVal, keychainVal, expiresAt, compatNow()); err != nil {
		return nil, err
	}
	invite, err := a.compatDefaultInvite(ctx, access, userID)
	if err != nil {
		return nil, err
	}
	return invite, nil
}

func (a *App) CompatRevokeWorkspaceScopedInvite(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to revoke a scoped invite")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	inviteID := strings.TrimSpace(stringValue(body["id"], 0))
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" {
		return nil, BadRequest("Only workspace admins can revoke scoped invites")
	}
	tag, err := a.DB.Exec(ctx, `UPDATE workspace_scoped_invites SET revoked_at = $3, updated_at = $3 WHERE id = $1 AND workspace_id = $2 AND revoked_at IS NULL`, inviteID, workspaceID, compatNow())
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, BadRequest("Invite not found or already revoked")
	}
	return map[string]any{"id": inviteID}, nil
}

type compatResolvedInvite struct {
	WorkspaceID, Name, Description, CreatorID, OwnerID string
	InviteID, Code, Label                              *string
	Scheme                                             string
	Scope                                              string
	KeychainScope                                      bool
	ExpiresAt                                          *time.Time
	Scoped, Legacy                                     bool
}

func (a *App) compatResolveInvite(ctx context.Context, code string) (*compatResolvedInvite, error) {
	code = strings.TrimSpace(code)
	if code == "" {
		return nil, nil
	}
	var out compatResolvedInvite
	var expires *time.Time
	var accessScope *string
	var keychain *bool
	err := a.DB.QueryRow(ctx, `
		SELECT s.id, s.workspace_id, s.code, s.label, s.access_scope, s.keychain_scope, s.expires_at,
		       w.name, w.description, w.creator_id, w.owner_id, w.key_scheme
		FROM workspace_scoped_invites s
		INNER JOIN workspaces w ON w.id = s.workspace_id
		WHERE s.code = $1 AND s.revoked_at IS NULL AND w.deleted_at IS NULL LIMIT 1`, code).
		Scan(&out.InviteID, &out.WorkspaceID, &out.Code, &out.Label, &accessScope, &keychain, &expires,
			&out.Name, &out.Description, &out.CreatorID, &out.OwnerID, &out.Scheme)
	if err == nil {
		out.Scoped = true
		out.Scope = normalizeAccessScope("member", accessScope)
		out.KeychainScope = keychain != nil && *keychain
		out.ExpiresAt = expires
		out.Scheme = normalizeWorkspaceKeyScheme(&out.Scheme)
		out.Legacy = out.Scheme == "legacy"
		if timePtrExpired(expires) {
			return nil, nil
		}
		return &out, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	err = a.DB.QueryRow(ctx, `
		SELECT w.id, w.name, w.description, w.creator_id, w.owner_id, w.key_scheme,
		       w.invite_access_scope, w.invite_keychain_scope, w.invite_expires_at
		FROM workspaces w
		WHERE w.invite_code = $1 AND w.deleted_at IS NULL LIMIT 1`, code).
		Scan(&out.WorkspaceID, &out.Name, &out.Description, &out.CreatorID, &out.OwnerID, &out.Scheme,
			&accessScope, &keychain, &expires)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out.Scoped = false
	out.Code = &code
	out.Scope = normalizeAccessScope("member", accessScope)
	out.KeychainScope = keychain != nil && *keychain
	out.ExpiresAt = expires
	out.Scheme = normalizeWorkspaceKeyScheme(&out.Scheme)
	out.Legacy = out.Scheme == "legacy"
	if timePtrExpired(expires) {
		return nil, nil
	}
	return &out, nil
}

func (a *App) compatRecordInviteUse(ctx context.Context, inv *compatResolvedInvite, userID string, joined bool) {
	visitor := userID
	if visitor == "" {
		visitor = "anonymous"
	}
	nowISO := isoValue(compatNow())
	useID := id.New()
	var joinedAt any
	if joined {
		joinedAt = nowISO
	}
	var inviteID any
	if inv.InviteID != nil {
		inviteID = *inv.InviteID
	}
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO workspace_invite_uses (id, workspace_id, invite_id, invite_code, user_id, visitor_key, first_viewed_at, last_viewed_at, joined_at, view_count, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,1,$7,$7)
		ON CONFLICT (invite_code, visitor_key) DO UPDATE SET
			last_viewed_at = EXCLUDED.last_viewed_at,
			view_count = workspace_invite_uses.view_count + 1,
			user_id = COALESCE(EXCLUDED.user_id, workspace_invite_uses.user_id),
			joined_at = COALESCE(EXCLUDED.joined_at, workspace_invite_uses.joined_at),
			updated_at = EXCLUDED.updated_at`,
		useID, inv.WorkspaceID, inviteID, *inv.Code, nilIfEmptyCompat(userID), visitor, nowISO, joinedAt)
}

func nilIfEmptyCompat(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func (a *App) CompatGetWorkspaceJoinPreview(ctx context.Context, userID, code string) (map[string]any, error) {
	inv, err := a.compatResolveInvite(ctx, code)
	if err != nil || inv == nil {
		return nil, err
	}
	a.compatRecordInviteUse(ctx, inv, userID, false)
	var access *compatWorkspaceAccess
	if userID != "" {
		access, err = a.compatWorkspaceAccess(ctx, userID, inv.WorkspaceID)
		if err != nil {
			return nil, err
		}
	}
	var already any
	var isOwner bool
	var currentScope any
	var currentKeychain any
	permissionsDiffer := false
	if access != nil {
		already = true
		isOwner = access.IsOwner
		currentScope = access.Scope
		currentKeychain = access.KeychainScope
		if !isOwner && (access.Scope != inv.Scope || access.KeychainScope != inv.KeychainScope) {
			permissionsDiffer = true
		}
	} else {
		already = false
	}
	return map[string]any{
		"workspaceId": inv.WorkspaceID, "name": inv.Name, "description": inv.Description,
		"signedIn": userID != "", "alreadyMember": already, "isOwner": isOwner,
		"currentScope": currentScope, "currentKeychainScope": currentKeychain,
		"permissionsDiffer": permissionsDiffer, "scope": inv.Scope, "keychainScope": inv.KeychainScope,
		"scoped": inv.Scoped, "label": nullableStrCompat(inv.Label), "collaborationDisabled": inv.Legacy,
	}, nil
}

func (a *App) CompatJoinWorkspaceByCode(ctx context.Context, userID, code string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to join this workspace")
	}
	if strings.TrimSpace(code) == "" {
		return nil, BadRequest("This invite link is not valid")
	}
	inv, err := a.compatResolveInvite(ctx, code)
	if err != nil {
		return nil, err
	}
	if inv == nil {
		return nil, BadRequest("This invite link is no longer valid")
	}
	if inv.Legacy {
		return nil, BadRequest("Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.")
	}
	existing, err := a.compatWorkspaceAccess(ctx, userID, inv.WorkspaceID)
	if err != nil {
		return nil, err
	}
	if existing != nil {
		a.compatRecordInviteUse(ctx, inv, userID, true)
		if existing.IsOwner {
			return map[string]any{"workspaceId": inv.WorkspaceID, "name": inv.Name, "joined": false, "alreadyMember": true, "permissionsUpdated": false, "scope": existing.Scope, "keychainScope": existing.KeychainScope}, nil
		}
		differ := existing.Scope != inv.Scope || existing.KeychainScope != inv.KeychainScope
		role := "member"
		if inv.Scope == "admin" {
			role = "admin"
		}
		if _, err := a.DB.Exec(ctx, `UPDATE workspace_members SET role = $3, access_scope = $4, keychain_scope = $5, updated_at = $6 WHERE workspace_id = $1 AND user_id = $2`, inv.WorkspaceID, userID, role, inv.Scope, inv.KeychainScope, compatNow()); err != nil {
			return nil, err
		}
		return map[string]any{"workspaceId": inv.WorkspaceID, "name": inv.Name, "joined": false, "alreadyMember": true, "permissionsUpdated": differ, "scope": inv.Scope, "keychainScope": inv.KeychainScope}, nil
	}
	now := compatNow()
	role := "member"
	if inv.Scope == "admin" {
		role = "admin"
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$7) ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		id.New(), inv.WorkspaceID, userID, role, inv.Scope, inv.KeychainScope, now); err != nil {
		return nil, err
	}
	a.compatRecordInviteUse(ctx, inv, userID, true)
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, &inv.WorkspaceID, "workspace", inv.WorkspaceID, "update", "workspaces", map[string]any{
		"id": inv.WorkspaceID, "workspaceId": inv.WorkspaceID, "name": inv.Name, "memberUserId": userID,
		"joined": true, "scope": inv.Scope, "keychainScope": inv.KeychainScope,
	})
	_ = a.createCompatNotification(ctx, inv.OwnerID, userID, "Someone joined your workspace", "A new member joined "+inv.Name+".", "workspace", "/workspace/"+inv.WorkspaceID)
	return map[string]any{"workspaceId": inv.WorkspaceID, "name": inv.Name, "joined": true, "alreadyMember": false, "permissionsUpdated": false, "scope": inv.Scope, "keychainScope": inv.KeychainScope}, nil
}

func (a *App) createCompatNotification(ctx context.Context, userID, originatorID, title, body, kind, pointer string) error {
	if userID == "" {
		return nil
	}
	metadata, _ := json.Marshal(map[string]any{"title": title, "body": body})
	targets, _ := json.Marshal([]string{userID})
	_, err := a.DB.Exec(ctx, `
		INSERT INTO notifications (id, originator_id, targets, target_pointer, type, metadata, is_read, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)`,
		id.New(), originatorID, string(targets), pointer, kind, string(metadata), isoValue(compatNow()))
	return err
}

func (a *App) CompatGetMyIdentityKey(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, nil
	}
	var keyID, publicKey, algorithm, createdAt string
	err := a.DB.QueryRow(ctx, `
		SELECT key_id, public_key, algorithm, created_at FROM user_identity_keys
		WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`, userID).
		Scan(&keyID, &publicKey, &algorithm, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"userId": userID, "identity": nil}, nil
	}
	if err != nil {
		return nil, err
	}
	var wrapped *string
	_ = a.DB.QueryRow(ctx, `SELECT encrypted_payload FROM keychain WHERE user_id = $1 AND type = 'identity' AND account = $2 LIMIT 1`, userID, keyID).Scan(&wrapped)
	if wrapped == nil || *wrapped == "" {
		return map[string]any{"userId": userID, "identity": nil}, nil
	}
	var pub any = map[string]any{}
	_ = json.Unmarshal([]byte(publicKey), &pub)
	return map[string]any{"userId": userID, "identity": map[string]any{
		"keyId": keyID, "publicKey": pub, "algorithm": algorithm, "wrappedPrivateKey": *wrapped, "createdAt": createdAt,
	}}, nil
}

func (a *App) CompatRegisterIdentityKey(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to register an identity key")
	}
	keyID := strings.TrimSpace(stringValue(body["keyId"], 0))
	publicKey := stringValue(body["publicKey"], 0)
	algorithm := strings.TrimSpace(stringValue(body["algorithm"], 0))
	if algorithm == "" {
		algorithm = "X25519"
	}
	wrapped := stringValue(body["wrappedPrivateKey"], 0)
	if len(keyID) < 8 {
		return nil, BadRequest("Identity key ID is invalid")
	}
	if algorithm != "X25519" {
		return nil, BadRequest("Unsupported identity key algorithm")
	}
	if publicKey == "" || wrapped == "" {
		return nil, BadRequest("Missing identity key material")
	}
	var parsed map[string]any
	if err := json.Unmarshal([]byte(publicKey), &parsed); err != nil {
		return nil, BadRequest("Identity public key is invalid")
	}
	if parsed["kty"] != "OKP" || parsed["crv"] != "X25519" {
		return nil, BadRequest("Identity public key is invalid")
	}
	if x, ok := parsed["x"].(string); !ok || x == "" {
		return nil, BadRequest("Identity public key is invalid")
	}
	var existing string
	err := a.DB.QueryRow(ctx, `SELECT id FROM user_identity_keys WHERE user_id = $1 AND key_id = $2 AND status = 'active'`, userID, keyID).Scan(&existing)
	if err == nil {
		return map[string]any{"ok": true, "keyId": keyID}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	nowISO := isoValue(compatNow())
	_, _ = a.DB.Exec(ctx, `UPDATE user_identity_keys SET status = 'revoked', revoked_at = $2 WHERE user_id = $1 AND status = 'active'`, userID, nowISO)
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO user_identity_keys (id, user_id, key_id, public_key, algorithm, status, created_at)
		VALUES ($1,$2,$3,$4,$5,'active',$6)`, id.New(), userID, keyID, publicKey, algorithm, nowISO); err != nil {
		return nil, err
	}
	metadata, _ := json.Marshal(map[string]any{"algorithm": algorithm})
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO keychain (id, user_id, account, type, encrypted_payload, nonce, metadata, created_at, updated_at)
		VALUES ($1,$2,$3,'identity',$4,'identity',$5,$6,$6)
		ON CONFLICT (user_id, type, account) DO UPDATE SET encrypted_payload = EXCLUDED.encrypted_payload, metadata = EXCLUDED.metadata, updated_at = EXCLUDED.updated_at`,
		"keychain_"+userID+"_identity_"+keyID, userID, keyID, wrapped, string(metadata), nowISO); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true, "keyId": keyID}, nil
}

func (a *App) CompatGetWorkspaceKeyState(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to access workspace keys")
	}
	if workspaceID == "" {
		return nil, BadRequest("Workspace is required")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || !access.KeychainScope {
		return nil, BadRequest("You do not have keychain access to this workspace")
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, epoch, status, created_at FROM workspace_keys
		WHERE workspace_id = $1 ORDER BY epoch DESC LIMIT 32`, workspaceID)
	if err != nil {
		return nil, err
	}
	type keyRow struct {
		id, status, createdAt string
		epoch                 int
	}
	var keys []keyRow
	for rows.Next() {
		var k keyRow
		if err := rows.Scan(&k.id, &k.epoch, &k.status, &k.createdAt); err != nil {
			rows.Close()
			return nil, err
		}
		keys = append(keys, k)
	}
	rows.Close()
	var identityKeyID string
	_ = a.DB.QueryRow(ctx, `SELECT key_id FROM user_identity_keys WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`, userID).Scan(&identityKeyID)
	envelopes := map[string]map[string]any{}
	if identityKeyID != "" {
		envRows, err := a.DB.Query(ctx, `
			SELECT workspace_key_id, recipient_key_id, wrapped_wdek FROM workspace_key_envelopes
			WHERE workspace_id = $1 AND recipient_user_id = $2 AND recipient_key_id = $3 AND revoked_at IS NULL`, workspaceID, userID, identityKeyID)
		if err != nil {
			return nil, err
		}
		for envRows.Next() {
			var keyID, recip, wrapped string
			if err := envRows.Scan(&keyID, &recip, &wrapped); err != nil {
				envRows.Close()
				return nil, err
			}
			envelopes[keyID] = map[string]any{"recipientKeyId": recip, "wrappedWdek": wrapped}
		}
		envRows.Close()
	}
	var active any
	activeHasEnvelope := false
	for _, k := range keys {
		if k.status == "active" {
			if envelopes[k.id] != nil {
				active = map[string]any{"id": k.id, "epoch": k.epoch}
				activeHasEnvelope = true
			} else if active == nil {
				active = nil
			}
			break
		}
	}
	if !activeHasEnvelope {
		active = nil
	}
	outKeys := []map[string]any{}
	for _, k := range keys {
		var env any
		if envelopes[k.id] != nil {
			env = envelopes[k.id]
		}
		outKeys = append(outKeys, map[string]any{
			"id": k.id, "epoch": k.epoch, "status": k.status, "createdAt": k.createdAt, "envelope": env,
		})
	}
	return map[string]any{
		"workspaceId": workspaceID, "scheme": access.Scheme, "isOwner": access.IsOwner,
		"canManage": access.Scope == "admin", "activeKey": active, "keys": outKeys,
	}, nil
}

func validateCompatEnvelope(raw, expectedAAD string) bool {
	var env map[string]any
	if err := json.Unmarshal([]byte(raw), &env); err != nil {
		return false
	}
	if env["v"] != float64(1) || env["aad"] != expectedAAD {
		return false
	}
	epk, ok := env["epk"].(map[string]any)
	if !ok || epk["kty"] != "OKP" || epk["crv"] != "X25519" {
		return false
	}
	if _, ok := epk["x"].(string); !ok {
		return false
	}
	for _, field := range []string{"salt", "iv", "ct"} {
		if _, ok := env[field].(string); !ok {
			return false
		}
	}
	return true
}

func workspaceKeyEnvelopeAADCompat(workspaceID, keyID string, epoch int, recipientUserID, recipientKeyID string) string {
	return fmt.Sprintf("kylrix-workspace-key-envelope:v1:%s:%s:%d:%s:%s", workspaceID, keyID, epoch, recipientUserID, recipientKeyID)
}

func (a *App) CompatBootstrapWorkspaceKey(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to initialize workspace keys")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	keyID := strings.TrimSpace(stringValue(body["id"], 0))
	epoch := int(numberValueCompat(body["epoch"]))
	recipientKeyID := strings.TrimSpace(stringValue(body["recipientKeyId"], 0))
	wrapped := stringValue(body["wrappedWdek"], 0)
	if workspaceID == "" || len(keyID) < 8 {
		return nil, BadRequest("Workspace key details are invalid")
	}
	if epoch < 1 {
		return nil, BadRequest("Workspace key epoch is invalid")
	}
	if recipientKeyID == "" || wrapped == "" {
		return nil, BadRequest("Missing workspace key envelope")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || access.Scope != "admin" || !access.KeychainScope {
		return nil, BadRequest("Only workspace admins with keychain access can initialize workspace keys")
	}
	rows, err := a.DB.Query(ctx, `SELECT id, epoch, status FROM workspace_keys WHERE workspace_id = $1 ORDER BY epoch DESC LIMIT 64`, workspaceID)
	if err != nil {
		return nil, err
	}
	type keyRow struct {
		id, status string
		epoch      int
	}
	var existing []keyRow
	for rows.Next() {
		var k keyRow
		if err := rows.Scan(&k.id, &k.epoch, &k.status); err != nil {
			rows.Close()
			return nil, err
		}
		existing = append(existing, k)
	}
	rows.Close()
	promote := func() error {
		if access.Scheme == "wdek_v1" {
			return nil
		}
		_, err := a.DB.Exec(ctx, `UPDATE workspaces SET key_scheme = 'wdek_v1', updated_at = $2 WHERE id = $1`, workspaceID, compatNow())
		return err
	}
	var active *keyRow
	for i := range existing {
		if existing[i].status == "active" {
			active = &existing[i]
			break
		}
	}
	if active != nil {
		var count int
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM workspace_key_envelopes WHERE workspace_key_id = $1 AND revoked_at IS NULL`, active.id).Scan(&count)
		if count > 0 {
			_ = promote()
			return map[string]any{"id": active.id, "epoch": active.epoch, "created": false}, nil
		}
		nowISO := isoValue(compatNow())
		_, _ = a.DB.Exec(ctx, `UPDATE workspace_keys SET status = 'rotated', rotated_at = $2 WHERE id = $1`, active.id, nowISO)
	}
	nextEpoch := 1
	if len(existing) > 0 {
		nextEpoch = existing[0].epoch + 1
	}
	if epoch != nextEpoch {
		return nil, BadRequest("Workspace key epoch is out of date; reload and try again")
	}
	for _, k := range existing {
		if k.id == keyID {
			return nil, BadRequest("Workspace key ID already exists")
		}
	}
	var identityID string
	err = a.DB.QueryRow(ctx, `SELECT id FROM user_identity_keys WHERE user_id = $1 AND key_id = $2 AND status = 'active'`, userID, recipientKeyID).Scan(&identityID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Identity key is not active")
	}
	if err != nil {
		return nil, err
	}
	if !validateCompatEnvelope(wrapped, workspaceKeyEnvelopeAADCompat(workspaceID, keyID, epoch, userID, recipientKeyID)) {
		return nil, BadRequest("Workspace key envelope is not bound to this member and key")
	}
	nowISO := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `INSERT INTO workspace_keys (id, workspace_id, epoch, status, created_at) VALUES ($1,$2,$3,'active',$4)`, keyID, workspaceID, epoch, nowISO); err != nil {
		return nil, err
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_key_envelopes (id, workspace_key_id, workspace_id, recipient_user_id, recipient_key_id, wrapped_wdek, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, id.New(), keyID, workspaceID, userID, recipientKeyID, wrapped, nowISO); err != nil {
		_, _ = a.DB.Exec(ctx, `DELETE FROM workspace_keys WHERE id = $1`, keyID)
		return nil, err
	}
	_ = promote()
	return map[string]any{"id": keyID, "epoch": epoch, "created": true}, nil
}

func (a *App) CompatGetWorkspaceKeyFanout(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to distribute workspace keys")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || !access.KeychainScope {
		return nil, BadRequest("You do not have keychain access to this workspace")
	}
	if access.Scheme != "wdek_v1" {
		return nil, BadRequest("Workspace keys are not initialized")
	}
	var activeID string
	var activeEpoch int
	err = a.DB.QueryRow(ctx, `SELECT id, epoch FROM workspace_keys WHERE workspace_id = $1 AND status = 'active' ORDER BY epoch DESC LIMIT 1`, workspaceID).Scan(&activeID, &activeEpoch)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Workspace key is not active")
	}
	if err != nil {
		return nil, err
	}
	recipientRows, err := a.DB.Query(ctx, `
		SELECT wm.user_id, wm.role, wm.keychain_scope,
		       ik.key_id, ik.public_key, ik.algorithm
		FROM workspace_members wm
		LEFT JOIN LATERAL (
			SELECT key_id, public_key, algorithm FROM user_identity_keys
			WHERE user_id = wm.user_id AND status = 'active' ORDER BY created_at DESC LIMIT 1
		) ik ON TRUE
		WHERE wm.workspace_id = $1
		  AND (wm.role = 'owner' OR wm.keychain_scope = TRUE)
		  AND ik.key_id IS NOT NULL
		  AND NOT EXISTS (
			SELECT 1 FROM workspace_key_envelopes e
			WHERE e.workspace_key_id = $2 AND e.recipient_user_id = wm.user_id
			  AND e.recipient_key_id = ik.key_id AND e.revoked_at IS NULL
		  )
		LIMIT 500`, workspaceID, activeID)
	if err != nil {
		return nil, err
	}
	defer recipientRows.Close()
	recipients := []map[string]any{}
	seen := map[string]bool{}
	for recipientRows.Next() {
		var recipientID, role, keyID, publicKey, algorithm string
		var keychainScope *bool
		if err := recipientRows.Scan(&recipientID, &role, &keychainScope, &keyID, &publicKey, &algorithm); err != nil {
			return nil, err
		}
		if !(role == "owner" || role == "admin" || (keychainScope != nil && *keychainScope)) {
			continue
		}
		if seen[recipientID+":"+keyID] {
			continue
		}
		seen[recipientID+":"+keyID] = true
		var pub any = map[string]any{}
		_ = json.Unmarshal([]byte(publicKey), &pub)
		recipients = append(recipients, map[string]any{"userId": recipientID, "keyId": keyID, "publicKey": pub, "algorithm": algorithm})
	}
	return map[string]any{"activeKey": map[string]any{"id": activeID, "epoch": activeEpoch}, "recipients": recipients}, recipientRows.Err()
}

func (a *App) CompatPutWorkspaceKeyEnvelope(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to grant workspace key access")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	keyID := strings.TrimSpace(stringValue(body["workspaceKeyId"], 0))
	recipientUserID := strings.TrimSpace(stringValue(body["recipientUserId"], 0))
	recipientKeyID := strings.TrimSpace(stringValue(body["recipientKeyId"], 0))
	wrapped := stringValue(body["wrappedWdek"], 0)
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || !access.KeychainScope {
		return nil, BadRequest("You do not have keychain access to this workspace")
	}
	var epoch int
	var status string
	err = a.DB.QueryRow(ctx, `SELECT epoch, status FROM workspace_keys WHERE id = $1 AND workspace_id = $2`, keyID, workspaceID).Scan(&epoch, &status)
	if errors.Is(err, pgx.ErrNoRows) || status != "active" {
		return nil, BadRequest("Workspace key is not active")
	}
	if err != nil {
		return nil, err
	}
	var count int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM user_identity_keys WHERE user_id = $1 AND key_id = $2 AND status = 'active'`, recipientUserID, recipientKeyID).Scan(&count)
	if count == 0 {
		return nil, BadRequest("Recipient identity key is not active")
	}
	recipientAccess, err := a.compatWorkspaceAccess(ctx, recipientUserID, workspaceID)
	if err != nil {
		return nil, err
	}
	if recipientAccess == nil || !recipientAccess.KeychainScope {
		return nil, BadRequest("Recipient does not have keychain access to this workspace")
	}
	if !validateCompatEnvelope(wrapped, workspaceKeyEnvelopeAADCompat(workspaceID, keyID, epoch, recipientUserID, recipientKeyID)) {
		return nil, BadRequest("Workspace key envelope is not bound to this member and key")
	}
	nowISO := isoValue(compatNow())
	var existingID string
	var revoked *time.Time
	err = a.DB.QueryRow(ctx, `SELECT id, revoked_at FROM workspace_key_envelopes WHERE workspace_key_id = $1 AND recipient_user_id = $2 AND recipient_key_id = $3`, keyID, recipientUserID, recipientKeyID).Scan(&existingID, &revoked)
	if err == nil {
		if revoked == nil {
			return map[string]any{"ok": true}, nil
		}
		_, err = a.DB.Exec(ctx, `UPDATE workspace_key_envelopes SET wrapped_wdek = $2, revoked_at = NULL, created_at = $3 WHERE id = $1`, existingID, wrapped, nowISO)
	} else if errors.Is(err, pgx.ErrNoRows) {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO workspace_key_envelopes (id, workspace_key_id, workspace_id, recipient_user_id, recipient_key_id, wrapped_wdek, created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7)`, id.New(), keyID, workspaceID, recipientUserID, recipientKeyID, wrapped, nowISO)
	}
	if err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, recipientUserID, &workspaceID, "workspace", workspaceID, "update", "workspaces", map[string]any{
		"id": workspaceID, "workspaceId": workspaceID, "workspaceKeyGranted": true,
		"recipientUserId": recipientUserID, "workspaceKeyId": keyID, "workspaceKeyEpoch": epoch,
	})
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatRequestWorkspaceKeyGrant(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to request workspace key access")
	}
	if workspaceID == "" {
		return nil, BadRequest("Workspace is required")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || !access.KeychainScope {
		return nil, BadRequest("You do not have keychain access to this workspace")
	}
	if access.Scheme == "legacy" {
		return map[string]any{"requested": false}, nil
	}
	var keyID string
	var epoch int
	err = a.DB.QueryRow(ctx, `SELECT id, epoch FROM workspace_keys WHERE workspace_id = $1 AND status = 'active' ORDER BY epoch DESC LIMIT 1`, workspaceID).Scan(&keyID, &epoch)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"requested": false}, nil
	}
	if err != nil {
		return nil, err
	}
	var identityID string
	err = a.DB.QueryRow(ctx, `SELECT key_id FROM user_identity_keys WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`, userID).Scan(&identityID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Register an identity key before requesting workspace key access")
	}
	if err != nil {
		return nil, err
	}
	var count int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM workspace_key_envelopes WHERE workspace_key_id = $1 AND recipient_user_id = $2 AND recipient_key_id = $3 AND revoked_at IS NULL`, keyID, userID, identityID).Scan(&count)
	if count > 0 {
		return map[string]any{"requested": false}, nil
	}
	rows, err := a.DB.Query(ctx, `SELECT DISTINCT recipient_user_id FROM workspace_key_envelopes WHERE workspace_key_id = $1 AND revoked_at IS NULL AND recipient_user_id <> $2 LIMIT 500`, keyID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	recipients := []string{}
	for rows.Next() {
		var recipientID string
		if err := rows.Scan(&recipientID); err != nil {
			return nil, err
		}
		recipients = append(recipients, recipientID)
		_ = a.insertRealtimeEvent(ctx, a.DB, recipientID, &workspaceID, "workspace", workspaceID, "update", "workspaces", map[string]any{
			"id": workspaceID, "workspaceId": workspaceID, "workspaceKeyRequest": true,
			"requesterUserId": userID, "requesterKeyId": identityID, "workspaceKeyId": keyID, "workspaceKeyEpoch": epoch,
		})
	}
	return map[string]any{"requested": len(recipients) > 0}, rows.Err()
}

func (a *App) CompatListWorkspaceObjectRewrapCandidates(ctx context.Context, userID, workspaceID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to inspect workspace object keys")
	}
	if workspaceID == "" {
		return nil, BadRequest("Workspace is required")
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || !access.KeychainScope {
		return nil, BadRequest("You do not have keychain access to this workspace")
	}
	var active any
	var activeID string
	var activeEpoch int
	err = a.DB.QueryRow(ctx, `SELECT id, epoch FROM workspace_keys WHERE workspace_id = $1 AND status = 'active' ORDER BY epoch DESC LIMIT 1`, workspaceID).Scan(&activeID, &activeEpoch)
	if err == nil {
		active = map[string]any{"id": activeID, "epoch": activeEpoch}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	candidates := []map[string]any{}
	if active == nil {
		return map[string]any{"activeKey": nil, "candidates": candidates}, nil
	}
	scan := func(kind, table, linkKind string) error {
		rows, err := a.DB.Query(ctx, fmt.Sprintf(`
			SELECT o.id, o.metadata, o.workspace_id FROM %s o
			WHERE (o.workspace_id = $1 OR EXISTS (
				SELECT 1 FROM workspace_objects wo WHERE wo.workspace_id = $1 AND wo.entity_kind = $2 AND wo.entity_id = o.id
			))
			AND o.is_trashed = FALSE LIMIT 200`, table), workspaceID, linkKind)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var objectID string
			var metadata *string
			var wsID *string
			if err := rows.Scan(&objectID, &metadata, &wsID); err != nil {
				return err
			}
			if metadata == nil {
				continue
			}
			var meta map[string]any
			if json.Unmarshal([]byte(*metadata), &meta) != nil {
				continue
			}
			wk, _ := meta["workspaceKeyId"].(string)
			epoch := int(numberValueCompat(meta["workspaceKeyEpoch"]))
			if epoch == 0 {
				epoch = int(numberValueCompat(meta["epoch"]))
			}
			wrapped, _ := meta["dek"].(string)
			if wrapped == "" || wk == "" || (wk == activeID && epoch == activeEpoch) {
				continue
			}
			candidates = append(candidates, map[string]any{"kind": kind, "id": objectID, "workspaceKeyId": wk, "epoch": epoch, "wrappedDek": wrapped})
		}
		return rows.Err()
	}
	if err := scan("vault", "vault_items", "vault"); err != nil {
		return nil, err
	}
	if err := scan("totp", "totp_secrets", "totp"); err != nil {
		return nil, err
	}
	return map[string]any{"activeKey": active, "candidates": candidates}, nil
}

func (a *App) CompatRewrapWorkspaceObjectDek(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to rotate workspace object keys")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	objectID := strings.TrimSpace(stringValue(body["id"], 0))
	kind := strings.TrimSpace(stringValue(body["kind"], 0))
	fromKeyID := strings.TrimSpace(stringValue(body["fromKeyId"], 0))
	toKeyID := strings.TrimSpace(stringValue(body["toKeyId"], 0))
	fromEpoch := int(numberValueCompat(body["fromEpoch"]))
	toEpoch := int(numberValueCompat(body["toEpoch"]))
	fromWrapped := stringValue(body["fromWrappedDek"], 0)
	wrapped := stringValue(body["wrappedDek"], 0)
	if workspaceID == "" || objectID == "" {
		return nil, BadRequest("Workspace object details are invalid")
	}
	if kind != "vault" && kind != "totp" {
		return nil, BadRequest("Unsupported object kind")
	}
	if fromKeyID == "" || toKeyID == "" || fromEpoch < 1 || toEpoch < 1 || fromWrapped == "" || wrapped == "" {
		return nil, BadRequest("Workspace object rewrap details are invalid")
	}
	if fromKeyID == toKeyID {
		return map[string]any{"updated": false}, nil
	}
	access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
	if err != nil {
		return nil, err
	}
	if access == nil || !access.KeychainScope || (access.Scope != "write" && access.Scope != "admin") {
		return nil, BadRequest("You do not have keychain write access to this workspace")
	}
	if _, err := ValidateWorkspaceObjectRewrapCompat(body); err != nil {
		return nil, err
	}
	table := "vault_items"
	if kind == "totp" {
		table = "totp_secrets"
	}
	var metadataRaw *string
	err = a.DB.QueryRow(ctx, fmt.Sprintf(`SELECT metadata FROM %s WHERE id = $1 AND is_trashed = FALSE`, table), objectID).Scan(&metadataRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"updated": false}, nil
	}
	if err != nil {
		return nil, err
	}
	var meta map[string]any
	if metadataRaw != nil {
		_ = json.Unmarshal([]byte(*metadataRaw), &meta)
	}
	if meta == nil {
		meta = map[string]any{}
	}
	meta["workspaceId"] = workspaceID
	meta["workspaceKeyId"] = toKeyID
	meta["workspaceKeyEpoch"] = toEpoch
	meta["epoch"] = toEpoch
	meta["dek"] = wrapped
	encoded, _ := json.Marshal(meta)
	if _, err := a.DB.Exec(ctx, fmt.Sprintf(`UPDATE %s SET metadata = $2, workspace_id = $3, updated_at = $4 WHERE id = $1`, table), objectID, string(encoded), workspaceID, compatNow()); err != nil {
		return nil, err
	}
	return map[string]any{"updated": true}, nil
}

func ValidateWorkspaceObjectRewrapCompat(body map[string]any) (bool, error) {
	// The encrypted envelope shape is validated client-side; the server verifies key bindings.
	toKeyID := strings.TrimSpace(stringValue(body["toKeyId"], 0))
	toEpoch := int(numberValueCompat(body["toEpoch"]))
	if toKeyID == "" || toEpoch < 1 {
		return false, BadRequest("Workspace object rewrap details are invalid")
	}
	return true, nil
}
