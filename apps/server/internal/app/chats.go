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

type conversationRecord struct {
	ID          string
	UserID      string
	Kind        string
	Title       string
	WorkspaceID *string
	Metadata    map[string]any
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (c conversationRecord) view() map[string]any {
	name := c.Title
	if name == "" {
		name = "Chat"
	}
	return map[string]any{
		"id":          c.ID,
		"userId":      c.UserID,
		"kind":        c.Kind,
		"type":        c.Kind,
		"title":       c.Title,
		"name":        name,
		"workspaceId": c.WorkspaceID,
		"metadata":    c.Metadata,
		"createdAt":   c.CreatedAt,
		"updatedAt":   c.UpdatedAt,
	}
}

const conversationColumns = `id, user_id, kind, title, workspace_id, metadata, created_at, updated_at`

func scanConversation(scanner rowScanner) (conversationRecord, error) {
	var c conversationRecord
	var metadataJSON []byte
	err := scanner.Scan(&c.ID, &c.UserID, &c.Kind, &c.Title, &c.WorkspaceID, &metadataJSON, &c.CreatedAt, &c.UpdatedAt)
	if err != nil {
		return c, err
	}
	c.Metadata = decodeJSONMap(metadataJSON)
	return c, nil
}

func (a *App) conversationAccess(ctx context.Context, userID, conversationID string) (conversationRecord, error) {
	rec, err := scanConversation(a.DB.QueryRow(ctx, `SELECT `+conversationColumns+` FROM conversations WHERE id = $1`, conversationID))
	if errors.Is(err, pgx.ErrNoRows) {
		return rec, NotFound("Conversation not found")
	}
	if err != nil {
		return rec, err
	}
	if rec.UserID == userID {
		return rec, nil
	}
	var member bool
	if err := a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2)`, conversationID, userID).Scan(&member); err != nil {
		return rec, err
	}
	if member {
		return rec, nil
	}
	if rec.WorkspaceID != nil && a.canReadWorkspace(ctx, userID, *rec.WorkspaceID) {
		return rec, nil
	}
	return rec, NotFound("Conversation not found")
}

func (a *App) ListConversations(ctx context.Context, userID string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `SELECT `+conversationColumns+` FROM conversations c
		WHERE c.user_id = $1 OR EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = $1)
		ORDER BY c.updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanConversation(rows)
		if err != nil {
			return nil, err
		}
		view := rec.view()
		var lastMessage string
		var lastAt *time.Time
		_ = a.DB.QueryRow(ctx, `SELECT body, created_at FROM messages WHERE conversation_id = $1 AND is_deleted = FALSE ORDER BY created_at DESC LIMIT 1`, rec.ID).
			Scan(&lastMessage, &lastAt)
		view["lastMessage"] = lastMessage
		view["lastMessageText"] = lastMessage
		view["lastMessageAt"] = timeString(lastAt)
		var participantCount, unread int
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM conversation_members WHERE conversation_id = $1`, rec.ID).Scan(&participantCount)
		if participantCount == 0 {
			participantCount = 1
		}
		_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM messages WHERE conversation_id = $1 AND read_at IS NULL AND sender_id <> $2 AND is_deleted = FALSE`, rec.ID, userID).Scan(&unread)
		view["participantCount"] = participantCount
		view["unreadCount"] = unread
		out = append(out, view)
	}
	return out, rows.Err()
}

func (a *App) GetConversation(ctx context.Context, userID, conversationID string) (map[string]any, error) {
	rec, err := a.conversationAccess(ctx, userID, conversationID)
	if err != nil {
		return nil, err
	}
	view := rec.view()
	channels, _ := a.ListChannels(ctx, userID, conversationID)
	view["channels"] = channels
	var unread int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM messages WHERE conversation_id = $1 AND read_at IS NULL AND sender_id <> $2 AND is_deleted = FALSE`, conversationID, userID).Scan(&unread)
	view["unreadCount"] = unread
	return view, nil
}

func (a *App) CreateConversation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title", "name"), 200))
	if title == "" {
		title = "New chat"
	}
	kind := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "kind", "type"), 40)))
	if kind == "" {
		kind = "direct"
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	conversationID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO conversations (id, user_id, kind, title, workspace_id, metadata, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$7)`,
			conversationID, userID, kind, title, workspaceID, string(metadataJSON), now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO conversation_members (id, conversation_id, user_id, role)
			VALUES ($1,$2,$3,'owner') ON CONFLICT (conversation_id, user_id) DO NOTHING`,
			id.New(), conversationID, userID); err != nil {
			return err
		}
		if participants, ok := firstPresent(body, "participants", "memberIds", "member_ids").([]any); ok {
			for _, raw := range participants {
				memberID := strings.TrimSpace(stringValue(raw, 120))
				if memberID != "" {
					if _, err := tx.Exec(ctx, `
						INSERT INTO conversation_members (id, conversation_id, user_id, role)
						VALUES ($1,$2,$3,'member') ON CONFLICT (conversation_id, user_id) DO NOTHING`,
						id.New(), conversationID, memberID); err != nil {
						return err
					}
				}
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "conversation", EntityID: conversationID,
			Operation: "create", TableID: "conversations",
			Payload: map[string]any{"id": conversationID, "title": title, "kind": kind, "workspaceId": workspaceID, "createdAt": now, "updatedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetConversation(ctx, userID, conversationID)
}

func (a *App) DeleteConversation(ctx context.Context, userID, conversationID string) (map[string]any, error) {
	rec, err := a.conversationAccess(ctx, userID, conversationID)
	if err != nil {
		return nil, err
	}
	if rec.UserID != userID {
		return nil, Forbidden("Only the conversation owner can delete it")
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM conversations WHERE id = $1`, conversationID); err != nil {
		return nil, err
	}
	return map[string]any{"id": conversationID, "success": true, "deleted": true}, nil
}

