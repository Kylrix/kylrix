package app

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type compatConversation struct {
	ID                  string
	CreatorID           string
	Type                string
	InboxType           string
	Name                *string
	Title               string
	IsWorkspace         bool
	WorkspaceID         *string
	LastMessageID       *string
	LastMessageAt       *time.Time
	LastMessageText     *string
	LastMessageSenderID *string
	ParticipantCount    int
	InteractionCount    int
	DMKey               *string
	IsDeleted           bool
	CreatedAt           time.Time
	UpdatedAt           time.Time
}

func (a *App) compatLoadConversation(ctx context.Context, conversationID string) (*compatConversation, error) {
	var c compatConversation
	var name, lastMessageID, lastMessageText, lastMessageSender, dmKey *string
	err := a.DB.QueryRow(ctx, `
		SELECT id, COALESCE(creator_id, user_id), COALESCE(type, kind, 'direct'), COALESCE(inbox_type, 'direct'),
			name, title, is_workspace, workspace_id, last_message_id, last_message_at, last_message_text,
			last_message_sender_id, participant_count, interaction_count, dm_key, is_deleted, created_at, updated_at
		FROM conversations WHERE id = $1`, conversationID).
		Scan(&c.ID, &c.CreatorID, &c.Type, &c.InboxType, &name, &c.Title, &c.IsWorkspace, &c.WorkspaceID,
			&lastMessageID, &c.LastMessageAt, &lastMessageText, &lastMessageSender, &c.ParticipantCount,
			&c.InteractionCount, &dmKey, &c.IsDeleted, &c.CreatedAt, &c.UpdatedAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	c.Name, c.LastMessageID, c.LastMessageText, c.LastMessageSenderID, c.DMKey = name, lastMessageID, lastMessageText, lastMessageSender, dmKey
	return &c, nil
}

func (a *App) compatConversationAccess(ctx context.Context, userID, conversationID string) (*compatConversation, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	c, err := a.compatLoadConversation(ctx, conversationID)
	if err != nil {
		return nil, err
	}
	if c == nil || c.IsDeleted {
		return nil, BadRequest("Chat not found")
	}
	if c.CreatorID == userID {
		return c, nil
	}
	var exists bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2)`, conversationID, userID).Scan(&exists)
	if exists {
		return c, nil
	}
	if c.WorkspaceID != nil && *c.WorkspaceID != "" {
		access, aerr := a.compatWorkspaceAccess(ctx, userID, *c.WorkspaceID)
		if aerr == nil && access != nil {
			return c, nil
		}
	}
	return nil, BadRequest("You do not have access to this chat")
}

func compatConversationName(c *compatConversation) string {
	if c.Name != nil && strings.TrimSpace(*c.Name) != "" {
		return *c.Name
	}
	if strings.TrimSpace(c.Title) != "" {
		return c.Title
	}
	if c.Type == "group" || c.InboxType == "group" {
		return "Group chat"
	}
	return "Direct chat"
}

func (a *App) compatConversationView(ctx context.Context, c *compatConversation, viewerID string) map[string]any {
	name := compatConversationName(c)
	participants := []map[string]any{}
	rows, qerr := a.DB.Query(ctx, `
		SELECT cm.user_id, cm.member_kind, cm.is_pinned, cm.is_muted, cm.last_read_at,
			COALESCE(NULLIF(p.display_name, ''), u.name, u.username, 'Someone'),
			COALESCE(p.username, u.username), COALESCE(NULLIF(p.avatar_url, ''), u.image)
		FROM conversation_members cm
		LEFT JOIN users u ON u.id = cm.user_id
		LEFT JOIN profiles p ON p.user_id = cm.user_id
		WHERE cm.conversation_id = $1 ORDER BY cm.created_at ASC LIMIT 200`, c.ID)
	pinned, muted := false, false
	if qerr == nil {
		for rows.Next() {
			var uid, memberKind, displayName string
			var isPinned, isMuted bool
			var lastReadAt, username, image *string
			if rows.Scan(&uid, &memberKind, &isPinned, &isMuted, &lastReadAt, &displayName, &username, &image) != nil {
				continue
			}
			if uid == viewerID {
				pinned, muted = isPinned, isMuted
			}
			if memberKind == "agent" {
				memberKind = "agent"
			} else {
				memberKind = "user"
			}
			participants = append(participants, map[string]any{
				"id": uid, "kind": memberKind, "name": displayName, "username": username, "image": image,
			})
		}
		rows.Close()
	}
	unread := false
	if c.LastMessageSenderID != nil && *c.LastMessageSenderID != "" && *c.LastMessageSenderID != viewerID && c.LastMessageAt != nil {
		var lastRead *string
		_ = a.DB.QueryRow(ctx, `SELECT last_read_at FROM conversation_members WHERE conversation_id = $1 AND user_id = $2`, c.ID, viewerID).Scan(&lastRead)
		if lastRead == nil || *lastRead == "" {
			unread = true
		} else if parsed, ok := parseISO(*lastRead); ok && c.LastMessageAt.After(*parsed) {
			unread = true
		}
	}
	channelsEnabled := c.InboxType == "group" || c.InboxType == "workspace" || c.Type == "group"
	nameOut := any(nil)
	if name != "" {
		nameOut = name
	}
	return map[string]any{
		"id": c.ID, "creatorId": c.CreatorID, "type": c.Type, "inboxType": c.InboxType,
		"name": nameOut, "isWorkspace": c.IsWorkspace, "workspaceId": c.WorkspaceID,
		"lastMessageId": c.LastMessageID, "lastMessageAt": isoPtr(c.LastMessageAt),
		"lastMessageText": c.LastMessageText, "lastMessageSenderId": c.LastMessageSenderID,
		"participantCount": c.ParticipantCount, "interactionCount": c.InteractionCount, "dmKey": c.DMKey,
		"createdAt": isoValue(c.CreatedAt), "updatedAt": isoValue(c.UpdatedAt),
		"participants": participants, "pinned": pinned, "muted": muted, "unread": unread,
		"channelsEnabled": channelsEnabled,
	}
}

func (a *App) compatEnsureConversationMember(ctx context.Context, conversationID, userID, kind string) error {
	if userID == "" {
		return nil
	}
	var exists bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2)`, conversationID, userID).Scan(&exists)
	if exists {
		return nil
	}
	_, err := a.DB.Exec(ctx, `
		INSERT INTO conversation_members (id, conversation_id, user_id, role, created_at, joined_at, member_kind)
		VALUES ($1,$2,$3,'member',now(),$4,$5) ON CONFLICT (conversation_id, user_id) DO NOTHING`,
		id.New(), conversationID, userID, time.Now().UnixMilli(), kind)
	return err
}

