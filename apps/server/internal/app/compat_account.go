package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/auth"
	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func (a *App) CompatListTokens(ctx context.Context, userID string) ([]auth.TokenView, error) {
	if userID == "" {
		return []auth.TokenView{}, nil
	}
	return a.Auth.ListTokens(ctx, userID)
}

func normalizeTokenScopes(raw any) []string {
	values := stringSlice(raw)
	for _, value := range values {
		lower := strings.ToLower(strings.TrimSpace(value))
		if lower == "*" || lower == "all" || lower == "full" {
			return auth.AllScopes()
		}
	}
	if len(values) == 0 {
		return []string{}
	}
	normalized, err := auth.NormalizeScopes(values)
	if err != nil {
		return []string{}
	}
	return normalized
}

func (a *App) CompatCreateToken(ctx context.Context, userID string, body map[string]any) (auth.IssuedToken, error) {
	if userID == "" {
		return auth.IssuedToken{}, Unauthorized("Sign in to create a token")
	}
	name := truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 160)
	if name == "" {
		name = "API token"
	}
	scopes := normalizeTokenScopes(body["scopes"])
	expiresDays, _ := queryFloat(body, "expiresInDays")
	var expiresAt *time.Time
	if expiresDays > 0 {
		t := time.Now().UTC().Add(time.Duration(expiresDays) * 24 * time.Hour)
		expiresAt = &t
	}
	if raw := strings.TrimSpace(stringValue(body["expiresAt"], 0)); raw != "" {
		if parsed, ok := parseISO(raw); ok {
			expiresAt = parsed
		} else {
			return auth.IssuedToken{}, BadRequest("Token expiry is invalid")
		}
	}
	input := auth.CreateTokenInput{
		Name:      name,
		Scopes:    scopes,
		Category:  "user_pat",
		ExpiresAt: expiresAt,
		Metadata:  map[string]any{},
	}
	if category := strings.TrimSpace(stringValue(body["keyCategory"], 0)); category != "" {
		input.Category = category
	}
	if stamp, ok := body["firstPartyClient"].(map[string]any); ok && len(stamp) > 0 {
		input.FirstPartyClient = true
		input.Metadata["firstPartyClient"] = stamp
	}
	if agentID := strings.TrimSpace(stringValue(body["agentId"], 0)); agentID != "" {
		input.AgentID = &agentID
	}
	if workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0)); workspaceID != "" {
		input.WorkspaceID = &workspaceID
	}
	issued, err := a.Auth.IssueToken(ctx, userID, input)
	if err != nil {
		if errors.Is(err, auth.ErrUnauthorized) {
			return auth.IssuedToken{}, BadRequest("Select at least one valid scope")
		}
		return auth.IssuedToken{}, err
	}
	a.auditBy(ctx, userID, "token.create", "token", issued.View.ID, map[string]any{"name": name, "category": input.Category})
	return issued, nil
}

func (a *App) CompatRevokeToken(ctx context.Context, userID, tokenID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to revoke tokens")
	}
	if strings.TrimSpace(tokenID) == "" {
		return nil, BadRequest("Token id is required")
	}
	if err := a.Auth.RevokeToken(ctx, userID, tokenID); err != nil {
		if errors.Is(err, auth.ErrNotFound) {
			return nil, NotFound("Token not found")
		}
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE token_grants SET revoked_at = COALESCE(revoked_at, $2) WHERE token_id = $1`, tokenID, isoValue(compatNow()))
	a.auditBy(ctx, userID, "token.revoke", "token", tokenID, nil)
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatListFirstPartyClients(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	for _, token := range tokens {
		if token.Status != "active" || (token.ExpiresAt != nil && token.ExpiresAt.Before(time.Now())) {
			continue
		}
		stamp := token.FirstPartyClient
		legacyGrant := stamp == nil && strings.HasSuffix(token.Name, " (Punch Grant)")
		if stamp == nil && !legacyGrant {
			continue
		}
		displayName := strings.TrimSuffix(token.Name, " (Punch Grant)")
		clientType := "cli"
		var pairingID any
		if stamp != nil {
			if value, ok := stamp["clientName"].(string); ok && value != "" {
				displayName = value
			}
			if value, ok := stamp["clientType"].(string); ok && value != "" {
				clientType = value
			}
			if value, ok := stamp["pairingId"]; ok {
				pairingID = value
			}
		}
		out = append(out, map[string]any{
			"id": token.ID, "name": displayName, "clientType": clientType, "pairingId": pairingID,
			"createdAt": isoValue(token.CreatedAt), "lastUsedAt": isoOrNil(token.LastUsedAt),
			"expiresAt": isoOrNil(token.ExpiresAt),
		})
	}
	return out, nil
}

// ---- Collaborator scoped keys ----

func canonicalCollabType(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "idea":
		return "note"
	case "task":
		return "goal"
	case "secret", "credential":
		return "vault"
	case "project":
		return "workspace"
	case "workflow":
		return "flow"
	case "agentsession", "session":
		return "agent_session"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func normalizeCollaboratorPermission(raw any) string {
	switch strings.ToLower(strings.TrimSpace(stringValue(raw, 0))) {
	case "admin", "manage", "owner":
		return "admin"
	case "viewer", "read", "view", "readonly", "":
		return "viewer"
	default:
		return "editor"
	}
}

func normalizeTokenPermission(raw any) (string, error) {
	switch strings.ToLower(strings.TrimSpace(stringValue(raw, 0))) {
	case "admin", "manage", "owner":
		return "admin", nil
	case "editor", "write", "edit", "readwrite":
		return "editor", nil
	case "", "viewer", "read", "view", "readonly":
		return "viewer", nil
	}
	return "", BadRequest("Access must be read, write, or admin")
}

func (a *App) userHasProPlan(ctx context.Context, userID string) bool {
	if strings.EqualFold(strings.TrimSpace(osGetenv("SELFHOSTED", "true")), "true") || strings.EqualFold(strings.TrimSpace(osGetenv("SELFHOST_MODE", "")), "true") {
		return true
	}
	var isContributor bool
	var checked *time.Time
	_ = a.DB.QueryRow(ctx, `SELECT is_contributor, contributor_last_checked_at FROM users WHERE id = $1`, userID).Scan(&isContributor, &checked)
	if isContributor && (checked == nil || checked.Add(30*24*time.Hour).After(time.Now())) {
		return true
	}
	rows, err := a.DB.Query(ctx, `SELECT plan, tier, status, COALESCE(current_period_end,''), COALESCE(metadata,'') FROM subscriptions WHERE user_id = $1 LIMIT 10`, userID)
	if err != nil {
		return false
	}
	defer rows.Close()
	for rows.Next() {
		var plan, tier, status, periodEnd, meta string
		if rows.Scan(&plan, &tier, &status, &periodEnd, &meta) != nil {
			continue
		}
		if !strings.EqualFold(strings.TrimSpace(status), "active") {
			continue
		}
		label := strings.ToUpper(strings.TrimSpace(plan + " " + tier))
		if !strings.Contains(label, "PRO") && !strings.Contains(label, "TEAM") && !strings.Contains(label, "ORG") && !strings.Contains(label, "LIFE") {
			continue
		}
		if periodEnd != "" {
			if parsed, ok := parseISO(periodEnd); ok && parsed.Before(time.Now()) {
				continue
			}
		}
		return true
	}
	return false
}

func (a *App) userTeamsAccess(ctx context.Context, userID string) bool {
	if strings.EqualFold(strings.TrimSpace(osGetenv("SELFHOSTED", "true")), "true") || strings.EqualFold(strings.TrimSpace(osGetenv("SELFHOST_MODE", "")), "true") {
		return true
	}
	rows, err := a.DB.Query(ctx, `SELECT plan, tier, status, COALESCE(current_period_end,''), COALESCE(metadata,'') FROM subscriptions WHERE user_id = $1 LIMIT 10`, userID)
	if err != nil {
		return false
	}
	defer rows.Close()
	for rows.Next() {
		var plan, tier, status, periodEnd, meta string
		if rows.Scan(&plan, &tier, &status, &periodEnd, &meta) != nil {
			continue
		}
		if !strings.EqualFold(strings.TrimSpace(status), "active") {
			continue
		}
		label := strings.ToUpper(strings.TrimSpace(plan + " " + tier))
		if !strings.Contains(label, "TEAM") && !strings.Contains(label, "ORG") && !strings.Contains(label, "LIFE") {
			continue
		}
		if periodEnd != "" {
			if parsed, ok := parseISO(periodEnd); ok && parsed.Before(time.Now()) {
				continue
			}
		}
		return true
	}
	return false
}

func osGetenv(key, fallback string) string {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	return value
}

type compatCollabResource struct {
	Type         string
	OwnerID      string
	Title        string
	CanonicalID  string
	WorkspaceIDs []string
}

func (a *App) loadCollabResource(ctx context.Context, resourceType, resourceID string) (*compatCollabResource, error) {
	typ := canonicalCollabType(resourceType)
	if resourceID == "" {
		return nil, nil
	}
	switch typ {
	case "note":
		var owner, title string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, title, workspace_id FROM ideas WHERE id = $1`, resourceID).Scan(&owner, &title, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: title, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	case "goal":
		var owner, title string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, title, workspace_id FROM goals WHERE id = $1`, resourceID).Scan(&owner, &title, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: title, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	case "event":
		var owner, title string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT creator_id, title, workspace_id FROM events WHERE id = $1`, resourceID).Scan(&owner, &title, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: title, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	case "form":
		var owner, title string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, title, workspace_id FROM forms WHERE id = $1`, resourceID).Scan(&owner, &title, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: title, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	case "vault":
		var owner, title string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, COALESCE(NULLIF(title,''), name), workspace_id FROM vault_items WHERE id = $1`, resourceID).Scan(&owner, &title, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: title, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	case "totp":
		var owner, account string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, COALESCE(NULLIF(account,''), account_name, ''), workspace_id FROM totp_secrets WHERE id = $1`, resourceID).Scan(&owner, &account, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: account, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	case "workspace":
		var owner, creator, name string
		err := a.DB.QueryRow(ctx, `SELECT owner_id, creator_id, name FROM workspaces WHERE id = $1 AND deleted_at IS NULL`, resourceID).Scan(&owner, &creator, &name)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if owner == "" {
			owner = creator
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: name}, nil
	case "flow":
		var flowID, workflowID, owner, name string
		err := a.DB.QueryRow(ctx, `SELECT id, COALESCE(workflow_id, id), COALESCE(owner_id, user_id), name FROM workflows WHERE (id = $1 OR workflow_id = $1) LIMIT 1`, resourceID).Scan(&flowID, &workflowID, &owner, &name)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: name, CanonicalID: workflowID}, nil
	case "agent_session":
		var owner, title string
		var ws *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, COALESCE(session_title,''), workspace_id FROM agentic_sessions WHERE id = $1`, resourceID).Scan(&owner, &title, &ws)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		return &compatCollabResource{Type: typ, OwnerID: owner, Title: title, WorkspaceIDs: nonEmptyPtr(ws)}, nil
	}
	return nil, nil
}

