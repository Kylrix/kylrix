package app

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type keychainEntry struct {
	ID               string
	UserID           string
	Type             string
	Account          string
	EncryptedPayload string
	Nonce            string
	Metadata         any
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

func (k keychainEntry) view() map[string]any {
	return map[string]any{
		"id": k.ID, "userId": k.UserID, "type": k.Type, "account": k.Account,
		"encryptedPayload": k.EncryptedPayload, "nonce": k.Nonce, "metadata": k.Metadata,
		"createdAt": k.CreatedAt, "updatedAt": k.UpdatedAt,
	}
}

func (a *App) SyncHandshake(ctx context.Context, userID, tokenID string) (map[string]any, error) {
	var keychainCount int
	if err := a.DB.QueryRow(ctx, `SELECT count(*) FROM keychain WHERE user_id = $1`, userID).Scan(&keychainCount); err != nil {
		return nil, err
	}
	return map[string]any{
		"authenticated": true,
		"tokenId":       tokenID,
		"serverTime":    time.Now().UTC(),
		"node": map[string]any{
			"isCloud":       false,
			"isSelfHosted":  a.Config.SelfHosted,
			"isKylrixCloud": false,
			"nodeVersion":   a.Version(),
			"capabilities":  []string{"account_sync", "keychain_sync", "notes_sync", "goals_sync", "events_sync", "forms_sync", "feeds_sync", "flows_sync", "realtime_sse"},
		},
		"account": map[string]any{
			"userId":        userID,
			"hasKeychain":   keychainCount > 0,
			"keychainCount": keychainCount,
		},
	}, nil
}

func (a *App) SyncAccount(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	accountObj := map[string]any{}
	if account, ok := body["account"].(map[string]any); ok {
		accountObj = account
	}
	var rawEntries []any
	if entries, ok := body["keychain"].([]any); ok {
		rawEntries = entries
	} else if entries, ok := accountObj["keychain"].([]any); ok {
		rawEntries = entries
	}
	replicatedKeychain := false
	syncedCount := 0
	now := time.Now().UTC()
	for _, raw := range rawEntries {
		entry, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		wrapped := strings.TrimSpace(stringValue(firstPresent(entry, "encryptedPayload", "wrappedKey", "encrypted_payload"), 0))
		salt := strings.TrimSpace(stringValue(firstPresent(entry, "nonce", "salt"), 0))
		if wrapped == "" || salt == "" {
			continue
		}
		entryType := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(entry, "type"), 40)))
		if entryType == "" {
			entryType = "password"
		}
		if !validSyncKeychainType(entryType) {
			continue
		}
		if entryType == "passkey" || entryType == "password" || entryType == "managed" {
			return nil, Forbidden("Keychain authentication factors cannot be synced through this endpoint.")
		}
		account := strings.TrimSpace(stringValue(firstPresent(entry, "account"), 120))
		if account == "" {
			account = entryType
		}
		params := firstPresent(entry, "params", "metadata")
		paramsJSON, err := jsonBytes(params)
		if err != nil {
			continue
		}
		var existingID string
		var existingPayload, existingNonce string
		err = a.DB.QueryRow(ctx, `
			SELECT id, encrypted_payload, nonce FROM keychain WHERE user_id = $1 AND type = $2`,
			userID, entryType).Scan(&existingID, &existingPayload, &existingNonce)
		if errors.Is(err, pgx.ErrNoRows) {
			if _, err := a.DB.Exec(ctx, `
				INSERT INTO keychain (id, user_id, type, account, encrypted_payload, nonce, metadata, created_at, updated_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$8)`,
				"keychain_"+userID+"_"+entryType, userID, entryType, account, wrapped, salt, string(paramsJSON), now); err != nil {
				return nil, wrapDBError(err)
			}
			replicatedKeychain = true
		} else if err != nil {
			return nil, err
		} else if existingPayload != wrapped || existingNonce != salt {
			if _, err := a.DB.Exec(ctx, `
				UPDATE keychain SET encrypted_payload=$3, nonce=$4, metadata=$5::jsonb, updated_at=$6
				WHERE id=$1 AND user_id=$2`,
				existingID, userID, wrapped, salt, string(paramsJSON), now); err != nil {
				return nil, wrapDBError(err)
			}
			replicatedKeychain = true
		}
		syncedCount++
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO account_sync_state (user_id, last_push_at, updated_at)
		VALUES ($1, $2, $2)
		ON CONFLICT (user_id) DO UPDATE SET last_push_at = EXCLUDED.last_push_at, updated_at = EXCLUDED.updated_at`,
		userID, now); err != nil {
		a.Logger.Warn("account sync state update failed", "error", err.Error())
	}
	email := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(body, "email"), 0)))
	if email == "" {
		email = strings.ToLower(strings.TrimSpace(stringValue(firstPresent(accountObj, "email"), 0)))
	}
	result := map[string]any{
		"success": true, "targetUserId": userID, "replicatedAccount": false,
		"replicatedKeychain": replicatedKeychain, "syncedKeychainCount": syncedCount,
		"node": map[string]any{"isCloud": false, "isSelfHosted": a.Config.SelfHosted},
	}
	if email != "" {
		result["email"] = email
	}
	return result, nil
}

func validSyncKeychainType(value string) bool {
	if len(value) == 0 || len(value) > 40 {
		return false
	}
	for i, ch := range value {
		if ch >= 'a' && ch <= 'z' {
			continue
		}
		if i > 0 && ((ch >= '0' && ch <= '9') || ch == '_' || ch == '-') {
			continue
		}
		return false
	}
	return true
}

func jsonBytes(value any) ([]byte, error) {
	if value == nil {
		return []byte("{}"), nil
	}
	if text, ok := value.(string); ok && strings.TrimSpace(text) != "" {
		return []byte(text), nil
	}
	return mustJSON(value), nil
}

func (a *App) ListAccountKeychain(ctx context.Context, userID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, type, account, encrypted_payload, nonce, metadata, created_at, updated_at
		FROM keychain WHERE user_id = $1 ORDER BY type ASC LIMIT 50`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var entry keychainEntry
		var metadataJSON []byte
		if err := rows.Scan(&entry.ID, &entry.UserID, &entry.Type, &entry.Account, &entry.EncryptedPayload,
			&entry.Nonce, &metadataJSON, &entry.CreatedAt, &entry.UpdatedAt); err != nil {
			return nil, err
		}
		entry.Metadata = decodeJSONMap(metadataJSON)
		out = append(out, entry.view())
	}
	return out, rows.Err()
}

