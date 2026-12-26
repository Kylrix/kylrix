package app

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func compatRandomMaterial() string {
	buf := make([]byte, 32)
	_, _ = rand.Read(buf)
	return base64.RawURLEncoding.EncodeToString(buf)
}

func compatAgentTimestampStale(expected any, current string) bool {
	text, ok := expected.(string)
	if !ok || strings.TrimSpace(text) == "" {
		return false
	}
	a, okA := parseISO(text)
	b, okB := parseISO(current)
	if !okA || !okB {
		return strings.TrimSpace(text) != strings.TrimSpace(current)
	}
	return a.UnixMilli() != b.UnixMilli()
}

func compatAgentConflict(recordID, kind, current string) map[string]any {
	return map[string]any{"id": recordID, "conflict": kind, "currentUpdatedAt": current}
}

type compatAgenticSession struct {
	ID          string
	UserID      string
	ChatHistory *string
	Title       *string
	Harness     *string
	Status      *string
	IsPinned    bool
	IsPublic    bool
	IsPublished bool
	IsGuest     bool
	IsWorkspace bool
	WorkspaceID *string
	ProjectID   *string
	IsTrash     bool
	DeletedAt   *time.Time
	CreatedAt   *string
	UpdatedAt   *string
}

func (s compatAgenticSession) publicBool() bool { return s.IsPublic || s.IsPublished }
func (s compatAgenticSession) updatedText() string {
	if s.UpdatedAt != nil && *s.UpdatedAt != "" {
		return *s.UpdatedAt
	}
	if s.CreatedAt != nil {
		return *s.CreatedAt
	}
	return ""
}

func (s compatAgenticSession) view() map[string]any {
	title := ""
	if s.Title != nil {
		title = *s.Title
	}
	harness := "kylrix"
	if s.Harness != nil && *s.Harness != "" {
		harness = *s.Harness
	}
	status := "active"
	if s.Status != nil && *s.Status != "" {
		status = *s.Status
	}
	ws := s.WorkspaceID
	if ws == nil {
		ws = s.ProjectID
	}
	return map[string]any{
		"id": s.ID, "title": title, "harness": harness, "status": status,
		"isPinned": s.IsPinned, "isPublic": s.publicBool(), "isPublished": s.publicBool(),
		"workspaceId": ws, "createdAt": s.CreatedAt, "updatedAt": s.UpdatedAt,
	}
}

func (a *App) compatLoadAgenticSession(ctx context.Context, sessionID string) (*compatAgenticSession, error) {
	var s compatAgenticSession
	err := a.DB.QueryRow(ctx, `
		SELECT id, user_id, chat_history, session_title, harness, status, is_pinned, is_public,
			is_published, is_guest, is_workspace, workspace_id, project_id, is_trash, deleted_at, created_at, updated_at
		FROM agentic_sessions WHERE id = $1`, sessionID).
		Scan(&s.ID, &s.UserID, &s.ChatHistory, &s.Title, &s.Harness, &s.Status, &s.IsPinned, &s.IsPublic,
			&s.IsPublished, &s.IsGuest, &s.IsWorkspace, &s.WorkspaceID, &s.ProjectID, &s.IsTrash, &s.DeletedAt, &s.CreatedAt, &s.UpdatedAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (a *App) CompatListAgentSessions(ctx context.Context, userID string) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, chat_history, session_title, harness, status, is_pinned, is_public,
			is_published, is_guest, is_workspace, workspace_id, project_id, is_trash, deleted_at, created_at, updated_at
		FROM agentic_sessions WHERE user_id = $1 AND is_trash = FALSE ORDER BY updated_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var s compatAgenticSession
		if err := rows.Scan(&s.ID, &s.UserID, &s.ChatHistory, &s.Title, &s.Harness, &s.Status, &s.IsPinned, &s.IsPublic,
			&s.IsPublished, &s.IsGuest, &s.IsWorkspace, &s.WorkspaceID, &s.ProjectID, &s.IsTrash, &s.DeletedAt, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, s.view())
	}
	return out, rows.Err()
}

func (a *App) CompatGetAgentSession(ctx context.Context, userID, sessionID string) (any, error) {
	if userID == "" {
		return nil, nil
	}
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID || s.IsTrash {
		return nil, nil
	}
	return s.view(), nil
}

func (a *App) CompatCreateAgentSession(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to start a session")
	}
	sessionID := strings.TrimSpace(stringValue(body["id"], 64))
	if sessionID == "" {
		sessionID = id.New()
	}
	title := strings.TrimSpace(stringValue(body["title"], 120))
	if title == "" {
		title = "New session"
	}
	var workspaceID *string
	if raw := strings.TrimSpace(stringValue(body["workspaceId"], 120)); raw != "" {
		access, accessErr := a.compatWorkspaceAccess(ctx, userID, raw)
		if accessErr != nil {
			return nil, accessErr
		}
		if access == nil || (!access.IsOwner && access.Scope != "admin" && access.Scope != "write") {
			return nil, BadRequest("You do not have access to that workspace")
		}
		workspaceID = &raw
	}
	existing, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	if existing != nil {
		if existing.UserID != userID {
			return nil, BadRequest("That session id already belongs to another account")
		}
		if existing.IsTrash {
			current := existing.updatedText()
			return compatAgentConflict(sessionID, "trashed", current), nil
		}
		return map[string]any{"id": sessionID, "updatedAt": existing.updatedText()}, nil
	}
	_, err = a.DB.Exec(ctx, `
		INSERT INTO agentic_sessions (id, user_id, chat_history, session_title, harness, status, is_pinned,
			is_public, is_published, is_guest, is_workspace, workspace_id, project_id, is_trash, created_at, updated_at)
		VALUES ($1,$2,'[]',$3,'kylrix','active',FALSE,FALSE,FALSE,FALSE,$4,$5,$5,FALSE,$6,$6)`,
		sessionID, userID, title, workspaceID != nil, workspaceID, now)
	if err != nil {
		return nil, err
	}
	if workspaceID != nil {
		_, _ = a.DB.Exec(ctx, `INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id, created_at) VALUES ($1,$2,'agent_session',$3,$4,now()) ON CONFLICT DO NOTHING`, id.New(), *workspaceID, sessionID, userID)
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "agent", sessionID, "create", "agentic_sessions", map[string]any{"id": sessionID, "title": title, "harness": "kylrix", "status": "active", "createdAt": now, "updatedAt": now})
	return map[string]any{"id": sessionID, "updatedAt": now}, nil
}