func nonEmptyPtr(v *string) []string {
	if v == nil || strings.TrimSpace(*v) == "" {
		return nil
	}
	return []string{*v}
}

func permissionRank(value string) int {
	switch value {
	case "admin":
		return 3
	case "editor":
		return 2
	case "viewer":
		return 1
	}
	return 0
}

func (a *App) userResourcePermission(ctx context.Context, userID string, resource *compatCollabResource, resourceID string) (*string, error) {
	if userID == "" || resource == nil {
		return nil, nil
	}
	if resource.Type == "workspace" {
		if resource.OwnerID == userID {
			v := "admin"
			return &v, nil
		}
		var role string
		var access *string
		err := a.DB.QueryRow(ctx, `SELECT role, access_scope FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, resourceID, userID).Scan(&role, &access)
		if err == nil {
			v := workspaceRolePermission(role, access)
			return &v, nil
		}
	}
	if resource.Type != "workspace" {
		if len(resource.WorkspaceIDs) > 0 {
			for _, ws := range resource.WorkspaceIDs {
				var role string
				var access *string
				err := a.DB.QueryRow(ctx, `SELECT role, access_scope FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, ws, userID).Scan(&role, &access)
				if err == nil {
					v := workspaceRolePermission(role, access)
					return &v, nil
				}
				var owned bool
				_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM workspaces WHERE id = $1 AND deleted_at IS NULL AND (owner_id = $2 OR creator_id = $2))`, ws, userID).Scan(&owned)
				if owned {
					v := "admin"
					return &v, nil
				}
			}
			return nil, nil
		}
		if resource.OwnerID == userID {
			v := "admin"
			return &v, nil
		}
	}
	var permission string
	var accepted bool
	var status, expiresAt *string
	err := a.DB.QueryRow(ctx, `SELECT permission, accepted, status, expires_at FROM collaborators WHERE resource_id = $1 AND user_id = $2 AND lower(resource_type) IN (lower($3)) LIMIT 1`, resourceID, userID, resource.Type).Scan(&permission, &accepted, &status, &expiresAt)
	if err == nil {
		active := accepted
		if status != nil {
			s := strings.ToLower(strings.TrimSpace(*status))
			if s == "declined" || s == "revoked" || s == "removed" || (s == "pending" && !accepted) {
				active = false
			}
			if s == "accepted" || s == "active" || s == "" {
				active = true
			}
		}
		if expiresAt != nil && *expiresAt != "" {
			if parsed, ok := parseISO(*expiresAt); ok && parsed.Before(time.Now()) {
				active = false
			}
		}
		if active {
			v := normalizeCollaboratorPermission(permission)
			return &v, nil
		}
	}
	return nil, nil
}

func workspaceRolePermission(role string, scope *string) string {
	if role == "owner" || role == "admin" || (scope != nil && *scope == "admin") {
		return "admin"
	}
	if scope != nil && *scope == "read" {
		return "viewer"
	}
	return "editor"
}

func scopesForGrant(resourceType, permission string) []string {
	resource := map[string]string{"note": "notes", "goal": "goals", "event": "events", "form": "forms", "vault": "vault", "totp": "vault", "workspace": "workspaces", "flow": "flows", "agent_session": "agents"}[canonicalCollabType(resourceType)]
	if resource == "" {
		return []string{}
	}
	scopes := []string{resource + ":read"}
	if permission != "viewer" {
		scopes = append(scopes, resource+":write")
	}
	return scopes
}

func scopesForGrants(resources []map[string]any, permission string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, res := range resources {
		for _, scope := range scopesForGrant(stringValue(res["resourceType"], 0), permission) {
			if !seen[scope] {
				seen[scope] = true
				out = append(out, scope)
			}
		}
	}
	return out
}

func grantResourcesFromMap(grant map[string]any) []map[string]any {
	out := []map[string]any{}
	if raw, ok := grant["resources"].([]any); ok {
		for _, item := range raw {
			if mapItem, ok := item.(map[string]any); ok {
				rt := strings.TrimSpace(stringValue(mapItem["resourceType"], 0))
				ri := strings.TrimSpace(stringValue(mapItem["resourceId"], 0))
				if rt != "" && ri != "" {
					out = append(out, map[string]any{"resourceType": canonicalCollabType(rt), "resourceId": ri})
				}
			}
		}
	}
	if len(out) == 0 {
		rt := strings.TrimSpace(stringValue(grant["resourceType"], 0))
		ri := strings.TrimSpace(stringValue(grant["resourceId"], 0))
		if rt != "" && ri != "" {
			out = append(out, map[string]any{"resourceType": canonicalCollabType(rt), "resourceId": ri})
		}
	}
	return out
}

func (a *App) CompatListCollaboratorObjects(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	add := func(resourceType, resourceID, title, subtitle string) {
		if strings.TrimSpace(resourceID) != "" {
			out = append(out, map[string]any{"resourceType": resourceType, "resourceId": resourceID, "title": title, "subtitle": subtitle})
		}
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, title FROM ideas WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title string
			if rows.Scan(&id, &title) == nil {
				if title == "" {
					title = "Untitled idea"
				}
				add("note", id, title, "Idea / note")
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, title, status FROM goals WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title, status string
			if rows.Scan(&id, &title, &status) == nil {
				if title == "" {
					title = "Untitled goal"
				}
				add("goal", id, title, "Goal · "+status)
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, title, COALESCE(starts_at, created_at) FROM events WHERE creator_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title string
			var at any
			if rows.Scan(&id, &title, &at) == nil {
				if title == "" {
					title = "Untitled event"
				}
				add("event", id, title, "Event")
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, title, status FROM forms WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title, status string
			if rows.Scan(&id, &title, &status) == nil {
				if title == "" {
					title = "Untitled form"
				}
				add("form", id, title, "Form · "+status)
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT COALESCE(workflow_id, id), name FROM workflows WHERE COALESCE(owner_id, user_id) = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, name string
			if rows.Scan(&id, &name) == nil {
				if name == "" {
					name = "Untitled flow"
				}
				add("flow", id, name, "Flow")
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(NULLIF(title,''), name), COALESCE(NULLIF(type,''), kind, 'item') FROM vault_items WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title, typ string
			if rows.Scan(&id, &title, &typ) == nil {
				if title == "" {
					title = "Untitled vault item"
				}
				add("vault", id, title, "Vault · "+typ)
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(NULLIF(account,''), account_name, '') FROM totp_secrets WHERE user_id = $1 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title string
			if rows.Scan(&id, &title) == nil {
				if title == "" {
					title = "Authenticator code"
				}
				add("totp", id, title, "Auth code")
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, name FROM workspaces WHERE (owner_id = $1 OR creator_id = $1) AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title string
			if rows.Scan(&id, &title) == nil {
				add("workspace", id, title, "Workspace")
			}
		}
		rows.Close()
	}
	if rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(session_title,''), COALESCE(harness,'kylrix') FROM agentic_sessions WHERE user_id = $1 AND is_trash = FALSE ORDER BY updated_at DESC LIMIT 60`, userID); err == nil {
		for rows.Next() {
			var id, title, harness string
			if rows.Scan(&id, &title, &harness) == nil {
				if title == "" {
					title = "Untitled session"
				}
				add("agent_session", id, title, "Agent session · "+harness)
			}
		}
		rows.Close()
	}
	return out, nil
}

