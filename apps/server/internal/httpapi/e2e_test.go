package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/config"
	"github.com/kylrix/kylrix/apps/server/internal/db"
	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type testClient struct {
	t     *testing.T
	base  string
	token string
	http  *http.Client
}

func newTestServer(t *testing.T) (*httptest.Server, *app.App) {
	t.Helper()
	dbURL := strings.TrimSpace(os.Getenv("KYLRIX_TEST_DATABASE_URL"))
	if dbURL == "" {
		t.Skip("KYLRIX_TEST_DATABASE_URL not set; skipping PostgreSQL E2E test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg := config.Config{
		Addr: "127.0.0.1:0", DatabaseURL: dbURL, Env: "test", LogLevel: "error",
		SelfHosted: true, AllowedOrigins: []string{"http://localhost:3005"},
		RateLimitsDisabled: true, DBMaxConns: 5,
		RealtimePollInterval: 50 * time.Millisecond, JobPollInterval: 50 * time.Millisecond,
		JobWorkers: 1, ReadTimeout: 5 * time.Second, ShutdownTimeout: 2 * time.Second,
	}
	pool, err := db.Open(ctx, dbURL, cfg.DBMaxConns)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	if err := db.Migrate(ctx, pool); err != nil {
		pool.Close()
		t.Fatalf("migrate test database: %v", err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	application := app.New(pool, cfg, logger)
	handler := New(application, cfg, logger).Handler()
	server := httptest.NewServer(handler)
	t.Cleanup(func() {
		server.Close()
		pool.Close()
	})
	return server, application
}

func (c *testClient) do(method, path string, body any, want int) map[string]any {
	c.t.Helper()
	var payload io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			c.t.Fatalf("marshal request %s %s: %v", method, path, err)
		}
		payload = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, c.base+path, payload)
	if err != nil {
		c.t.Fatalf("new request %s %s: %v", method, path, err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		c.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		c.t.Fatalf("%s %s: status %d want %d body=%s", method, path, resp.StatusCode, want, string(raw))
	}
	if len(raw) == 0 {
		return map[string]any{}
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		// Some endpoints return JSON arrays; wrap for callers that don't care.
		var arr []any
		if err2 := json.Unmarshal(raw, &arr); err2 == nil {
			return map[string]any{"items": arr}
		}
		c.t.Fatalf("%s %s: decode response: %v body=%s", method, path, err, string(raw))
	}
	return out
}

func (c *testClient) doList(method, path string, want int) []any {
	c.t.Helper()
	req, err := http.NewRequest(method, c.base+path, nil)
	if err != nil {
		c.t.Fatalf("new request: %v", err)
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		c.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		c.t.Fatalf("%s %s: status %d want %d body=%s", method, path, resp.StatusCode, want, string(raw))
	}
	var arr []any
	if err := json.Unmarshal(raw, &arr); err != nil {
		c.t.Fatalf("%s %s: decode list: %v body=%s", method, path, err, string(raw))
	}
	return arr
}

func str(m map[string]any, key string) string {
	value, _ := m[key].(string)
	return value
}

func obj(m map[string]any, key string) map[string]any {
	value, _ := m[key].(map[string]any)
	return value
}

func TestEndToEndHTTPAPI(t *testing.T) {
	server, application := newTestServer(t)
	client := &testClient{t: t, base: server.URL, http: &http.Client{Timeout: 10 * time.Second}}

	health := client.do(http.MethodGet, "/api/v1/health", nil, http.StatusOK)
	if health["status"] != "ok" {
		t.Fatalf("health status = %v", health["status"])
	}
	ready := client.do(http.MethodGet, "/api/v1/ready", nil, http.StatusOK)
	if ready["database"] != "ok" {
		t.Fatalf("ready = %v", ready)
	}
	metricsResp, err := http.Get(server.URL + "/metrics")
	if err != nil || metricsResp.StatusCode != http.StatusOK {
		t.Fatalf("metrics: %v %v", err, metricsResp)
	}
	metricsResp.Body.Close()

	email := fmt.Sprintf("e2e-%s@example.test", strings.ToLower(id.New()))
	signup := client.do(http.MethodPost, "/api/v1/auth/signup", map[string]any{
		"email": email, "password": "test-password-12345", "name": "E2E User",
	}, http.StatusCreated)
	client.token = str(signup, "token")
	if client.token == "" {
		t.Fatalf("signup missing token: %v", signup)
	}
	if user := obj(signup, "user"); str(user, "id") == "" {
		t.Fatalf("signup missing user: %v", signup)
	}

	me := client.do(http.MethodGet, "/api/v1/me", nil, http.StatusOK)
	if str(me, "userId") == "" {
		t.Fatalf("me missing userId: %v", me)
	}

	// Workspace + object with workspace linkage.
	ws := client.do(http.MethodPost, "/api/v1/workspaces", map[string]any{"name": "E2E Workspace"}, http.StatusCreated)
	wsID := str(ws, "id")
	if wsID == "" {
		t.Fatalf("workspace missing id: %v", ws)
	}
	idea := client.do(http.MethodPost, "/api/v1/ideas", map[string]any{
		"title": "Go backend idea", "content": "Full self hosted backend", "workspaceId": wsID,
		"tags": []string{"go", "selfhost"}, "metadata": map[string]any{"source": "e2e"},
	}, http.StatusCreated)
	ideaID := str(idea, "id")
	if ideaID == "" || str(idea, "workspaceId") != wsID {
		t.Fatalf("idea workspace linkage failed: %v", idea)
	}
	updatedIdea := client.do(http.MethodPatch, "/api/v1/ideas/"+ideaID, map[string]any{
		"content": "Updated content", "metadata": map[string]any{"extra": "yes"},
	}, http.StatusOK)
	metadata := obj(updatedIdea, "metadata")
	if metadata["source"] != "e2e" || metadata["extra"] != "yes" {
		t.Fatalf("metadata should merge, got %v", metadata)
	}

	goal := client.do(http.MethodPost, "/api/v1/goals", map[string]any{
		"title": "Ship Go backend", "workspaceId": wsID, "status": "in_progress",
	}, http.StatusCreated)
	goalID := str(goal, "id")
	client.do(http.MethodPatch, "/api/v1/goals/"+goalID, map[string]any{"status": "done"}, http.StatusOK)

	event := client.do(http.MethodPost, "/api/v1/events", map[string]any{
		"title": "Launch review", "startsAt": time.Now().UTC().Add(24 * time.Hour).Format(time.RFC3339),
		"workspaceId": wsID,
	}, http.StatusCreated)
	if str(event, "id") == "" {
		t.Fatalf("event missing id")
	}

	// Forms and public response count.
	form := client.do(http.MethodPost, "/api/v1/forms", map[string]any{
		"title": "Go readiness form", "workspaceId": wsID, "isPublished": true,
		"fields": []any{map[string]any{"id": "f1", "label": "Ready?", "type": "text"}},
	}, http.StatusCreated)
	formID := str(form, "id")
	client.token = ""
	client.do(http.MethodPost, "/api/v1/forms/"+formID+"/responses", map[string]any{
		"data": map[string]any{"f1": "yes"},
	}, http.StatusCreated)
	client.token = str(signup, "token")
	responses := client.doList(http.MethodGet, "/api/v1/forms/"+formID+"/responses", http.StatusOK)
	if len(responses) != 1 {
		t.Fatalf("expected 1 form response, got %d", len(responses))
	}
	reloadedForm := client.do(http.MethodGet, "/api/v1/forms/"+formID, nil, http.StatusOK)
	if count, _ := reloadedForm["responseCount"].(float64); count != 1 {
		t.Fatalf("form responseCount = %v want 1 (%v)", reloadedForm["responseCount"], reloadedForm)
	}

	// Flows + templates.
	templates := client.doList(http.MethodGet, "/api/v1/flows/templates", http.StatusOK)
	if len(templates) == 0 {
		t.Fatalf("expected flow templates")
	}
	flow := client.do(http.MethodPost, "/api/v1/flows", map[string]any{
		"name": "Tag new ideas", "workspaceId": wsID,
		"steps":    []any{map[string]any{"id": "s1", "action": "tag.add", "params": map[string]any{"tag": "auto"}}},
		"triggers": []any{map[string]any{"kind": "idea.created"}},
	}, http.StatusCreated)
	flowID := str(flow, "id")
	client.do(http.MethodPost, "/api/v1/flows/"+flowID+"/publish", map[string]any{}, http.StatusOK)
	run := client.do(http.MethodPost, "/api/v1/flows/"+flowID+"/run", map[string]any{"input": map[string]any{}}, http.StatusOK)
	if run["id"] == "" {
		t.Fatalf("flow run missing id: %v", run)
	}
	runs := client.doList(http.MethodGet, "/api/v1/flows/"+flowID+"/runs", http.StatusOK)
	if len(runs) == 0 {
		t.Fatalf("expected flow runs")
	}

	// Tags and search.
	tag := client.do(http.MethodPost, "/api/v1/tags", map[string]any{"name": "go-tag"}, http.StatusCreated)
	if str(tag, "id") == "" {
		t.Fatalf("tag missing id")
	}
	search := client.do(http.MethodGet, "/api/v1/search?q=Go", nil, http.StatusOK)
	if _, ok := search["ideas"]; !ok {
		t.Fatalf("search missing ideas key: %v", search)
	}

	// Vault + TOTP: encrypted client payloads only.
	vault := client.do(http.MethodPost, "/api/v1/vault", map[string]any{
		"name": "Example login", "ciphertext": "ZmFrZS1jaXBoZXJ0ZXh0", "nonce": "ZmFrZS1ub25jZQ==",
		"workspaceId": wsID, "metadata": map[string]any{"kind": "login"},
	}, http.StatusCreated)
	vaultID := str(vault, "id")
	vaultList := client.doList(http.MethodGet, "/api/v1/vault?workspaceId="+wsID, http.StatusOK)
	if len(vaultList) == 0 {
		t.Fatalf("vault list empty")
	}
	client.do(http.MethodPatch, "/api/v1/vault/"+vaultID, map[string]any{
		"name": "Updated login", "ciphertext": "bmV3LWNpcGhlcnRleHQ=", "nonce": "bmV3LW5vbmNl",
	}, http.StatusOK)

	totp := client.do(http.MethodPost, "/api/v1/totp", map[string]any{
		"issuer": "Kylrix", "accountName": "e2e@example.test",
		"secretCiphertext": "ZmFrZS10b3RwLXNlY3JldA==", "nonce": "ZmFrZS10b3RwLW5vbmNl",
	}, http.StatusCreated)
	if str(totp, "id") == "" {
		t.Fatalf("totp missing id")
	}

	// Chats, channels, messages, threads.
	chat := client.do(http.MethodPost, "/api/v1/chats", map[string]any{"title": "E2E chat", "workspaceId": wsID}, http.StatusCreated)
	chatID := str(chat, "id")
	channel := client.do(http.MethodPost, "/api/v1/chats/"+chatID+"/channels", map[string]any{"name": "general"}, http.StatusCreated)
	channelID := str(channel, "id")
	if channelID == "" {
		t.Fatalf("channel missing id: %v", channel)
	}
	client.do(http.MethodPost, "/api/v1/chats/"+chatID+"/messages", map[string]any{
		"content": "Hello from E2E", "channelId": channelID,
	}, http.StatusCreated)
	msgs := client.doList(http.MethodGet, "/api/v1/chats/"+chatID+"/messages", http.StatusOK)
	if len(msgs) == 0 {
		t.Fatalf("expected chat messages")
	}
	thread := client.do(http.MethodPost, "/api/v1/chats/"+chatID+"/threads", map[string]any{"title": "Thread"}, http.StatusCreated)
	threadID := str(thread, "id")
	if threadID == "" {
		threadID = str(obj(thread, "thread"), "id")
	}
	if threadID == "" {
		t.Fatalf("thread missing id: %v", thread)
	}
	client.do(http.MethodPost, "/api/v1/threads/"+threadID+"/messages", map[string]any{"content": "Thread message"}, http.StatusCreated)

	// Agents sessions, messages, checkpoints.
	session := client.do(http.MethodPost, "/api/v1/agents/sessions", map[string]any{
		"name": "E2E agent", "harness": "qoder", "workspaceId": wsID,
	}, http.StatusCreated)
	sessionID := str(session, "id")
	client.do(http.MethodPost, "/api/v1/agents/sessions/"+sessionID+"/messages", map[string]any{
		"role": "user", "content": "Check status",
	}, http.StatusCreated)
	client.do(http.MethodPost, "/api/v1/agents/sessions/"+sessionID+"/checkpoints", map[string]any{
		"summary": "checkpoint", "state": map[string]any{"step": 1},
	}, http.StatusCreated)
	checkpoints := client.doList(http.MethodGet, "/api/v1/agents/sessions/"+sessionID+"/checkpoints", http.StatusOK)
	if len(checkpoints) == 0 {
		t.Fatalf("expected agent checkpoints")
	}
	brief := client.do(http.MethodGet, "/api/v1/agents/sessions/"+sessionID+"/brief", nil, http.StatusOK)
	if brief["session"] == nil {
		t.Fatalf("agent brief missing session: %v", brief)
	}

	// Feed.
	feed := client.do(http.MethodPost, "/api/v1/feed", map[string]any{
		"title": "Go backend update", "body": "Additive progress", "category": "update",
	}, http.StatusCreated)
	feedID := str(feed, "id")
	client.do(http.MethodPost, "/api/v1/feed/"+feedID+"/like", nil, http.StatusOK)
	client.do(http.MethodPost, "/api/v1/feed/"+feedID+"/comments", map[string]any{"body": "Nice"}, http.StatusCreated)
	comments := client.doList(http.MethodGet, "/api/v1/feed/"+feedID+"/comments", http.StatusOK)
	if len(comments) != 1 {
		t.Fatalf("expected 1 feed comment, got %d", len(comments))
	}

	// Sync handshake, keychain account replication, changes.
	handshake := client.do(http.MethodGet, "/api/v1/sync/handshake", nil, http.StatusOK)
	if handshake["authenticated"] != true {
		t.Fatalf("sync handshake = %v", handshake)
	}
	client.do(http.MethodPost, "/api/v1/sync/account", map[string]any{
		"keychain": []any{map[string]any{
			"type": "agent_token", "account": "e2e-agent",
			"encryptedPayload": "ZmFrZS1rZXljaGFpbg==", "nonce": "ZmFrZS1ub25jZQ==",
		}},
	}, http.StatusOK)
	rejected := client.do(http.MethodPost, "/api/v1/sync/account", map[string]any{
		"keychain": []any{map[string]any{
			"type": "passkey", "encryptedPayload": "eA==", "nonce": "eQ==",
		}},
	}, http.StatusForbidden)
	_ = rejected
	changes := client.do(http.MethodGet, "/api/v1/sync/changes?since=0", nil, http.StatusOK)
	if _, ok := changes["changes"]; !ok {
		t.Fatalf("sync changes missing changes key: %v", changes)
	}
	pushedID := "e2e-pushed-" + strings.ToLower(id.New())
	pushResult := client.do(http.MethodPost, "/api/v1/sync/push", map[string]any{
		"changes": []any{map[string]any{
			"kind": "idea", "id": pushedID, "operation": "create",
			"payload": map[string]any{"title": "Pushed idea", "content": "from sync"},
		}},
	}, http.StatusOK)
	if applied, _ := pushResult["applied"].(float64); applied != 1 {
		t.Fatalf("sync push applied = %v want 1 (%v)", pushResult["applied"], pushResult)
	}
	client.do(http.MethodGet, "/api/v1/ideas/"+pushedID, nil, http.StatusOK)

	// Realtime events.
	events := client.do(http.MethodGet, "/api/v1/realtime/events?since=0", nil, http.StatusOK)
	if events["events"] == nil {
		t.Fatalf("realtime events missing: %v", events)
	}

	// Trash list and restore.
	client.do(http.MethodDelete, "/api/v1/goals/"+goalID, nil, http.StatusOK)
	trash := client.doList(http.MethodGet, "/api/v1/trash", http.StatusOK)
	if len(trash) == 0 {
		t.Fatalf("expected trash entries")
	}
	client.do(http.MethodPost, "/api/v1/trash/restore", map[string]any{"kind": "goal", "id": goalID}, http.StatusOK)
	client.do(http.MethodGet, "/api/v1/goals/"+goalID, nil, http.StatusOK)

	// PAT creation and revocation.
	pat := client.do(http.MethodPost, "/api/v1/pats", map[string]any{
		"name": "E2E token", "scopes": []string{"notes:read", "profile:read"},
	}, http.StatusCreated)
	patToken := str(pat, "token")
	patID := str(pat, "id")
	if patToken == "" || patID == "" {
		t.Fatalf("pat response: %v", pat)
	}
	client.token = patToken
	client.do(http.MethodGet, "/api/v1/ideas?limit=1", nil, http.StatusOK)
	client.do(http.MethodPost, "/api/v1/ideas", map[string]any{"title": "no write"}, http.StatusForbidden)
	client.token = str(signup, "token")
	client.do(http.MethodDelete, "/api/v1/pats/"+patID, nil, http.StatusOK)

	// MCP tools/list and tools/call.
	client.token = ""
	mcpInit := client.do(http.MethodPost, "/mcp", map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "tools/list",
	}, http.StatusUnauthorized)
	_ = mcpInit
	client.token = str(signup, "token")
	tools := client.do(http.MethodPost, "/mcp", map[string]any{
		"jsonrpc": "2.0", "id": 2, "method": "tools/list",
	}, http.StatusOK)
	result := obj(tools, "result")
	if result == nil || result["tools"] == nil {
		t.Fatalf("mcp tools/list response: %v", tools)
	}
	mcpCall := client.do(http.MethodPost, "/mcp", map[string]any{
		"jsonrpc": "2.0", "id": 3, "method": "tools/call",
		"params": map[string]any{"name": "list_workspaces", "arguments": map[string]any{}},
	}, http.StatusOK)
	if obj(mcpCall, "result") == nil {
		t.Fatalf("mcp tools/call response: %v", mcpCall)
	}

	// Objects aggregate + export.
	objects := client.doList(http.MethodGet, "/api/v1/objects?limit=50", http.StatusOK)
	if len(objects) == 0 {
		t.Fatalf("objects aggregate empty")
	}
	exported := client.do(http.MethodGet, "/api/v1/export", nil, http.StatusOK)
	if exported["ideas"] == nil {
		t.Fatalf("export missing ideas: %v", exported)
	}

	// Outbox worker flow execution.
	processed, err := application.ProcessNextOutboxJob(context.Background())
	if err != nil {
		t.Fatalf("process outbox job: %v", err)
	}
	if !processed {
		t.Log("no outbox job pending")
	}

	// Invalid token and missing resource.
	client.token = "invalid"
	client.do(http.MethodGet, "/api/v1/me", nil, http.StatusUnauthorized)
	client.token = str(signup, "token")
	client.do(http.MethodGet, "/api/v1/ideas/does-not-exist", nil, http.StatusNotFound)
}