func (a *App) EnsureWorkspaceInbox(ctx context.Context, userID, workspaceID, name string) (map[string]any, error) {
	workspaceID = strings.TrimSpace(workspaceID)
	if workspaceID == "" {
		return nil, BadRequest("workspaceId is required")
	}
	if err := a.requireWorkspaceAccess(ctx, userID, workspaceID, "read"); err != nil {
		return nil, err
	}
	var existingID string
	err := a.DB.QueryRow(ctx, `
		SELECT id FROM conversations WHERE workspace_id = $1 AND kind = 'workspace' AND title = $2 LIMIT 1`,
		workspaceID, nameOr(name, "Workspace inbox")).Scan(&existingID)
	if err == nil {
		return a.GetConversation(ctx, userID, existingID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	return a.CreateConversation(ctx, userID, map[string]any{
		"title": nameOr(name, "Workspace inbox"), "kind": "workspace", "workspaceId": workspaceID,
	})
}

func nameOr(value, fallback string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return fallback
	}
	return value
}

func (a *App) ListMessages(ctx context.Context, userID, conversationID, channelID string, limit int) ([]map[string]any, error) {
	if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `
		SELECT id, conversation_id, sender_id, channel_id, body, metadata, is_deleted, read_at, created_at, updated_at
		FROM messages
		WHERE conversation_id = $1 AND ($2 = '' OR channel_id = $2)
		ORDER BY created_at ASC LIMIT $3`, conversationID, channelID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var messageID, convID, senderID, body string
		var channel *string
		var metadataJSON []byte
		var isDeleted bool
		var readAt *time.Time
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&messageID, &convID, &senderID, &channel, &body, &metadataJSON, &isDeleted, &readAt, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": messageID, "conversationId": convID, "senderId": senderID, "channelId": channel,
			"body": body, "content": body, "metadata": decodeJSONMap(metadataJSON), "isDeleted": isDeleted,
			"readAt": timeString(readAt), "mine": senderID == userID, "createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) SendMessage(ctx context.Context, userID, conversationID string, body map[string]any) (map[string]any, error) {
	rec, err := a.conversationAccess(ctx, userID, conversationID)
	if err != nil {
		return nil, err
	}
	text := strings.TrimSpace(stringValue(firstPresent(body, "body", "content", "text", "message"), 20000))
	if text == "" {
		return nil, BadRequest("Write a message first")
	}
	channelID := optionalString(firstPresent(body, "channelId", "channel_id", "channel"), 120)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	messageID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO messages (id, conversation_id, sender_id, channel_id, body, metadata, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$7)`,
			messageID, conversationID, userID, channelID, text, string(metadataJSON), now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE conversations SET updated_at = $2 WHERE id = $1`, conversationID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: rec.WorkspaceID, EntityKind: "message", EntityID: messageID,
			Operation: "create", TableID: "messages",
			Payload: map[string]any{
				"id": messageID, "conversationId": conversationID, "senderId": userID,
				"channelId": channelID, "body": text, "createdAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"id": messageID, "conversationId": conversationID, "senderId": userID, "channelId": channelID,
		"body": text, "content": text, "mine": true, "createdAt": now, "updatedAt": now,
	}, nil
}

func (a *App) MarkConversationRead(ctx context.Context, userID, conversationID string) (map[string]any, error) {
	if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	tag, err := a.DB.Exec(ctx, `UPDATE messages SET read_at = now() WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL`, conversationID, userID)
	if err != nil {
		return nil, err
	}
	return map[string]any{"conversationId": conversationID, "read": true, "marked": tag.RowsAffected()}, nil
}

func (a *App) ListChannels(ctx context.Context, userID, conversationID string) ([]map[string]any, error) {
	if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, name, description, is_default, created_at, updated_at
		FROM inbox_channels WHERE conversation_id = $1 ORDER BY is_default DESC, name ASC LIMIT 200`, conversationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var channelID, name, description string
		var isDefault bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&channelID, &name, &description, &isDefault, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": channelID, "conversationId": conversationID, "name": name, "description": description,
			"isDefault": isDefault, "createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CreateChannel(ctx context.Context, userID, conversationID string, body map[string]any) (map[string]any, error) {
	if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	name := strings.TrimSpace(stringValue(firstPresent(body, "name"), 80))
	if name == "" {
		return nil, BadRequest("Channel name is required")
	}
	channelID := resolveRecordID(body)
	description := stringValue(firstPresent(body, "description"), 500)
	now := time.Now().UTC()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO inbox_channels (id, conversation_id, name, description, is_default, created_by, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$7)
		ON CONFLICT (conversation_id, name) DO UPDATE SET description = EXCLUDED.description, updated_at = $7`,
		channelID, conversationID, name, description, boolValue(firstPresent(body, "isDefault", "is_default")), userID, now); err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": channelID, "conversationId": conversationID, "name": name, "description": description, "isDefault": boolValue(firstPresent(body, "isDefault", "is_default")), "createdAt": now, "updatedAt": now}, nil
}