func (a *App) tokenGrantEntries(token auth.TokenView) ([]map[string]any, string) {
	if token.Grant == nil {
		return nil, ""
	}
	return grantResourcesFromMap(token.Grant), normalizeCollaboratorPermission(token.Grant["permission"])
}

func (a *App) CompatListCollaboratorTokens(ctx context.Context, userID, resourceType, resourceID string) ([]auth.TokenView, error) {
	out := []auth.TokenView{}
	if userID == "" {
		return out, nil
	}
	all, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	wantType := ""
	if strings.TrimSpace(resourceType) != "" {
		wantType = canonicalCollabType(resourceType)
	}
	wantID := strings.TrimSpace(resourceID)
	for _, token := range all {
		if token.Category != "collaborator_token" || token.Grant == nil {
			continue
		}
		matches := false
		for _, res := range grantResourcesFromMap(token.Grant) {
			rt, ri := stringValue(res["resourceType"], 0), stringValue(res["resourceId"], 0)
			if wantType != "" && rt != wantType {
				continue
			}
			if wantID != "" && ri != wantID {
				continue
			}
			matches = true
			break
		}
		if !matches && (wantType != "" || wantID != "") && len(grantResourcesFromMap(token.Grant)) == 0 {
			continue
		}
		if strings.TrimSpace(resourceType) == "" && wantID == "" {
			matches = true
		}
		if matches {
			out = append(out, token)
		}
	}
	return out, nil
}

