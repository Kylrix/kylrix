package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type vaultItemRecord struct {
	ID          string
	UserID      string
	Name        string
	Kind        string
	Ciphertext  string
	Nonce       string
	Metadata    map[string]any
	WorkspaceID *string
	IsEncrypted bool
	IsPublic    bool
	IsTrashed   bool
	TrashedAt   *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (v vaultItemRecord) view() map[string]any {
	return map[string]any{
		"id": v.ID, "userId": v.UserID, "name": v.Name, "title": v.Name, "kind": v.Kind,
		"itemType": v.Kind, "ciphertext": v.Ciphertext, "nonce": v.Nonce, "metadata": v.Metadata,
		"workspaceId": v.WorkspaceID, "isEncrypted": v.IsEncrypted, "isPublic": v.IsPublic,
		"isTrashed": v.IsTrashed, "trashedAt": timeString(v.TrashedAt),
		"createdAt": v.CreatedAt, "updatedAt": v.UpdatedAt,
	}
}

const vaultColumns = `id, user_id, name, kind, ciphertext, nonce, metadata, workspace_id,
	is_encrypted, is_public, is_trashed, trashed_at, created_at, updated_at`

func scanVaultItem(scanner rowScanner) (vaultItemRecord, error) {
	var v vaultItemRecord
	var metadataJSON []byte
	err := scanner.Scan(&v.ID, &v.UserID, &v.Name, &v.Kind, &v.Ciphertext, &v.Nonce, &metadataJSON,
		&v.WorkspaceID, &v.IsEncrypted, &v.IsPublic, &v.IsTrashed, &v.TrashedAt, &v.CreatedAt, &v.UpdatedAt)
	if err != nil {
		return v, err
	}
	v.Metadata = decodeJSONMap(metadataJSON)
	return v, nil
}

func (a *App) ListVaultItems(ctx context.Context, userID string, workspaceID *string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `SELECT `+vaultColumns+` FROM vault_items
			WHERE workspace_id = $2 AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT $1`, limit, *ws)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+vaultColumns+` FROM vault_items
			WHERE user_id = $1 AND workspace_id IS NULL AND is_trashed = FALSE
			ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanVaultItem(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetVaultItem(ctx context.Context, userID, vaultID string) (map[string]any, error) {
	rec, err := scanVaultItem(a.DB.QueryRow(ctx, `SELECT `+vaultColumns+` FROM vault_items WHERE id = $1 AND is_trashed = FALSE`, vaultID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Vault item not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func decodeVaultPayload(body map[string]any) (ciphertext, nonce string, err error) {
	ciphertext = strings.TrimSpace(stringValue(firstPresent(body, "ciphertext", "encryptedData", "encrypted_data", "wrappedKey"), 0))
	nonce = strings.TrimSpace(stringValue(firstPresent(body, "nonce", "iv", "salt"), 0))
	hasPlaintext := firstPresent(body, "secret", "password", "username", "url", "notes") != nil
	if ciphertext == "" && hasPlaintext {
		return "", "", BadRequest("Vault items must be encrypted by the client (ciphertext and nonce required)")
	}
	if ciphertext == "" {
		return "", "", BadRequest("ciphertext is required")
	}
	if nonce == "" {
		return "", "", BadRequest("nonce is required")
	}
	return ciphertext, nonce, nil
}

func (a *App) CreateVaultItem(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	name := strings.TrimSpace(stringValue(firstPresent(body, "name", "title"), 200))
	if name == "" {
		return nil, BadRequest("name required")
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	ciphertext, nonce, err := decodeVaultPayload(body)
	if err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(stringValue(firstPresent(body, "itemType", "kind", "type"), 50))
	if kind == "" {
		kind = "login"
	}
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	itemID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO vault_items (id, user_id, name, kind, ciphertext, nonce, metadata, workspace_id,
				is_encrypted, is_public, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,TRUE,$9,$10,$10)`,
			itemID, userID, name, kind, ciphertext, nonce, string(metadataJSON), workspaceID,
			boolValue(firstPresent(body, "isPublic", "is_public")), now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "vault", EntityID: itemID,
			Operation: "create", TableID: "vault_items",
			Payload: map[string]any{
				"id": itemID, "name": name, "kind": kind, "metadata": decodeJSONMap(metadataJSON),
				"workspaceId": workspaceID, "isEncrypted": true, "createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetVaultItem(ctx, userID, itemID)
}

func (a *App) UpdateVaultItem(ctx context.Context, userID, vaultID string, body map[string]any) (map[string]any, error) {
	rec, err := scanVaultItem(a.DB.QueryRow(ctx, `SELECT `+vaultColumns+` FROM vault_items WHERE id = $1 AND is_trashed = FALSE`, vaultID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Vault item not found")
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
	if value, ok := pickString(body, "name", "title"); ok && strings.TrimSpace(value) != "" {
		name = stringValue(strings.TrimSpace(value), 200)
	}
	kind := rec.Kind
	if value, ok := pickString(body, "itemType", "kind", "type"); ok && strings.TrimSpace(value) != "" {
		kind = stringValue(strings.TrimSpace(value), 50)
	}
	ciphertext := rec.Ciphertext
	nonce := rec.Nonce
	if value, present := pick(body, "ciphertext", "encryptedData", "encrypted_data", "secret"); present {
		if text := strings.TrimSpace(stringValue(value, 0)); text != "" {
			ciphertext = text
		}
	}
	if value, present := pick(body, "nonce", "iv", "salt"); present {
		if text := strings.TrimSpace(stringValue(value, 0)); text != "" {
			nonce = text
		}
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
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE vault_items SET name=$2, kind=$3, ciphertext=$4, nonce=$5, metadata=$6::jsonb,
				workspace_id=$7, updated_at=$8 WHERE id=$1`,
			vaultID, name, kind, ciphertext, nonce, string(metadataJSON), newWorkspace, now); err != nil {
			return err
		}
		if workspaceChanged {
			if err := a.setWorkspaceLinkTx(ctx, tx, rec.UserID, "vault", vaultID, newWorkspace); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: newWorkspace, EntityKind: "vault", EntityID: vaultID,
			Operation: "update", TableID: "vault_items",
			Payload: map[string]any{"id": vaultID, "name": name, "kind": kind, "metadata": metadata, "workspaceId": newWorkspace, "updatedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetVaultItem(ctx, userID, vaultID)
}

func (a *App) DeleteVaultItem(ctx context.Context, userID, vaultID string) (map[string]any, error) {
	rec, err := scanVaultItem(a.DB.QueryRow(ctx, `SELECT `+vaultColumns+` FROM vault_items WHERE id = $1 AND is_trashed = FALSE`, vaultID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Vault item not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	if _, err := a.DB.Exec(ctx, `UPDATE vault_items SET is_trashed = TRUE, trashed_at = $2, updated_at = $2 WHERE id = $1`, vaultID, now); err != nil {
		return nil, err
	}
	return map[string]any{"id": vaultID, "success": true, "trashed": true}, nil
}

func (a *App) VaultKeychainStatus(ctx context.Context, userID string) (map[string]any, error) {
	var keyCount int
	if err := a.DB.QueryRow(ctx, `SELECT count(*) FROM keychain WHERE user_id = $1`, userID).Scan(&keyCount); err != nil {
		return nil, err
	}
	var workspaceCount int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM vault_items WHERE user_id = $1 AND is_trashed = FALSE`, userID).Scan(&workspaceCount)
	return map[string]any{
		"mode": "managed", "managedEnabled": true, "personalKeychain": keyCount > 0,
		"hasManagedKey": true, "keychainCount": keyCount, "vaultItemCount": workspaceCount,
	}, nil
}

func (a *App) UnlockVault(ctx context.Context, userID string) (map[string]any, error) {
	status, err := a.VaultKeychainStatus(ctx, userID)
	if err != nil {
		return nil, err
	}
	status["unlocked"] = true
	status["tokenId"] = "self-hosted-managed"
	return status, nil
}

func (a *App) ListTotp(ctx context.Context, userID string, workspaceID *string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `
			SELECT id, user_id, issuer, account_name, secret_ciphertext, nonce, metadata, workspace_id,
				is_encrypted, is_trashed, created_at, updated_at
			FROM totp_secrets WHERE workspace_id = $2 AND is_trashed = FALSE
			ORDER BY updated_at DESC LIMIT $1`, limit, *ws)
	} else {
		rows, err = a.DB.Query(ctx, `
			SELECT id, user_id, issuer, account_name, secret_ciphertext, nonce, metadata, workspace_id,
				is_encrypted, is_trashed, created_at, updated_at
			FROM totp_secrets WHERE user_id = $1 AND workspace_id IS NULL AND is_trashed = FALSE
			ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var totpID, ownerID, issuer, accountName, ciphertext, nonce string
		var metadataJSON []byte
		var workspaceIDVal *string
		var isEncrypted, isTrashed bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&totpID, &ownerID, &issuer, &accountName, &ciphertext, &nonce, &metadataJSON,
			&workspaceIDVal, &isEncrypted, &isTrashed, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": totpID, "userId": ownerID, "issuer": issuer, "accountName": accountName,
			"secretCiphertext": ciphertext, "nonce": nonce, "metadata": decodeJSONMap(metadataJSON),
			"workspaceId": workspaceIDVal, "isEncrypted": isEncrypted, "createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CreateTotp(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	issuer := strings.TrimSpace(stringValue(firstPresent(body, "issuer", "name"), 200))
	accountName := strings.TrimSpace(stringValue(firstPresent(body, "accountName", "account_name", "account"), 300))
	if issuer == "" && accountName == "" {
		return nil, BadRequest("issuer or accountName is required")
	}
	ciphertext := strings.TrimSpace(stringValue(firstPresent(body, "secretCiphertext", "secret_ciphertext", "ciphertext", "encryptedData", "encrypted_data"), 0))
	nonce := strings.TrimSpace(stringValue(firstPresent(body, "nonce", "iv", "salt"), 0))
	if ciphertext == "" && firstPresent(body, "secret", "code") != nil {
		return nil, BadRequest("Auth codes must be encrypted by the client (secretCiphertext and nonce required)")
	}
	if ciphertext == "" || nonce == "" {
		return nil, BadRequest("secretCiphertext and nonce are required")
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	totpID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO totp_secrets (id, user_id, issuer, account_name, secret_ciphertext, nonce, metadata, workspace_id, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$9)`,
			totpID, userID, issuer, accountName, ciphertext, nonce, string(metadataJSON), workspaceID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "totp", EntityID: totpID,
			Operation: "create", TableID: "totp_secrets",
			Payload: map[string]any{"id": totpID, "issuer": issuer, "accountName": accountName, "workspaceId": workspaceID, "createdAt": now, "updatedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{
		"id": totpID, "issuer": issuer, "accountName": accountName, "secretCiphertext": ciphertext,
		"nonce": nonce, "metadata": decodeJSONMap(metadataJSON), "workspaceId": workspaceID, "createdAt": now, "updatedAt": now,
	}, nil
}

func (a *App) GetTotp(ctx context.Context, userID, totpID string) (map[string]any, error) {
	var ownerID, issuer, accountName, ciphertext, nonce string
	var metadataJSON []byte
	var workspaceID *string
	var createdAt, updatedAt time.Time
	err := a.DB.QueryRow(ctx, `
		SELECT user_id, issuer, account_name, secret_ciphertext, nonce, metadata, workspace_id, created_at, updated_at
		FROM totp_secrets WHERE id = $1 AND is_trashed = FALSE`, totpID).
		Scan(&ownerID, &issuer, &accountName, &ciphertext, &nonce, &metadataJSON, &workspaceID, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Authenticator not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, ownerID, workspaceID, false); err != nil {
		return nil, err
	}
	return map[string]any{
		"id": totpID, "userId": ownerID, "issuer": issuer, "accountName": accountName,
		"secretCiphertext": ciphertext, "nonce": nonce, "metadata": decodeJSONMap(metadataJSON),
		"workspaceId": workspaceID, "createdAt": createdAt, "updatedAt": updatedAt,
	}, nil
}

func (a *App) UpdateTotp(ctx context.Context, userID, totpID string, body map[string]any) (map[string]any, error) {
	current, err := a.GetTotp(ctx, userID, totpID)
	if err != nil {
		return nil, err
	}
	ownerID := stringValue(current["userId"], 0)
	var workspaceID *string
	if current["workspaceId"] != nil {
		if text, ok := current["workspaceId"].(string); ok {
			workspaceID = &text
		} else if ptr, ok := current["workspaceId"].(*string); ok {
			workspaceID = ptr
		}
	}
	if err := a.entityWorkspaceAccess(ctx, userID, ownerID, workspaceID, true); err != nil {
		return nil, err
	}
	issuer := stringValue(current["issuer"], 0)
	if value, ok := pickString(body, "issuer", "name"); ok {
		issuer = stringValue(value, 200)
	}
	accountName := stringValue(current["accountName"], 0)
	if value, ok := pickString(body, "accountName", "account_name", "account"); ok {
		accountName = stringValue(value, 300)
	}
	ciphertext := stringValue(current["secretCiphertext"], 0)
	if value, present := pick(body, "secretCiphertext", "secret_ciphertext", "ciphertext", "encryptedData", "encrypted_data"); present {
		if text := strings.TrimSpace(stringValue(value, 0)); text != "" {
			ciphertext = text
		}
	}
	nonce := stringValue(current["nonce"], 0)
	if value, present := pick(body, "nonce", "iv", "salt"); present {
		if text := strings.TrimSpace(stringValue(value, 0)); text != "" {
			nonce = text
		}
	}
	metadata := current["metadata"]
	if merged := decodeJSONMap(mustJSON(metadata)); true {
		if value, ok := pick(body, "metadata"); ok {
			raw, err := mergeMetadata(mustJSON(merged), value)
			if err != nil {
				return nil, wrapDBError(err)
			}
			metadata = decodeJSONMap(raw)
		} else {
			metadata = merged
		}
	}
	metadataJSON := mustJSON(metadata)
	now := time.Now().UTC()
	if _, err := a.DB.Exec(ctx, `
		UPDATE totp_secrets SET issuer=$2, account_name=$3, secret_ciphertext=$4, nonce=$5,
			metadata=$6::jsonb, updated_at=$7 WHERE id=$1`,
		totpID, issuer, accountName, ciphertext, nonce, string(metadataJSON), now); err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetTotp(ctx, userID, totpID)
}

func (a *App) DeleteTotp(ctx context.Context, userID, totpID string) (map[string]any, error) {
	current, err := a.GetTotp(ctx, userID, totpID)
	if err != nil {
		return nil, err
	}
	ownerID := stringValue(current["userId"], 0)
	var workspaceID *string
	if ptr, ok := current["workspaceId"].(*string); ok {
		workspaceID = ptr
	}
	if err := a.entityWorkspaceAccess(ctx, userID, ownerID, workspaceID, true); err != nil {
		return nil, err
	}
	if _, err := a.DB.Exec(ctx, `UPDATE totp_secrets SET is_trashed = TRUE, trashed_at = now(), updated_at = now() WHERE id = $1`, totpID); err != nil {
		return nil, err
	}
	return map[string]any{"id": totpID, "success": true, "trashed": true}, nil
}