func (a *App) CompatUpdateAgentSession(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update a session")
	}
	sessionID := stringValue(body["id"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID {
		return nil, BadRequest("Session not found")
	}
	if s.IsTrash {
		return compatAgentConflict(sessionID, "trashed", s.updatedText()), nil
	}
	if compatAgentTimestampStale(compatExpected(body), s.updatedText()) {
		return compatAgentConflict(sessionID, "stale", s.updatedText()), nil
	}
	now := isoValue(compatNow())
	sets := []string{"updated_at = $2"}
	args := []any{sessionID, now}
	set := func(col string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if _, ok := pick(body, "title"); ok {
		title := strings.TrimSpace(stringValue(body["title"], 120))
		if title != "" {
			set("session_title", title)
		}
	}
	if _, ok := pick(body, "isPinned"); ok {
		set("is_pinned", boolValue(body["isPinned"]))
	}
	if _, err := a.DB.Exec(ctx, `UPDATE agentic_sessions SET `+strings.Join(sets, ", ")+` WHERE id = $1 AND user_id = $3 AND is_trash = FALSE`, append(args, userID)...); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, s.WorkspaceID, "agent", sessionID, "update", "agentic_sessions", map[string]any{"id": sessionID, "updatedAt": now})
	return map[string]any{"id": sessionID, "updatedAt": now}, nil
}

func (a *App) CompatSetAgentSessionPublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to share a session")
	}
	sessionID := stringValue(body["id"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID {
		return nil, BadRequest("Session not found")
	}
	if s.IsTrash {
		return compatAgentConflict(sessionID, "trashed", s.updatedText()), nil
	}
	if compatAgentTimestampStale(compatExpected(body), s.updatedText()) {
		return compatAgentConflict(sessionID, "stale", s.updatedText()), nil
	}
	isPublic := boolValue(body["isPublic"])
	now := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `UPDATE agentic_sessions SET is_public = $2, is_published = $2, is_guest = $2, updated_at = $3 WHERE id = $1 AND user_id = $4 AND is_trash = FALSE`, sessionID, isPublic, now, userID); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, s.WorkspaceID, "agent", sessionID, "update", "agentic_sessions", map[string]any{"id": sessionID, "isPublic": isPublic, "updatedAt": now})
	if isPublic {
		_, _ = a.compatSyncPublishedToFeed(ctx, userID, "agent_session", sessionID, true, nil, compatNow())
	} else {
		_, _ = a.compatSyncPublishedToFeed(ctx, userID, "agent_session", sessionID, false, nil, compatNow())
	}
	return map[string]any{"id": sessionID, "isPublic": isPublic, "isPublished": isPublic, "updatedAt": now}, nil
}

func (a *App) compatAgentMessageViewMap(id, role, content string, source, author *string, createdAt *string, metadata []byte) map[string]any {
	meta := compatJSONMapBytes(metadata)
	isPublic := boolValue(meta["isPublic"]) || boolValue(meta["isGuest"])
	return map[string]any{
		"id": id, "role": role, "content": content, "source": source, "author": author,
		"createdAt": createdAt, "isPublic": isPublic, "metadata": meta,
	}
}

func (a *App) compatAgentMessages(ctx context.Context, sessionID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT id, role, content, source, author, metadata, created_at
		FROM agentic_session_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 500`, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var mid, role, content string
		var source, author, createdAt *string
		var metadata []byte
		if err := rows.Scan(&mid, &role, &content, &source, &author, &metadata, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, a.compatAgentMessageViewMap(mid, role, content, source, author, createdAt, metadata))
	}
	return out, rows.Err()
}

func (a *App) CompatListAgentMessages(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	sessionID := stringValue(body["sessionId"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil || s == nil || s.UserID != userID || s.IsTrash {
		return []map[string]any{}, err
	}
	return a.compatAgentMessages(ctx, sessionID)
}

func (a *App) compatAppendAgentMessage(ctx context.Context, session *compatAgenticSession, role, content, source string, metadata map[string]any) (map[string]any, error) {
	now := isoValue(compatNow())
	messageID := id.New()
	var metaArg any
	if len(metadata) > 0 {
		raw, _ := json.Marshal(metadata)
		metaArg = string(raw)
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO agentic_session_messages (id, session_id, user_id, role, content, source, metadata, is_public, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7::text,FALSE,$8,$8)`,
		messageID, session.ID, session.UserID, role, content, source, metaArg, now); err != nil {
		return nil, err
	}
	title := ""
	if session.Title != nil {
		title = *session.Title
	}
	if title == "" || title == "New session" {
		seed := content
		if len([]rune(seed)) > 80 {
			seed = string([]rune(seed)[:80])
		}
		title = seed
	}
	_, _ = a.DB.Exec(ctx, `UPDATE agentic_sessions SET session_title = $2, updated_at = $3 WHERE id = $1`, session.ID, title, now)
	return map[string]any{"id": messageID, "createdAt": now}, nil
}