func (a *App) CompatCreateCollaboratorToken(ctx context.Context, userID string, body map[string]any) (auth.IssuedToken, error) {
	if userID == "" {
		return auth.IssuedToken{}, Unauthorized("Sign in to create a scoped key")
	}
	if !a.userHasProPlan(ctx, userID) {
		return auth.IssuedToken{}, Err(402, "pro_plan_required", "Scoped keys is available on the Pro and Teams plans.")
	}
	resourceType := strings.TrimSpace(stringValue(body["resourceType"], 0))
	resourceID := strings.TrimSpace(stringValue(body["resourceId"], 0))
	requests := []map[string]any{}
	if raw, ok := body["resources"].([]any); ok {
		for _, entry := range raw {
			if item, ok := entry.(map[string]any); ok {
				requests = append(requests, map[string]any{
					"resourceType": strings.TrimSpace(stringValue(item["resourceType"], 0)),
					"resourceId":   strings.TrimSpace(stringValue(item["resourceId"], 0)),
				})
			}
		}
	}
	if len(requests) == 0 && resourceID != "" {
		requests = append(requests, map[string]any{"resourceType": resourceType, "resourceId": resourceID})
	}
	if len(requests) == 0 {
		return auth.IssuedToken{}, BadRequest("Provide resources (at least one object) for this scoped key")
	}
	if len(requests) > 50 {
		return auth.IssuedToken{}, BadRequest("A scoped key can include up to 50 objects")
	}
	selected := []map[string]any{}
	var primaryTitle string
	for _, req := range requests {
		rid := stringValue(req["resourceId"], 0)
		rt := canonicalCollabType(stringValue(req["resourceType"], 0))
		types := []string{}
		if rt != "" {
			if !map[string]bool{"note": true, "goal": true, "event": true, "form": true, "vault": true, "totp": true, "workspace": true, "flow": true, "agent_session": true}[rt] {
				return auth.IssuedToken{}, BadRequest("Unsupported object type for a scoped key: " + rt)
			}
			types = append(types, rt)
		} else {
			types = []string{"note", "goal", "event", "form", "flow", "vault", "totp", "workspace", "agent_session"}
		}
		if rid == "" {
			continue
		}
		var found *compatCollabResource
		var foundType string
		for _, candidate := range types {
			res, err := a.loadCollabResource(ctx, candidate, rid)
			if err != nil {
				return auth.IssuedToken{}, err
			}
			if res == nil {
				continue
			}
			perm, err := a.userResourcePermission(ctx, userID, res, rid)
			if err != nil {
				return auth.IssuedToken{}, err
			}
			if perm != nil && *perm == "admin" {
				found = res
				foundType = candidate
				break
			}
		}
		if found == nil {
			return auth.IssuedToken{}, Err(403, "forbidden", "Only the owner or an admin collaborator can create scoped keys for these objects")
		}
		canonicalID := found.CanonicalID
		if canonicalID == "" {
			canonicalID = rid
		}
		dupe := false
		for _, existing := range selected {
			if stringValue(existing["resourceType"], 0) == foundType && stringValue(existing["resourceId"], 0) == canonicalID {
				dupe = true
				break
			}
		}
		if !dupe {
			selected = append(selected, map[string]any{"resourceType": foundType, "resourceId": canonicalID})
			if primaryTitle == "" {
				primaryTitle = found.Title
				if primaryTitle == "" {
					primaryTitle = canonicalID
				}
			}
		}
	}
	if len(selected) == 0 {
		return auth.IssuedToken{}, NotFound("Object not found")
	}
	permission, err := normalizeTokenPermission(body["permission"])
	if err != nil {
		return auth.IssuedToken{}, err
	}
	primary := selected[0]
	name := truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 160)
	if name == "" {
		if len(selected) == 1 {
			name = truncateRunes("Scoped key for "+primaryTitle, 160)
		} else {
			name = truncateRunes(fmt.Sprintf("Scoped key for %s + %d more", primaryTitle, len(selected)-1), 160)
		}
	}
	expiresDays, _ := queryFloat(body, "expiresInDays")
	var expiresAt *time.Time
	if expiresDays > 0 {
		t := time.Now().UTC().Add(time.Duration(expiresDays) * 24 * time.Hour)
		expiresAt = &t
	}
	grant := map[string]any{
		"resourceType": stringValue(primary["resourceType"], 0),
		"resourceId":   stringValue(primary["resourceId"], 0),
		"resources":    selected,
		"permission":   permission,
	}
	scopes := scopesForGrants(selected, permission)
	issued, err := a.Auth.IssueToken(ctx, userID, auth.CreateTokenInput{
		Name: name, Scopes: scopes, Category: "collaborator_token", ExpiresAt: expiresAt, Grant: grant,
	})
	if err != nil {
		return auth.IssuedToken{}, err
	}
	encodedResources, _ := json.Marshal(selected)
	now := isoValue(compatNow())
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO token_grants (id, token_id, owner_id, resource_type, resource_id, resources, permission, created_by, created_at, expires_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$3,$8,$9)
		ON CONFLICT (token_id) DO UPDATE SET resource_type = EXCLUDED.resource_type, resource_id = EXCLUDED.resource_id,
			resources = EXCLUDED.resources, permission = EXCLUDED.permission, expires_at = EXCLUDED.expires_at`,
		id.New(), issued.View.ID, userID, stringValue(primary["resourceType"], 0), stringValue(primary["resourceId"], 0),
		string(encodedResources), permission, now, isoOrNil(expiresAt))
	// Keep the view grant shape in sync with the token_grants row.
	issued.View.Grant = map[string]any{
		"id": id.New(), "tokenId": issued.View.ID,
		"resourceType": stringValue(primary["resourceType"], 0), "resourceId": stringValue(primary["resourceId"], 0),
		"resources": selected, "permission": permission, "createdAt": now,
		"expiresAt": isoOrNil(expiresAt), "revokedAt": nil,
	}
	a.auditBy(ctx, userID, "collaborator.key.create", stringValue(primary["resourceType"], 0), stringValue(primary["resourceId"], 0), map[string]any{
		"tokenId": issued.View.ID, "name": name, "permission": permission, "objectCount": len(selected),
	})
	return issued, nil
}

func (a *App) CompatUpdateCollaboratorToken(ctx context.Context, userID, tokenID string, body map[string]any) (auth.TokenView, error) {
	if userID == "" {
		return auth.TokenView{}, Unauthorized("Sign in to update scoped keys")
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return auth.TokenView{}, err
	}
	var token *auth.TokenView
	for i := range tokens {
		if tokens[i].ID == tokenID && tokens[i].Category == "collaborator_token" && tokens[i].Grant != nil {
			token = &tokens[i]
			break
		}
	}
	if token == nil {
		return auth.TokenView{}, NotFound("Scoped key not found")
	}
	if token.Status == "revoked" {
		return auth.TokenView{}, BadRequest("This scoped key is revoked")
	}
	permission, err := normalizeTokenPermission(body["permission"])
	if err != nil {
		return auth.TokenView{}, err
	}
	resources := grantResourcesFromMap(token.Grant)
	ceiling := ""
	for _, res := range resources {
		loaded, err := a.loadCollabResource(ctx, stringValue(res["resourceType"], 0), stringValue(res["resourceId"], 0))
		if err != nil {
			return auth.TokenView{}, err
		}
		if loaded == nil {
			return auth.TokenView{}, NotFound("One of this key's objects is no longer available")
		}
		current, err := a.userResourcePermission(ctx, userID, loaded, stringValue(res["resourceId"], 0))
		if err != nil {
			return auth.TokenView{}, err
		}
		if current == nil {
			return auth.TokenView{}, Forbidden("You no longer have access to every object this key covers")
		}
		if ceiling == "" || permissionRank(*current) < permissionRank(ceiling) {
			ceiling = *current
		}
	}
	if ceiling != "" && permissionRank(permission) > permissionRank(ceiling) {
		permission = ceiling
	}
	primary := resources[0]
	if len(resources) == 0 {
		primary = map[string]any{"resourceType": stringValue(token.Grant["resourceType"], 0), "resourceId": stringValue(token.Grant["resourceId"], 0)}
	}
	scopes := scopesForGrants(resources, permission)
	updated, err := a.Auth.UpdateTokenScopes(ctx, userID, tokenID, scopes)
	if err != nil {
		return auth.TokenView{}, err
	}
	grant := updated.Grant
	if grant == nil {
		grant = map[string]any{}
	}
	grant["permission"] = permission
	grant["resources"] = resources
	updated.Grant = grant
	grantJSON, _ := json.Marshal(grant)
	if _, err := a.DB.Exec(ctx, `UPDATE personal_access_tokens SET "grant" = $3::jsonb, updated_at = now() WHERE id = $1 AND user_id = $2`, tokenID, userID, string(grantJSON)); err != nil {
		return auth.TokenView{}, err
	}
	resourceJSON, _ := json.Marshal(resources)
	_, _ = a.DB.Exec(ctx, `UPDATE token_grants SET permission = $2, resources = $3, resource_type = $4, resource_id = $5 WHERE token_id = $1`,
		tokenID, permission, string(resourceJSON), stringValue(primary["resourceType"], 0), stringValue(primary["resourceId"], 0))
	a.auditBy(ctx, userID, "collaborator.key.update", stringValue(primary["resourceType"], 0), stringValue(primary["resourceId"], 0), map[string]any{
		"tokenId": tokenID, "permission": permission,
	})
	return updated, nil
}

func (a *App) CompatRevokeCollaboratorToken(ctx context.Context, userID, tokenID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to revoke scoped keys")
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	var token *auth.TokenView
	for i := range tokens {
		if tokens[i].ID == tokenID && tokens[i].Category == "collaborator_token" && tokens[i].Grant != nil {
			token = &tokens[i]
			break
		}
	}
	if token == nil {
		return nil, NotFound("Scoped key not found")
	}
	if err := a.Auth.RevokeToken(ctx, userID, tokenID); err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	_, _ = a.DB.Exec(ctx, `UPDATE token_grants SET revoked_at = COALESCE(revoked_at, $2) WHERE token_id = $1`, tokenID, now)
	primary := map[string]any{"resourceType": stringValue(token.Grant["resourceType"], 0), "resourceId": stringValue(token.Grant["resourceId"], 0)}
	a.auditBy(ctx, userID, "collaborator.key.revoke", stringValue(primary["resourceType"], 0), stringValue(primary["resourceId"], 0), map[string]any{"tokenId": tokenID, "name": token.Name})
	return map[string]any{"ok": true}, nil
}

// ---- Sessions / password / security manager ----

func (a *App) CompatListActiveSessions(ctx context.Context, userID string) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	sessions, err := a.Auth.ListSessions(ctx, userID)
	if err != nil {
		return nil, err
	}
	meta := RequestMetaFromContext(ctx)
	out := make([]map[string]any, 0, len(sessions))
	for _, session := range sessions {
		out = append(out, map[string]any{
			"id": session.ID, "createdAt": isoValue(session.CreatedAt), "expiresAt": isoValue(session.ExpiresAt),
			"ipAddress": stringPtrValue(session.IPAddress), "userAgent": stringPtrValue(session.UserAgent),
			"isCurrent": session.ID != "" && session.ID == meta.SessionID,
		})
	}
	// Current first then newest creation time.
	for i := 1; i < len(out); i++ {
		for j := i; j > 0; j-- {
			curBool := out[j]["isCurrent"].(bool)
			prevBool := out[j-1]["isCurrent"].(bool)
			if (curBool && !prevBool) || (curBool == prevBool && stringValue(out[j]["createdAt"], 0) > stringValue(out[j-1]["createdAt"], 0)) {
				out[j], out[j-1] = out[j-1], out[j]
				continue
			}
			break
		}
	}
	return out, nil
}

func (a *App) CompatRevokeActiveSession(ctx context.Context, userID, sessionID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage devices")
	}
	if strings.TrimSpace(sessionID) == "" {
		return nil, BadRequest("Session not found")
	}
	if err := a.Auth.RevokeSessionByID(ctx, userID, sessionID); err != nil {
		if errors.Is(err, auth.ErrNotFound) {
			return nil, BadRequest("Session not found")
		}
		return nil, err
	}
	a.auditBy(ctx, userID, "security.session.revoke", "session", sessionID, nil)
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatRevokeOtherSessions(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage devices")
	}
	current := RequestMetaFromContext(ctx).SessionID
	query := `DELETE FROM sessions WHERE user_id = $1`
	args := []any{userID}
	if current != "" {
		query += ` AND id <> $2`
		args = append(args, current)
	}
	if _, err := a.DB.Exec(ctx, query, args...); err != nil {
		return nil, err
	}
	a.auditBy(ctx, userID, "security.session.revoke_others", "session", current, nil)
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatGetAccountPasswordSyncStatus(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"hasVault": false, "hasCredential": false, "synced": false}, nil
	}
	var credentialHash *string
	_ = a.DB.QueryRow(ctx, `SELECT password_hash FROM users WHERE id = $1`, userID).Scan(&credentialHash)
	var count int
	rows, err := a.DB.Query(ctx, `SELECT encrypted_payload, COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1 AND type = 'password'`, userID)
	hasVault := false
	synced := false
	if err == nil {
		for rows.Next() {
			var payload, nonce, metaRaw string
			if rows.Scan(&payload, &nonce, &metaRaw) == nil {
				count++
				hasVault = true
				if credentialHash != nil && payload != "" {
					var meta map[string]any
					if json.Unmarshal([]byte(metaRaw), &meta) == nil {
						if marker, ok := meta["authSync"].(map[string]any); ok {
							fingerprint := stringValue(marker["fingerprint"], 0)
							expected := hashHex(*credentialHash + "\x00" + payload + "\x00" + nonce)
							if fingerprint != "" && fingerprint == expected {
								synced = true
							}
						}
					}
				}
			}
		}
		rows.Close()
	}
	return map[string]any{"hasVault": hasVault, "hasCredential": credentialHash != nil && *credentialHash != "", "synced": synced}, nil
}

func (a *App) CompatChangeAccountPasswordWithToken(ctx context.Context, userID string, body map[string]any, keepToken string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to change your password")
	}
	current := stringValue(body["currentPassword"], 0)
	newPassword := stringValue(body["newPassword"], 0)
	if len(newPassword) < 8 {
		return nil, BadRequest("New password must be at least 8 characters")
	}
	if err := a.Auth.ChangePasswordAndRevokeOthers(ctx, userID, current, newPassword, keepToken); err != nil {
		if errors.Is(err, auth.ErrUnauthorized) {
			return nil, Unauthorized("Current password is incorrect")
		}
		return nil, err
	}
	a.auditBy(ctx, userID, "account.password.change", "account", userID, nil)
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatGetSecurityManager(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to open Security Manager")
	}
	if !a.userTeamsAccess(ctx, userID) {
		return nil, Err(402, "teams_plan_required", "Security Manager is available on the Teams and Organization plans")
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	nowISO := isoValue(compatNow())
	items := []map[string]any{}
	summary := map[string]int{"tokens": 0, "healthy": 0, "watch": 0, "restricted": 0, "revoked": 0, "leaks": 0, "openIncidents": 0}
	for _, token := range tokens {
		if token.Status == "revoked" {
			continue
		}
		state, err := a.loadTokenSecurityState(ctx, token.ID, userID, nowISO)
		if err != nil {
			return nil, err
		}
		if token.ExpiresAt != nil && token.ExpiresAt.Before(time.Now()) {
			continue
		}
		items = append(items, map[string]any{"token": token, "ownerId": userID, "state": state})
		summary["tokens"]++
		status := stringValue(state["status"], 0)
		if status == "" {
			status = "healthy"
		}
		summary[status]++
		if state["leakDetectedAt"] != nil {
			summary["leaks"]++
		}
		if status == "watch" || status == "restricted" {
			summary["openIncidents"]++
		}
	}
	events := []map[string]any{}
	rows, err := a.DB.Query(ctx, `SELECT id, owner_id, COALESCE(token_id,''), COALESCE(token_name,''), COALESCE(token_prefix,''), event_type, COALESCE(severity,'info'), COALESCE(message,''), COALESCE(path,''), COALESCE(ip,''), COALESCE(user_agent,''), COALESCE(metadata,'{}'), created_at FROM token_security_events WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 100`, userID)
	if err == nil {
		for rows.Next() {
			var eventID, owner, tokenID, tokenName, tokenPrefix, eventType, severity, message, path, ip, ua, metaRaw, createdAt string
			if rows.Scan(&eventID, &owner, &tokenID, &tokenName, &tokenPrefix, &eventType, &severity, &message, &path, &ip, &ua, &metaRaw, &createdAt) == nil {
				events = append(events, map[string]any{
					"id": eventID, "ownerId": owner, "tokenId": nullableNonEmpty(tokenID), "tokenName": nullableNonEmpty(tokenName),
					"tokenPrefix": nullableNonEmpty(tokenPrefix), "type": eventType, "severity": severity, "message": message,
					"path": nullableNonEmpty(path), "ip": nullableNonEmpty(ip), "userAgent": nullableNonEmpty(ua),
					"metadata": decodeJSONMap([]byte(metaRaw)), "createdAt": createdAt,
				})
			}
		}
		rows.Close()
	}
	return map[string]any{
		"enabled": true, "generatedAt": nowISO, "summary": summary, "tokens": items, "events": events,
		"protections": []string{"scope restriction", "instant remote revocation", "leak reporting", "activity scanning"},
		"endpoints": []map[string]any{
			{"method": "GET", "path": "/api/v1/security-manager", "scope": "security:read", "description": "Security overview"},
			{"method": "POST", "path": "/api/v1/security-manager/scan", "scope": "security:write", "description": "Scan key activity"},
		},
	}, nil
}

func nullableNonEmpty(value string) any {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	return value
}

func parseStringArrayJSON(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return []string{}
	}
	var out []string
	if json.Unmarshal([]byte(raw), &out) == nil {
		return out
	}
	parts := strings.Split(raw, ",")
	clean := []string{}
	for _, part := range parts {
		if value := strings.TrimSpace(part); value != "" {
			clean = append(clean, value)
		}
	}
	return clean
}

func (a *App) loadTokenSecurityState(ctx context.Context, tokenID, ownerID, nowISO string) (map[string]any, error) {
	state := map[string]any{
		"tokenId": tokenID, "ownerId": ownerID, "status": "healthy", "riskScore": 0, "riskLevel": "low",
		"reason": nil, "firstSeenAt": nil, "lastSeenAt": nil, "lastIp": nil, "lastUserAgent": nil,
		"lastPath": nil, "requestCount": 0, "windowStartedAt": nil, "windowCount": 0,
		"indicators": []string{}, "leakDetectedAt": nil, "restrictedAt": nil, "revokedAt": nil,
		"scopesBeforeRestriction": []string{}, "createdAt": nowISO, "updatedAt": nowISO,
	}
	var status, reason, firstSeen, lastSeen, lastIP, lastUA, lastPath, windowStart, indicators, leakAt, restrictedAt, revokedAt, revokedReason, scopesBefore, created, updated string
	var riskScore, requestCount, windowCount int
	err := a.DB.QueryRow(ctx, `
		SELECT COALESCE(status,'healthy'), COALESCE(reason,''), COALESCE(risk_score,0),
		       COALESCE(first_seen_at,''), COALESCE(last_seen_at,''), COALESCE(last_ip,''), COALESCE(last_user_agent,''),
		       COALESCE(last_path,''), COALESCE(request_count,0), COALESCE(window_started_at,''), COALESCE(window_count,0),
		       COALESCE(indicators,'[]'), COALESCE(leak_detected_at,''), COALESCE(restricted_at,''), COALESCE(revoked_at,''),
		       COALESCE(revoked_reason,''), COALESCE(scopes_before_restriction,'[]'), COALESCE(created_at,$2), COALESCE(updated_at,$2)
		FROM token_security_states WHERE token_id = $1`, tokenID, nowISO).
		Scan(&status, &reason, &riskScore, &firstSeen, &lastSeen, &lastIP, &lastUA, &lastPath, &requestCount,
			&windowStart, &windowCount, &indicators, &leakAt, &restrictedAt, &revokedAt, &revokedReason, &scopesBefore, &created, &updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return state, nil
	}
	if err != nil {
		return nil, err
	}
	if reason == "" {
		reason = revokedReason
	}
	state["status"] = status
	state["reason"] = nullableNonEmpty(reason)
	state["riskScore"] = riskScore
	state["firstSeenAt"] = nullableNonEmpty(firstSeen)
	state["lastSeenAt"] = nullableNonEmpty(lastSeen)
	state["lastIp"] = nullableNonEmpty(lastIP)
	state["lastUserAgent"] = nullableNonEmpty(lastUA)
	state["lastPath"] = nullableNonEmpty(lastPath)
	state["requestCount"] = requestCount
	state["windowStartedAt"] = nullableNonEmpty(windowStart)
	state["windowCount"] = windowCount
	state["indicators"] = parseStringArrayJSON(indicators)
	state["leakDetectedAt"] = nullableNonEmpty(leakAt)
	state["restrictedAt"] = nullableNonEmpty(restrictedAt)
	state["revokedAt"] = nullableNonEmpty(revokedAt)
	state["scopesBeforeRestriction"] = parseStringArrayJSON(scopesBefore)
	state["createdAt"] = created
	state["updatedAt"] = updated
	if riskScore >= 90 {
		state["riskLevel"] = "critical"
	} else if riskScore >= 70 {
		state["riskLevel"] = "high"
	} else if riskScore >= 30 {
		state["riskLevel"] = "medium"
	}
	return state, nil
}

func (a *App) compatSaveTokenState(ctx context.Context, tokenID, ownerID string, state map[string]any) error {
	now := isoValue(compatNow())
	indicators, _ := json.Marshal(state["indicators"])
	scopes, _ := json.Marshal(state["scopesBeforeRestriction"])
	_, err := a.DB.Exec(ctx, `
		INSERT INTO token_security_states
			(token_id, owner_id, status, reason, restricted_scopes, restricted_at, revoked_at, revoked_reason,
			 report_count, created_at, updated_at, risk_score, risk_level, first_seen_at, last_seen_at, last_ip,
			 last_user_agent, last_path, request_count, window_started_at, window_count, indicators,
			 leak_detected_at, scopes_before_restriction)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
		ON CONFLICT (token_id) DO UPDATE SET status=EXCLUDED.status, reason=EXCLUDED.reason,
			restricted_scopes=EXCLUDED.restricted_scopes, restricted_at=EXCLUDED.restricted_at, revoked_at=EXCLUDED.revoked_at,
			revoked_reason=EXCLUDED.revoked_reason, report_count=EXCLUDED.report_count, updated_at=EXCLUDED.updated_at,
			risk_score=EXCLUDED.risk_score, risk_level=EXCLUDED.risk_level, indicators=EXCLUDED.indicators,
			leak_detected_at=EXCLUDED.leak_detected_at, scopes_before_restriction=EXCLUDED.scopes_before_restriction`,
		tokenID, ownerID, stringValue(state["status"], 0), nullableString(stringValue(state["reason"], 0)),
		nil, nullableString(stringValue(state["restrictedAt"], 0)), nullableString(stringValue(state["revokedAt"], 0)),
		nil, 0, now, now, intValue(state["riskScore"], 0), stringValue(state["riskLevel"], 0),
		nil, nil, nil, nil, nil, 0, nil, 0, string(indicators), nil, string(scopes))
	return err
}

func (a *App) compatInsertSecurityEvent(ctx context.Context, ownerID, tokenID, tokenName, tokenPrefix, eventType, severity, message string) {
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO token_security_events (id, owner_id, token_id, token_name, token_prefix, event_type, severity, message, metadata, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'{}',$9)`,
		id.New(), ownerID, nullableString(tokenID), nullableString(tokenName), nullableString(tokenPrefix),
		eventType, severity, message, isoValue(compatNow()))
}

