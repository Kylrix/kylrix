package app

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

// ---- Trash ----

var compatTrashKinds = map[string]string{
	"idea": "ideas", "goal": "goals", "event": "events", "form": "forms",
	"flow": "workflows", "vault": "vault_items", "totp": "totp_secrets", "agent": "agent_sessions",
}

func compatTrashTableID(kind string) string {
	switch kind {
	case "idea":
		return "ideas"
	case "goal":
		return "goals"
	case "event":
		return "events"
	case "form":
		return "forms"
	case "flow":
		return "workflows"
	case "vault":
		return "vault_items"
	case "totp":
		return "totp_secrets"
	case "agent":
		return "agentic_sessions"
	}
	return kind
}

func effectiveDeletedAt(deleted *time.Time, fallback time.Time) string {
	if deleted != nil {
		return isoValue(*deleted)
	}
	return isoValue(fallback)
}

func (a *App) CompatListTrash(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	personalOwners := caps.personalReadOthers(userID)
	perKind := 200

	ideaRows, err := a.DB.Query(ctx, `
		SELECT id, user_id, title, workspace_id, is_encrypted, updated_at, trashed_at
		FROM ideas WHERE is_trashed = TRUE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT $4`, userID, caps.ReadIDs, personalOwners, perKind)
	if err == nil {
		for ideaRows.Next() {
			var itemID, ownerID, title string
			var workspaceID *string
			var encrypted bool
			var updatedAt time.Time
			var deletedAt *time.Time
			if scanErr := ideaRows.Scan(&itemID, &ownerID, &title, &workspaceID, &encrypted, &updatedAt, &deletedAt); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, encrypted) {
				continue
			}
			if title == "" {
				title = "Untitled idea"
			}
			out = append(out, map[string]any{"kind": "idea", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(deletedAt, updatedAt)})
		}
		ideaRows.Close()
	}

	goalRows, err := a.DB.Query(ctx, `
		SELECT id, user_id, title, workspace_id, is_encrypted, updated_at, deleted_at
		FROM goals WHERE is_trashed = TRUE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT $4`, userID, caps.ReadIDs, personalOwners, perKind)
	if err == nil {
		for goalRows.Next() {
			var itemID, ownerID, title string
			var workspaceID *string
			var encrypted bool
			var updatedAt time.Time
			var deletedAt *time.Time
			if scanErr := goalRows.Scan(&itemID, &ownerID, &title, &workspaceID, &encrypted, &updatedAt, &deletedAt); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, encrypted) {
				continue
			}
			if title == "" {
				title = "Untitled goal"
			}
			out = append(out, map[string]any{"kind": "goal", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(deletedAt, updatedAt)})
		}
		goalRows.Close()
	}

	eventRows, err := a.DB.Query(ctx, `
		SELECT id, creator_id, title, workspace_id, updated_at, deleted_at
		FROM events WHERE (is_trashed = TRUE OR is_deleted = TRUE) AND `+a.compatScopeClause("creator_id")+`
		ORDER BY updated_at DESC LIMIT $4`, userID, caps.ReadIDs, personalOwners, perKind)
	if err == nil {
		for eventRows.Next() {
			var itemID, ownerID, title string
			var workspaceID *string
			var updatedAt time.Time
			var deletedAt *time.Time
			if scanErr := eventRows.Scan(&itemID, &ownerID, &title, &workspaceID, &updatedAt, &deletedAt); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, false) {
				continue
			}
			if title == "" {
				title = "Untitled event"
			}
			out = append(out, map[string]any{"kind": "event", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(deletedAt, updatedAt)})
		}
		eventRows.Close()
	}

	formRows, err := a.DB.Query(ctx, `
		SELECT id, user_id, title, workspace_id, updated_at, deleted_at
		FROM forms WHERE is_trashed = TRUE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT $4`, userID, caps.ReadIDs, personalOwners, perKind)
	if err == nil {
		for formRows.Next() {
			var itemID, ownerID, title string
			var workspaceID *string
			var updatedAt time.Time
			var deletedAt *time.Time
			if scanErr := formRows.Scan(&itemID, &ownerID, &title, &workspaceID, &updatedAt, &deletedAt); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, false) {
				continue
			}
			if title == "" {
				title = "Untitled form"
			}
			out = append(out, map[string]any{"kind": "form", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(deletedAt, updatedAt)})
		}
		formRows.Close()
	}

	flowRows, err := a.DB.Query(ctx, `
		SELECT id, user_id, name, workspace_id, updated_at, deleted_at
		FROM workflows WHERE is_trashed = TRUE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT $4`, userID, caps.ReadIDs, personalOwners, perKind)
	if err == nil {
		for flowRows.Next() {
			var itemID, ownerID, title string
			var workspaceID *string
			var updatedAt time.Time
			var deletedAt *time.Time
			if scanErr := flowRows.Scan(&itemID, &ownerID, &title, &workspaceID, &updatedAt, &deletedAt); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, false) {
				continue
			}
			if title == "" {
				title = "Untitled flow"
			}
			out = append(out, map[string]any{"kind": "flow", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(deletedAt, updatedAt)})
		}
		flowRows.Close()
	}

	vaultRows, err := a.DB.Query(ctx, `
		SELECT id, user_id, COALESCE(NULLIF(title,''), NULLIF(name,''), 'Protected item'), type,
		       encrypted_data, iv, metadata, username, password, url, notes, custom_fields,
		       card_number, cardholder_name, card_expiry, card_cvv, card_pin, storage_version,
		       is_workspace, workspace_id, created_at, updated_at, deleted_at
		FROM vault_items WHERE is_trashed = TRUE AND `+a.compatScopeClause("user_id")+`
		ORDER BY updated_at DESC LIMIT $4`, userID, caps.ReadIDs, caps.PersonalKeychainList, perKind)
	if err == nil {
		for vaultRows.Next() {
			var itemID, ownerID, title string
			var typ, encryptedData, iv, metadata, username, password, url, notes, customFields *string
			var cardNumber, cardholderName, cardExpiry, cardCVV, cardPIN *string
			var storageVersion int
			var isWorkspace bool
			var workspaceID *string
			var createdAt, updatedAt time.Time
			var deletedAt *time.Time
			if scanErr := vaultRows.Scan(&itemID, &ownerID, &title, &typ, &encryptedData, &iv, &metadata, &username, &password, &url, &notes, &customFields, &cardNumber, &cardholderName, &cardExpiry, &cardCVV, &cardPIN, &storageVersion, &isWorkspace, &workspaceID, &createdAt, &updatedAt, &deletedAt); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, true) {
				continue
			}
			if title == "" {
				title = "Protected item"
			}
			payload := map[string]any{
				"id": itemID, "title": title, "type": typ, "encryptedData": encryptedData, "iv": iv,
				"metadata": metadata, "username": username, "password": password, "url": url,
				"notes": notes, "customFields": customFields, "cardNumber": cardNumber,
				"cardholderName": cardholderName, "cardExpiry": cardExpiry, "cardCVV": cardCVV,
				"cardPIN": cardPIN, "storageVersion": storageVersion, "isWorkspace": isWorkspace,
				"workspaceId": workspaceID, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
				"isTrashed": true,
			}
			out = append(out, map[string]any{"kind": "vault", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(deletedAt, updatedAt), "payload": payload})
		}
		vaultRows.Close()
	}

	totpRows, err := a.DB.Query(ctx, `
		SELECT id, user_id, account, encrypted_secret, metadata, created_at, updated_at, deleted_at, workspace_id
		FROM totp_secrets WHERE is_trashed = TRUE AND `+a.compatScopeClause("user_id")+`
		ORDER BY created_at DESC LIMIT $4`, userID, caps.ReadIDs, caps.PersonalKeychainList, perKind)
	if err == nil {
		for totpRows.Next() {
			var itemID, ownerID, account string
			var encryptedSecret, metadata *string
			var createdAt, updatedAt time.Time
			var deletedAt *time.Time
			var workspaceID *string
			if scanErr := totpRows.Scan(&itemID, &ownerID, &account, &encryptedSecret, &metadata, &createdAt, &updatedAt, &deletedAt, &workspaceID); scanErr != nil {
				continue
			}
			if !caps.canListRecord(userID, ownerID, workspaceID, true) {
				continue
			}
			if account == "" {
				account = "Untitled authenticator"
			}
			metaText := ""
			if metadata != nil {
				metaText = *metadata
			}
			payload := map[string]any{
				"id": itemID, "account": account, "encryptedSecret": encryptedSecret,
				"metadata": metaText, "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
				"isTrashed": true,
			}
			out = append(out, map[string]any{"kind": "totp", "id": itemID, "title": account, "deletedAt": effectiveDeletedAt(deletedAt, createdAt), "payload": payload})
		}
		totpRows.Close()
	}

	agentRows, err := a.DB.Query(ctx, `
		SELECT id, title, name, workspace_id, updated_at, created_at FROM agent_sessions
		WHERE user_id = $1 AND is_trashed = TRUE ORDER BY updated_at DESC LIMIT $2`, userID, perKind)
	if err == nil {
		for agentRows.Next() {
			var itemID, title, name string
			var workspaceID *string
			var updatedAt, createdAt time.Time
			if scanErr := agentRows.Scan(&itemID, &title, &name, &workspaceID, &updatedAt, &createdAt); scanErr != nil {
				continue
			}
			if workspaceID != nil && !caps.ReadSet[*workspaceID] {
				continue
			}
			if title == "" {
				title = "Untitled session"
			}
			out = append(out, map[string]any{"kind": "agent", "id": itemID, "title": title, "deletedAt": effectiveDeletedAt(nil, updatedAt)})
		}
		agentRows.Close()
	}

	sortTrash(out)
	if len(out) > perKind {
		out = out[:perKind]
	}
	return out, nil
}