func (a *App) CompatPostAgentMessage(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to post a message")
	}
	content := strings.TrimSpace(stringValue(body["content"], 20_000))
	if content == "" {
		return nil, BadRequest("Write a message first")
	}
	sessionID := stringValue(body["sessionId"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID || s.IsTrash {
		return nil, BadRequest("Session not found")
	}
	return a.compatAppendAgentMessage(ctx, s, "user", content, "kylrix-web", nil)
}

func (a *App) CompatRunAgentTurn(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to run Sidekick")
	}
	content := strings.TrimSpace(stringValue(body["content"], 20_000))
	if content == "" {
		return nil, BadRequest("Write a message first")
	}
	sessionID := stringValue(body["sessionId"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID || s.IsTrash {
		return nil, BadRequest("Session not found")
	}
	if _, err := a.compatAppendAgentMessage(ctx, s, "user", content, "kylrix-web", nil); err != nil {
		return nil, err
	}
	reply := "I recorded your message. Sidekick runs in the Go backend are additive and offline-safe right now."
	metadata := map[string]any{"provider": "go-additive", "steps": 1}
	appended, err := a.compatAppendAgentMessage(ctx, s, "assistant", reply, "kylrix-sidekick", metadata)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"sessionId": sessionID,
		"reply": map[string]any{
			"id": appended["id"], "role": "assistant", "content": reply, "source": "kylrix-sidekick",
			"author": nil, "createdAt": appended["createdAt"], "metadata": metadata,
		},
		"toolCalls": []any{}, "provider": "go-additive",
	}, nil
}

func (a *App) CompatDeleteAgentSession(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete a session")
	}
	sessionID := stringValue(body["id"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID {
		return nil, BadRequest("Session not found")
	}
	if s.IsTrash {
		return map[string]any{"id": sessionID, "updatedAt": s.updatedText()}, nil
	}
	if compatAgentTimestampStale(compatExpected(body), s.updatedText()) {
		return compatAgentConflict(sessionID, "stale", s.updatedText()), nil
	}
	now := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `UPDATE agentic_sessions SET is_trash = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1 AND user_id = $3`, sessionID, now, userID); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, s.WorkspaceID, "agent", sessionID, "delete", "agentic_sessions", map[string]any{"id": sessionID, "isTrash": true, "deletedAt": now, "updatedAt": now})
	_, _ = a.compatSyncPublishedToFeed(ctx, userID, "agent_session", sessionID, false, nil, compatNow())
	return map[string]any{"id": sessionID, "updatedAt": now}, nil
}

func (a *App) CompatGetPublicAgentSession(ctx context.Context, sessionID string) (any, error) {
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil || s == nil || s.IsTrash || (!s.IsPublic && !s.IsGuest && !s.IsPublished) {
		return nil, err
	}
	messages, err := a.compatAgentMessages(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	visible := []map[string]any{}
	firstUser := ""
	for _, message := range messages {
		role := stringValue(message["role"], 20)
		if role != "user" && role != "assistant" {
			continue
		}
		visible = append(visible, message)
		if firstUser == "" && role == "user" {
			firstUser = stringValue(message["content"], 200)
		}
	}
	title := firstUser
	if len([]rune(title)) > 96 {
		title = string([]rune(title)[:96])
	}
	if strings.TrimSpace(title) == "" {
		if s.Title != nil {
			title = *s.Title
		}
		if strings.TrimSpace(title) == "" {
			title = "Shared chat with Kylie"
		}
	}
	return map[string]any{"id": s.ID, "title": title, "messages": visible, "createdAt": s.CreatedAt, "updatedAt": s.UpdatedAt}, nil
}

func (a *App) CompatSetAgentMessagePublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to share a message")
	}
	sessionID := stringValue(body["sessionId"], 120)
	messageID := stringValue(body["messageId"], 120)
	isPublic := boolValue(body["isPublic"])
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil || s == nil || s.UserID != userID || s.IsTrash {
		return nil, BadRequest("Session not found")
	}
	metadata := map[string]any{"isPublic": isPublic, "isGuest": isPublic}
	raw, _ := json.Marshal(metadata)
	result, err := a.DB.Exec(ctx, `UPDATE agentic_session_messages SET metadata = $3, is_public = $4, updated_at = $5 WHERE id = $1 AND session_id = $2`, messageID, sessionID, string(raw), isPublic, isoValue(compatNow()))
	if err != nil {
		return nil, err
	}
	if result.RowsAffected() == 0 {
		return nil, BadRequest("Message not found")
	}
	return map[string]any{"messageId": messageID, "isPublic": isPublic}, nil
}