func (a *App) CompatReportTokenLeak(ctx context.Context, userID, tokenID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to report leaked keys")
	}
	overview, err := a.CompatSecurityOverviewGuard(ctx, userID)
	if err != nil {
		return nil, err
	}
	_ = overview
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	var token *auth.TokenView
	for i := range tokens {
		if tokens[i].ID == tokenID {
			token = &tokens[i]
			break
		}
	}
	if token == nil {
		return nil, Forbidden("Token not found or not owned by you")
	}
	reason := truncateRunes(strings.TrimSpace(stringValue(body["reason"], 0)), 300)
	if reason == "" {
		reason = "Key reported as leaked"
	}
	now := isoValue(compatNow())
	state, _ := a.loadTokenSecurityState(ctx, tokenID, userID, now)
	state["status"] = "restricted"
	state["riskScore"] = 100
	state["riskLevel"] = "critical"
	state["reason"] = reason
	state["leakDetectedAt"] = now
	state["restrictedAt"] = now
	state["indicators"] = []string{"leak_reported"}
	state["scopesBeforeRestriction"] = token.Scopes
	readOnly := []string{}
	for _, scope := range token.Scopes {
		if strings.HasSuffix(scope, ":read") {
			readOnly = append(readOnly, scope)
		}
	}
	if updated, err := a.Auth.UpdateTokenScopes(ctx, userID, tokenID, readOnly); err == nil {
		_ = updated
	}
	_ = a.compatSaveTokenState(ctx, tokenID, userID, state)
	a.compatInsertSecurityEvent(ctx, userID, tokenID, token.Name, token.Prefix, "leak_reported", "critical", reason)
	a.auditBy(ctx, userID, "security.token.leak_report", "token", tokenID, map[string]any{"reason": reason})
	return map[string]any{"ok": true, "tokenId": tokenID, "state": state}, nil
}