func sortTrash(items []map[string]any) {
	for i := 1; i < len(items); i++ {
		for j := i; j > 0; j-- {
			if items[j]["deletedAt"].(string) <= items[j-1]["deletedAt"].(string) {
				break
			}
			items[j], items[j-1] = items[j-1], items[j]
		}
	}
}

type compatTrashRow struct {
	ownerID     string
	workspaceID *string
	encrypted   bool
	isTrashed   bool
	updatedAt   time.Time
	title       string
}

func (a *App) compatTrashRow(ctx context.Context, kind, itemID string) (compatTrashRow, bool, error) {
	var row compatTrashRow
	switch kind {
	case "idea":
		var deletedAt *time.Time
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_encrypted, is_trashed, updated_at, title FROM ideas WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.encrypted, &row.isTrashed, &row.updatedAt, &row.title)
		_ = deletedAt
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		return row, err == nil, err
	case "goal":
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_encrypted, is_trashed, updated_at, title FROM goals WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.encrypted, &row.isTrashed, &row.updatedAt, &row.title)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		return row, err == nil, err
	case "event":
		var isDeleted bool
		err := a.DB.QueryRow(ctx, `SELECT creator_id, workspace_id, is_trashed, is_deleted, updated_at, title FROM events WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.isTrashed, &isDeleted, &row.updatedAt, &row.title)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		row.isTrashed = row.isTrashed || isDeleted
		return row, err == nil, err
	case "form":
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_trashed, updated_at, title FROM forms WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.isTrashed, &row.updatedAt, &row.title)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		return row, err == nil, err
	case "flow":
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_trashed, updated_at, name FROM workflows WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.isTrashed, &row.updatedAt, &row.title)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		return row, err == nil, err
	case "vault":
		row.encrypted = true
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_trashed, updated_at, COALESCE(NULLIF(title,''), NULLIF(name,''), 'Protected item') FROM vault_items WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.isTrashed, &row.updatedAt, &row.title)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		return row, err == nil, err
	case "totp":
		row.encrypted = true
		var meta, createdAt *string
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_trashed, updated_at, account, metadata FROM totp_secrets WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.isTrashed, &row.updatedAt, &row.title, &meta)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		if err == nil {
			row.updatedAt = isoFromMetaOr(meta, createdAt, row.updatedAt)
		}
		return row, err == nil, err
	case "agent":
		err := a.DB.QueryRow(ctx, `SELECT user_id, workspace_id, is_trashed, updated_at, title FROM agent_sessions WHERE id = $1`, itemID).
			Scan(&row.ownerID, &row.workspaceID, &row.isTrashed, &row.updatedAt, &row.title)
		if errors.Is(err, pgx.ErrNoRows) {
			return row, false, nil
		}
		return row, err == nil, err
	}
	return row, false, nil
}

func isoFromMetaOr(meta, createdAt *string, fallback time.Time) time.Time {
	return fallback
}

func (a *App) CompatRestoreTrashItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to restore items")
	}
	kind := strings.TrimSpace(stringValue(body["kind"], 0))
	if _, ok := compatTrashKinds[kind]; !ok {
		return nil, BadRequest("Unknown trash item kind")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, found, err := a.compatTrashRow(ctx, kind, itemID)
	if err != nil {
		return nil, err
	}
	if !found {
		return nil, BadRequest("Item not found")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !caps.canModifyRecord(userID, row.ownerID, row.workspaceID, row.encrypted) {
		return nil, BadRequest("You do not have access to this item")
	}
	if !row.isTrashed {
		res := map[string]any{"kind": kind, "id": itemID, "restored": true, "updatedAt": isoValue(row.updatedAt)}
		return res, nil
	}
	if expectedStale(compatExpected(body), row.updatedAt) {
		return map[string]any{
			"id": itemID, "conflict": "stale", "currentUpdatedAt": isoValue(row.updatedAt),
			"kind": kind, "restored": true,
		}, nil
	}
	now := compatNow()
	nowISO := isoValue(now)
	switch kind {
	case "idea":
		_, err = a.DB.Exec(ctx, `UPDATE ideas SET is_trashed = FALSE, trashed_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "goal":
		_, err = a.DB.Exec(ctx, `UPDATE goals SET is_trashed = FALSE, deleted_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "event":
		_, err = a.DB.Exec(ctx, `UPDATE events SET is_trashed = FALSE, is_deleted = FALSE, deleted_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "form":
		_, err = a.DB.Exec(ctx, `UPDATE forms SET is_trashed = FALSE, deleted_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "flow":
		_, err = a.DB.Exec(ctx, `UPDATE workflows SET is_trashed = FALSE, deleted_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "vault":
		_, err = a.DB.Exec(ctx, `UPDATE vault_items SET is_trashed = FALSE, trashed_at = NULL, deleted_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "totp":
		_, err = a.DB.Exec(ctx, `UPDATE totp_secrets SET is_trashed = FALSE, trashed_at = NULL, deleted_at = NULL, updated_at = $2 WHERE id = $1`, itemID, now)
	case "agent":
		_, err = a.DB.Exec(ctx, `UPDATE agent_sessions SET is_trashed = FALSE, updated_at = $2 WHERE id = $1`, itemID, now)
	}
	if err != nil {
		return nil, err
	}
	broadcastKind := kind
	if kind == "vault" {
		broadcastKind = "vault"
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, row.workspaceID, broadcastKind, itemID, "update", compatTrashTableID(kind), map[string]any{
		"id": itemID, "restored": true, "isTrashed": false, "isTrash": false, "isDeleted": false,
		"deletedAt": nil, "updatedAt": nowISO,
	})
	return map[string]any{"kind": kind, "id": itemID, "restored": true, "updatedAt": nowISO}, nil
}

func (a *App) CompatPurgeTrashItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete items")
	}
	kind := strings.TrimSpace(stringValue(body["kind"], 0))
	if _, ok := compatTrashKinds[kind]; !ok {
		return nil, BadRequest("Unknown trash item kind")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, found, err := a.compatTrashRow(ctx, kind, itemID)
	if err != nil {
		return nil, err
	}
	if !found {
		return nil, BadRequest("Item not found")
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !caps.canModifyRecord(userID, row.ownerID, row.workspaceID, row.encrypted) {
		return nil, BadRequest("You do not have access to this item")
	}
	table := compatTrashKinds[kind]
	if _, err := a.DB.Exec(ctx, `DELETE FROM `+table+` WHERE id = $1`, itemID); err != nil {
		return nil, err
	}
	if kind == "form" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM form_responses WHERE form_id = $1`, itemID)
	}
	if kind == "agent" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM agent_messages WHERE session_id = $1`, itemID)
		_, _ = a.DB.Exec(ctx, `DELETE FROM agent_checkpoints WHERE session_id = $1`, itemID)
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM workspace_objects WHERE entity_id = $1`, itemID)
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, row.workspaceID, kind, itemID, "delete", compatTrashTableID(kind), map[string]any{
		"id": itemID, "purged": true, "deleted": true,
	})
	return map[string]any{"kind": kind, "id": itemID, "purged": true}, nil
}