func (a *App) CompatListConversations(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	limit := intValue(body["limit"], 100)
	if limit < 1 || limit > 200 {
		limit = 100
	}
	rows, err := a.DB.Query(ctx, `
		SELECT c.id FROM conversations c
		WHERE c.is_deleted = FALSE AND (
			COALESCE(c.creator_id, c.user_id) = $1 OR
			EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = $1)
		)
		ORDER BY c.last_message_at DESC NULLS LAST, c.updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	ids := []string{}
	for rows.Next() {
		var cid string
		if rows.Scan(&cid) == nil {
			ids = append(ids, cid)
		}
	}
	rows.Close()
	out := []map[string]any{}
	for _, cid := range ids {
		c, err := a.compatLoadConversation(ctx, cid)
		if err != nil || c == nil {
			continue
		}
		out = append(out, a.compatConversationView(ctx, c, userID))
	}
	return out, nil
}

func (a *App) CompatGetChatInfo(ctx context.Context, userID string, body map[string]any) (any, error) {
	if userID == "" {
		return nil, nil
	}
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, nil
	}
	return map[string]any{
		"id": c.ID, "name": compatConversationName(c), "type": c.Type, "participantCount": c.ParticipantCount,
	}, nil
}

func compatChannelSlug(name string) string {
	lower := strings.ToLower(strings.TrimSpace(strings.TrimLeft(name, "#")))
	var b strings.Builder
	lastDash := false
	for _, r := range lower {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash {
			b.WriteByte('-')
			lastDash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

func (a *App) compatListChannels(ctx context.Context, c *compatConversation, actorID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT id, conversation_id, name, COALESCE(slug, ''), COALESCE(kind, 'custom'), COALESCE(position, 0), created_by, created_at, updated_at
		FROM inbox_channels WHERE conversation_id = $1 ORDER BY position ASC, created_at ASC LIMIT 200`, c.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var cid, convID, name, slug, kind string
		var position int
		var createdBy *string
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&cid, &convID, &name, &slug, &kind, &position, &createdBy, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": cid, "conversationId": convID, "name": name, "slug": slug, "kind": kind,
			"position": position, "createdBy": createdBy, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatListChatChannels(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return []map[string]any{}, nil
	}
	return a.compatListChannels(ctx, c, userID)
}

func (a *App) CompatCreateChatChannel(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	if c.Type == "direct" {
		return nil, BadRequest("Direct chats do not support channels")
	}
	name := strings.TrimSpace(strings.TrimLeft(stringValue(body["name"], 60), "#"))
	if name == "" {
		return nil, BadRequest("Channel name is required")
	}
	if len([]rune(name)) > 40 {
		return nil, BadRequest("Channel name must be 40 characters or fewer")
	}
	slug := compatChannelSlug(name)
	if slug == "" {
		return nil, BadRequest("Use letters or numbers for the channel name")
	}
	if slug == "general" || slug == "new" || slug == "all" {
		return nil, BadRequest("That channel name is reserved")
	}
	var exists bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM inbox_channels WHERE conversation_id = $1 AND slug = $2)`, c.ID, slug).Scan(&exists)
	if exists {
		return nil, BadRequest("Channel already exists")
	}
	var position int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM inbox_channels WHERE conversation_id = $1`, c.ID).Scan(&position)
	now := compatNow()
	channelID := id.New()
	_, err = a.DB.Exec(ctx, `
		INSERT INTO inbox_channels (id, conversation_id, name, slug, kind, position, created_by, created_at, updated_at)
		VALUES ($1,$2,$3,$4,'custom',$5,$6,$7,$7)`,
		channelID, c.ID, name, slug, position+1, userID, now)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": channelID, "conversationId": c.ID, "name": name, "slug": slug, "kind": "custom", "position": position + 1, "createdAt": isoValue(now), "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatDeleteChatChannel(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	channelID := stringValue(body["channelId"], 120)
	var exists bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM inbox_channels WHERE id = $1 AND conversation_id = $2)`, channelID, c.ID).Scan(&exists)
	if !exists {
		return nil, BadRequest("Channel not found")
	}
	_, _ = a.DB.Exec(ctx, `UPDATE messages SET channel_id = NULL WHERE conversation_id = $1 AND channel_id = $2`, c.ID, channelID)
	_, _ = a.DB.Exec(ctx, `DELETE FROM inbox_channels WHERE id = $1 AND conversation_id = $2`, channelID, c.ID)
	return map[string]any{"success": true, "channelId": channelID}, nil
}

func (a *App) compatMessages(ctx context.Context, c *compatConversation, channelID *string, viewerID string, limit int) ([]map[string]any, error) {
	if limit < 1 || limit > 200 {
		limit = 120
	}
	query := `SELECT id, conversation_id, channel_id, reply_to, sender_id, COALESCE(sender_kind, 'user'),
		COALESCE(content, body, ''), COALESCE(type, 'text'), is_encrypted, COALESCE(thread_count, 0), created_at, updated_at
		FROM messages WHERE conversation_id = $1 AND is_deleted = FALSE`
	args := []any{c.ID}
	if channelID != nil && *channelID != "" {
		query += ` AND channel_id = $2`
		args = append(args, *channelID)
	} else {
		query += ` AND channel_id IS NULL`
	}
	query += fmt.Sprintf(` ORDER BY created_at DESC LIMIT $%d`, len(args)+1)
	args = append(args, limit)
	rows, err := a.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var mid, convID, senderID, senderKind, content, msgType string
		var channel, replyTo *string
		var encrypted bool
		var threadCount int
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&mid, &convID, &channel, &replyTo, &senderID, &senderKind, &content, &msgType, &encrypted, &threadCount, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		list = append(list, map[string]any{
			"id": mid, "conversationId": convID, "channelId": channel, "replyTo": replyTo,
			"senderId": senderID, "senderKind": senderKind, "content": content, "type": msgType,
			"isEncrypted": encrypted, "threadCount": threadCount,
			"createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
			"mine": senderID == viewerID,
		})
	}
	// Reverse to chronological order.
	for i, j := 0, len(list)-1; i < j; i, j = i+1, j-1 {
		list[i], list[j] = list[j], list[i]
	}
	return list, rows.Err()
}

func (a *App) CompatListChatMessages(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return []map[string]any{}, nil
	}
	var channelID *string
	if v := strings.TrimSpace(stringValue(body["channelId"], 120)); v != "" {
		channelID = &v
	}
	return a.compatMessages(ctx, c, channelID, userID, 200)
}

func (a *App) compatCreateConversationWithParticipants(ctx context.Context, userID string, input map[string]any) (*compatConversation, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to start a chat")
	}
	convType := "direct"
	if stringValue(input["type"], 20) == "group" || stringValue(input["inboxType"], 20) == "group" {
		convType = "group"
	}
	inboxType := strings.TrimSpace(stringValue(input["inboxType"], 30))
	if inboxType == "" {
		inboxType = convType
	}
	conversationID := strings.TrimSpace(stringValue(input["id"], 64))
	participantIDs := stringSlice(input["participantIds"])
	if pid := strings.TrimSpace(stringValue(input["participantId"], 120)); pid != "" {
		participantIDs = append(participantIDs, pid)
	}
	rawParticipants, _ := input["participants"].([]any)
	received := map[string]bool{}
	for _, r := range rawParticipants {
		if m, ok := r.(map[string]any); ok {
			if pid := strings.TrimSpace(stringValue(m["id"], 120)); pid != "" {
				participantIDs = append(participantIDs, pid)
			}
		}
	}
	for _, pid := range participantIDs {
		if pid == userID {
			return nil, BadRequest("Pick someone else to chat with")
		}
		received[pid] = true
	}
	if convType == "direct" && len(received) > 1 {
		return nil, BadRequest("A direct chat is between two people")
	}
	var workspaceID *string
	if raw := strings.TrimSpace(stringValue(input["workspaceId"], 120)); raw != "" {
		access, err := a.compatWorkspaceAccess(ctx, userID, raw)
		if err != nil {
			return nil, err
		}
		if access == nil || (!access.IsOwner && access.Scope != "admin" && access.Scope != "write") {
			return nil, BadRequest("You do not have access to that workspace")
		}
		workspaceID = &raw
	}
	name := strings.TrimSpace(stringValue(input["name"], 120))
	if name == "" {
		if convType == "group" {
			name = "New group"
		} else if inboxType == "personal" {
			name = "My notes"
		} else {
			name = "Direct chat"
		}
	}
	if conversationID != "" {
		if existing, err := a.compatLoadConversation(ctx, conversationID); err != nil {
			return nil, err
		} else if existing != nil {
			return existing, nil
		}
	} else {
		conversationID = id.New()
	}
	now := compatNow()
	// Reuse existing direct conversation for the same partner when possible.
	if convType == "direct" && len(received) == 1 && inboxType == "direct" {
		var partner string
		for pid := range received {
			partner = pid
		}
		var existingID string
		err := a.DB.QueryRow(ctx, `
			SELECT c.id FROM conversations c
			JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = $1
			JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = $2
			WHERE c.type = 'direct' AND c.is_deleted = FALSE AND c.inbox_type = 'direct'
			LIMIT 1`, userID, partner).Scan(&existingID)
		if err == nil && existingID != "" {
			return a.compatLoadConversation(ctx, existingID)
		}
	}
	participantCount := 1 + len(received)
	_, err := a.DB.Exec(ctx, `
		INSERT INTO conversations (id, user_id, kind, title, workspace_id, metadata, created_at, updated_at,
			creator_id, type, name, participant_count, is_workspace, inbox_type)
		VALUES ($1,$2,$3,$4,$5,'{}'::jsonb,$6,$6,$2,$7,$8,$9,$10,$11)`,
		conversationID, userID, convType, name, workspaceID, now, convType, name, participantCount, workspaceID != nil, inboxType)
	if err != nil {
		return nil, err
	}
	_ = a.compatEnsureConversationMember(ctx, conversationID, userID, "user")
	for pid := range received {
		_ = a.compatEnsureConversationMember(ctx, conversationID, pid, "user")
	}
	return a.compatLoadConversation(ctx, conversationID)
}

func (a *App) CompatCreateConversation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatCreateConversationWithParticipants(ctx, userID, body)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": c.ID}, nil
}

func (a *App) compatSendMessage(ctx context.Context, c *compatConversation, userID string, input map[string]any) (map[string]any, error) {
	content := strings.TrimSpace(stringValue(input["content"], 20_000))
	if content == "" {
		return nil, BadRequest("Write a message first")
	}
	messageID := strings.TrimSpace(stringValue(input["id"], 64))
	if messageID == "" {
		messageID = id.New()
	}
	now := compatNow()
	channelID := strings.TrimSpace(stringValue(input["channelId"], 120))
	replyTo := strings.TrimSpace(stringValue(input["replyToMessageId"], 120))
	_, err := a.DB.Exec(ctx, `
		INSERT INTO messages (id, conversation_id, sender_id, body, metadata, is_deleted, created_at, updated_at,
			type, content, reply_to, sender_kind, is_encrypted, channel_id)
		VALUES ($1,$2,$3,$4,'{}'::jsonb,FALSE,$5,$5,'text',$4,$6,'user',$7,$8)`,
		messageID, c.ID, userID, content, now, nullableString(replyTo), boolValue(input["isEncrypted"]), nullableString(channelID))
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE conversations SET last_message_id=$2, last_message_at=$3, last_message_text=$4, last_message_sender_id=$5, updated_at=$3 WHERE id=$1`, c.ID, messageID, now, content, userID)
	a.upsertCompatChannelThreadCount(ctx, c.ID, channelID)
	return map[string]any{"id": messageID, "createdAt": isoValue(now), "channelId": nullableString(channelID), "replyTo": nullableString(replyTo)}, nil
}