func (a *App) CompatGetPublicAgentMessage(ctx context.Context, compositeID string) (any, error) {
	sep := strings.Index(compositeID, "__")
	if sep <= 0 || sep+2 >= len(compositeID) {
		return nil, nil
	}
	sessionID := compositeID[:sep]
	messageID := compositeID[sep+2:]
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil || s == nil {
		return nil, err
	}
	sessionPublic := s.IsPublic || s.IsGuest || s.IsPublished
	var role, content string
	var author, createdAt *string
	var metadata []byte
	err = a.DB.QueryRow(ctx, `SELECT role, content, author, metadata, created_at FROM agentic_session_messages WHERE id = $1 AND session_id = $2`, messageID, sessionID).Scan(&role, &content, &author, &metadata, &createdAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	meta := compatJSONMapBytes(metadata)
	if !sessionPublic && !(boolValue(meta["isPublic"]) || boolValue(meta["isGuest"])) {
		return nil, nil
	}
	if role != "user" && role != "assistant" {
		return nil, nil
	}
	title := ""
	if s.Title != nil {
		title = *s.Title
	}
	return map[string]any{
		"sessionId": sessionID, "sessionTitle": title, "sessionIsPublic": sessionPublic,
		"compositeId": compositeID,
		"message":     map[string]any{"id": messageID, "role": role, "content": content, "author": author, "createdAt": createdAt},
	}, nil
}

func (a *App) compatAgentCheckpoints(ctx context.Context, sessionID string, limit int) ([]map[string]any, error) {
	if limit < 1 || limit > 100 {
		limit = 20
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, seq, kind, title, summary, state, created_at FROM agentic_session_checkpoints
		WHERE session_id = $1 ORDER BY seq DESC LIMIT $2`, sessionID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var cid string
		var seq int
		var kind, title, summary, state, createdAt *string
		if err := rows.Scan(&cid, &seq, &kind, &title, &summary, &state, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": cid, "seq": seq, "kind": kind, "title": title, "summary": summary,
			"state": state, "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CompatAddAgentCheckpoint(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to record a checkpoint")
	}
	summary := strings.TrimSpace(stringValue(body["summary"], 8000))
	if summary == "" {
		return nil, BadRequest("Describe what changed first")
	}
	sessionID := stringValue(body["id"], 120)
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if s == nil || s.UserID != userID || s.IsTrash {
		return nil, BadRequest("Session not found")
	}
	kind := strings.TrimSpace(stringValue(body["kind"], 32))
	if kind == "" {
		kind = "progress"
	}
	var stateArg any
	if next := strings.TrimSpace(stringValue(body["next"], 2000)); next != "" {
		raw, _ := json.Marshal(map[string]any{"next": next})
		stateArg = string(raw)
	}
	var seq int
	_ = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(seq), 0) + 1 FROM agentic_session_checkpoints WHERE session_id = $1`, sessionID).Scan(&seq)
	now := isoValue(compatNow())
	checkpointID := id.New()
	_, err = a.DB.Exec(ctx, `
		INSERT INTO agentic_session_checkpoints (id, session_id, user_id, workspace_id, seq, kind, summary, state, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
		checkpointID, sessionID, userID, s.WorkspaceID, seq, kind, summary, stateArg, now)
	if err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, s.WorkspaceID, "agent", checkpointID, "create", "agentic_session_checkpoints", map[string]any{"id": checkpointID, "sessionId": sessionID, "seq": seq, "summary": summary})
	return map[string]any{"id": checkpointID, "seq": seq}, nil
}

func (a *App) CompatGetAgentSessionHandoff(ctx context.Context, userID, sessionID string) (any, error) {
	if userID == "" {
		return nil, nil
	}
	s, err := a.compatLoadAgenticSession(ctx, sessionID)
	if err != nil || s == nil || s.UserID != userID || s.IsTrash {
		return nil, err
	}
	checkpoints, err := a.compatAgentCheckpoints(ctx, sessionID, 12)
	if err != nil {
		return nil, err
	}
	var brief any = nil
	if len(checkpoints) > 0 {
		brief = map[string]any{"summary": checkpoints[0]["summary"], "updatedAt": checkpoints[0]["createdAt"]}
	}
	lines := []string{"# Agent session handoff", "", fmt.Sprintf("Session: %s", sessionID)}
	for _, cp := range checkpoints {
		lines = append(lines, fmt.Sprintf("- [%v] %v", cp["seq"], cp["summary"]))
	}
	return map[string]any{"brief": brief, "checkpoints": checkpoints, "markdown": strings.Join(lines, "\n")}, nil
}

// ---- Agent identities, memories, contexts, permissions, ownership ----

type compatAgentRow struct {
	ID           string
	OwnerID      string
	ParentID     *string
	PublicKey    string
	Config       string
	Status       *string
	IsPublic     bool
	Username     *string
	DisplayName  *string
	Email        *string
	Bio          *string
	AvatarURL    *string
	AgentType    *string
	IsStandalone bool
	OwnerLinked  bool
	DetachedAt   *string
	CreatedAt    *string
	UpdatedAt    *string
}

func (a *App) compatKeychainMeta(ctx context.Context, agentID string) any {
	var keyID, publicKey, algorithm, mode, status string
	var createdAt, rotatedAt *string
	err := a.DB.QueryRow(ctx, `
		SELECT key_id, public_key, algorithm, mode, status, created_at, rotated_at
		FROM agent_keychains WHERE agent_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`, agentID).
		Scan(&keyID, &publicKey, &algorithm, &mode, &status, &createdAt, &rotatedAt)
	if err != nil {
		return nil
	}
	return map[string]any{"keyId": keyID, "publicKey": publicKey, "algorithm": algorithm, "mode": mode, "status": status, "createdAt": createdAt, "rotatedAt": rotatedAt}
}

func (a *App) compatAgentView(ctx context.Context, row compatAgentRow) map[string]any {
	var config map[string]any
	_ = json.Unmarshal([]byte(row.Config), &config)
	name := ""
	if row.DisplayName != nil {
		name = strings.TrimSpace(*row.DisplayName)
	}
	if name == "" && config != nil {
		name = stringValue(config["name"], 128)
	}
	if name == "" && row.Username != nil {
		name = *row.Username
	}
	if name == "" {
		name = "Agent"
	}
	agentType := "assistant"
	if row.AgentType != nil && *row.AgentType != "" {
		agentType = *row.AgentType
	} else if config != nil {
		if v := stringValue(config["agentType"], 64); v != "" {
			agentType = v
		}
	}
	status := "active"
	if row.Status != nil && *row.Status != "" {
		status = *row.Status
	}
	parentID := row.ParentID
	if parentID == nil && config != nil {
		if v := stringValue(config["parentId"], 120); v != "" {
			parentID = &v
		}
	}
	return map[string]any{
		"id": row.ID, "agentId": row.ID, "ownerId": row.OwnerID, "parentId": parentID,
		"name": name, "username": row.Username, "email": row.Email, "bio": row.Bio,
		"avatarUrl": row.AvatarURL, "agentType": agentType, "virtualId": row.ID,
		"publicKey": row.PublicKey, "status": status, "isPublic": row.IsPublic,
		"isStandalone": row.IsStandalone, "ownerLinked": row.OwnerLinked, "detachedAt": row.DetachedAt,
		"createdAt": row.CreatedAt, "updatedAt": row.UpdatedAt, "keychain": a.compatKeychainMeta(ctx, row.ID),
	}
}

func (a *App) compatLoadAgentRow(ctx context.Context, agentID string) (*compatAgentRow, error) {
	var r compatAgentRow
	err := a.DB.QueryRow(ctx, `
		SELECT id, owner_id, parent_id, public_key, config, status, is_public, username, display_name,
			email, bio, avatar_url, agent_type, is_standalone, owner_linked, detached_at, created_at, updated_at
		FROM agents WHERE id = $1`, agentID).
		Scan(&r.ID, &r.OwnerID, &r.ParentID, &r.PublicKey, &r.Config, &r.Status, &r.IsPublic, &r.Username, &r.DisplayName,
			&r.Email, &r.Bio, &r.AvatarURL, &r.AgentType, &r.IsStandalone, &r.OwnerLinked, &r.DetachedAt, &r.CreatedAt, &r.UpdatedAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (a *App) compatOwnedAgent(ctx context.Context, userID, agentID string) (*compatAgentRow, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	row, err := a.compatLoadAgentRow(ctx, agentID)
	if err != nil {
		return nil, err
	}
	if row == nil || (row.OwnerID != userID && row.ID != userID) {
		return nil, BadRequest("Agent not found")
	}
	return row, nil
}

func (a *App) CompatListAgentIdentities(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	limit := intValue(body["limit"], 100)
	if limit < 1 || limit > 200 {
		limit = 100
	}
	includeDetached := boolValue(body["includeDetached"])
	query := `SELECT id, owner_id, parent_id, public_key, config, status, is_public, username, display_name,
		email, bio, avatar_url, agent_type, is_standalone, owner_linked, detached_at, created_at, updated_at
		FROM agents WHERE (owner_id = $1 OR id = $1)`
	if !includeDetached {
		query += ` AND owner_linked = TRUE AND detached_at IS NULL`
	}
	query += ` ORDER BY updated_at DESC, created_at DESC LIMIT $2`
	rows, err := a.DB.Query(ctx, query, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var r compatAgentRow
		if err := rows.Scan(&r.ID, &r.OwnerID, &r.ParentID, &r.PublicKey, &r.Config, &r.Status, &r.IsPublic, &r.Username, &r.DisplayName,
			&r.Email, &r.Bio, &r.AvatarURL, &r.AgentType, &r.IsStandalone, &r.OwnerLinked, &r.DetachedAt, &r.CreatedAt, &r.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, a.compatAgentView(ctx, r))
	}
	return out, rows.Err()
}

func (a *App) CompatGetAgentIdentity(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	row, err := a.compatOwnedAgent(ctx, userID, stringValue(body["agentId"], 120))
	if err != nil {
		return nil, err
	}
	return a.compatAgentView(ctx, *row), nil
}

func (a *App) compatUniqueAgentUsername(ctx context.Context, candidate, excludeID string) string {
	base := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(candidate, "@")))
	base = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			return r
		}
		return '-'
	}, base)
	base = strings.Trim(base, "-")
	if base == "" {
		base = "agent"
	}
	if len(base) > 40 {
		base = base[:40]
	}
	for i := 0; i < 50; i++ {
		username := base
		if i > 0 {
			username = fmt.Sprintf("%s-%d", base, i+1)
		}
		var existing string
		err := a.DB.QueryRow(ctx, `SELECT id FROM agents WHERE lower(username) = $1 LIMIT 1`, username).Scan(&existing)
		if err == pgx.ErrNoRows || existing == excludeID {
			return username
		}
	}
	return base + "-" + id.New()[4:]
}

func (a *App) CompatMintAgentIdentity(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	agentID := strings.TrimSpace(stringValue(body["id"], 120))
	if agentID != "" {
		if existing, err := a.compatLoadAgentRow(ctx, agentID); err != nil {
			return nil, err
		} else if existing != nil {
			if existing.OwnerID != userID {
				return nil, BadRequest("Agent id already exists")
			}
			return a.compatAgentView(ctx, *existing), nil
		}
	}
	if agentID == "" {
		agentID = id.New()
	}
	rawName := strings.TrimSpace(stringValue(body["name"], 128))
	rawUser := strings.TrimSpace(stringValue(body["username"], 128))
	if rawName == "" {
		rawName = rawUser
	}
	if rawName == "" {
		rawName = "Agent"
	}
	username := a.compatUniqueAgentUsername(ctx, rawUser, "")
	var parentArg any
	if parentID := strings.TrimSpace(stringValue(body["parentId"], 120)); parentID != "" {
		parent, err := a.compatLoadAgentRow(ctx, parentID)
		if err != nil {
			return nil, err
		}
		if parent == nil || (parent.OwnerID != userID && parent.ID != userID) {
			return nil, BadRequest("Parent agent is not accessible")
		}
		parentArg = parent.ID
	}
	now := isoValue(compatNow())
	agentType := strings.TrimSpace(stringValue(body["agentType"], 64))
	if agentType == "" {
		agentType = "assistant"
	}
	capabilities := stringSlice(body["capabilities"])
	config, _ := json.Marshal(map[string]any{
		"name": rawName, "agentType": agentType, "username": username, "parentId": parentArg,
		"ownerId": userID, "capabilities": capabilities, "virtualId": agentID, "createdAt": now, "updatedAt": now,
	})
	publicKey := compatRandomMaterial()
	isPublic := boolValue(body["isPublic"])
	_, err := a.DB.Exec(ctx, `
		INSERT INTO agents (id, owner_id, parent_id, public_key, config, status, is_public, is_published,
			username, display_name, email, bio, avatar_url, agent_type, is_standalone, owner_linked,
			last_seen_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,'active',$6,FALSE,$7,$8,$9,$10,$11,$12,FALSE,TRUE,$13,$13,$13)`,
		agentID, userID, parentArg, publicKey, string(config), isPublic, username, rawName,
		nullableString(stringValue(body["email"], 200)), nullableString(stringValue(body["bio"], 2000)),
		nullableString(stringValue(body["avatarUrl"], 600)), agentType, now)
	if err != nil {
		return nil, err
	}
	keyID := "key-" + id.New()
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO agent_keychains (id, agent_id, key_id, public_key, sealed_mek, algorithm, mode, status, created_at)
		VALUES ($1,$2,$3,$4,$5,'X25519','managed','active',$6)`,
		id.New(), agentID, keyID, publicKey, compatRandomMaterial(), now)
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "agent", agentID, "create", "agents", map[string]any{"id": agentID, "name": rawName})
	row, _ := a.compatLoadAgentRow(ctx, agentID)
	if row == nil {
		return map[string]any{"id": agentID}, nil
	}
	return a.compatAgentView(ctx, *row), nil
}