func (a *App) RenameChannel(ctx context.Context, userID, conversationID, channelID string, body map[string]any) (map[string]any, error) {
	if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	name := strings.TrimSpace(stringValue(firstPresent(body, "name"), 80))
	if name == "" {
		return nil, BadRequest("Channel name is required")
	}
	tag, err := a.DB.Exec(ctx, `UPDATE inbox_channels SET name = $3, updated_at = now() WHERE id = $1 AND conversation_id = $2`, channelID, conversationID, name)
	if err != nil {
		return nil, wrapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return nil, NotFound("Channel not found")
	}
	return map[string]any{"id": channelID, "conversationId": conversationID, "name": name, "success": true}, nil
}

func (a *App) DeleteChannel(ctx context.Context, userID, conversationID, channelID string) (map[string]any, error) {
	if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	tag, err := a.DB.Exec(ctx, `DELETE FROM inbox_channels WHERE id = $1 AND conversation_id = $2`, channelID, conversationID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, NotFound("Channel not found")
	}
	return map[string]any{"id": channelID, "conversationId": conversationID, "success": true}, nil
}

type threadRecord struct {
	ID         string
	CreatorID  string
	TargetKind string
	TargetID   string
	Title      *string
	IsLocked   bool
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

func (t threadRecord) view() map[string]any {
	return map[string]any{
		"id": t.ID, "creatorId": t.CreatorID, "targetKind": t.TargetKind, "targetId": t.TargetID,
		"parentKind": t.TargetKind, "parentId": t.TargetID, "title": t.Title, "isLocked": t.IsLocked,
		"createdAt": t.CreatedAt, "updatedAt": t.UpdatedAt,
	}
}

const threadColumns = `id, creator_id, target_kind, target_id, title, is_locked, created_at, updated_at`

func scanThread(scanner rowScanner) (threadRecord, error) {
	var t threadRecord
	err := scanner.Scan(&t.ID, &t.CreatorID, &t.TargetKind, &t.TargetID, &t.Title, &t.IsLocked, &t.CreatedAt, &t.UpdatedAt)
	return t, err
}

func (a *App) canAccessThread(ctx context.Context, userID string, t threadRecord) bool {
	if t.CreatorID == userID {
		return true
	}
	if t.TargetKind == "workspace" && a.canReadWorkspace(ctx, userID, t.TargetID) {
		return true
	}
	return false
}

func (a *App) threadAccess(ctx context.Context, userID, threadID string) (threadRecord, error) {
	rec, err := scanThread(a.DB.QueryRow(ctx, `SELECT `+threadColumns+` FROM threads WHERE id = $1`, threadID))
	if errors.Is(err, pgx.ErrNoRows) {
		return rec, NotFound("Thread not found")
	}
	if err != nil {
		return rec, err
	}
	if !a.canAccessThread(ctx, userID, rec) {
		return rec, NotFound("Thread not found")
	}
	return rec, nil
}

func (a *App) ListThreads(ctx context.Context, userID, parentKind, parentID string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `SELECT `+threadColumns+` FROM threads
		WHERE ($2 = '' OR target_kind = $2) AND ($3 = '' OR target_id = $3)
		ORDER BY updated_at DESC LIMIT $4`, userID, parentKind, parentID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanThread(rows)
		if err != nil {
			return nil, err
		}
		if a.canAccessThread(ctx, userID, rec) {
			out = append(out, rec.view())
		}
	}
	return out, rows.Err()
}