func (a *App) CompatSendChatMessage(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to send a message")
	}
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	return a.compatSendMessage(ctx, c, userID, body)
}

func (a *App) CompatEnsureWorkspaceInbox(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	workspaceID := strings.TrimSpace(stringValue(body["workspaceId"], 120))
	inboxType := "personal"
	if workspaceID != "" {
		access, err := a.compatWorkspaceAccess(ctx, userID, workspaceID)
		if err != nil {
			return nil, err
		}
		if access == nil {
			return nil, BadRequest("You do not have access to this workspace")
		}
		inboxType = "workspace"
	}
	var existingID string
	err := a.DB.QueryRow(ctx, `
		SELECT id FROM conversations WHERE is_deleted = FALSE AND inbox_type = $1
			AND COALESCE(workspace_id, '') = $2 AND COALESCE(creator_id, user_id) = $3 LIMIT 1`,
		inboxType, workspaceID, userID).Scan(&existingID)
	if err == nil && existingID != "" {
		c, _ := a.compatLoadConversation(ctx, existingID)
		if c != nil {
			return a.compatConversationView(ctx, c, userID), nil
		}
	}
	name := strings.TrimSpace(stringValue(body["workspaceName"], 120))
	if name == "" {
		if inboxType == "personal" {
			name = "Personal inbox"
		} else {
			name = "Workspace inbox"
		}
	}
	convID := id.New()
	now := compatNow()
	var wsArg any
	if workspaceID != "" {
		wsArg = workspaceID
	}
	_, err = a.DB.Exec(ctx, `
		INSERT INTO conversations (id, user_id, kind, title, workspace_id, metadata, created_at, updated_at,
			creator_id, type, name, participant_count, is_workspace, inbox_type)
		VALUES ($1,$2,'group',$3,$4,'{}'::jsonb,$5,$5,$2,'group',$3,1,$6,$7)`,
		convID, userID, name, wsArg, now, workspaceID != "", inboxType)
	if err != nil {
		return nil, err
	}
	_ = a.compatEnsureConversationMember(ctx, convID, userID, "user")
	c, _ := a.compatLoadConversation(ctx, convID)
	if c == nil {
		return map[string]any{"id": convID, "name": name}, nil
	}
	return a.compatConversationView(ctx, c, userID), nil
}