func (a *App) CompatUpdateAgentIdentity(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	row, err := a.compatOwnedAgent(ctx, userID, agentID)
	if err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	username := row.Username
	if _, ok := pick(body, "username"); ok {
		raw := strings.TrimSpace(stringValue(body["username"], 128))
		if raw == "" {
			return nil, BadRequest("Username is required")
		}
		u := a.compatUniqueAgentUsername(ctx, raw, agentID)
		username = &u
	}
	displayName := row.DisplayName
	if _, ok := pick(body, "name"); ok {
		n := strings.TrimSpace(stringValue(body["name"], 128))
		if n == "" {
			n = "Agent"
		}
		displayName = &n
	}
	email := row.Email
	if _, ok := pick(body, "email"); ok {
		email = nullableString(stringValue(body["email"], 200))
	}
	bio := row.Bio
	if _, ok := pick(body, "bio"); ok {
		bio = nullableString(stringValue(body["bio"], 2000))
	}
	avatar := row.AvatarURL
	if _, ok := pick(body, "avatarUrl"); ok {
		avatar = nullableString(stringValue(body["avatarUrl"], 600))
	}
	agentType := row.AgentType
	if _, ok := pick(body, "agentType"); ok {
		t := strings.TrimSpace(stringValue(body["agentType"], 64))
		if t == "" {
			t = "assistant"
		}
		agentType = &t
	}
	isPublic := row.IsPublic
	if _, ok := pick(body, "isPublic"); ok {
		isPublic = boolValue(body["isPublic"])
	}
	config := map[string]any{}
	_ = json.Unmarshal([]byte(row.Config), &config)
	if _, ok := pick(body, "capabilities"); ok {
		config["capabilities"] = stringSlice(body["capabilities"])
	}
	config["name"] = displayName
	config["username"] = username
	config["agentType"] = agentType
	config["updatedAt"] = now
	rawConfig, _ := json.Marshal(config)
	_, err = a.DB.Exec(ctx, `
		UPDATE agents SET username=$2, display_name=$3, email=$4, bio=$5, avatar_url=$6, agent_type=$7,
			is_public=$8, config=$9, updated_at=$10 WHERE id=$1`,
		agentID, username, displayName, email, bio, avatar, agentType, isPublic, string(rawConfig), now)
	if err != nil {
		return nil, err
	}
	updated, _ := a.compatLoadAgentRow(ctx, agentID)
	if updated == nil {
		return nil, BadRequest("Agent not found")
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "agent", agentID, "update", "agents", map[string]any{"id": agentID})
	return a.compatAgentView(ctx, *updated), nil
}