// ---- Search ----

func compatSnippet(text string, limit int) string {
	clean := strings.Join(strings.Fields(strings.TrimSpace(text)), " ")
	if utf8Len(clean) <= limit {
		return clean
	}
	return truncateRunes(clean, limit) + "…"
}

func utf8Len(value string) int { return len([]rune(value)) }

func (a *App) CompatSearchAll(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	empty := map[string]any{"hits": []map[string]any{}, "hasMore": false}
	if userID == "" {
		return empty, nil
	}
	query := truncateRunes(strings.TrimSpace(stringValue(body["query"], 0)), 80)
	if utf8Len(query) < 2 {
		return empty, nil
	}
	limit := intValue(body["limit"], 24)
	if limit < 1 {
		limit = 24
	}
	if limit > 50 {
		limit = 50
	}
	offset := intValue(body["offset"], 0)
	if offset < 0 {
		offset = 0
	}
	if offset > 200 {
		offset = 200
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	requested := strings.TrimSpace(stringValue(body["workspaceId"], 0))
	if requested != "" && !caps.ReadSet[requested] && !caps.PersonalReadOwners[requested] && requested != userID {
		return empty, nil
	}
	pattern := "%" + query + "%"
	hits := []map[string]any{}
	add := func(kind, hitID, title, snippet string, updatedAt time.Time, workspaceID *string, ownerID string) {
		hit := map[string]any{
			"kind": kind, "id": hitID, "title": title, "snippet": snippet,
			"updatedAt": isoValue(updatedAt), "workspaceId": workspaceID, "ownerId": ownerID,
		}
		hits = append(hits, hit)
	}
	workspaceFilter := func(tableAlias, ownerCol string, idCol string, titleCol string) (string, []any) {
		args := []any{userID, caps.ReadIDs, caps.personalReadOthers(userID)}
		scope := "(" + ownerCol + " = $1 OR workspace_id = ANY($2) OR (workspace_id IS NULL AND " + ownerCol + " = ANY($3)))"
		if requested != "" {
			if requested == userID || caps.PersonalReadOwners[requested] {
				args = append(args, requested)
				scope = "((workspace_id IS NULL AND " + ownerCol + " = $4) OR workspace_id = $4)"
			} else {
				args = append(args, requested)
				scope = "workspace_id = $4"
			}
		}
		args = append(args, pattern)
		pIdx := len(args)
		return scope + " AND (" + titleCol + " ILIKE $" + itoa(pIdx) + ")", args
	}
	itoa := func(n int) string {
		if n == 0 {
			return "0"
		}
		digits := ""
		for n > 0 {
			digits = string(rune('0'+n%10)) + digits
			n /= 10
		}
		return digits
	}

	if scope, args := workspaceFilter("ideas", "user_id", "id", "(title || ' ' || content)"); true {
		args = append(args, 50)
		rows, qErr := a.DB.Query(ctx, `SELECT id, user_id, title, content, workspace_id, is_encrypted, updated_at FROM ideas WHERE is_trashed = FALSE AND `+scope+` ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if qErr == nil {
			for rows.Next() {
				var hitID, ownerID, title, content string
				var workspaceID *string
				var encrypted bool
				var updatedAt time.Time
				if rows.Scan(&hitID, &ownerID, &title, &content, &workspaceID, &encrypted, &updatedAt) == nil && caps.canListRecord(userID, ownerID, workspaceID, encrypted) {
					add("idea", hitID, title, compatSnippet(content, 140), updatedAt, workspaceID, ownerID)
				}
			}
			rows.Close()
		}
	}
	if scope, args := workspaceFilter("goals", "user_id", "id", "(title || ' ' || description)"); true {
		args = append(args, 50)
		rows, qErr := a.DB.Query(ctx, `SELECT id, user_id, title, description, workspace_id, is_encrypted, updated_at FROM goals WHERE is_trashed = FALSE AND `+scope+` ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if qErr == nil {
			for rows.Next() {
				var hitID, ownerID, title, description string
				var workspaceID *string
				var encrypted bool
				var updatedAt time.Time
				if rows.Scan(&hitID, &ownerID, &title, &description, &workspaceID, &encrypted, &updatedAt) == nil && caps.canListRecord(userID, ownerID, workspaceID, encrypted) {
					add("goal", hitID, title, compatSnippet(description, 140), updatedAt, workspaceID, ownerID)
				}
			}
			rows.Close()
		}
	}
	if scope, args := workspaceFilter("events", "creator_id", "id", "(title || ' ' || description)"); true {
		args = append(args, 50)
		rows, qErr := a.DB.Query(ctx, `SELECT id, creator_id, title, description, workspace_id, updated_at FROM events WHERE is_trashed = FALSE AND is_deleted = FALSE AND `+scope+` ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if qErr == nil {
			for rows.Next() {
				var hitID, ownerID, title, description string
				var workspaceID *string
				var updatedAt time.Time
				if rows.Scan(&hitID, &ownerID, &title, &description, &workspaceID, &updatedAt) == nil && caps.canListRecord(userID, ownerID, workspaceID, false) {
					add("event", hitID, title, compatSnippet(description, 140), updatedAt, workspaceID, ownerID)
				}
			}
			rows.Close()
		}
	}
	if scope, args := workspaceFilter("forms", "user_id", "id", "(title || ' ' || description)"); true {
		args = append(args, 50)
		rows, qErr := a.DB.Query(ctx, `SELECT id, user_id, title, description, workspace_id, updated_at FROM forms WHERE is_trashed = FALSE AND `+scope+` ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if qErr == nil {
			for rows.Next() {
				var hitID, ownerID, title, description string
				var workspaceID *string
				var updatedAt time.Time
				if rows.Scan(&hitID, &ownerID, &title, &description, &workspaceID, &updatedAt) == nil && caps.canListRecord(userID, ownerID, workspaceID, false) {
					add("form", hitID, title, compatSnippet(description, 140), updatedAt, workspaceID, ownerID)
				}
			}
			rows.Close()
		}
	}
	if scope, args := workspaceFilter("workflows", "user_id", "id", "(name || ' ' || description)"); true {
		args = append(args, 50)
		rows, qErr := a.DB.Query(ctx, `SELECT id, user_id, name, description, workspace_id, updated_at FROM workflows WHERE is_trashed = FALSE AND `+scope+` ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if qErr == nil {
			for rows.Next() {
				var hitID, ownerID, title, description string
				var workspaceID *string
				var updatedAt time.Time
				if rows.Scan(&hitID, &ownerID, &title, &description, &workspaceID, &updatedAt) == nil && caps.canListRecord(userID, ownerID, workspaceID, false) {
					add("flow", hitID, title, compatSnippet(description, 140), updatedAt, workspaceID, ownerID)
				}
			}
			rows.Close()
		}
	}

	// Directory: users visible to the caller (self plus shared workspace members).
	userRows, qErr := a.DB.Query(ctx, `
		SELECT DISTINCT u.id, u.name, u.username, u.display_username, u.image, u.updated_at
		FROM users u
		LEFT JOIN workspace_members wm ON wm.user_id = u.id
		WHERE (u.id = $1 OR wm.workspace_id = ANY($2))
		AND (u.name ILIKE $3 OR COALESCE(u.username,'') ILIKE $3 OR COALESCE(u.display_username,'') ILIKE $3)
		LIMIT 20`, userID, append(caps.ReadIDs, userID), pattern)
	if qErr == nil {
		for userRows.Next() {
			var uid, name string
			var username, displayUsername, image *string
			var updatedAt time.Time
			if userRows.Scan(&uid, &name, &username, &displayUsername, &image, &updatedAt) == nil {
				resolved := any(nil)
				if username != nil && *username != "" {
					resolved = *username
				} else if displayUsername != nil && *displayUsername != "" {
					resolved = *displayUsername
				}
				snippet := "Kylrix user"
				if uid == userID {
					snippet = "You"
				}
				add("user", uid, name, snippet, updatedAt, nil, uid)
				if resolved == nil {
					// keep map shape explicit
				}
			}
		}
		userRows.Close()
	}

	// Sort: title/snippet relevance then updated desc.
	for _, hit := range hits {
		score := 0
		title := strings.ToLower(stringValue(hit["title"], 0))
		snippet := strings.ToLower(stringValue(hit["snippet"], 0))
		lowered := strings.ToLower(query)
		if title == lowered {
			score += 100
		} else if strings.Contains(title, lowered) {
			score += 50
		}
		if strings.Contains(snippet, lowered) {
			score += 10
		}
		hit["score"] = float64(score)
	}
	for i := 1; i < len(hits); i++ {
		for j := i; j > 0; j-- {
			aScore := hits[j]["score"].(float64)
			bScore := hits[j-1]["score"].(float64)
			if aScore > bScore || (aScore == bScore && hits[j]["updatedAt"].(string) > hits[j-1]["updatedAt"].(string)) {
				hits[j], hits[j-1] = hits[j-1], hits[j]
				continue
			}
			break
		}
	}
	hasMore := len(hits) > offset+limit
	if offset >= len(hits) {
		hits = []map[string]any{}
	} else if offset+limit < len(hits) {
		hits = hits[offset : offset+limit]
	} else {
		hits = hits[offset:]
	}
	return map[string]any{"hits": hits, "hasMore": hasMore}, nil
}

func (a *App) CompatListSearchUsers(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	sharedWorkspaceIDs := append(append([]string{}, caps.ReadIDs...), userID)
	rows, err := a.DB.Query(ctx, `
		SELECT DISTINCT u.id, u.name, u.username, u.display_username, u.image, u.updated_at
		FROM users u
		LEFT JOIN workspace_members wm ON wm.user_id = u.id
		WHERE u.id = $1 OR wm.workspace_id = ANY($2)
		ORDER BY u.updated_at DESC
		LIMIT 200`, userID, sharedWorkspaceIDs)
	if err != nil {
		return nil, err
	}
	type memberRow struct {
		uid, name         string
		username, display *string
		image             *string
		updatedAt         time.Time
	}
	list := []memberRow{}
	for rows.Next() {
		var entry memberRow
		if err := rows.Scan(&entry.uid, &entry.name, &entry.username, &entry.display, &entry.image, &entry.updatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		list = append(list, entry)
	}
	rows.Close()
	for _, entry := range list {
		var resolved any
		if entry.username != nil && *entry.username != "" {
			resolved = *entry.username
		} else if entry.display != nil && *entry.display != "" {
			resolved = *entry.display
		}
		// Only disclose workspace ids/names that the target and caller actually share.
		wsIDs := []string{}
		wsNames := []string{}
		if entry.uid == userID {
			wsIDs = append(wsIDs, userID)
		} else {
			wsRows, wsErr := a.DB.Query(ctx, `
				SELECT w.id, w.name FROM workspaces w
				JOIN workspace_members mine ON mine.workspace_id = w.id AND mine.user_id = $1
				JOIN workspace_members theirs ON theirs.workspace_id = w.id AND theirs.user_id = $2
				WHERE w.deleted_at IS NULL LIMIT 50`, userID, entry.uid)
			if wsErr == nil {
				for wsRows.Next() {
					var wsID, wsName string
					if wsRows.Scan(&wsID, &wsName) == nil {
						wsIDs = append(wsIDs, wsID)
						wsNames = append(wsNames, wsName)
					}
				}
				wsRows.Close()
			}
		}
		out = append(out, map[string]any{
			"kind": "user", "id": entry.uid, "name": entry.name, "username": resolved, "image": entry.image,
			"workspaceIds": wsIDs, "workspaceNames": wsNames, "updatedAt": isoValue(entry.updatedAt),
			"isSelf": entry.uid == userID,
		})
	}
	return out, nil
}

// ---- Move ----

func canonicalMoveKind(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "note", "idea", "ideas":
		return "note"
	case "goal", "goals":
		return "goal"
	case "event", "events":
		return "event"
	case "form", "forms":
		return "form"
	case "credential", "secret", "vault", "vault_item", "vault_items":
		return "credential"
	case "totp", "authenticator":
		return "totp"
	case "flow", "workflow", "workflows":
		return "flow"
	case "agent_session", "agent", "agentic_session", "agent_sessions":
		return "agent_session"
	}
	return ""
}

func (a *App) CompatMoveObjectToWorkspace(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to move this item")
	}
	kind := canonicalMoveKind(stringValue(body["kind"], 0))
	if kind == "" {
		return nil, BadRequest("Unsupported object type")
	}
	itemID := strings.TrimSpace(stringValue(body["itemId"], 0))
	if itemID == "" {
		itemID = strings.TrimSpace(stringValue(body["id"], 0))
	}
	if itemID == "" {
		return nil, BadRequest("Missing object id")
	}
	targetRaw := strings.TrimSpace(stringValue(body["targetWorkspaceId"], 0))
	var target *string
	if targetRaw != "" && targetRaw != userID && targetRaw != "personal" && targetRaw != "inbox" && targetRaw != "default" {
		t := targetRaw
		target = &t
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	if target != nil {
		needsKeychain := kind == "credential" || kind == "totp"
		if needsKeychain {
			if !caps.WriteSet[*target] || !caps.KeychainSet[*target] {
				return nil, BadRequest("You do not have keychain access to that workspace")
			}
		} else if !caps.WriteSet[*target] {
			return nil, BadRequest("You do not have access to that workspace")
		}
	}
	var table, ownerCol string
	var encrypted bool
	switch kind {
	case "note":
		table, ownerCol, encrypted = "ideas", "user_id", false
	case "goal":
		table, ownerCol = "goals", "user_id"
	case "event":
		table, ownerCol = "events", "creator_id"
	case "form":
		table, ownerCol = "forms", "user_id"
	case "flow":
		table, ownerCol = "workflows", "user_id"
	case "credential":
		table, ownerCol, encrypted = "vault_items", "user_id", true
	case "totp":
		table, ownerCol, encrypted = "totp_secrets", "user_id", true
	case "agent_session":
		table, ownerCol = "agent_sessions", "user_id"
	}
	var ownerID string
	var workspaceID *string
	var updatedAt time.Time
	err = a.DB.QueryRow(ctx, `SELECT `+ownerCol+`, workspace_id, updated_at FROM `+table+` WHERE id = $1`, itemID).
		Scan(&ownerID, &workspaceID, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("Item not found")
	}
	if err != nil {
		return nil, err
	}
	if !caps.canModifyRecord(userID, ownerID, workspaceID, encrypted) {
		return nil, BadRequest("Item not found")
	}
	previous := workspaceID
	now := compatNow()
	nowISO := isoValue(now)
	switch kind {
	case "agent_session":
		_, err = a.DB.Exec(ctx, `UPDATE agent_sessions SET workspace_id = $2, updated_at = $3 WHERE id = $1`, itemID, target, now)
	default:
		_, err = a.DB.Exec(ctx, `UPDATE `+table+` SET workspace_id = $2, is_workspace = $3, updated_at = $4 WHERE id = $1`, itemID, target, target != nil, now)
	}
	if err != nil {
		return nil, err
	}
	if kind == "credential" || kind == "totp" {
		if _, ok := body["vault"]; ok && kind == "credential" {
			if payload, isMap := body["vault"].(map[string]any); isMap {
				_, _ = a.DB.Exec(ctx, `UPDATE vault_items SET title = $2, type = $3, metadata = $4::jsonb, updated_at = $5 WHERE id = $1`,
					itemID, stringValue(payload["title"], 0), stringValue(payload["type"], 0), stringValue(payload["metadata"], 0), now)
			}
		}
		if _, ok := body["totp"]; ok && kind == "totp" {
			if payload, isMap := body["totp"].(map[string]any); isMap {
				_, _ = a.DB.Exec(ctx, `UPDATE totp_secrets SET account = $2, encrypted_secret = $3, metadata = $4::jsonb, updated_at = $5 WHERE id = $1`,
					itemID, stringValue(payload["account"], 0), stringValue(payload["encryptedSecret"], 0), stringValue(payload["metadata"], 0), now)
			}
		}
	}
	joinKinds := []string{kind}
	switch kind {
	case "note":
		joinKinds = []string{"note", "idea"}
	case "flow":
		joinKinds = []string{"flow", "workflow"}
	case "credential":
		joinKinds = []string{"credential", "secret", "vault"}
	case "agent_session":
		joinKinds = []string{"agent_session", "agent"}
	}
	if previous != nil && *previous != "" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM workspace_objects WHERE entity_id = $1 AND entity_kind = ANY($2) AND workspace_id = $3`, itemID, joinKinds, *previous)
	}
	if target != nil {
		if _, linkErr := a.DB.Exec(ctx, `
			INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id, created_at)
			VALUES ($1,$2,$3,$4,$5,$6)
			ON CONFLICT (workspace_id, entity_kind, entity_id) DO NOTHING`,
			id.New(), *target, joinKinds[0], itemID, userID, now); linkErr == nil {
			_ = a.compatUpsertWorkspaceLink(ctx, userID, target, joinKinds[0], itemID, now)
		}
	}
	broadcastKind := kind
	switch kind {
	case "note":
		broadcastKind = "idea"
	case "credential":
		broadcastKind = "vault"
	case "agent_session":
		broadcastKind = "agent"
	}
	tableID := compatTrashTableID(map[string]string{
		"note": "idea", "goal": "goal", "event": "event", "form": "form", "flow": "flow",
		"credential": "vault", "totp": "totp", "agent_session": "agent",
	}[kind])
	entity := map[string]any{"id": itemID, "workspaceId": target, "updatedAt": nowISO}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, target, broadcastKind, itemID, "update", tableID, map[string]any{
		"id": itemID, "workspaceId": target, "previousWorkspaceId": previous, "updatedAt": nowISO,
	})
	var prevAny any
	if previous != nil {
		prevAny = *previous
	}
	var workspaceAny any
	if target != nil {
		workspaceAny = *target
	}
	return map[string]any{
		"success": true, "entityKind": kind, "entityId": itemID, "workspaceId": workspaceAny,
		"isWorkspace": target != nil, "updatedAt": nowISO, "previousWorkspaceId": prevAny,
		"entity": entity, "row": entity,
	}, nil
}