func (a *App) CompatListInboxConversations(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	limit := intValue(body["limit"], 100)
	if limit < 1 || limit > 200 {
		limit = 100
	}
	rows, err := a.DB.Query(ctx, `
		SELECT c.id FROM conversations c
		WHERE c.is_deleted = FALSE AND COALESCE(c.inbox_type, 'direct') <> 'workspace' AND (
			COALESCE(c.creator_id, c.user_id) = $1 OR
			EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = $1)
		) ORDER BY c.last_message_at DESC NULLS LAST, c.updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	ids := []string{}
	for rows.Next() {
		var cid string
		if rows.Scan(&cid) == nil {
			ids = append(ids, cid)
		}
	}
	rows.Close()
	// Include workspace inboxes the user can access.
	wsRows, werr := a.DB.Query(ctx, `
		SELECT c.id FROM conversations c
		WHERE c.is_deleted = FALSE AND c.inbox_type = 'workspace' AND c.workspace_id IN (
			SELECT w.id FROM workspaces w WHERE w.deleted_at IS NULL AND (
				w.creator_id = $1 OR w.owner_id = $1 OR
				EXISTS (SELECT 1 FROM workspace_members wm WHERE wm.workspace_id = w.id AND wm.user_id = $1)
			)
		) ORDER BY c.updated_at DESC LIMIT $2`, userID, limit)
	if werr == nil {
		for wsRows.Next() {
			var cid string
			if wsRows.Scan(&cid) == nil {
				ids = append(ids, cid)
			}
		}
		wsRows.Close()
	}
	out := []map[string]any{}
	for _, cid := range ids {
		c, err := a.compatLoadConversation(ctx, cid)
		if err != nil || c == nil {
			continue
		}
		out = append(out, a.compatConversationView(ctx, c, userID))
	}
	return out, nil
}

func (a *App) CompatGetInboxConversation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	return a.compatConversationView(ctx, c, userID), nil
}

func (a *App) CompatGetInboxConversationDetails(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	channels, _ := a.compatListChannels(ctx, c, userID)
	messages, _ := a.compatMessages(ctx, c, nil, userID, intValue(body["limit"], 200))
	threads, _ := a.compatInboxThreads(ctx, c.ID)
	return map[string]any{"channels": channels, "messages": messages, "threads": threads}, nil
}

func (a *App) CompatSyncInboxConversation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	inboxType := stringValue(body["inboxType"], 30)
	if inboxType == "workspace" || inboxType == "personal" {
		return a.CompatEnsureWorkspaceInbox(ctx, userID, body)
	}
	return a.CompatCreateInboxConversation(ctx, userID, body)
}

func (a *App) CompatCreateInboxConversation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatCreateConversationWithParticipants(ctx, userID, body)
	if err != nil {
		return nil, err
	}
	return a.compatConversationView(ctx, c, userID), nil
}

func (a *App) CompatDeleteInboxConversation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE conversations SET is_deleted = TRUE, updated_at = $2 WHERE id = $1`, c.ID, compatNow())
	return map[string]any{"id": c.ID, "deleted": true}, nil
}