func (a *App) CompatSecurityOverviewGuard(ctx context.Context, userID string) (map[string]any, error) {
	if !a.userTeamsAccess(ctx, userID) {
		return nil, Err(402, "teams_plan_required", "Security Manager is available on the Teams and Organization plans")
	}
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatRestrictTokenScopes(ctx context.Context, userID, tokenID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to restrict keys")
	}
	if _, err := a.CompatSecurityOverviewGuard(ctx, userID); err != nil {
		return nil, err
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	var token *auth.TokenView
	for i := range tokens {
		if tokens[i].ID == tokenID {
			token = &tokens[i]
			break
		}
	}
	if token == nil {
		return nil, Forbidden("Token not found or not owned by you")
	}
	reason := truncateRunes(strings.TrimSpace(stringValue(body["reason"], 0)), 300)
	if reason == "" {
		reason = "Restricted by team manager"
	}
	requested := stringSlice(body["scopes"])
	nextScopes := []string{}
	if requested != nil {
		allowed := map[string]bool{}
		for _, scope := range token.Scopes {
			allowed[scope] = true
		}
		seen := map[string]bool{}
		for _, scope := range requested {
			if allowed[scope] && !seen[scope] {
				seen[scope] = true
				nextScopes = append(nextScopes, scope)
			}
		}
	} else {
		for _, scope := range token.Scopes {
			if strings.HasSuffix(scope, ":read") {
				nextScopes = append(nextScopes, scope)
			}
		}
	}
	now := isoValue(compatNow())
	state, _ := a.loadTokenSecurityState(ctx, tokenID, userID, now)
	if _, exists := state["scopesBeforeRestriction"].([]string); !exists || len(state["scopesBeforeRestriction"].([]string)) == 0 {
		state["scopesBeforeRestriction"] = token.Scopes
	}
	state["status"] = "restricted"
	state["reason"] = reason
	state["restrictedAt"] = now
	if _, err := a.Auth.UpdateTokenScopes(ctx, userID, tokenID, nextScopes); err != nil {
		return nil, err
	}
	_ = a.compatSaveTokenState(ctx, tokenID, userID, state)
	a.compatInsertSecurityEvent(ctx, userID, tokenID, token.Name, token.Prefix, "manager_restricted", "warning", reason)
	a.auditBy(ctx, userID, "security.token.restrict", "token", tokenID, map[string]any{"reason": reason})
	return map[string]any{"ok": true, "tokenId": tokenID, "state": state, "previousScopes": state["scopesBeforeRestriction"]}, nil
}

func (a *App) CompatRevokeTokenRemotely(ctx context.Context, userID, tokenID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to revoke keys")
	}
	if _, err := a.CompatSecurityOverviewGuard(ctx, userID); err != nil {
		return nil, err
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	found := false
	for _, token := range tokens {
		if token.ID == tokenID {
			found = true
			break
		}
	}
	if !found {
		return nil, Forbidden("Token not found or not owned by you")
	}
	reason := truncateRunes(strings.TrimSpace(stringValue(body["reason"], 0)), 300)
	if reason == "" {
		reason = "Revoked remotely by team manager"
	}
	if err := a.Auth.RevokeToken(ctx, userID, tokenID); err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	state, _ := a.loadTokenSecurityState(ctx, tokenID, userID, now)
	state["status"] = "revoked"
	state["revokedAt"] = now
	state["reason"] = reason
	state["riskScore"] = 100
	state["riskLevel"] = "critical"
	_ = a.compatSaveTokenState(ctx, tokenID, userID, state)
	a.compatInsertSecurityEvent(ctx, userID, tokenID, "", "", "remote_revoked", "critical", reason)
	a.auditBy(ctx, userID, "security.token.revoke_remote", "token", tokenID, map[string]any{"reason": reason})
	return map[string]any{"ok": true, "tokenId": tokenID, "revokedAt": now}, nil
}

func (a *App) CompatScanTokenActivity(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to scan keys")
	}
	if _, err := a.CompatSecurityOverviewGuard(ctx, userID); err != nil {
		return nil, err
	}
	overview, err := a.CompatGetSecurityManager(ctx, userID)
	if err != nil {
		return nil, err
	}
	tokens, _ := overview["tokens"].([]map[string]any)
	now := isoValue(compatNow())
	for _, item := range tokens {
		state, _ := item["state"].(map[string]any)
		token, _ := item["token"].(auth.TokenView)
		if state == nil || token.ID == "" || stringValue(state["status"], 0) == "revoked" || stringValue(state["status"], 0) == "restricted" {
			continue
		}
		if intValue(state["riskScore"], 0) < 70 {
			continue
		}
		readOnly := []string{}
		for _, scope := range token.Scopes {
			if strings.HasSuffix(scope, ":read") {
				readOnly = append(readOnly, scope)
			}
		}
		state["status"] = "restricted"
		state["restrictedAt"] = now
		state["reason"] = "Scan restriction"
		state["scopesBeforeRestriction"] = token.Scopes
		_, _ = a.Auth.UpdateTokenScopes(ctx, userID, token.ID, readOnly)
		_ = a.compatSaveTokenState(ctx, token.ID, userID, state)
		a.compatInsertSecurityEvent(ctx, userID, token.ID, token.Name, token.Prefix, "abuse_detected", "critical", "Elevated token risk detected during scan")
	}
	a.compatInsertSecurityEvent(ctx, userID, "", "", "", "scan_completed", "info", "Key activity scan completed")
	return a.CompatGetSecurityManager(ctx, userID)
}