func (a *App) EnsureThread(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	parentKind := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "parentKind", "parent_kind", "targetKind", "target_kind"), 60)))
	parentID := strings.TrimSpace(stringValue(firstPresent(body, "parentId", "parent_id", "targetId", "target_id"), 180))
	if parentKind == "" {
		parentKind = "object"
	}
	if parentID == "" {
		if conversationID := strings.TrimSpace(stringValue(firstPresent(body, "conversationId", "conversation_id"), 180)); conversationID != "" {
			if _, err := a.conversationAccess(ctx, userID, conversationID); err != nil {
				return nil, err
			}
			parentKind, parentID = "conversation", conversationID
		}
	}
	if parentID == "" {
		return nil, BadRequest("parentId is required")
	}
	if parentKind == "workspace" && !a.canReadWorkspace(ctx, userID, parentID) {
		return nil, NotFound("Parent not found")
	}
	var existingID string
	err := a.DB.QueryRow(ctx, `SELECT id FROM threads WHERE target_kind = $1 AND target_id = $2 LIMIT 1`, parentKind, parentID).Scan(&existingID)
	if err == nil {
		rec, err := scanThread(a.DB.QueryRow(ctx, `SELECT `+threadColumns+` FROM threads WHERE id = $1`, existingID))
		if err != nil {
			return nil, err
		}
		return map[string]any{"thread": rec.view(), "created": false}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	title := optionalString(firstPresent(body, "title"), 255)
	if title == nil {
		fallback := parentKind + " thread"
		title = &fallback
	}
	threadID := resolveRecordID(body)
	now := time.Now().UTC()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO threads (id, creator_id, target_kind, target_id, title, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$6)`, threadID, userID, parentKind, parentID, title, now); err != nil {
		return nil, wrapDBError(err)
	}
	rec, err := scanThread(a.DB.QueryRow(ctx, `SELECT `+threadColumns+` FROM threads WHERE id = $1`, threadID))
	if err != nil {
		return nil, err
	}
	return map[string]any{"thread": rec.view(), "created": true}, nil
}

func (a *App) GetThread(ctx context.Context, userID, threadID string) (map[string]any, error) {
	rec, err := a.threadAccess(ctx, userID, threadID)
	if err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func (a *App) ListThreadMessages(ctx context.Context, userID, threadID string, limit int) ([]map[string]any, error) {
	if _, err := a.threadAccess(ctx, userID, threadID); err != nil {
		return nil, err
	}
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `
		SELECT id, thread_id, sender_id, sender_kind, content, metadata, is_encrypted, created_at, updated_at
		FROM thread_messages WHERE thread_id = $1 ORDER BY created_at ASC LIMIT $2`, threadID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var messageID, threadIDVal, senderID, senderKind, content string
		var metadataJSON []byte
		var isEncrypted bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&messageID, &threadIDVal, &senderID, &senderKind, &content, &metadataJSON, &isEncrypted, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": messageID, "threadId": threadIDVal, "senderId": senderID, "senderKind": senderKind,
			"content": content, "metadata": decodeJSONMap(metadataJSON), "isEncrypted": isEncrypted,
			"mine": senderID == userID, "createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) SendThreadMessage(ctx context.Context, userID, threadID string, body map[string]any) (map[string]any, error) {
	if _, err := a.threadAccess(ctx, userID, threadID); err != nil {
		return nil, err
	}
	content := strings.TrimSpace(stringValue(firstPresent(body, "content", "body", "text", "message"), 20000))
	if content == "" {
		return nil, BadRequest("content required")
	}
	messageID := resolveRecordID(body)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	now := time.Now().UTC()
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO thread_messages (id, thread_id, sender_id, content, metadata, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5::jsonb,$6,$6)`, messageID, threadID, userID, content, string(metadataJSON), now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE threads SET updated_at = $2 WHERE id = $1`, threadID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "thread_message", EntityID: messageID, Operation: "create",
			TableID: "thread_messages", Payload: map[string]any{"id": messageID, "threadId": threadID, "content": content, "senderId": userID, "createdAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"id": messageID, "threadId": threadID, "senderId": userID, "senderKind": "user",
		"content": content, "metadata": decodeJSONMap(metadataJSON), "mine": true, "createdAt": now, "updatedAt": now,
	}, nil
}

var _ = json.Valid