func (a *App) CompatMarkInboxRead(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	_ = a.compatEnsureConversationMember(ctx, c.ID, userID, "user")
	now := isoValue(compatNow())
	_, _ = a.DB.Exec(ctx, `UPDATE conversation_members SET last_read_at = $3 WHERE conversation_id = $1 AND user_id = $2`, c.ID, userID, now)
	return map[string]any{"conversationId": c.ID, "readAt": now}, nil
}

func (a *App) CompatListInboxChannels(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	return a.compatListChannels(ctx, c, userID)
}

func (a *App) CompatCreateInboxChannel(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	if c.InboxType == "direct" || c.InboxType == "agent_direct" {
		return nil, BadRequest("This conversation does not support channels")
	}
	name := strings.TrimSpace(strings.TrimLeft(stringValue(body["name"], 64), "#"))
	if name == "" {
		return nil, BadRequest("Channel name is required")
	}
	slug := compatChannelSlug(stringValue(body["slug"], 64))
	if slug == "" {
		slug = compatChannelSlug(name)
	}
	if slug == "" || slug == "new" || slug == "all" {
		return nil, BadRequest("Invalid or reserved channel name")
	}
	channelID := strings.TrimSpace(stringValue(body["id"], 64))
	if channelID == "" {
		channelID = id.New()
	}
	var existing string
	err = a.DB.QueryRow(ctx, `SELECT id FROM inbox_channels WHERE conversation_id = $1 AND slug = $2`, c.ID, slug).Scan(&existing)
	if err == nil && existing != "" {
		rows, _ := a.compatListChannels(ctx, c, userID)
		for _, row := range rows {
			if row["id"] == existing {
				return row, nil
			}
		}
	}
	if slug == "general" {
		rows, _ := a.compatListChannels(ctx, c, userID)
		for _, row := range rows {
			if row["slug"] == "general" {
				return row, nil
			}
		}
	}
	var position int
	_ = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(position), 0) + 1 FROM inbox_channels WHERE conversation_id = $1`, c.ID).Scan(&position)
	now := compatNow()
	kind := stringValue(body["kind"], 20)
	if kind == "" {
		kind = "custom"
	}
	_, err = a.DB.Exec(ctx, `
		INSERT INTO inbox_channels (id, conversation_id, name, slug, kind, position, created_by, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
		channelID, c.ID, name, slug, kind, position, userID, now)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": channelID, "conversationId": c.ID, "name": name, "slug": slug, "kind": kind, "position": position, "createdBy": userID, "createdAt": isoValue(now), "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatRenameInboxChannel(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	channelID := stringValue(body["channelId"], 120)
	name := strings.TrimSpace(strings.TrimLeft(stringValue(body["name"], 64), "#"))
	if name == "" {
		return nil, BadRequest("Channel name is required")
	}
	slug := compatChannelSlug(name)
	now := compatNow()
	result, err := a.DB.Exec(ctx, `UPDATE inbox_channels SET name=$3, slug=$4, updated_at=$5 WHERE id=$1 AND conversation_id=$2`, channelID, c.ID, name, slug, now)
	if err != nil {
		return nil, err
	}
	if result.RowsAffected() == 0 {
		return nil, BadRequest("Channel not found")
	}
	return map[string]any{"id": channelID, "conversationId": c.ID, "name": name, "slug": slug, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatDeleteInboxChannel(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	channelID := stringValue(body["channelId"], 120)
	var exists bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM inbox_channels WHERE id = $1 AND conversation_id = $2)`, channelID, c.ID).Scan(&exists)
	if !exists {
		return nil, BadRequest("Channel not found")
	}
	_, _ = a.DB.Exec(ctx, `UPDATE messages SET channel_id = NULL WHERE conversation_id = $1 AND channel_id = $2`, c.ID, channelID)
	_, _ = a.DB.Exec(ctx, `DELETE FROM inbox_channels WHERE id = $1 AND conversation_id = $2`, channelID, c.ID)
	return map[string]any{"success": true, "channelId": channelID, "id": channelID, "deleted": true}, nil
}

func (a *App) CompatListInboxMessages(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	channelRaw, hasChannel := pick(body, "channelId")
	var channelID *string
	if hasChannel && channelRaw != nil {
		v := strings.TrimSpace(stringValue(channelRaw, 120))
		channelID = &v
	}
	limit := intValue(body["limit"], 120)
	messages, err := a.compatMessages(ctx, c, channelID, userID, limit)
	if err != nil {
		return nil, err
	}
	if before := strings.TrimSpace(stringValue(body["before"], 80)); before != "" {
		filtered := []map[string]any{}
		for _, m := range messages {
			if stringValue(m["createdAt"], 80) < before {
				filtered = append(filtered, m)
			}
		}
		return filtered, nil
	}
	return messages, nil
}

func (a *App) upsertCompatChannelThreadCount(ctx context.Context, conversationID, channelID string) {
	if channelID == "" {
		return
	}
	var count int
	if a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM threads th JOIN messages m ON m.id = th.target_id WHERE m.conversation_id = $1 AND m.channel_id = $2 AND th.target_kind = 'inbox_message'`, conversationID, channelID).Scan(&count) == nil {
		_, _ = a.DB.Exec(ctx, `UPDATE messages SET thread_count = $3 WHERE conversation_id = $1 AND channel_id = $2`, conversationID, channelID, count)
	}
}

