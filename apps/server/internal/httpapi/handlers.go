package httpapi

import (
	"fmt"
	"net/http"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
)

func (rc *requestContext) handleHealth() {
	rc.writeJSON(http.StatusOK, map[string]any{
		"status": "ok", "app": "kylrix", "version": rc.server.App.Version(),
		"node": "go-additive", "timestamp": time.Now().UTC(),
	})
}

func (rc *requestContext) handleReady() {
	ctx := rc.r.Context()
	if err := rc.server.App.Health(ctx); err != nil {
		rc.writeJSON(http.StatusServiceUnavailable, map[string]any{
			"status": "unavailable", "database": "down", "error": "database unavailable",
		})
		return
	}
	rc.writeJSON(http.StatusOK, map[string]any{
		"status": "ready", "database": "ok", "version": rc.server.App.Version(),
		"timestamp": time.Now().UTC(),
	})
}

func (rc *requestContext) handleMetrics() {
	stats := rc.server.App.DB.Stat()
	text := fmt.Sprintf(
		"# HELP kylrix_up Whether the server process is up.\n# TYPE kylrix_up gauge\nkylrix_up 1\n"+
			"# HELP kylrix_db_connections_open Open database connections.\n# TYPE kylrix_db_connections_open gauge\nkylrix_db_connections_open %d\n"+
			"# HELP kylrix_db_connections_in_use In-use database connections.\n# TYPE kylrix_db_connections_in_use gauge\nkylrix_db_connections_in_use %d\n"+
			"# HELP kylrix_uptime_seconds Server uptime in seconds.\n# TYPE kylrix_uptime_seconds gauge\nkylrix_uptime_seconds %.0f\n",
		stats.TotalConns(), stats.AcquiredConns(), time.Since(rc.server.startedAt).Seconds(),
	)
	rc.w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	rc.w.WriteHeader(http.StatusOK)
	_, _ = rc.w.Write([]byte(text))
}

func (rc *requestContext) handleMCP() {
	if rc.r.Method != http.MethodPost && rc.r.Method != http.MethodGet {
		rc.writeJSON(http.StatusMethodNotAllowed, map[string]any{"error": "Method not allowed", "code": "method_not_allowed"})
		return
	}
	principal, err := rc.requireScope("profile", "read")
	if err != nil {
		rc.writeError(err)
		return
	}
	if rc.r.Method == http.MethodGet {
		rc.writeJSON(http.StatusOK, map[string]any{
			"name": "kylrix", "transport": "streamable-http", "version": rc.server.App.Version(),
			"note": "Send JSON-RPC 2.0 POST requests to /mcp",
		})
		return
	}
	body, err := rc.readBody()
	if err != nil {
		rc.writeError(err)
		return
	}
	// Support JSON-RPC batch arrays encoded as a single object? Streamable HTTP posts a single request.
	response := rc.server.App.HandleMCPRequest(rc.r.Context(), principal.UserID, principal.TokenID, principal.Scopes, body)
	if response == nil {
		rc.w.WriteHeader(http.StatusAccepted)
		return
	}
	rc.writeJSON(http.StatusOK, response)
}

func (rc *requestContext) parseLimit() int {
	return queryInt(rc.r, "limit", 0)
}

func queryInt(r *http.Request, name string, fallback int) int {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return fallback
	}
	value := 0
	if _, err := fmt.Sscanf(raw, "%d", &value); err != nil {
		return fallback
	}
	return value
}

func queryWorkspace(r *http.Request) *string {
	raw := r.URL.Query().Get("workspaceId")
	if raw == "" {
		raw = r.URL.Query().Get("workspace_id")
	}
	if raw == "" {
		raw = r.URL.Query().Get("projectId")
	}
	raw = trimSpace(raw)
	if raw == "" {
		return nil
	}
	return &raw
}

func trimSpace(value string) string {
	start, end := 0, len(value)
	for start < end && (value[start] == ' ' || value[start] == '\t' || value[start] == '\n' || value[start] == '\r') {
		start++
	}
	for end > start && (value[end-1] == ' ' || value[end-1] == '\t' || value[end-1] == '\n' || value[end-1] == '\r') {
		end--
	}
	return value[start:end]
}

func scopeCatalog() []string {
	return []string{
		"profile:read", "notes:read", "notes:write", "goals:read", "goals:write",
		"forms:read", "forms:write", "events:read", "events:write", "flows:read", "flows:write",
		"flows:install", "vault:read", "vault:write", "objects:read", "objects:write",
		"tools:execute", "pats:read", "pats:write", "workspaces:read", "workspaces:write",
		"collaborators:read", "collaborators:write", "security:read", "security:write",
		"chats:read", "chats:write", "agents:read", "agents:write", "agents:harness",
		"agents:provision", "feed:read", "feed:write", "tags:read", "tags:write",
		"trash:read", "trash:write", "billing:read", "billing:write",
	}
}

func (rc *requestContext) domainError(err error) {
	if err != nil {
		rc.writeError(err)
	}
}

var _ = app.BadRequest