// ---- Scheduled jobs ----

var scheduledToolLabels = map[string]string{
	"agent.run": "Agent task", "notify.email": "Email message", "notify.user": "Reminder",
	"notify.telegram": "Telegram message", "flow.run": "Flow run",
}

func (a *App) CompatListMyScheduledJobs(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, COALESCE(tool_id, kind, ''), COALESCE(NULLIF(params,''), NULLIF(payload,''), '{}'),
		       COALESCE(status,'pending'), COALESCE(next_run_at, (EXTRACT(EPOCH FROM scheduled_for) * 1000)::BIGINT, 0),
		       interval_seconds
		FROM scheduled_jobs
		WHERE user_id = $1 AND COALESCE(status,'pending') IN ('pending','running','scheduled')
		ORDER BY COALESCE(next_run_at, (EXTRACT(EPOCH FROM scheduled_for) * 1000)::BIGINT, 0) ASC LIMIT 20`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var jobID, toolID, paramsRaw, status string
		var nextRun int64
		var interval *int64
		if err := rows.Scan(&jobID, &toolID, &paramsRaw, &status, &nextRun, &interval); err != nil {
			return nil, err
		}
		params := decodeJSONMap([]byte(paramsRaw))
		title := stringValue(params["title"], 0)
		if title == "" {
			title = scheduledToolLabels[toolID]
			if title == "" {
				title = toolID
			}
		}
		mappedStatus := "pending"
		if status == "running" {
			mappedStatus = "running"
		}
		out = append(out, map[string]any{
			"id": jobID, "toolId": toolID, "title": title, "status": mappedStatus,
			"nextRunAt": nextRun, "repeats": interval != nil,
		})
	}
	return out, rows.Err()
}

func (a *App) CompatCancelMyScheduledJob(ctx context.Context, userID, jobID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to cancel reminders")
	}
	if strings.TrimSpace(jobID) == "" {
		return map[string]any{"cancelled": false}, nil
	}
	tag, err := a.DB.Exec(ctx, `
		UPDATE scheduled_jobs SET status = 'cancelled', lease_until = NULL, updated_at = now(), completed_at = EXTRACT(EPOCH FROM now())*1000
		WHERE id = $1 AND user_id = $2 AND COALESCE(status,'pending') IN ('pending','failed','running','scheduled')`, jobID, userID)
	if err != nil {
		return nil, err
	}
	return map[string]any{"cancelled": tag.RowsAffected() > 0}, nil
}

// ---- Vault migration / prune audit ----

func (a *App) CompatRecordVaultPruneAudit(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	itemID := truncateRunes(strings.TrimSpace(stringValue(body["id"], 0)), 200)
	if userID == "" || itemID == "" {
		return map[string]any{"ok": false}, nil
	}
	a.auditBy(ctx, userID, "vault.prune", "vault", itemID, map[string]any{
		"name":      truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 160),
		"keptCount": intValue(body["keptCount"], 0), "removedCount": intValue(body["removedCount"], 0),
		"removed": bodyStringSlice(body, "removed"), "dryRun": boolValue(body["dryRun"]),
	})
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatMigrateLegacyWorkspaceObject(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to upgrade workspace items")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	kind := strings.TrimSpace(stringValue(body["kind"], 0))
	keyID := strings.TrimSpace(stringValue(body["keyId"], 0))
	epoch := intValue(body["epoch"], 0)
	if workspaceID == "" || itemID == "" {
		return nil, BadRequest("Workspace item details are invalid")
	}
	if kind != "vault" && kind != "totp" {
		return nil, BadRequest("Unsupported object kind")
	}
	if keyID == "" || epoch < 1 {
		return nil, BadRequest("Workspace key details are invalid")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !caps.KeychainSet[workspaceID] || !caps.WriteSet[workspaceID] {
		return nil, BadRequest("You do not have keychain write access to this workspace")
	}
	var scheme string
	var creatorID, ownerID string
	if err := a.DB.QueryRow(ctx, `SELECT COALESCE(key_scheme,''), creator_id, owner_id FROM workspaces WHERE id = $1 AND deleted_at IS NULL`, workspaceID).Scan(&scheme, &creatorID, &ownerID); errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"updated": false}, nil
	} else if err != nil {
		return nil, err
	}
	if scheme != "wdek_v1" {
		return map[string]any{"updated": false}, nil
	}
	var activeID string
	var activeEpoch int
	err = a.DB.QueryRow(ctx, `SELECT id, epoch FROM workspace_keys WHERE workspace_id = $1 AND status = 'active' ORDER BY epoch DESC LIMIT 1`, workspaceID).Scan(&activeID, &activeEpoch)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (activeID != keyID || activeEpoch != epoch)) {
		return map[string]any{"updated": false}, nil
	}
	if err != nil {
		return nil, err
	}
	incomingMetaRaw := stringValue(body["metadata"], 0)
	incomingMeta := vaultCompatParseMetaInput(incomingMetaRaw)
	keyMeta, ok := incomingMeta["workspaceKey"].(map[string]any)
	if !ok {
		// Also accept a top-level key metadata object.
		keyMeta = incomingMeta
	}
	version := intValue(keyMeta["version"], 0)
	if version != 2 || stringValue(keyMeta["workspaceId"], 0) != workspaceID || stringValue(keyMeta["workspaceKeyId"], 0) != activeID || intValue(keyMeta["epoch"], 0) != epoch || stringValue(incomingMeta["dek"], 0) == "" {
		return nil, BadRequest("Workspace item key metadata is invalid")
	}
	now := compatNow()
	if kind == "vault" {
		var rowUserID, title string
		var wsID *string
		var metadataRaw []byte
		var isTrashed bool
		err := a.DB.QueryRow(ctx, `SELECT user_id, COALESCE(NULLIF(title,''), name), workspace_id, metadata, is_trashed FROM vault_items WHERE id = $1`, itemID).Scan(&rowUserID, &title, &wsID, &metadataRaw, &isTrashed)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && isTrashed) {
			return map[string]any{"updated": false}, nil
		}
		if err != nil {
			return nil, err
		}
		expected, hasExpected := body["expectedMetadata"]
		if hasExpected && expected != nil {
			currentMeta := string(metadataRaw)
			if stringValue(expected, 0) != currentMeta {
				return map[string]any{"updated": false}, nil
			}
		}
		currentMeta := vaultCompatMetaFromRaw(metadataRaw)
		if _, hasOld := currentMeta["workspaceKey"]; hasOld {
			return map[string]any{"updated": false}, nil
		}
		if wsID != nil && *wsID != workspaceID {
			return map[string]any{"updated": false}, nil
		}
		personal := workspaceID == ownerID || workspaceID == creatorID
		if !personal && wsID == nil {
			var linked bool
			_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM workspace_objects WHERE workspace_id = $1 AND entity_id = $2 AND entity_kind IN ('vault','credential','secret'))`, workspaceID, itemID).Scan(&linked)
			if !linked {
				return map[string]any{"updated": false}, nil
			}
		}
		merged := vaultCompatParseMetaInput(body["metadata"])
		merged["workspaceId"] = workspaceID
		merged["isWorkspace"] = true
		fields, _ := normalizeVaultCompatFieldsFromBody(body)
		assignments := []string{"storage_version = 2", "encrypted_data = ''", "ciphertext = ''", "metadata = $1::jsonb", "workspace_id = $2", "is_workspace = TRUE", "updated_at = $3"}
		args := []any{vaultCompatMetaJSON(merged), workspaceID, now}
		if titleValue := strings.TrimSpace(stringValue(body["title"], 0)); titleValue != "" {
			assignments = append(assignments, "title = $4", "name = $4")
			args = append(args, truncateRunes(titleValue, 32000))
		}
		for _, key := range vaultCompatFieldKeys {
			if key == "name" {
				continue
			}
			if value, exists := fields[key]; exists {
				args = append(args, value)
				placeholder := fmt.Sprintf("$%d", len(args))
				col := vaultCompatFieldColumn(key)
				assignments = append(assignments, col+" = "+placeholder)
			}
		}
		args = append(args, itemID)
		query := `UPDATE vault_items SET ` + strings.Join(assignments, ", ") + fmt.Sprintf(" WHERE id = $%d", len(args))
		if _, err := a.DB.Exec(ctx, query, args...); err != nil {
			return nil, err
		}
		_ = a.compatAttachVaultWorkspace(ctx, userID, workspaceID, "credential", itemID)
		return map[string]any{"updated": true}, nil
	}
	var rowUserID, account string
	var metadataRaw []byte
	var isTrashed bool
	err = a.DB.QueryRow(ctx, `SELECT user_id, COALESCE(NULLIF(account,''), account_name, ''), metadata, is_trashed FROM totp_secrets WHERE id = $1`, itemID).Scan(&rowUserID, &account, &metadataRaw, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && isTrashed) {
		return map[string]any{"updated": false}, nil
	}
	if err != nil {
		return nil, err
	}
	currentMeta := vaultCompatMetaFromRaw(metadataRaw)
	if _, hasOld := currentMeta["workspaceKey"]; hasOld {
		return map[string]any{"updated": false}, nil
	}
	merged := vaultCompatParseMetaInput(body["metadata"])
	merged["workspaceId"] = workspaceID
	merged["isWorkspace"] = true
	encryptedSecret := stringValue(body["encryptedSecret"], 0)
	assignments := []string{"metadata = $1::jsonb", "updated_at = $2"}
	args := []any{vaultCompatMetaJSON(merged), now}
	if encryptedSecret != "" {
		assignments = append(assignments, "encrypted_secret = $3", "secret_ciphertext = $3")
		args = append(args, encryptedSecret)
	}
	args = append(args, itemID)
	query := `UPDATE totp_secrets SET ` + strings.Join(assignments, ", ") + fmt.Sprintf(" WHERE id = $%d", len(args))
	if _, err := a.DB.Exec(ctx, query, args...); err != nil {
		return nil, err
	}
	_ = a.compatAttachVaultWorkspace(ctx, userID, workspaceID, "totp", itemID)
	return map[string]any{"updated": true}, nil
}
