package app

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

func (a *App) ListTrash(ctx context.Context, userID string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	out := make([]map[string]any, 0)

	ideaRows, err := a.DB.Query(ctx, `
		SELECT id, title, trashed_at, updated_at FROM ideas
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for ideaRows.Next() {
		var ideaID, title string
		var trashedAt *time.Time
		var updatedAt time.Time
		if err := ideaRows.Scan(&ideaID, &title, &trashedAt, &updatedAt); err != nil {
			ideaRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": ideaID, "entityKind": "idea", "kind": "idea", "title": title, "trashedAt": timeString(trashedAt), "updatedAt": updatedAt})
	}
	ideaRows.Close()
	if err := ideaRows.Err(); err != nil {
		return nil, err
	}

	goalRows, err := a.DB.Query(ctx, `
		SELECT id, title, trashed_at, updated_at FROM goals
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for goalRows.Next() {
		var goalID, title string
		var trashedAt *time.Time
		var updatedAt time.Time
		if err := goalRows.Scan(&goalID, &title, &trashedAt, &updatedAt); err != nil {
			goalRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": goalID, "entityKind": "goal", "kind": "goal", "title": title, "trashedAt": timeString(trashedAt), "updatedAt": updatedAt})
	}
	goalRows.Close()
	if err := goalRows.Err(); err != nil {
		return nil, err
	}

	eventRows, err := a.DB.Query(ctx, `
		SELECT id, title, updated_at FROM events
		WHERE creator_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for eventRows.Next() {
		var eventID, title string
		var updatedAt time.Time
		if err := eventRows.Scan(&eventID, &title, &updatedAt); err != nil {
			eventRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": eventID, "entityKind": "event", "kind": "event", "title": title, "trashedAt": updatedAt, "updatedAt": updatedAt})
	}
	eventRows.Close()
	if err := eventRows.Err(); err != nil {
		return nil, err
	}

	formRows, err := a.DB.Query(ctx, `
		SELECT id, title, deleted_at, updated_at FROM forms
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for formRows.Next() {
		var formID, title string
		var deletedAt *time.Time
		var updatedAt time.Time
		if err := formRows.Scan(&formID, &title, &deletedAt, &updatedAt); err != nil {
			formRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": formID, "entityKind": "form", "kind": "form", "title": title, "trashedAt": timeString(deletedAt), "updatedAt": updatedAt})
	}
	formRows.Close()
	if err := formRows.Err(); err != nil {
		return nil, err
	}

	flowRows, err := a.DB.Query(ctx, `
		SELECT id, name, updated_at FROM workflows
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for flowRows.Next() {
		var flowID, name string
		var updatedAt time.Time
		if err := flowRows.Scan(&flowID, &name, &updatedAt); err != nil {
			flowRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": flowID, "entityKind": "flow", "kind": "flow", "title": name, "trashedAt": updatedAt, "updatedAt": updatedAt})
	}
	flowRows.Close()
	if err := flowRows.Err(); err != nil {
		return nil, err
	}

	vaultRows, err := a.DB.Query(ctx, `
		SELECT id, name, trashed_at, updated_at FROM vault_items
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for vaultRows.Next() {
		var vaultID, name string
		var trashedAt *time.Time
		var updatedAt time.Time
		if err := vaultRows.Scan(&vaultID, &name, &trashedAt, &updatedAt); err != nil {
			vaultRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": vaultID, "entityKind": "vault", "kind": "vault", "title": name, "trashedAt": timeString(trashedAt), "updatedAt": updatedAt})
	}
	vaultRows.Close()
	if err := vaultRows.Err(); err != nil {
		return nil, err
	}

	totpRows, err := a.DB.Query(ctx, `
		SELECT id, COALESCE(NULLIF(issuer,''), account_name), trashed_at, updated_at FROM totp_secrets
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	for totpRows.Next() {
		var totpID, label string
		var trashedAt *time.Time
		var updatedAt time.Time
		if err := totpRows.Scan(&totpID, &label, &trashedAt, &updatedAt); err != nil {
			totpRows.Close()
			return nil, err
		}
		out = append(out, map[string]any{"id": totpID, "entityKind": "totp", "kind": "totp", "title": label, "trashedAt": timeString(trashedAt), "updatedAt": updatedAt})
	}
	totpRows.Close()
	if err := totpRows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (a *App) RestoreTrashItem(ctx context.Context, userID, entityKind, entityID string) (map[string]any, error) {
	switch normalizeEntityKind(entityKind) {
	case "note":
		tag, err := a.DB.Exec(ctx, `UPDATE ideas SET is_trashed = FALSE, trashed_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	case "goal":
		tag, err := a.DB.Exec(ctx, `UPDATE goals SET is_trashed = FALSE, trashed_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	case "event":
		tag, err := a.DB.Exec(ctx, `UPDATE events SET is_trashed = FALSE, updated_at = now() WHERE id = $1 AND creator_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	case "form":
		tag, err := a.DB.Exec(ctx, `UPDATE forms SET is_trashed = FALSE, deleted_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	case "flow":
		tag, err := a.DB.Exec(ctx, `UPDATE workflows SET is_trashed = FALSE, updated_at = now() WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	case "vault":
		tag, err := a.DB.Exec(ctx, `UPDATE vault_items SET is_trashed = FALSE, trashed_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	case "totp":
		tag, err := a.DB.Exec(ctx, `UPDATE totp_secrets SET is_trashed = FALSE, trashed_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, NotFound("Trash item not found")
		}
	default:
		return nil, BadRequest("Unsupported trash entity kind")
	}
	return map[string]any{"id": entityID, "entityKind": normalizeEntityKind(entityKind), "restored": true, "success": true}, nil
}

func (a *App) PurgeTrash(ctx context.Context, userID, entityKind, entityID string) (map[string]any, error) {
	if entityID == "" {
		return a.purgeAllTrash(ctx, userID)
	}
	kind := normalizeEntityKind(entityKind)
	var tag interface{ RowsAffected() int64 }
	var err error
	switch kind {
	case "note":
		var result interface{ RowsAffected() int64 }
		result, err = a.DB.Exec(ctx, `DELETE FROM ideas WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
		tag = result
	case "goal":
		tag, err = a.DB.Exec(ctx, `DELETE FROM goals WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
	case "event":
		tag, err = a.DB.Exec(ctx, `DELETE FROM events WHERE id = $1 AND creator_id = $2 AND is_trashed = TRUE`, entityID, userID)
	case "form":
		tag, err = a.DB.Exec(ctx, `DELETE FROM forms WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
	case "flow":
		tag, err = a.DB.Exec(ctx, `DELETE FROM workflows WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
	case "vault":
		tag, err = a.DB.Exec(ctx, `DELETE FROM vault_items WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
	case "totp":
		tag, err = a.DB.Exec(ctx, `DELETE FROM totp_secrets WHERE id = $1 AND user_id = $2 AND is_trashed = TRUE`, entityID, userID)
	default:
		return nil, BadRequest("Unsupported trash entity kind")
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NotFound("Trash item not found")
		}
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, NotFound("Trash item not found")
	}
	return map[string]any{"id": entityID, "entityKind": kind, "purged": true, "success": true}, nil
}

func (a *App) purgeAllTrash(ctx context.Context, userID string) (map[string]any, error) {
	purged := int64(0)
	queries := []string{
		`DELETE FROM ideas WHERE user_id = $1 AND is_trashed = TRUE`,
		`DELETE FROM goals WHERE user_id = $1 AND is_trashed = TRUE`,
		`DELETE FROM events WHERE creator_id = $1 AND is_trashed = TRUE`,
		`DELETE FROM forms WHERE user_id = $1 AND is_trashed = TRUE`,
		`DELETE FROM workflows WHERE user_id = $1 AND is_trashed = TRUE`,
		`DELETE FROM vault_items WHERE user_id = $1 AND is_trashed = TRUE`,
		`DELETE FROM totp_secrets WHERE user_id = $1 AND is_trashed = TRUE`,
	}
	for _, query := range queries {
		tag, err := a.DB.Exec(ctx, query, userID)
		if err != nil {
			return nil, err
		}
		purged += tag.RowsAffected()
	}
	return map[string]any{"purged": purged, "success": true}, nil
}