func (a *App) CompatUpsertInboxMessage(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	messageID := strings.TrimSpace(stringValue(body["id"], 64))
	if messageID != "" {
		var existingConv string
		err := a.DB.QueryRow(ctx, `SELECT conversation_id FROM messages WHERE id = $1`, messageID).Scan(&existingConv)
		if err == nil && existingConv != "" {
			messages, _ := a.compatMessages(ctx, c, nil, userID, 200)
			for _, m := range messages {
				if m["id"] == messageID {
					return m, nil
				}
			}
			// Fetch regardless of channel.
			return a.compatLoadMessage(ctx, messageID, userID)
		}
	}
	sent, err := a.compatSendMessage(ctx, c, userID, body)
	if err != nil {
		return nil, err
	}
	return a.compatLoadMessage(ctx, stringValue(sent["id"], 120), userID)
}

func (a *App) compatLoadMessage(ctx context.Context, messageID, viewerID string) (map[string]any, error) {
	var mid, convID, senderID, senderKind, content, msgType string
	var channelID, replyTo *string
	var encrypted bool
	var threadCount int
	var createdAt, updatedAt time.Time
	var conv accessConversationMarker
	_ = conv
	err := a.DB.QueryRow(ctx, `
		SELECT id, conversation_id, channel_id, reply_to, sender_id, COALESCE(sender_kind, 'user'),
			COALESCE(content, body, ''), COALESCE(type, 'text'), is_encrypted, COALESCE(thread_count, 0), created_at, updated_at
		FROM messages WHERE id = $1 AND is_deleted = FALSE`, messageID).
		Scan(&mid, &convID, &channelID, &replyTo, &senderID, &senderKind, &content, &msgType, &encrypted, &threadCount, &createdAt, &updatedAt)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"id": mid, "conversationId": convID, "channelId": channelID, "replyTo": replyTo,
		"senderId": senderID, "senderKind": senderKind, "content": content, "type": msgType,
		"isEncrypted": encrypted, "threadCount": threadCount,
		"createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt), "mine": senderID == viewerID,
	}, nil
}