func (a *App) PullSyncChanges(ctx context.Context, userID string, workspaceID *string, since int64, limit int) (map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `
			SELECT seq, user_id, workspace_id, entity_kind, entity_id, operation, payload, client_id, created_at
			FROM sync_changes
			WHERE workspace_id = $1 AND seq > $2
			ORDER BY seq ASC LIMIT $3`, *ws, since, limit)
	} else {
		rows, err = a.DB.Query(ctx, `
			SELECT seq, user_id, workspace_id, entity_kind, entity_id, operation, payload, client_id, created_at
			FROM sync_changes
			WHERE user_id = $1 AND workspace_id IS NULL AND seq > $2
			ORDER BY seq ASC LIMIT $3`, userID, since, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	changes := make([]map[string]any, 0)
	var lastSeq int64 = since
	for rows.Next() {
		var seq int64
		var ownerID string
		var workspaceIDVal *string
		var entityKind, entityID, operation string
		var payloadJSON []byte
		var clientID *string
		var createdAt time.Time
		if err := rows.Scan(&seq, &ownerID, &workspaceIDVal, &entityKind, &entityID, &operation, &payloadJSON, &clientID, &createdAt); err != nil {
			return nil, err
		}
		lastSeq = seq
		changes = append(changes, map[string]any{
			"seq": seq, "userId": ownerID, "workspaceId": workspaceIDVal, "entityKind": entityKind,
			"entityId": entityID, "operation": operation, "payload": decodeJSONMap(payloadJSON),
			"clientId": clientID, "createdAt": createdAt,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return map[string]any{
		"changes": changes, "cursor": lastSeq, "count": len(changes), "hasMore": len(changes) == limit,
		"serverTime": time.Now().UTC(),
	}, nil
}

func (a *App) PushSyncChanges(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	rawChanges, _ := firstPresent(body, "changes").([]any)
	results := make([]map[string]any, 0, len(rawChanges))
	applied := 0
	for _, raw := range rawChanges {
		change, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		entityKind := normalizeEntityKind(stringValue(firstPresent(change, "entityKind", "entity_kind", "kind"), 60))
		entityID := strings.TrimSpace(stringValue(firstPresent(change, "entityId", "entity_id", "id"), 120))
		operation := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(change, "operation", "action"), 20)))
		payload, _ := firstPresent(change, "payload", "data").(map[string]any)
		if payload == nil {
			payload = map[string]any{}
		}
		if entityID != "" {
			payload["id"] = entityID
		}
		var result map[string]any
		var err error
		switch entityKind {
		case "note":
			switch operation {
			case "create":
				result, err = a.CreateIdea(ctx, userID, payload)
			case "update":
				result, err = a.UpdateIdea(ctx, userID, entityID, payload)
			case "delete":
				result, err = a.DeleteIdea(ctx, userID, entityID)
			default:
				err = BadRequest("Unsupported sync operation")
			}
		case "goal":
			switch operation {
			case "create":
				result, err = a.CreateGoal(ctx, userID, payload)
			case "update":
				result, err = a.UpdateGoal(ctx, userID, entityID, payload)
			case "delete":
				result, err = a.DeleteGoal(ctx, userID, entityID)
			default:
				err = BadRequest("Unsupported sync operation")
			}
		case "event":
			switch operation {
			case "create":
				result, err = a.CreateEvent(ctx, userID, payload)
			case "update":
				result, err = a.UpdateEvent(ctx, userID, entityID, payload)
			case "delete":
				result, err = a.DeleteEvent(ctx, userID, entityID)
			default:
				err = BadRequest("Unsupported sync operation")
			}
		case "form":
			switch operation {
			case "create":
				result, err = a.CreateForm(ctx, userID, payload)
			case "update":
				result, err = a.UpdateForm(ctx, userID, entityID, payload)
			case "delete":
				result, err = a.DeleteForm(ctx, userID, entityID)
			default:
				err = BadRequest("Unsupported sync operation")
			}
		case "flow":
			switch operation {
			case "create":
				result, err = a.CreateFlow(ctx, userID, payload)
			case "update":
				result, err = a.UpdateFlow(ctx, userID, entityID, payload)
			case "delete":
				result, err = a.DeleteFlow(ctx, userID, entityID)
			default:
				err = BadRequest("Unsupported sync operation")
			}
		default:
			err = BadRequest("Unsupported sync entity kind")
		}
		if err != nil {
			status := 500
			code := ""
			if appErr, ok := err.(*Error); ok {
				status = appErr.Status
				code = appErr.Code
			}
			results = append(results, map[string]any{
				"entityKind": entityKind, "entityId": entityID, "operation": operation,
				"success": false, "error": err.Error(), "status": status, "code": code,
			})
			continue
		}
		applied++
		results = append(results, map[string]any{
			"entityKind": entityKind, "entityId": entityID, "operation": operation,
			"success": true, "result": result,
		})
	}
	return map[string]any{"success": true, "applied": applied, "results": results}, nil
}