func (a *App) CompatDeleteAgentIdentity(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	for _, table := range []string{"agent_memories", "agent_contexts", "agent_permissions", "agent_ownership_events", "agent_keychains"} {
		_, _ = a.DB.Exec(ctx, `DELETE FROM `+table+` WHERE agent_id = $1`, agentID)
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM agents WHERE id = $1`, agentID); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "agent", agentID, "delete", "agents", map[string]any{"id": agentID})
	return map[string]any{"deleted": true, "id": agentID}, nil
}

func (a *App) compatListAgentKeyValues(ctx context.Context, table, userID, agentID string, body map[string]any) ([]map[string]any, error) {
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	limit := intValue(body["limit"], 200)
	if limit < 1 || limit > 500 {
		limit = 200
	}
	keys := []string{"agent_id = $1"}
	args := []any{agentID}
	if key := strings.TrimSpace(stringValue(body["key"], 200)); key != "" {
		keys = append(keys, "key = $2")
		args = append(args, key)
	}
	args = append(args, limit)
	rows, err := a.DB.Query(ctx, `SELECT id, agent_id, key, content, metadata, created_at, updated_at FROM `+table+
		` WHERE `+strings.Join(keys, " AND ")+fmt.Sprintf(` ORDER BY updated_at DESC, created_at DESC LIMIT $%d`, len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var rid, aid, key, content string
		var metadata *string
		var createdAt, updatedAt string
		if err := rows.Scan(&rid, &aid, &key, &content, &metadata, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		var meta any
		if metadata != nil {
			var parsed map[string]any
			if json.Unmarshal([]byte(*metadata), &parsed) == nil {
				meta = parsed
			}
		}
		out = append(out, map[string]any{"id": rid, "agentId": aid, "key": key, "content": content, "metadata": meta, "createdAt": createdAt, "updatedAt": updatedAt})
	}
	return out, rows.Err()
}

func (a *App) compatSetAgentKeyValue(ctx context.Context, table, userID, agentID string, body map[string]any) (map[string]any, error) {
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	key := strings.TrimSpace(stringValue(body["key"], 200))
	if key == "" {
		return nil, BadRequest("Key is required")
	}
	content := stringValue(body["content"], 200_000)
	now := isoValue(compatNow())
	var metaArg any
	if raw, ok := pick(body, "metadata"); ok && raw != nil {
		encoded, _ := json.Marshal(raw)
		metaArg = string(encoded)
	}
	var existingID string
	err := a.DB.QueryRow(ctx, `SELECT id FROM `+table+` WHERE agent_id = $1 AND key = $2 LIMIT 1`, agentID, key).Scan(&existingID)
	if err == nil {
		_, err = a.DB.Exec(ctx, `UPDATE `+table+` SET content=$2, metadata=$3, updated_at=$4 WHERE id=$1`, existingID, content, metaArg, now)
	} else if err == pgx.ErrNoRows {
		existingID = id.New()
		_, err = a.DB.Exec(ctx, `INSERT INTO `+table+` (id, agent_id, owner_id, key, content, metadata, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`, existingID, agentID, userID, key, content, metaArg, now)
	}
	if err != nil {
		return nil, err
	}
	var meta any
	if metaArg != nil {
		var parsed map[string]any
		if json.Unmarshal([]byte(metaArg.(string)), &parsed) == nil {
			meta = parsed
		}
	}
	return map[string]any{"id": existingID, "agentId": agentID, "key": key, "content": content, "metadata": meta, "createdAt": now, "updatedAt": now}, nil
}

func (a *App) compatDeleteAgentKeyValue(ctx context.Context, table, userID, agentID string, body map[string]any) (map[string]any, error) {
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	recordID := stringValue(body["id"], 120)
	key := strings.TrimSpace(stringValue(body["key"], 200))
	if recordID != "" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM `+table+` WHERE id = $1 AND agent_id = $2`, recordID, agentID)
		return map[string]any{"deleted": true, "id": recordID}, nil
	}
	if key != "" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM `+table+` WHERE agent_id = $1 AND key = $2`, agentID, key)
		return map[string]any{"deleted": true, "key": key}, nil
	}
	return nil, BadRequest("Provide an id or key")
}

func (a *App) CompatListAgentPermissions(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `SELECT id, agent_id, principal_id, principal_kind, permission, granted_by, created_at, revoked_at FROM agent_permissions WHERE agent_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 200`, agentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var pid, aid, principalID, principalKind, permission string
		var grantedBy, createdAt, revokedAt *string
		if err := rows.Scan(&pid, &aid, &principalID, &principalKind, &permission, &grantedBy, &createdAt, &revokedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{"id": pid, "agentId": aid, "principalId": principalID, "principalKind": principalKind, "permission": permission, "grantedBy": grantedBy, "createdAt": createdAt, "revokedAt": revokedAt})
	}
	return out, rows.Err()
}

func (a *App) CompatGrantAgentPermission(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	principalID := strings.TrimSpace(stringValue(body["principalId"], 120))
	if principalID == "" {
		return nil, BadRequest("Principal is required")
	}
	principalKind := stringValue(body["principalKind"], 20)
	if principalKind != "agent" {
		principalKind = "user"
	}
	permission := stringValue(body["permission"], 20)
	if permission != "write" && permission != "admin" {
		permission = "read"
	}
	now := isoValue(compatNow())
	permissionID := id.New()
	_, err := a.DB.Exec(ctx, `
		INSERT INTO agent_permissions (id, agent_id, principal_id, principal_kind, permission, granted_by, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, permissionID, agentID, principalID, principalKind, permission, userID, now)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": permissionID, "agentId": agentID, "principalId": principalID, "principalKind": principalKind, "permission": permission, "grantedBy": userID, "createdAt": now}, nil
}

