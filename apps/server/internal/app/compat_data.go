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

func textOrNil(v *string) any {
	if v == nil {
		return nil
	}
	return *v
}

func rawJSONText(v any, fallback string) string {
	if v == nil {
		return fallback
	}
	switch value := v.(type) {
	case string:
		if strings.TrimSpace(value) == "" {
			return fallback
		}
		return value
	case map[string]any, []any:
		encoded, err := json.Marshal(value)
		if err != nil {
			return fallback
		}
		return string(encoded)
	default:
		encoded, err := json.Marshal(value)
		if err != nil {
			return fallback
		}
		return string(encoded)
	}
}

func rowTimeValue(v any) string {
	switch value := v.(type) {
	case time.Time:
		return isoValue(value)
	case string:
		if strings.TrimSpace(value) == "" {
			return ""
		}
		if parsed, ok := parseISO(value); ok {
			return isoValue(*parsed)
		}
		return value
	case nil:
		return ""
	default:
		return stringValue(v, 0)
	}
}

func (a *App) exportTable(ctx context.Context, query string, userID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, query, userID, 5000)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	fieldDescs := rows.FieldDescriptions()
	out := []map[string]any{}
	for rows.Next() {
		values, err := rows.Values()
		if err != nil {
			return nil, err
		}
		row := map[string]any{}
		for i, desc := range fieldDescs {
			name := string(desc.Name)
			val := values[i]
			switch typed := val.(type) {
			case time.Time:
				row[name] = isoValue(typed)
			case *time.Time:
				row[name] = isoOrNil(typed)
			case []byte:
				row[name] = string(typed)
			default:
				row[name] = typed
			}
		}
		out = append(out, camelizeRow(row))
	}
	return out, rows.Err()
}

func camelizeKey(key string) string {
	parts := strings.Split(key, "_")
	out := parts[0]
	for _, part := range parts[1:] {
		if part == "" {
			continue
		}
		out += strings.ToUpper(part[:1]) + part[1:]
	}
	return out
}

func camelizeRow(row map[string]any) map[string]any {
	out := make(map[string]any, len(row)*2)
	for key, value := range row {
		out[key] = value
		out[camelizeKey(key)] = value
	}
	return out
}

