package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type agentSessionRecord struct {
	ID          string
	UserID      string
	Name        string
	Title       string
	Harness     *string
	Repo        *string
	WorkspaceID *string
	Status      string
	Metadata    map[string]any
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (s agentSessionRecord) view() map[string]any {
	return map[string]any{
		"id": s.ID, "userId": s.UserID, "name": s.Name, "title": s.Title,
		"harness": s.Harness, "repo": s.Repo, "workspaceId": s.WorkspaceID,
		"status": s.Status, "metadata": s.Metadata, "createdAt": s.CreatedAt, "updatedAt": s.UpdatedAt,
	}
}

const agentSessionColumns = `id, user_id, name, title, harness, repo, workspace_id, status, metadata, created_at, updated_at`

func scanAgentSession(scanner rowScanner) (agentSessionRecord, error) {
	var s agentSessionRecord
	var metadataJSON []byte
	err := scanner.Scan(&s.ID, &s.UserID, &s.Name, &s.Title, &s.Harness, &s.Repo, &s.WorkspaceID, &s.Status, &metadataJSON, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		return s, err
	}
	s.Metadata = decodeJSONMap(metadataJSON)
	return s, nil
}

func (a *App) ListAgentSessions(ctx context.Context, userID string, workspaceID *string, harness string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `SELECT `+agentSessionColumns+` FROM agent_sessions
			WHERE workspace_id = $2 AND ($3 = '' OR harness = $3)
			ORDER BY updated_at DESC LIMIT $1`, limit, *ws, harness)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+agentSessionColumns+` FROM agent_sessions
			WHERE user_id = $1 AND ($3 = '' OR harness = $3)
			ORDER BY updated_at DESC LIMIT $2`, userID, limit, harness)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanAgentSession(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetAgentSession(ctx context.Context, userID, sessionID string) (map[string]any, error) {
	rec, err := scanAgentSession(a.DB.QueryRow(ctx, `SELECT `+agentSessionColumns+` FROM agent_sessions WHERE id = $1`, sessionID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Agent session not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func (a *App) CreateAgentSession(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	name := strings.TrimSpace(stringValue(firstPresent(body, "name", "title"), 200))
	title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 200))
	if name == "" {
		name = title
	}
	if name == "" {
		name = "Agent session"
	}
	if title == "" {
		title = name
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	harness := optionalString(firstPresent(body, "harness"), 80)
	repo := optionalString(firstPresent(body, "repo", "repository"), 300)
	status := strings.TrimSpace(stringValue(firstPresent(body, "status"), 40))
	if status == "" {
		status = "active"
	}
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	sessionID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO agent_sessions (id, user_id, name, title, harness, repo, workspace_id, status, metadata, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$10)`,
			sessionID, userID, name, title, harness, repo, workspaceID, status, string(metadataJSON), now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "agent_session", sessionID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "agent_session", EntityID: sessionID,
			Operation: "create", TableID: "agent_sessions",
			Payload: map[string]any{
				"id": sessionID, "name": name, "title": title, "harness": harness, "repo": repo,
				"workspaceId": workspaceID, "status": status, "createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if checkpoint, ok := body["checkpoint"]; ok {
		if _, err := a.CreateAgentCheckpoint(ctx, userID, sessionID, map[string]any{"summary": stringValue(firstPresent(body, "summary"), 1000), "state": checkpoint}); err != nil {
			a.Logger.Warn("initial agent checkpoint failed", "sessionId", sessionID, "error", err.Error())
		}
	}
	return a.GetAgentSession(ctx, userID, sessionID)
}

func (a *App) UpdateAgentSession(ctx context.Context, userID, sessionID string, body map[string]any) (map[string]any, error) {
	rec, err := scanAgentSession(a.DB.QueryRow(ctx, `SELECT `+agentSessionColumns+` FROM agent_sessions WHERE id = $1`, sessionID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Agent session not found")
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
	name := rec.Name
	if value, ok := pickString(body, "name"); ok && strings.TrimSpace(value) != "" {
		name = stringValue(strings.TrimSpace(value), 200)
	}
	title := rec.Title
	if value, ok := pickString(body, "title"); ok && strings.TrimSpace(value) != "" {
		title = stringValue(strings.TrimSpace(value), 200)
	}
	harness := rec.Harness
	if value, ok := pickOptionalString(body, "harness"); ok {
		harness = value
	}
	repo := rec.Repo
	if value, ok := pickOptionalString(body, "repo", "repository"); ok {
		repo = value
	}
	status := rec.Status
	if value, ok := pickString(body, "status"); ok && strings.TrimSpace(value) != "" {
		status = stringValue(strings.TrimSpace(value), 40)
	}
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
	if _, err := a.DB.Exec(ctx, `
		UPDATE agent_sessions SET name=$2, title=$3, harness=$4, repo=$5, workspace_id=$6,
			status=$7, metadata=$8::jsonb, updated_at=$9 WHERE id=$1`,
		sessionID, name, title, harness, repo, newWorkspace, status, string(metadataJSON), now); err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetAgentSession(ctx, userID, sessionID)
}

func (a *App) DeleteAgentSession(ctx context.Context, userID, sessionID string) (map[string]any, error) {
	rec, err := scanAgentSession(a.DB.QueryRow(ctx, `SELECT `+agentSessionColumns+` FROM agent_sessions WHERE id = $1`, sessionID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Agent session not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM agent_sessions WHERE id = $1`, sessionID); err != nil {
		return nil, err
	}
	return map[string]any{"id": sessionID, "success": true, "deleted": true}, nil
}

func (a *App) ListAgentMessages(ctx context.Context, userID, sessionID string) ([]map[string]any, error) {
	if _, err := a.GetAgentSession(ctx, userID, sessionID); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, session_id, user_id, role, content, metadata, created_at
		FROM agent_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 2000`, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var messageID, sessionIDVal, userIDVal, role, content string
		var metadataJSON []byte
		var createdAt time.Time
		if err := rows.Scan(&messageID, &sessionIDVal, &userIDVal, &role, &content, &metadataJSON, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": messageID, "sessionId": sessionIDVal, "userId": userIDVal, "role": role,
			"content": content, "metadata": decodeJSONMap(metadataJSON), "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) PostAgentMessage(ctx context.Context, userID, sessionID string, body map[string]any) (map[string]any, error) {
	if _, err := a.GetAgentSession(ctx, userID, sessionID); err != nil {
		return nil, err
	}
	role := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "role"), 40)))
	switch role {
	case "user", "assistant", "system", "tool", "agent":
	default:
		role = "user"
	}
	if role == "agent" {
		role = "assistant"
	}
	content := stringValue(firstPresent(body, "content", "body", "message", "text"), 200000)
	if strings.TrimSpace(content) == "" {
		return nil, BadRequest("content required")
	}
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	messageID := resolveRecordID(body)
	now := time.Now().UTC()
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO agent_messages (id, session_id, user_id, role, content, metadata, created_at)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
			messageID, sessionID, userID, role, content, string(metadataJSON), now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE agent_sessions SET updated_at = $2 WHERE id = $1`, sessionID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "agent_message", EntityID: messageID, Operation: "create",
			TableID: "agent_messages", Payload: map[string]any{"id": messageID, "sessionId": sessionID, "role": role, "content": content, "createdAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"id": messageID, "sessionId": sessionID, "userId": userID, "role": role,
		"content": content, "metadata": decodeJSONMap(metadataJSON), "createdAt": now,
	}, nil
}

func (a *App) AppendHarnessMirror(ctx context.Context, userID, sessionID string, body map[string]any) (map[string]any, error) {
	if _, err := a.GetAgentSession(ctx, userID, sessionID); err != nil {
		return nil, err
	}
	messages, ok := firstPresent(body, "messages", "events").([]any)
	if !ok {
		if content := firstPresent(body, "content", "body", "message"); content != nil {
			return a.PostAgentMessage(ctx, userID, sessionID, map[string]any{
				"role": firstPresent(body, "role"), "content": content, "metadata": firstPresent(body, "metadata"),
			})
		}
		return map[string]any{"sessionId": sessionID, "appended": 0, "success": true}, nil
	}
	appended := 0
	for _, raw := range messages {
		entry, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if _, err := a.PostAgentMessage(ctx, userID, sessionID, entry); err != nil {
			return nil, err
		}
		appended++
	}
	return map[string]any{"sessionId": sessionID, "appended": appended, "success": true}, nil
}

func (a *App) ListAgentCheckpoints(ctx context.Context, userID, sessionID string, sinceSeq int64, limit int) ([]map[string]any, error) {
	if _, err := a.GetAgentSession(ctx, userID, sessionID); err != nil {
		return nil, err
	}
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `
		SELECT id, seq, session_id, user_id, kind, summary, state, created_at
		FROM agent_checkpoints WHERE session_id = $1 AND seq > $2
		ORDER BY seq ASC LIMIT $3`, sessionID, sinceSeq, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var checkpointID, sessionIDVal, userIDVal, kind, summary string
		var seq int64
		var stateJSON []byte
		var createdAt time.Time
		if err := rows.Scan(&checkpointID, &seq, &sessionIDVal, &userIDVal, &kind, &summary, &stateJSON, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": checkpointID, "seq": seq, "sessionId": sessionIDVal, "userId": userIDVal,
			"kind": kind, "summary": summary, "state": decodeJSONMap(stateJSON), "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CreateAgentCheckpoint(ctx context.Context, userID, sessionID string, body map[string]any) (map[string]any, error) {
	if _, err := a.GetAgentSession(ctx, userID, sessionID); err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(stringValue(firstPresent(body, "kind"), 40))
	if kind == "" {
		kind = "checkpoint"
	}
	summary := stringValue(firstPresent(body, "summary", "label", "message"), 4000)
	stateMap := map[string]any{}
	if state, ok := firstPresent(body, "state", "data").(map[string]any); ok {
		stateMap = state
	}
	stateJSON, _ := json.Marshal(stateMap)
	checkpointID := resolveRecordID(body)
	now := time.Now().UTC()
	var seq int64
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO agent_checkpoints (id, session_id, user_id, kind, summary, state, created_at)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)
			RETURNING seq`, checkpointID, sessionID, userID, kind, summary, string(stateJSON), now).Scan(&seq); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE agent_sessions SET updated_at = $2 WHERE id = $1`, sessionID, now)
		return err
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"id": checkpointID, "seq": seq, "sessionId": sessionID, "kind": kind,
		"summary": summary, "state": decodeJSONMap(stateJSON), "createdAt": now,
	}, nil
}