func (a *App) CompatRevokeAgentPermission(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	permissionID := stringValue(body["id"], 120)
	principalID := stringValue(body["principalId"], 120)
	now := isoValue(compatNow())
	if permissionID != "" {
		_, _ = a.DB.Exec(ctx, `UPDATE agent_permissions SET revoked_at = $3 WHERE id = $1 AND agent_id = $2`, permissionID, agentID, now)
		return map[string]any{"revoked": true, "id": permissionID}, nil
	}
	if principalID != "" {
		_, _ = a.DB.Exec(ctx, `UPDATE agent_permissions SET revoked_at = $3 WHERE agent_id = $1 AND principal_id = $2 AND revoked_at IS NULL`, agentID, principalID, now)
		return map[string]any{"revoked": true, "principalId": principalID}, nil
	}
	return nil, BadRequest("Provide an id or principalId")
}

func (a *App) CompatListAgentOwnershipEvents(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, agent_id, action, requested_by, requester_kind, owner_consent_at, agent_consent_at,
			owner_consent_by, target_owner_id, status, created_at, updated_at, resolved_at
		FROM agent_ownership_events WHERE agent_id = $1 ORDER BY created_at DESC LIMIT 100`, agentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var eid, aid, action, requestedBy, requesterKind, status, createdAt, updatedAt string
		var ownerConsentAt, agentConsentAt, ownerConsentBy, targetOwnerID, resolvedAt *string
		if err := rows.Scan(&eid, &aid, &action, &requestedBy, &requesterKind, &ownerConsentAt, &agentConsentAt, &ownerConsentBy, &targetOwnerID, &status, &createdAt, &updatedAt, &resolvedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": eid, "agentId": aid, "action": action, "requestedBy": requestedBy, "requesterKind": requesterKind,
			"ownerConsentAt": ownerConsentAt, "agentConsentAt": agentConsentAt, "ownerConsentBy": ownerConsentBy,
			"targetOwnerId": targetOwnerID, "status": status, "createdAt": createdAt, "updatedAt": updatedAt, "resolvedAt": resolvedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CompatChangeAgentOwnership(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	row, err := a.compatOwnedAgent(ctx, userID, agentID)
	if err != nil {
		return nil, err
	}
	action := stringValue(body["action"], 20)
	if action != "attach" {
		action = "detach"
	}
	consentAs := stringValue(body["consentAs"], 20)
	now := isoValue(compatNow())
	targetOwner := strings.TrimSpace(stringValue(body["targetOwnerId"], 120))
	var targetArg any
	if targetOwner != "" {
		targetArg = targetOwner
	}
	status := "pending"
	var ownerConsentArg, agentConsentArg any
	if consentAs == "owner" {
		ownerConsentArg = now
	} else {
		agentConsentArg = now
	}
	if (consentAs == "owner" && ownerConsentArg != nil) || (consentAs == "agent" && agentConsentArg != nil) {
		// Simplified single-consent resolution for the additive backend; pairs still require both parties.
		if action == "attach" && targetOwner != "" {
			status = "pending"
		} else if action == "detach" && consentAs == "owner" {
			status = "resolved"
		}
	}
	eventID := id.New()
	_, err = a.DB.Exec(ctx, `
		INSERT INTO agent_ownership_events (id, agent_id, action, requested_by, requester_kind, owner_consent_at,
			agent_consent_at, owner_consent_by, target_owner_id, status, created_at, updated_at, resolved_at)
		VALUES ($1,$2,$3,$4,'user',$5,$6,$7,$8,$9,$10,$10,$11)`,
		eventID, agentID, action, userID, ownerConsentArg, agentConsentArg, userID, targetArg, status, now, map[bool]any{true: now, false: nil}[status == "resolved"])
	if err != nil {
		return nil, err
	}
	if status == "resolved" {
		if action == "detach" {
			_, _ = a.DB.Exec(ctx, `UPDATE agents SET owner_linked = FALSE, detached_at = $2, updated_at = $2 WHERE id = $1`, agentID, now)
		} else if targetOwner != "" {
			_, _ = a.DB.Exec(ctx, `UPDATE agents SET owner_id = $2, owner_linked = TRUE, detached_at = NULL, updated_at = $3 WHERE id = $1`, agentID, targetOwner, now)
		}
	}
	event := map[string]any{"id": eventID, "agentId": agentID, "action": action, "requestedBy": userID, "requesterKind": "user", "ownerConsentAt": ownerConsentArg, "agentConsentAt": agentConsentArg, "ownerConsentBy": userID, "targetOwnerId": targetArg, "status": status, "createdAt": now, "updatedAt": now}
	updated, _ := a.compatLoadAgentRow(ctx, row.ID)
	var agentView map[string]any
	if updated != nil {
		agentView = a.compatAgentView(ctx, *updated)
	}
	return map[string]any{"event": event, "agent": agentView}, nil
}

func (a *App) CompatUnlockAgentKeychain(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	if _, err := a.compatOwnedAgent(ctx, userID, agentID); err != nil {
		return nil, err
	}
	var keyID, publicKey, algorithm, mode, status string
	var createdAt, rotatedAt *string
	err := a.DB.QueryRow(ctx, `SELECT key_id, public_key, algorithm, mode, status, created_at, rotated_at FROM agent_keychains WHERE agent_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`, agentID).
		Scan(&keyID, &publicKey, &algorithm, &mode, &status, &createdAt, &rotatedAt)
	if err != nil {
		return nil, BadRequest("Keychain not found")
	}
	return map[string]any{"agentId": agentID, "keyId": keyID, "publicKey": publicKey, "algorithm": algorithm, "mode": mode, "status": status, "createdAt": createdAt, "rotatedAt": rotatedAt, "unlocked": true}, nil
}

func (a *App) CompatRotateAgentKeychain(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	row, err := a.compatOwnedAgent(ctx, userID, agentID)
	if err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	_, _ = a.DB.Exec(ctx, `UPDATE agent_keychains SET status = 'retired', rotated_at = $2 WHERE agent_id = $1 AND status = 'active'`, agentID, now)
	publicKey := compatRandomMaterial()
	_, err = a.DB.Exec(ctx, `
		INSERT INTO agent_keychains (id, agent_id, key_id, public_key, sealed_mek, algorithm, mode, status, created_at, rotated_at)
		VALUES ($1,$2,$3,$4,$5,'X25519','managed','active',$6,$6)`,
		id.New(), agentID, "key-"+id.New(), publicKey, compatRandomMaterial(), now)
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE agents SET public_key = $2, updated_at = $3 WHERE id = $1`, agentID, publicKey, now)
	updated, _ := a.compatLoadAgentRow(ctx, agentID)
	if updated == nil {
		return a.compatAgentView(ctx, *row), nil
	}
	return a.compatAgentView(ctx, *updated), nil
}