type accessConversationMarker struct{}

func (a *App) CompatDeleteInboxMessage(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	messageID := stringValue(body["id"], 120)
	var conversationID, senderID string
	err := a.DB.QueryRow(ctx, `SELECT conversation_id, sender_id FROM messages WHERE id = $1`, messageID).Scan(&conversationID, &senderID)
	if err == pgx.ErrNoRows {
		return nil, BadRequest("Message not found")
	}
	if err != nil {
		return nil, err
	}
	if _, err := a.compatConversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE messages SET is_deleted = TRUE, body = '', content = '', updated_at = $2 WHERE id = $1`, messageID, compatNow())
	return map[string]any{"id": messageID, "deleted": true}, nil
}

func (a *App) compatInboxThreads(ctx context.Context, conversationID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT th.id, th.creator_id, th.target_id, th.title, th.is_locked, th.created_at, th.updated_at
		FROM threads th INNER JOIN messages m ON m.id = th.target_id
		WHERE th.target_kind = 'inbox_message' AND m.conversation_id = $1
		ORDER BY th.updated_at DESC LIMIT 100`, conversationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var tid, creatorID, targetID string
		var title *string
		var locked bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&tid, &creatorID, &targetID, &title, &locked, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": tid, "creatorId": creatorID, "targetId": targetID, "conversationId": conversationID,
			"title": title, "isLocked": locked, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatListInboxThreads(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	c, err := a.compatConversationAccess(ctx, userID, stringValue(body["conversationId"], 120))
	if err != nil {
		return nil, err
	}
	return a.compatInboxThreads(ctx, c.ID)
}

func (a *App) CompatCreateInboxThread(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	messageID := stringValue(body["messageId"], 120)
	var conversationID, messageConv string
	err := a.DB.QueryRow(ctx, `SELECT conversation_id FROM messages WHERE id = $1`, messageID).Scan(&messageConv)
	if err == pgx.ErrNoRows {
		return nil, BadRequest("Message not found")
	}
	if err != nil {
		return nil, err
	}
	conversationID = messageConv
	if _, err := a.compatConversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	var existingID string
	err = a.DB.QueryRow(ctx, `SELECT id FROM threads WHERE target_kind = 'inbox_message' AND target_id = $1 LIMIT 1`, messageID).Scan(&existingID)
	if err == nil && existingID != "" {
		return a.compatLoadThread(ctx, existingID, conversationID)
	}
	threadID := strings.TrimSpace(stringValue(body["id"], 64))
	if threadID == "" {
		threadID = id.New()
	}
	title := nullableString(strings.TrimSpace(stringValue(body["title"], 160)))
	now := compatNow()
	_, err = a.DB.Exec(ctx, `INSERT INTO threads (id, creator_id, target_kind, target_id, title, is_locked, created_at, updated_at) VALUES ($1,$2,'inbox_message',$3,$4,FALSE,$5,$5)`, threadID, userID, messageID, title, now)
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE messages SET thread_count = COALESCE(thread_count, 0) + 1 WHERE id = $1`, messageID)
	return a.compatLoadThread(ctx, threadID, conversationID)
}

func (a *App) compatLoadThread(ctx context.Context, threadID, conversationID string) (map[string]any, error) {
	var creatorID, targetID string
	var title *string
	var locked bool
	var createdAt, updatedAt time.Time
	if err := a.DB.QueryRow(ctx, `SELECT creator_id, target_id, title, is_locked, created_at, updated_at FROM threads WHERE id = $1`, threadID).
		Scan(&creatorID, &targetID, &title, &locked, &createdAt, &updatedAt); err != nil {
		return nil, err
	}
	return map[string]any{
		"id": threadID, "creatorId": creatorID, "targetId": targetID, "conversationId": conversationID,
		"title": title, "isLocked": locked, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
	}, nil
}

func (a *App) compatThreadContext(ctx context.Context, threadID string) (string, bool, error) {
	var conversationID string
	var locked bool
	err := a.DB.QueryRow(ctx, `
		SELECT m.conversation_id, th.is_locked FROM threads th JOIN messages m ON m.id = th.target_id
		WHERE th.id = $1 AND th.target_kind = 'inbox_message'`, threadID).Scan(&conversationID, &locked)
	return conversationID, locked, err
}

func (a *App) CompatListInboxThreadMessages(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	threadID := stringValue(body["threadId"], 120)
	conversationID, _, err := a.compatThreadContext(ctx, threadID)
	if err != nil {
		return nil, BadRequest("Thread not found")
	}
	if _, err := a.compatConversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	limit := intValue(body["limit"], 200)
	if limit < 1 || limit > 200 {
		limit = 200
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, thread_id, sender_id, sender_kind, content, is_encrypted, created_at, updated_at
		FROM thread_messages WHERE thread_id = $1 ORDER BY created_at ASC, id ASC LIMIT $2`, threadID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var mid, tid, senderID, senderKind, content string
		var encrypted bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&mid, &tid, &senderID, &senderKind, &content, &encrypted, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": mid, "threadId": tid, "senderId": senderID, "senderKind": senderKind,
			"content": content, "isEncrypted": encrypted, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatUpsertInboxThreadMessage(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	threadID := stringValue(body["threadId"], 120)
	conversationID, locked, err := a.compatThreadContext(ctx, threadID)
	if err != nil {
		return nil, BadRequest("Thread not found")
	}
	if locked {
		return nil, Err(423, "locked", "Thread is locked")
	}
	if _, err := a.compatConversationAccess(ctx, userID, conversationID); err != nil {
		return nil, err
	}
	content := strings.TrimSpace(stringValue(body["content"], 20_000))
	if content == "" {
		return nil, BadRequest("Write a message first")
	}
	messageID := strings.TrimSpace(stringValue(body["id"], 64))
	if messageID == "" {
		messageID = id.New()
	}
	now := compatNow()
	var existingSender, existingContent string
	if err := a.DB.QueryRow(ctx, `SELECT sender_id, content FROM thread_messages WHERE id = $1 AND thread_id = $2`, messageID, threadID).Scan(&existingSender, &existingContent); err == nil {
		return map[string]any{"id": messageID, "threadId": threadID, "senderId": existingSender, "senderKind": "user", "content": existingContent, "isEncrypted": false, "createdAt": isoValue(now), "updatedAt": isoValue(now)}, nil
	}
	_, err = a.DB.Exec(ctx, `
		INSERT INTO thread_messages (id, thread_id, sender_id, sender_kind, content, metadata, is_encrypted, created_at, updated_at)
		VALUES ($1,$2,$3,'user',$4,'{}'::jsonb,$5,$6,$6)`, messageID, threadID, userID, content, boolValue(body["isEncrypted"]), now)
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE threads SET updated_at = $2 WHERE id = $1`, threadID, now)
	return map[string]any{"id": messageID, "threadId": threadID, "senderId": userID, "senderKind": "user", "content": content, "isEncrypted": boolValue(body["isEncrypted"]), "createdAt": isoValue(now), "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatLookupInboxParticipant(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Authentication required")
	}
	participantID := stringValue(body["id"], 120)
	kind := stringValue(body["kind"], 20)
	if kind == "agent" {
		var displayName, username string
		var image *string
		err := a.DB.QueryRow(ctx, `SELECT COALESCE(NULLIF(display_name, ''), username, 'Agent'), COALESCE(username, ''), avatar_url FROM agents WHERE id = $1`, participantID).Scan(&displayName, &username, &image)
		if err != nil {
			return nil, BadRequest("Participant not found")
		}
		return map[string]any{"id": participantID, "kind": "agent", "name": displayName, "username": username, "image": image}, nil
	}
	var displayName, username string
	var image *string
	err := a.DB.QueryRow(ctx, `
		SELECT COALESCE(NULLIF(p.display_name, ''), u.name, u.username, 'Someone'), COALESCE(p.username, u.username, ''),
			COALESCE(NULLIF(p.avatar_url, ''), u.image)
		FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, participantID).Scan(&displayName, &username, &image)
	if err != nil {
		return nil, BadRequest("Participant not found")
	}
	return map[string]any{"id": participantID, "kind": "user", "name": displayName, "username": username, "image": image}, nil
}
