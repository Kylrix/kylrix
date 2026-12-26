package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/auth"
)

func (rc *requestContext) route(segments []string) {
	if len(segments) == 0 {
		rc.writeJSON(http.StatusOK, map[string]any{"name": "Kylrix API", "version": "v1"})
		return
	}
	switch segments[0] {
	case "auth":
		rc.routeAuth(segments[1:])
	case "me":
		rc.routeMe()
	case "pats":
		rc.routePats(segments[1:])
	case "token":
		rc.routeToken(segments[1:])
	case "workspaces", "projects":
		rc.routeWorkspaces(segments[1:])
	case "ideas", "notes":
		rc.routeIdeas(segments[1:])
	case "goals":
		rc.routeGoals(segments[1:])
	case "events":
		rc.routeEvents(segments[1:])
	case "forms":
		rc.routeForms(segments[1:])
	case "flows":
		rc.routeFlows(segments[1:])
	case "tags":
		rc.routeTags(segments[1:])
	case "search":
		rc.routeSearch()
	case "trash":
		rc.routeTrash(segments[1:])
	case "vault":
		rc.routeVault(segments[1:])
	case "totp":
		rc.routeTotp(segments[1:])
	case "chats", "inbox":
		rc.routeChats(segments[0], segments[1:])
	case "threads":
		rc.routeThreads(segments[1:])
	case "agents":
		rc.routeAgents(segments[1:])
	case "feed":
		rc.routeFeed(segments[1:])
	case "articles":
		rc.routeArticles(segments[1:])
	case "sync":
		rc.routeSync(segments[1:])
	case "realtime":
		rc.routeRealtime(segments[1:])
	case "mcp":
		rc.handleMCP()
	case "objects":
		rc.routeObjects(segments[1:])
	case "export", "export-data":
		rc.routeExport()
	case "health":
		rc.handleHealth()
	case "ready":
		rc.handleReady()
	case "metrics":
		rc.handleMetrics()
	default:
		rc.writeError(app.NotFound("API endpoint not found"))
	}
}

func (rc *requestContext) routeAuth(rest []string) {
	sub := ""
	if len(rest) > 0 {
		sub = strings.ToLower(rest[0])
	}
	switch {
	case rc.r.Method == http.MethodGet && (sub == "" || sub == "status"):
		rc.writeJSON(http.StatusOK, map[string]any{
			"available": true, "selfHosted": rc.server.Config.SelfHosted, "node": "go-additive",
			"methods": []string{"password", "pat"},
		})
		return
	case rc.r.Method == http.MethodPost && (sub == "signup" || sub == "register"):
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		email := stringFrom(body, "email")
		password := stringFrom(body, "password")
		name := stringFrom(body, "name")
		user, issued, err := rc.server.App.Auth.Register(rc.r.Context(), email, password, name)
		if err != nil {
			if errors.Is(err, auth.ErrConflict) {
				rc.writeJSON(http.StatusConflict, map[string]any{"error": "An account with that email already exists", "code": "conflict"})
				return
			}
			rc.writeJSON(http.StatusBadRequest, map[string]any{"error": err.Error(), "code": "bad_request"})
			return
		}
		rc.server.App.Audit(rc.r.Context(), &user.ID, "auth.signup", "auth", user.ID, map[string]any{"source": "api"})
		rc.writeJSON(http.StatusCreated, authResponse(user, issued))
		return
	case rc.r.Method == http.MethodPost && (sub == "signin" || sub == "login"):
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		user, issued, err := rc.server.App.Auth.SignIn(rc.r.Context(), stringFrom(body, "email"), stringFrom(body, "password"))
		if err != nil {
			if errors.Is(err, auth.ErrUnauthorized) {
				rc.writeJSON(http.StatusUnauthorized, map[string]any{"error": "Invalid email or password", "code": "unauthorized"})
				return
			}
			rc.writeError(err)
			return
		}
		rc.server.App.Audit(rc.r.Context(), &user.ID, "auth.signin", "auth", user.ID, map[string]any{"source": "api"})
		rc.writeJSON(http.StatusOK, authResponse(user, issued))
		return
	case rc.r.Method == http.MethodPost && sub == "bootstrap":
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		name := stringFrom(body, "name")
		if name == "" {
			name = stringFrom(body, "actorName")
		}
		user, issued, err := rc.server.App.Auth.BootstrapActor(rc.r.Context(), name)
		if err != nil {
			rc.writeError(err)
			return
		}
		payload := authResponse(user, issued)
		payload["accountId"] = user.ID
		rc.writeJSON(http.StatusCreated, payload)
		return
	case rc.r.Method == http.MethodPost && sub == "recover":
		rc.writeJSON(http.StatusNotImplemented, map[string]any{"error": "Recovery is not available on this additive node", "code": "not_implemented"})
		return
	default:
		rc.writeError(app.NotFound("Auth endpoint not found"))
	}
}