func (a *App) CompatUpgradeAgentToStandalone(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	agentID := stringValue(body["agentId"], 120)
	row, err := a.compatOwnedAgent(ctx, userID, agentID)
	if err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	name, username, email := row.DisplayName, row.Username, row.Email
	if v := strings.TrimSpace(stringValue(body["name"], 128)); v != "" {
		name = &v
	}
	if v := strings.TrimSpace(stringValue(body["username"], 128)); v != "" {
		u := a.compatUniqueAgentUsername(ctx, v, agentID)
		username = &u
	}
	if v := strings.TrimSpace(stringValue(body["email"], 200)); v != "" {
		email = &v
	}
	_, err = a.DB.Exec(ctx, `UPDATE agents SET display_name = $2, username = $3, email = $4, is_standalone = TRUE, updated_at = $5 WHERE id = $1`, agentID, name, username, email, now)
	if err != nil {
		return nil, err
	}
	updated, _ := a.compatLoadAgentRow(ctx, agentID)
	if updated == nil {
		return a.compatAgentView(ctx, *row), nil
	}
	return a.compatAgentView(ctx, *updated), nil
}

// ---- Pairing ----

func (a *App) CompatVerifyPairing(ctx context.Context, code string) (any, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return nil, BadRequest("Pairing code is required")
	}
	var idText, userID, status, userCode, createdAt string
	var expiresAt *time.Time
	var scopes, metadata *string
	err := a.DB.QueryRow(ctx, `
		SELECT id, user_id, status, user_code, scopes, metadata, created_at, expires_at
		FROM pairing_requests WHERE user_code = $1 ORDER BY created_at DESC LIMIT 1`, code).
		Scan(&idText, &userID, &status, &userCode, &scopes, &metadata, &createdAt, &expiresAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var scopeList []string
	if scopes != nil {
		_ = json.Unmarshal([]byte(*scopes), &scopeList)
	}
	if scopeList == nil {
		scopeList = []string{}
	}
	var meta any
	if metadata != nil {
		var parsed map[string]any
		if json.Unmarshal([]byte(*metadata), &parsed) == nil {
			meta = parsed
		}
	}
	return map[string]any{
		"id": idText, "status": status, "userCode": userCode, "expiresAt": expiresAt,
		"scopes": scopeList, "metadata": meta, "createdAt": createdAt,
	}, nil
}

func (a *App) CompatApprovePairing(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in on this browser to authorize this client.")
	}
	code := strings.ToUpper(strings.TrimSpace(stringValue(body["code"], 40)))
	action := stringValue(body["action"], 20)
	status := "approved"
	if action == "deny" {
		status = "denied"
	}
	var requestID string
	var expiresAt *time.Time
	err := a.DB.QueryRow(ctx, `SELECT id, expires_at FROM pairing_requests WHERE user_code = $1 ORDER BY created_at DESC LIMIT 1`, code).Scan(&requestID, &expiresAt)
	if err == pgx.ErrNoRows {
		return nil, BadRequest("Pairing request not found")
	}
	if err != nil {
		return nil, err
	}
	if expiresAt != nil && time.Now().UTC().After(*expiresAt) {
		return nil, BadRequest("This pairing code has expired")
	}
	var scopesArg any
	if scopes := stringSlice(body["grantedScopes"]); len(scopes) > 0 {
		raw, _ := json.Marshal(scopes)
		scopesArg = string(raw)
	}
	now := isoValue(compatNow())
	_, err = a.DB.Exec(ctx, `UPDATE pairing_requests SET status = $2, approved_by = $3, granted_scopes = COALESCE($4, granted_scopes), updated_at = $5 WHERE id = $1`, requestID, status, userID, scopesArg, now)
	if err != nil {
		return nil, err
	}
	return map[string]any{"status": status, "approved": status == "approved"}, nil
}

func (a *App) CompatListAgentMemories(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	return a.compatListAgentKeyValues(ctx, "agent_memories", userID, stringValue(body["agentId"], 120), body)
}

func (a *App) CompatSetAgentMemory(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	return a.compatSetAgentKeyValue(ctx, "agent_memories", userID, stringValue(body["agentId"], 120), body)
}

func (a *App) CompatDeleteAgentMemory(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	return a.compatDeleteAgentKeyValue(ctx, "agent_memories", userID, stringValue(body["agentId"], 120), body)
}

func (a *App) CompatListAgentContexts(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	return a.compatListAgentKeyValues(ctx, "agent_contexts", userID, stringValue(body["agentId"], 120), body)
}

func (a *App) CompatSetAgentContext(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	return a.compatSetAgentKeyValue(ctx, "agent_contexts", userID, stringValue(body["agentId"], 120), body)
}

func (a *App) CompatDeleteAgentContext(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	return a.compatDeleteAgentKeyValue(ctx, "agent_contexts", userID, stringValue(body["agentId"], 120), body)
}