func (a *App) GetAgentBrief(ctx context.Context, userID, sessionID string) (map[string]any, error) {
	session, err := a.GetAgentSession(ctx, userID, sessionID)
	if err != nil {
		return nil, err
	}
	messages, _ := a.ListAgentMessages(ctx, userID, sessionID)
	checkpoints, _ := a.ListAgentCheckpoints(ctx, userID, sessionID, 0, 20)
	if len(messages) > 20 {
		messages = messages[len(messages)-20:]
	}
	return map[string]any{
		"session": session, "messages": messages, "checkpoints": checkpoints,
		"messageCount": len(messages), "checkpointCount": len(checkpoints),
	}, nil
}

func (a *App) ResumeAgentSession(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sessionID := strings.TrimSpace(stringValue(firstPresent(body, "sessionId", "session_id", "id"), 120))
	var rec agentSessionRecord
	var err error
	if sessionID != "" {
		rec, err = scanAgentSession(a.DB.QueryRow(ctx, `SELECT `+agentSessionColumns+` FROM agent_sessions WHERE id = $1`, sessionID))
	} else {
		repo := strings.TrimSpace(stringValue(firstPresent(body, "repo", "repository"), 300))
		ws := normalizeWorkspaceID(nil)
		if value, ok := pickOptionalString(body, "workspaceId", "workspace_id"); ok {
			ws = normalizeWorkspaceID(value)
		}
		rec, err = scanAgentSession(a.DB.QueryRow(ctx, `
			SELECT `+agentSessionColumns+` FROM agent_sessions
			WHERE user_id = $1 AND ($2 = '' OR repo = $2) AND ($3::text IS NULL OR workspace_id = $3)
			ORDER BY updated_at DESC LIMIT 1`, userID, repo, ws))
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"found": false, "session": nil, "messages": []any{}, "checkpoints": []any{}}, nil
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	messages, _ := a.ListAgentMessages(ctx, userID, rec.ID)
	checkpoints, _ := a.ListAgentCheckpoints(ctx, userID, rec.ID, int64(intValue(firstPresent(body, "sinceSeq", "since_seq"), 0)), 500)
	return map[string]any{
		"found": true, "session": rec.view(), "messages": messages, "checkpoints": checkpoints,
	}, nil
}