func authResponse(user auth.User, issued auth.IssuedToken) map[string]any {
	pat := tokenPayload(issued)
	return map[string]any{
		"user": user, "accountId": user.ID, "emailVerified": user.EmailVerified,
		"token": issued.Token, "pat": pat,
		"hint": "Use Authorization: Bearer <token> or x-api-key: <token> for subsequent API/MCP calls.",
	}
}

func tokenPayload(issued auth.IssuedToken) map[string]any {
	view := issued.View
	return map[string]any{
		"token": issued.Token, "id": view.ID, "userId": view.UserID, "name": view.Name,
		"prefix": view.Prefix, "scopes": view.Scopes, "category": view.Category,
		"status": view.Status, "workspaceId": view.WorkspaceID, "agentId": view.AgentID,
		"expiresAt": view.ExpiresAt, "lastUsedAt": view.LastUsedAt, "revokedAt": view.RevokedAt,
		"createdAt": view.CreatedAt, "view": view,
	}
}

func (rc *requestContext) routeMe() {
	principal, err := rc.requireScope("profile", "read")
	if err != nil {
		rc.writeError(err)
		return
	}
	user, err := rc.server.App.Auth.GetUser(rc.r.Context(), principal.UserID)
	if err != nil {
		rc.writeError(err)
		return
	}
	rc.writeJSON(http.StatusOK, map[string]any{
		"user": user, "accountId": user.ID, "userId": user.ID,
		"tokenId": principal.TokenID, "scopes": principal.Scopes,
		"limits": map[string]any{"tier": "self_hosted", "rateLimitPerMinute": 600},
	})
}

func (rc *requestContext) routePats(rest []string) {
	principal, err := rc.requireScope("pats", "write")
	if err != nil {
		if rc.r.Method == http.MethodGet {
			principal, err = rc.requireScope("pats", "read")
		}
		if err != nil {
			rc.writeError(err)
			return
		}
	}
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		tokens, err := rc.server.App.Auth.ListTokens(rc.r.Context(), principal.UserID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, tokens)
	case rc.r.Method == http.MethodPost && id == "":
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		if stringFrom(body, "keyCategory") == "agent_enclave_token" || body["aetEnvelope"] != nil {
			rc.writeError(app.BadRequest("Agent keys are created in Settings, not over this endpoint"))
			return
		}
		name := stringFrom(body, "name")
		if name == "" {
			rc.writeError(app.BadRequest("Give the token a name"))
			return
		}
		rawScopes := []string{}
		switch value := body["scopes"].(type) {
		case []any:
			for _, entry := range value {
				if text, ok := entry.(string); ok {
					rawScopes = append(rawScopes, text)
				}
			}
		case string:
			rawScopes = strings.FieldsFunc(value, func(r rune) bool { return r == ',' || r == ' ' || r == '\n' })
		}
		scopes, err := auth.NormalizeScopes(rawScopes)
		if err != nil {
			rc.writeError(app.BadRequest(err.Error()))
			return
		}
		if len(scopes) == 0 {
			rc.writeError(app.BadRequest("Select at least one permission"))
			return
		}
		held := map[string]bool{}
		for _, scope := range principal.Scopes {
			held[scope] = true
		}
		for _, scope := range scopes {
			if !held[scope] {
				rc.writeError(app.Forbidden("Cannot create a token with permissions you do not hold"))
				return
			}
		}
		input := auth.CreateTokenInput{Name: name, Scopes: scopes, Category: "user_pat"}
		if category := stringFrom(body, "keyCategory"); category != "" {
			input.Category = category
		}
		if workspaceID := stringFrom(body, "workspaceId"); workspaceID != "" {
			input.WorkspaceID = &workspaceID
		}
		if expiresInDays := intFrom(body, "expiresInDays", 0); expiresInDays > 0 {
			expiry := time.Now().UTC().Add(time.Duration(expiresInDays) * 24 * time.Hour)
			input.ExpiresAt = &expiry
		} else if expiresAt := stringFrom(body, "expiresAt"); expiresAt != "" {
			if parsed, err := time.Parse(time.RFC3339, expiresAt); err == nil {
				input.ExpiresAt = &parsed
			}
		}
		issued, err := rc.server.App.Auth.IssueToken(rc.r.Context(), principal.UserID, input)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, tokenPayload(issued))
	case rc.r.Method == http.MethodDelete && id != "":
		if err := rc.server.App.Auth.RevokeToken(rc.r.Context(), principal.UserID, id); err != nil {
			if errors.Is(err, auth.ErrNotFound) {
				rc.writeError(app.NotFound("Token not found"))
				return
			}
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, map[string]any{"ok": true, "id": id})
	default:
		rc.writeError(app.NotFound("PAT endpoint not found"))
	}
}