func (a *App) CompatExportAccountData(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to export your data")
	}
	data := map[string]any{}
	queries := map[string]string{
		"ideas": `SELECT id, user_id, title, content, summary, category, tags, format, metadata,
			is_pinned, is_locked, is_encrypted, is_public, is_published, is_article, is_trashed, created_at, updated_at
			FROM ideas WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2`,
		"goals": `SELECT id, user_id, title, description, status, priority, due_date,
			tags, metadata, is_encrypted, is_workspace, is_trashed, created_at, updated_at
			FROM goals WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2`,
		"events": `SELECT id, creator_id, title, description, starts_at, ends_at, all_day, location,
			meeting_url, recurrence_rule, workspace_id, is_public, is_trashed, metadata, created_at, updated_at
			FROM events WHERE creator_id = $1 ORDER BY updated_at DESC LIMIT $2`,
		"forms": `SELECT id, user_id, title, description, fields, schema_json, metadata, is_public,
			is_published, is_closed, status, is_workspace, workspace_id, is_trashed, created_at, updated_at
			FROM forms WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2`,
		"workflows": `SELECT id, COALESCE(workflow_id, id) AS workflow_id, COALESCE(owner_id, user_id) AS owner_id,
			name, description, COALESCE(flow_kind, kind) AS flow_kind, steps, triggers, metadata,
			is_public, is_workspace, workspace_id, is_trashed, created_at, updated_at
			FROM workflows WHERE COALESCE(owner_id, user_id) = $1 ORDER BY updated_at DESC LIMIT $2`,
		"vaultItems": `SELECT id, user_id, COALESCE(NULLIF(title,''), name) AS title,
			COALESCE(NULLIF(type,''), kind) AS type, COALESCE(encrypted_data, ciphertext) AS encrypted_data,
			iv, metadata, username, password, url, notes, custom_fields, card_number, cardholder_name,
			card_expiry, card_cvv, card_pin, storage_version, is_trashed, is_workspace, workspace_id,
			created_at, updated_at
			FROM vault_items WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2`,
		"totpSecrets": `SELECT id, user_id, COALESCE(NULLIF(account,''), account_name) AS account,
			COALESCE(encrypted_secret, secret_ciphertext) AS encrypted_secret, metadata, created_at
			FROM totp_secrets WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
	}
	counts := map[string]int{}
	for kind, query := range queries {
		rows, err := a.exportTable(ctx, query, userID)
		if err != nil {
			return nil, err
		}
		data[kind] = rows
		counts[kind] = len(rows)
	}
	return map[string]any{
		"version": 1, "exportedAt": isoValue(compatNow()), "counts": counts, "data": data,
	}, nil
}

func importBool(row map[string]any, key string) bool {
	return boolValue(row[key])
}

func importString(row map[string]any, key, fallback string) string {
	if value, ok := row[key]; ok && value != nil {
		if text, ok := value.(string); ok {
			return text
		}
	}
	return fallback
}

func importNullable(row map[string]any, key string) *string {
	value, ok := row[key]
	if !ok || value == nil {
		return nil
	}
	text, ok := value.(string)
	if !ok {
		return nil
	}
	if text == "" {
		return nil
	}
	return &text
}

func importTime(row map[string]any, key string, fallback time.Time) time.Time {
	if raw, ok := row[key]; ok {
		if text, ok := raw.(string); ok && strings.TrimSpace(text) != "" {
			if parsed, ok := parseISO(text); ok {
				return *parsed
			}
		}
	}
	return fallback
}

func importJSONB(row map[string]any, key, fallback string) string {
	return rawJSONText(row[key], fallback)
}

func (a *App) CompatImportAccountData(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to import data")
	}
	payload, ok := body["payload"].(map[string]any)
	if !ok {
		if raw, exists := body["payload"]; exists {
			// Some callers send a JSON string payload.
			if text, ok := raw.(string); ok {
				_ = json.Unmarshal([]byte(text), &payload)
			}
		}
	}
	if payload == nil {
		return nil, BadRequest("That file is not valid JSON")
	}
	if version, _ := queryFloat(payload, "version"); version > 1 {
		return nil, BadRequest("This export was made by a newer Kylrix version")
	}
	source, ok := payload["data"].(map[string]any)
	if !ok {
		return nil, BadRequest("This file has no data section")
	}
	serialized, err := json.Marshal(payload)
	if err != nil {
		return nil, BadRequest("That file is not valid JSON")
	}
	if len(serialized) > 8*1024*1024 {
		return nil, BadRequest("Import is too large. Split it into smaller files.")
	}
	kinds := []string{"ideas", "goals", "events", "forms", "workflows", "vaultItems", "totpSecrets"}
	totalRows := 0
	for _, kind := range kinds {
		rawRows, _ := source[kind].([]any)
		totalRows += len(rawRows)
		if len(rawRows) > 5000 {
			return nil, BadRequest(fmt.Sprintf("Import contains too many %s rows (limit 5000).", kind))
		}
		for _, raw := range rawRows {
			if row, ok := raw.(map[string]any); ok && len(row) > 200 {
				return nil, BadRequest("Import contains an oversized " + kind + " row.")
			}
		}
	}
	if totalRows > 10000 {
		return nil, BadRequest("Import contains too many rows (limit 10000).")
	}
	tableFor := map[string]string{"ideas": "ideas", "goals": "goals", "events": "events", "forms": "forms", "workflows": "workflows", "vaultItems": "vault_items", "totpSecrets": "totp_secrets"}
	nextID := func(kind, original string) string {
		trimmed := truncateRunes(strings.TrimSpace(original), 128)
		if trimmed == "" {
			return id.New()
		}
		var exists bool
		_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM `+tableFor[kind]+` WHERE id = $1)`, trimmed).Scan(&exists)
		if exists {
			return id.New()
		}
		return trimmed
	}
	summary := map[string]any{}
	for _, kind := range kinds {
		rawRows, _ := source[kind].([]any)
		imported, skipped := 0, 0
		for _, raw := range rawRows {
			row, ok := raw.(map[string]any)
			if !ok || row == nil {
				skipped++
				continue
			}
			now := compatNow()
			createdAt := importTime(row, "createdAt", now)
			updatedAt := importTime(row, "updatedAt", createdAt)
			recordID := nextID(kind, importString(row, "id", ""))
			var insertErr error
			switch kind {
			case "ideas":
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO ideas (id, user_id, title, content, summary, category, tags, format, metadata,
						is_pinned, is_locked, is_encrypted, is_public, is_published, is_workspace, is_trashed, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10,$11,$12,$13,$14,FALSE,$15,$16,$17)`,
					recordID, userID, importString(row, "title", ""), importString(row, "content", ""),
					importNullable(row, "summary"), importNullable(row, "category"), importJSONB(row, "tags", "[]"),
					importString(row, "format", "markdown"), importJSONB(row, "metadata", "{}"),
					importBool(row, "isPinned"), importBool(row, "isLocked"), importBool(row, "isEncrypted"),
					importBool(row, "isPublic") || importBool(row, "isPublished"), importBool(row, "isPublished"),
					importBool(row, "isTrashed"), createdAt, updatedAt)
			case "goals":
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO goals (id, user_id, title, description, status, priority, due_date, tags, metadata,
						is_encrypted, is_workspace, is_trashed, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,FALSE,$11,$12,$13)`,
					recordID, userID, importString(row, "title", ""), importString(row, "description", ""),
					importString(row, "status", "todo"), importString(row, "priority", "medium"), importNullable(row, "dueDate"),
					importJSONB(row, "tags", "[]"), importJSONB(row, "metadata", "{}"), importBool(row, "isEncrypted"),
					importBool(row, "isTrashed"), createdAt, updatedAt)
			case "events":
				var startsAt *time.Time
				if raw, ok := row["startTime"]; ok {
					if text, ok := raw.(string); ok && text != "" {
						if parsed, ok := parseISO(text); ok {
							startsAt = parsed
						}
					}
				}
				if startsAt == nil {
					startsAt = &createdAt
				}
				var endsAt *time.Time
				if raw, ok := row["endTime"]; ok {
					if text, ok := raw.(string); ok && text != "" {
						if parsed, ok := parseISO(text); ok {
							endsAt = parsed
						}
					}
				}
				if endsAt == nil {
					endsAt = startsAt
				}
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO events (id, creator_id, title, description, starts_at, ends_at, all_day, location,
						meeting_url, recurrence_rule, is_public, is_trashed, metadata, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15)`,
					recordID, userID, importString(row, "title", ""), importString(row, "description", ""),
					startsAt, endsAt, importBool(row, "isAllDay"), importNullable(row, "location"),
					importNullable(row, "meetingUrl"), importNullable(row, "recurrenceRule"), importBool(row, "isPublic"),
					importBool(row, "isTrashed") || importBool(row, "isTrash"), importJSONB(row, "metadata", "{}"), createdAt, updatedAt)
			case "forms":
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO forms (id, user_id, title, description, fields, schema_json, metadata, is_public,
						is_published, is_closed, status, is_workspace, is_trashed, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10,$11,FALSE,$12,$13,$14)`,
					recordID, userID, importString(row, "title", "Untitled form"), importString(row, "description", ""),
					importJSONB(row, "fields", "[]"), importJSONB(row, "schemaJson", "{}"), importJSONB(row, "metadata", "{}"),
					importBool(row, "isPublic"), importBool(row, "isPublished"), importBool(row, "isClosed"),
					importString(row, "status", "draft"), importBool(row, "isTrash") || importBool(row, "isTrashed"), createdAt, updatedAt)
			case "workflows":
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO workflows (id, user_id, workflow_id, owner_id, name, description, kind, flow_kind,
						steps, triggers, metadata, is_published, is_workspace, is_trashed, created_at, updated_at)
					VALUES ($1,$2,$1,$2,$3,$4,$5,$5,$6::jsonb,$7::jsonb,$8::jsonb,FALSE,FALSE,$9,$10,$11)`,
					recordID, userID, importString(row, "name", "Untitled flow"), importString(row, "description", ""),
					importString(row, "flowKind", importString(row, "kind", "automation")),
					importJSONB(row, "steps", "[]"), importJSONB(row, "triggers", "[]"), importJSONB(row, "metadata", "{}"),
					importBool(row, "isTrashed"), createdAt, updatedAt)
			case "vaultItems":
				storageVersion := 2
				if value, _ := queryFloat(row, "storageVersion"); value < 2 {
					storageVersion = 2
				}
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO vault_items (id, user_id, title, name, type, kind, encrypted_data, ciphertext, iv,
						metadata, username, password, url, notes, custom_fields, card_number, cardholder_name,
						card_expiry, card_cvv, card_pin, storage_version, is_trashed, is_workspace, created_at, updated_at)
					VALUES ($1,$2,$3,$3,$4,$4,'','',$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,FALSE,$19,$20)`,
					recordID, userID, importString(row, "title", "Untitled"), importString(row, "type", "password"),
					importNullable(row, "iv"), importJSONB(row, "metadata", "{}"), importNullable(row, "username"),
					importNullable(row, "password"), importNullable(row, "url"), importNullable(row, "notes"),
					importNullable(row, "customFields"), importNullable(row, "cardNumber"), importNullable(row, "cardholderName"),
					importNullable(row, "cardExpiry"), importNullable(row, "cardCVV"), importNullable(row, "cardPIN"),
					storageVersion, importBool(row, "isTrashed"), createdAt, updatedAt)
			case "totpSecrets":
				secret := importNullable(row, "encryptedSecret")
				if secret == nil || *secret == "" {
					skipped++
					continue
				}
				_, insertErr = a.DB.Exec(ctx, `
					INSERT INTO totp_secrets (id, user_id, account, account_name, encrypted_secret, secret_ciphertext, metadata, created_at, updated_at)
					VALUES ($1,$2,$3,$3,$4,$4,$5::jsonb,$6,$6)`,
					recordID, userID, importString(row, "account", "Authenticator"), *secret,
					importJSONB(row, "metadata", "{}"), createdAt)
			}
			if insertErr != nil {
				if errors.Is(insertErr, pgx.ErrNoRows) {
					skipped++
				} else {
					skipped++
				}
				continue
			}
			imported++
		}
		summary[kind] = map[string]any{"imported": imported, "skipped": skipped}
	}
	return summary, nil
}