func (rc *requestContext) routeToken(rest []string) {
	principal, err := rc.authenticated()
	if err != nil {
		rc.writeError(err)
		return
	}
	sub := ""
	if len(rest) > 0 {
		sub = rest[0]
	}
	switch {
	case sub == "scopes" && rc.r.Method == http.MethodGet:
		rc.writeJSON(http.StatusOK, map[string]any{"scopes": scopeCatalog()})
	case sub == "" && rc.r.Method == http.MethodGet:
		rc.writeJSON(http.StatusOK, map[string]any{
			"auth": principal.TokenKind, "userId": principal.UserID, "patId": principal.TokenID,
			"scopes": principal.Scopes, "category": principal.Category, "catalog": scopeCatalog(),
		})
	default:
		rc.writeError(app.NotFound("Token endpoint not found"))
	}
}

func (rc *requestContext) routeWorkspaces(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("workspaces", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListWorkspaces(rc.r.Context(), principal.UserID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateWorkspace(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) >= 2 && (rest[1] == "objects" || rest[1] == "attach"):
		if rc.r.Method != http.MethodPost {
			rc.writeError(app.NotFound("Workspace object endpoint not found"))
			return
		}
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		if _, err := rc.requireScope("objects", "write"); err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.AttachWorkspaceObject(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) >= 2 && rest[1] == "collaborators":
		rc.routeWorkspaceCollaborators(id, rest[2:])
	case id != "" && len(rest) >= 2 && rest[1] == "invites":
		rc.routeWorkspaceInvites(id, rest[2:])
	case id != "" && len(rest) == 1:
		switch rc.r.Method {
		case http.MethodGet:
			principal, err := rc.requireScope("workspaces", "read")
			if err != nil {
				rc.writeError(err)
				return
			}
			result, err := rc.server.App.GetWorkspace(rc.r.Context(), principal.UserID, id)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, result)
		case http.MethodPatch, http.MethodPut:
			principal, err := rc.requireScope("workspaces", "write")
			if err != nil {
				rc.writeError(err)
				return
			}
			body, err := rc.readBody()
			if err != nil {
				rc.writeError(err)
				return
			}
			result, err := rc.server.App.UpdateWorkspace(rc.r.Context(), principal.UserID, id, body)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, result)
		case http.MethodDelete:
			principal, err := rc.requireScope("workspaces", "write")
			if err != nil {
				rc.writeError(err)
				return
			}
			if err := rc.server.App.DeleteWorkspace(rc.r.Context(), principal.UserID, id); err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, map[string]any{"id": id, "success": true})
		default:
			rc.writeError(app.NotFound("Workspace endpoint not found"))
		}
	default:
		rc.writeError(app.NotFound("Workspace endpoint not found"))
	}
}

func (rc *requestContext) routeWorkspaceCollaborators(workspaceID string, rest []string) {
	targetID := ""
	if len(rest) > 0 {
		targetID = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && targetID == "":
		principal, err := rc.requireScope("workspaces", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListWorkspaceCollaborators(rc.r.Context(), principal.UserID, workspaceID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && targetID == "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.AddWorkspaceCollaborator(rc.r.Context(), principal.UserID, workspaceID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, result)
	case (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPost || rc.r.Method == http.MethodPut) && targetID != "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateWorkspaceCollaborator(rc.r.Context(), principal.UserID, workspaceID, targetID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case rc.r.Method == http.MethodDelete && targetID != "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		if err := rc.server.App.RemoveWorkspaceCollaborator(rc.r.Context(), principal.UserID, workspaceID, targetID); err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, map[string]any{"id": targetID, "success": true})
	default:
		rc.writeError(app.NotFound("Collaborator endpoint not found"))
	}
}

func (rc *requestContext) routeWorkspaceInvites(workspaceID string, rest []string) {
	inviteID := ""
	if len(rest) > 0 {
		inviteID = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && inviteID == "":
		principal, err := rc.requireScope("workspaces", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListWorkspaceInvites(rc.r.Context(), principal.UserID, workspaceID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && inviteID == "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.CreateWorkspaceInvite(rc.r.Context(), principal.UserID, workspaceID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, result)
	case (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPost || rc.r.Method == http.MethodPut) && inviteID != "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateWorkspaceInvite(rc.r.Context(), principal.UserID, workspaceID, inviteID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case rc.r.Method == http.MethodDelete && inviteID != "":
		principal, err := rc.requireScope("workspaces", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		if err := rc.server.App.RevokeWorkspaceInvite(rc.r.Context(), principal.UserID, workspaceID, inviteID); err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, map[string]any{"id": inviteID, "success": true})
	default:
		rc.writeError(app.NotFound("Invite endpoint not found"))
	}
}

func (rc *requestContext) routeIdeas(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("notes", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListIdeas(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("notes", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateIdea(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("notes", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetIdea(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("notes", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateIdea(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("notes", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteIdea(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Idea endpoint not found"))
	}
}

func (rc *requestContext) routeGoals(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("goals", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListGoals(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.r.URL.Query().Get("status"), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("goals", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateGoal(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("goals", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetGoal(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("goals", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateGoal(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("goals", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteGoal(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Goal endpoint not found"))
	}
}

func (rc *requestContext) routeEvents(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("events", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListEvents(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("events", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateEvent(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("events", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetEvent(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("events", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateEvent(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("events", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteEvent(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Event endpoint not found"))
	}
}

func (rc *requestContext) routeForms(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	if id != "" && len(rest) >= 2 && rest[1] == "responses" {
		if rc.r.Method == http.MethodGet {
			principal, err := rc.requireScope("forms", "read")
			if err != nil {
				rc.writeError(err)
				return
			}
			items, err := rc.server.App.ListFormResponses(rc.r.Context(), principal.UserID, id)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, items)
			return
		}
		if rc.r.Method == http.MethodPost {
			body, err := rc.readBody()
			if err != nil {
				rc.writeError(err)
				return
			}
			var actorUserID *string
			if principal, authErr := rc.authenticated(); authErr == nil {
				actorUserID = &principal.UserID
			}
			data, _ := body["data"].(map[string]any)
			if data == nil {
				data = body
			}
			metadata, _ := body["metadata"].(map[string]any)
			if metadata == nil {
				metadata = map[string]any{}
			}
			result, err := rc.server.App.SubmitFormResponse(rc.r.Context(), actorUserID, id, data, metadata)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusCreated, result)
			return
		}
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("forms", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListForms(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("forms", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateForm(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("forms", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetForm(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("forms", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateForm(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("forms", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteForm(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Form endpoint not found"))
	}
}

func (rc *requestContext) routeFlows(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	if id == "templates" && len(rest) == 1 && rc.r.Method == http.MethodGet {
		principal, err := rc.requireScope("flows", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		_ = principal
		rc.writeJSON(http.StatusOK, rc.server.App.ListFlowTemplates())
		return
	}
	if id == "primitives" && len(rest) == 1 && rc.r.Method == http.MethodGet {
		if _, err := rc.requireScope("flows", "read"); err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, rc.server.App.ListFlowPrimitives())
		return
	}
	if id == "draft" && len(rest) == 1 && rc.r.Method == http.MethodPost {
		principal, err := rc.requireScope("flows", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DraftFlow(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
		return
	}
	if id != "" && len(rest) >= 2 && rest[1] == "runs" && rc.r.Method == http.MethodGet {
		principal, err := rc.requireScope("flows", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListFlowRuns(rc.r.Context(), principal.UserID, id, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
		return
	}
	if id != "" && len(rest) >= 2 && rest[1] == "run" && rc.r.Method == http.MethodPost {
		principal, err := rc.requireScope("flows", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		input, _ := body["input"].(map[string]any)
		if input == nil {
			input = body
		}
		result, err := rc.server.App.RunFlow(rc.r.Context(), principal.UserID, id, input, "manual")
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
		return
	}
	if id != "" && len(rest) >= 2 && rest[1] == "publish" && rc.r.Method == http.MethodPost {
		principal, err := rc.requireScope("flows", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.PublishFlow(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
		return
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("flows", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListFlows(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("flows", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateFlow(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("flows", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetFlow(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("flows", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateFlow(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("flows", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteFlow(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Flow endpoint not found"))
	}
}

func (rc *requestContext) routeTags(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("tags", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListTags(rc.r.Context(), principal.UserID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("tags", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateTag(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case rc.r.Method == http.MethodDelete && id != "":
		principal, err := rc.requireScope("tags", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteTag(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Tag endpoint not found"))
	}
}

func (rc *requestContext) routeSearch() {
	if rc.r.Method != http.MethodGet {
		rc.writeError(app.NotFound("Search endpoint not found"))
		return
	}
	principal, err := rc.requireScope("objects", "read")
	if err != nil {
		principal, err = rc.requireScope("notes", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
	}
	query := rc.r.URL.Query().Get("q")
	if query == "" {
		query = rc.r.URL.Query().Get("query")
	}
	result, err := rc.server.App.Search(rc.r.Context(), principal.UserID, query, queryWorkspace(rc.r), rc.parseLimit())
	if err != nil {
		rc.writeError(err)
		return
	}
	rc.writeJSON(http.StatusOK, result)
}

func (rc *requestContext) routeTrash(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("trash", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListTrash(rc.r.Context(), principal.UserID, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && (id == "restore" || id == "purge"):
		principal, err := rc.requireScope("trash", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		kind := stringFrom(body, "kind")
		if kind == "" {
			kind = stringFrom(body, "entityKind")
		}
		itemID := stringFrom(body, "id")
		if id == "restore" {
			result, err := rc.server.App.RestoreTrashItem(rc.r.Context(), principal.UserID, kind, itemID)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, result)
			return
		}
		result, err := rc.server.App.PurgeTrash(rc.r.Context(), principal.UserID, kind, itemID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case rc.r.Method == http.MethodDelete && id != "":
		principal, err := rc.requireScope("trash", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.PurgeTrash(rc.r.Context(), principal.UserID, rc.r.URL.Query().Get("kind"), id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Trash endpoint not found"))
	}
}

func (rc *requestContext) routeVault(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	if id == "keychain" && len(rest) >= 2 && rest[1] == "status" && rc.r.Method == http.MethodGet {
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		status, err := rc.server.App.VaultKeychainStatus(rc.r.Context(), principal.UserID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, status)
		return
	}
	if (id == "unlock" || id == "mek") && len(rest) == 1 && (rc.r.Method == http.MethodGet || rc.r.Method == http.MethodPost) {
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		status, err := rc.server.App.UnlockVault(rc.r.Context(), principal.UserID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, status)
		return
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListVaultItems(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		if ws := queryWorkspace(rc.r); ws != nil && stringFrom(body, "workspaceId") == "" {
			body["workspaceId"] = *ws
		}
		created, err := rc.server.App.CreateVaultItem(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetVaultItem(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateVaultItem(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteVaultItem(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Vault endpoint not found"))
	}
}

func (rc *requestContext) routeTotp(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListTotp(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateTotp(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetTotp(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateTotp(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteTotp(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Auth code endpoint not found"))
	}
}

func stringFrom(body map[string]any, key string) string {
	value, ok := body[key]
	if !ok {
		return ""
	}
	text, _ := value.(string)
	return text
}

func intFrom(body map[string]any, key string, fallback int) int {
	value, ok := body[key]
	if !ok {
		return fallback
	}
	switch v := value.(type) {
	case float64:
		return int(v)
	case int:
		return v
	case int64:
		return int(v)
	}
	return fallback
}
