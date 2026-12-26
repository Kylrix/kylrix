package app

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/argon2"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

const (
	compatPublicVaultSuspensionThreshold = 3
	vaultCompatListLimit                 = 500
)

var vaultCompatFieldKeys = []string{
	"name", "username", "password", "url", "notes", "customFields",
	"cardNumber", "cardholderName", "cardExpiry", "cardCVV", "cardPIN",
}

func vaultCompatMetaFromRaw(raw []byte) map[string]any {
	if len(raw) == 0 {
		return map[string]any{}
	}
	var parsed map[string]any
	if err := json.Unmarshal(raw, &parsed); err == nil && parsed != nil {
		return parsed
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil && strings.TrimSpace(text) != "" {
		if err := json.Unmarshal([]byte(text), &parsed); err == nil && parsed != nil {
			return parsed
		}
	}
	return map[string]any{}
}

func vaultCompatParseMetaInput(raw any) map[string]any {
	if raw == nil {
		return map[string]any{}
	}
	switch value := raw.(type) {
	case map[string]any:
		return cloneCompatMap(value)
	case []byte:
		return vaultCompatMetaFromRaw(value)
	case string:
		trimmed := strings.TrimSpace(value)
		if trimmed == "" {
			return map[string]any{}
		}
		var parsed map[string]any
		if err := json.Unmarshal([]byte(trimmed), &parsed); err == nil && parsed != nil {
			return parsed
		}
		var quoted string
		if err := json.Unmarshal([]byte(trimmed), &quoted); err == nil && strings.TrimSpace(quoted) != "" {
			if err := json.Unmarshal([]byte(quoted), &parsed); err == nil && parsed != nil {
				return parsed
			}
		}
	}
	return map[string]any{}
}

func cloneCompatMap(input map[string]any) map[string]any {
	out := make(map[string]any, len(input))
	for k, v := range input {
		out[k] = v
	}
	return out
}

func vaultCompatMetaJSON(meta map[string]any) string {
	if meta == nil {
		meta = map[string]any{}
	}
	raw, err := json.Marshal(meta)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

func vaultCompatMetaValue(meta map[string]any, key string) *string {
	if meta == nil {
		return nil
	}
	if raw, ok := meta[key]; ok {
		if text, ok := raw.(string); ok {
			return &text
		}
	}
	return nil
}

func vaultCompatMetaBool(meta map[string]any, key string) bool {
	if raw, ok := meta[key]; ok {
		if value, ok := raw.(bool); ok {
			return value
		}
	}
	return false
}

func vaultCompatMetaNumber(meta map[string]any, key string) (float64, bool) {
	if raw, ok := meta[key]; ok {
		switch v := raw.(type) {
		case float64:
			return v, true
		case int:
			return float64(v), true
		case int64:
			return float64(v), true
		case json.Number:
			f, err := v.Float64()
			return f, err == nil
		}
	}
	return 0, false
}

func vaultCompatStringOrNil(value *string) any {
	if value == nil {
		return nil
	}
	return *value
}

func vaultCompatNonEmpty(value *string) *string {
	if value == nil || *value == "" {
		return nil
	}
	return value
}

func vaultCompatMetaIsShared(meta map[string]any) bool {
	return vaultCompatMetaBool(meta, "isPublic") || vaultCompatMetaBool(meta, "isGuest") || vaultCompatMetaBool(meta, "isShared")
}

func vaultCompatWorkspaceKeyAAD(meta map[string]any, objectID string) any {
	scheme, _ := meta["keyScheme"].(string)
	wsID, _ := meta["keyWorkspaceId"].(string)
	keyID, _ := meta["keyId"].(string)
	epoch, okEpoch := vaultCompatMetaNumber(meta, "keyEpoch")
	if scheme != "wdek_v1" || wsID == "" || keyID == "" || !okEpoch {
		return nil
	}
	version := 1
	if raw, ok := meta["keyAadVersion"].(float64); ok && int(raw) == 2 {
		version = 2
	}
	if version == 2 {
		return fmt.Sprintf("kylrix-workspace-object-data:v2:%s:%s", wsID, objectID)
	}
	return fmt.Sprintf("kylrix-workspace-object:v1:%s:%s:%s:%d", wsID, objectID, keyID, int(epoch))
}

type vaultCompatKeychainScope struct {
	workspaceIDs      []string
	personalOwners    []string
	caps              CompatCaps
	keychainWorkspace map[string]bool
	personalKeychain  map[string]bool
}

func (a *App) vaultCompatKeychainScope(ctx context.Context, userID string) (vaultCompatKeychainScope, error) {
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return vaultCompatKeychainScope{}, err
	}
	scope := vaultCompatKeychainScope{
		caps: caps, keychainWorkspace: map[string]bool{}, personalKeychain: map[string]bool{},
	}
	for wsID := range caps.KeychainSet {
		scope.workspaceIDs = append(scope.workspaceIDs, wsID)
		scope.keychainWorkspace[wsID] = true
	}
	for owner, hasKeychain := range caps.PersonalKeychain {
		if !hasKeychain {
			continue
		}
		scope.personalKeychain[owner] = true
		if owner != userID {
			scope.personalOwners = append(scope.personalOwners, owner)
		}
	}
	return scope, nil
}

func (s vaultCompatKeychainScope) canWrite(userID, ownerID string, workspaceID *string) bool {
	if ownerID == userID {
		return true
	}
	if workspaceID != nil && *workspaceID != "" {
		return s.caps.WriteSet[*workspaceID] && s.keychainWorkspace[*workspaceID]
	}
	return s.caps.PersonalWriteOwners[ownerID] && s.personalKeychain[ownerID]
}

func (s vaultCompatKeychainScope) canRead(userID, ownerID string, workspaceID *string) bool {
	if ownerID == userID {
		return true
	}
	if workspaceID != nil && *workspaceID != "" {
		return s.caps.ReadSet[*workspaceID] && s.keychainWorkspace[*workspaceID]
	}
	return s.personalKeychain[ownerID]
}

func (a *App) vaultCompatLoadLinks(ctx context.Context, kinds []string, entityIDs []string) (map[string][]string, error) {
	out := map[string][]string{}
	if len(entityIDs) == 0 {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT entity_id, workspace_id FROM workspace_objects
		WHERE entity_kind = ANY($1) AND entity_id = ANY($2)`, kinds, entityIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var entityID, wsID string
		if err := rows.Scan(&entityID, &wsID); err != nil {
			return nil, err
		}
		out[entityID] = append(out[entityID], wsID)
	}
	return out, rows.Err()
}

type vaultCompatRow struct {
	ID                string
	UserID            string
	Title             string
	Type              string
	EncryptedData     string
	IV                *string
	MetadataRaw       []byte
	Username          *string
	Password          *string
	URL               *string
	Notes             *string
	CustomFields      *string
	CardNumber        *string
	CardholderName    *string
	CardExpiry        *string
	CardCVV           *string
	CardPIN           *string
	IsTrashed         bool
	IsWorkspace       bool
	WorkspaceID       *string
	StorageVersion    int
	DeletedAt         *time.Time
	CreatedAt         time.Time
	UpdatedAt         time.Time
	PublicSuspended   bool
	PublicSuspendedAt *time.Time
	PublicReportCount int
}

func scanVaultCompatRow(scanner interface {
	Scan(dest ...any) error
}) (vaultCompatRow, error) {
	var row vaultCompatRow
	err := scanner.Scan(
		&row.ID, &row.UserID, &row.Title, &row.Type, &row.EncryptedData, &row.IV, &row.MetadataRaw,
		&row.Username, &row.Password, &row.URL, &row.Notes, &row.CustomFields,
		&row.CardNumber, &row.CardholderName, &row.CardExpiry, &row.CardCVV, &row.CardPIN,
		&row.IsTrashed, &row.IsWorkspace, &row.WorkspaceID, &row.StorageVersion, &row.DeletedAt,
		&row.CreatedAt, &row.UpdatedAt, &row.PublicSuspended, &row.PublicSuspendedAt, &row.PublicReportCount,
	)
	return row, err
}

const vaultCompatRowColumns = `id, user_id, COALESCE(title, name, ''), COALESCE(type, kind, 'login'),
	COALESCE(encrypted_data, ciphertext, ''), COALESCE(iv, nonce), metadata,
	username, password, url, notes, custom_fields, card_number, cardholder_name,
	card_expiry, card_cvv, card_pin, is_trashed, is_workspace, workspace_id,
	COALESCE(storage_version, 1), deleted_at, created_at, updated_at,
	public_suspended, public_suspended_at, public_suspension_report_count`

func (r vaultCompatRow) meta() map[string]any { return vaultCompatMetaFromRaw(r.MetadataRaw) }

func (r vaultCompatRow) readFields() map[string]any {
	meta := r.meta()
	isV2 := r.StorageVersion >= 2
	pick := func(key string, column *string) any {
		if isV2 {
			if column == nil || *column == "" {
				return nil
			}
			return *column
		}
		if value := vaultCompatMetaValue(meta, key); value != nil && *value != "" {
			return *value
		}
		return nil
	}
	name := r.Title
	if !isV2 {
		if metaName := vaultCompatMetaValue(meta, "name"); metaName != nil && *metaName != "" {
			name = *metaName
		}
	}
	password := pick("password", r.Password)
	if !isV2 && password == nil {
		if metaPass := vaultCompatMetaValue(meta, "password"); metaPass != nil && *metaPass != "" {
			password = *metaPass
		} else if r.EncryptedData != "" {
			password = r.EncryptedData
		}
	}
	dek := vaultCompatMetaValue(meta, "dek")
	var dekVal any
	if dek != nil && *dek != "" {
		dekVal = *dek
	}
	return map[string]any{
		"name": name, "username": pick("username", r.Username), "password": password,
		"url": pick("url", r.URL), "notes": pick("notes", r.Notes),
		"customFields":   pick("customFields", r.CustomFields),
		"cardNumber":     pick("cardNumber", r.CardNumber),
		"cardholderName": pick("cardholderName", r.CardholderName),
		"cardExpiry":     pick("cardExpiry", r.CardExpiry),
		"cardCVV":        pick("cardCVV", r.CardCVV), "cardPIN": pick("cardPIN", r.CardPIN),
		"dek": dekVal,
	}
}

func (r vaultCompatRow) itemType() string {
	meta := r.meta()
	if value := vaultCompatMetaValue(meta, "itemType"); value != nil && *value != "" {
		return *value
	}
	if value := vaultCompatMetaValue(meta, "type"); value != nil && *value != "" {
		return *value
	}
	if r.Type != "" {
		return r.Type
	}
	return "login"
}

func (r vaultCompatRow) view(links []string, keychainSet map[string]bool) map[string]any {
	meta := r.meta()
	fields := r.readFields()
	workspaceIDs := []string{}
	for _, ws := range links {
		if keychainSet[ws] && !containsCompatString(workspaceIDs, ws) {
			workspaceIDs = append(workspaceIDs, ws)
		}
	}
	if r.WorkspaceID != nil && *r.WorkspaceID != "" && keychainSet[*r.WorkspaceID] && !containsCompatString(workspaceIDs, *r.WorkspaceID) {
		workspaceIDs = append(workspaceIDs, *r.WorkspaceID)
	}
	var primary any
	if len(workspaceIDs) > 0 {
		primary = workspaceIDs[0]
	} else if r.WorkspaceID != nil {
		primary = *r.WorkspaceID
	}
	storageVersion := r.StorageVersion
	if storageVersion >= 2 {
		storageVersion = 2
	} else {
		storageVersion = 1
	}
	return map[string]any{
		"id": r.ID, "type": r.Type, "itemType": r.itemType(), "storageVersion": storageVersion,
		"workspaceId": primary, "workspaceIds": workspaceIDs, "userId": r.UserID,
		"isWorkspace": r.IsWorkspace || (r.WorkspaceID != nil && *r.WorkspaceID != "") || len(workspaceIDs) > 0,
		"createdAt":   isoValue(r.CreatedAt), "updatedAt": isoValue(r.UpdatedAt),
		"name": fields["name"], "username": fields["username"], "password": fields["password"],
		"url": fields["url"], "notes": fields["notes"], "customFields": fields["customFields"],
		"cardNumber": fields["cardNumber"], "cardholderName": fields["cardholderName"],
		"cardExpiry": fields["cardExpiry"], "cardCVV": fields["cardCVV"], "cardPIN": fields["cardPIN"],
		"dek": fields["dek"], "metadata": vaultCompatMetaJSON(meta),
		"isPublic": vaultCompatMetaBool(meta, "isPublic"), "isGuest": vaultCompatMetaBool(meta, "isGuest"),
		"isShared": vaultCompatMetaBool(meta, "isShared"),
	}
}

func (r vaultCompatRow) publicView() map[string]any {
	meta := r.meta()
	fields := r.readFields()
	return map[string]any{
		"id": r.ID, "keyAad": vaultCompatWorkspaceKeyAAD(meta, r.ID), "itemType": r.itemType(),
		"name": fields["name"], "username": fields["username"], "password": fields["password"],
		"url": fields["url"], "notes": fields["notes"], "customFields": fields["customFields"],
		"cardNumber": fields["cardNumber"], "cardholderName": fields["cardholderName"],
		"cardExpiry": fields["cardExpiry"], "cardCVV": fields["cardCVV"], "cardPIN": fields["cardPIN"],
		"updatedAt": isoValue(r.UpdatedAt),
	}
}

func containsCompatString(list []string, target string) bool {
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}

func (a *App) CompatGetVaultKeychain(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, account, type, encrypted_payload, nonce, metadata, created_at, updated_at
		FROM keychain WHERE user_id = $1 AND type <> 'identity' LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var rowID, account, kind, payload string
		var nonce *string
		var metaRaw []byte
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&rowID, &account, &kind, &payload, &nonce, &metaRaw, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		meta := vaultCompatMetaFromRaw(metaRaw)
		salt := ""
		if nonce != nil {
			salt = *nonce
		} else if value := vaultCompatMetaValue(meta, "salt"); value != nil {
			salt = *value
		}
		var params any
		if raw, ok := meta["params"]; ok {
			switch v := raw.(type) {
			case string:
				parsed := vaultCompatParseMetaInput(v)
				if len(parsed) > 0 {
					params = parsed
				} else {
					params = v
				}
			case map[string]any:
				clean := map[string]any{}
				for k, val := range v {
					switch val.(type) {
					case string, float64, bool, nil:
						clean[k] = val
					}
				}
				if len(clean) > 0 {
					params = clean
				}
			}
		} else {
			clean := map[string]any{}
			for k, val := range meta {
				switch val.(type) {
				case string, float64, bool, nil:
					clean[k] = val
				}
			}
			if len(clean) > 0 {
				params = clean
			}
		}
		isArgon := false
		if kind == "password" {
			if raw, ok := meta["isArgon"].(bool); ok {
				isArgon = raw
			} else if strings.Contains(strings.ToLower(fmt.Sprint(params)), "argon") {
				isArgon = true
			} else if decoded, err := decodeCompatSalt(salt); err == nil && len(decoded) == 32 {
				isArgon = true
			}
		}
		entry := map[string]any{
			"id": rowID, "account": account, "type": kind, "wrappedKey": payload,
			"salt": salt, "params": params, "isArgon": isArgon,
			"isPending": vaultCompatMetaBool(meta, "isPending"),
		}
		if kind == "passkey" {
			for _, key := range []string{"credentialId", "publicKey", "counter", "transports", "authPasskey", "rpId", "prf", "name", "createdAt", "deviceType", "backedUp", "aaguid"} {
				if val, ok := meta[key]; ok {
					entry[key] = val
				}
			}
			if entry["createdAt"] == nil {
				entry["createdAt"] = isoValue(createdAt)
			}
		}
		out = append(out, entry)
	}
	return out, rows.Err()
}

func decodeCompatSalt(raw string) ([]byte, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("empty salt")
	}
	if len(trimmed)%2 == 0 && len(trimmed) >= 32 && len(trimmed) <= 64 && isCompatHex(trimmed) {
		return hex.DecodeString(trimmed)
	}
	if decoded, err := base64.StdEncoding.DecodeString(trimmed); err == nil {
		return decoded, nil
	}
	return []byte(trimmed), nil
}

func isCompatHex(text string) bool {
	for _, r := range text {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
			return false
		}
	}
	return true
}

func (a *App) CompatGetVaultSecrets(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT `+vaultCompatRowColumns+` FROM vault_items
		WHERE is_trashed = FALSE AND (
			user_id = $1
			OR workspace_id = ANY($2)
			OR (workspace_id IS NULL AND user_id = ANY($3))
			OR id IN (SELECT entity_id FROM workspace_objects WHERE entity_kind = ANY($4) AND workspace_id = ANY($2))
		)
		ORDER BY updated_at DESC LIMIT $5`,
		userID, scope.workspaceIDs, scope.personalOwners, []string{"credential", "secret", "vault"}, vaultCompatListLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	records := []vaultCompatRow{}
	ids := []string{}
	for rows.Next() {
		row, err := scanVaultCompatRow(rows)
		if err != nil {
			return nil, err
		}
		records = append(records, row)
		ids = append(ids, row.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	links, err := a.vaultCompatLoadLinks(ctx, []string{"credential", "secret", "vault"}, ids)
	if err != nil {
		return nil, err
	}
	for _, row := range records {
		rowLinks := links[row.ID]
		accessibleLinks := []string{}
		for _, ws := range rowLinks {
			if scope.keychainWorkspace[ws] {
				accessibleLinks = append(accessibleLinks, ws)
			}
		}
		if len(rowLinks) > 0 && len(accessibleLinks) == 0 {
			if row.UserID == userID {
				if !(row.WorkspaceID != nil && scope.keychainWorkspace[*row.WorkspaceID]) {
					continue
				}
			} else if !scope.personalKeychain[row.UserID] {
				continue
			}
		}
		if row.UserID == userID && row.WorkspaceID != nil && *row.WorkspaceID != "" && !scope.keychainWorkspace[*row.WorkspaceID] {
			if !scope.caps.ReadSet[*row.WorkspaceID] || len(accessibleLinks) == 0 {
				continue
			}
		}
		if row.UserID != userID {
			if !scope.personalKeychain[row.UserID] && len(accessibleLinks) == 0 {
				continue
			}
		}
		out = append(out, row.view(rowLinks, scope.keychainWorkspace))
	}
	return out, nil
}

func (a *App) compatVaultRowByID(ctx context.Context, itemID string) (*vaultCompatRow, error) {
	row, err := scanVaultCompatRow(a.DB.QueryRow(ctx,
		`SELECT `+vaultCompatRowColumns+` FROM vault_items WHERE id = $1`, itemID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func normalizeVaultCompatFields(input any) map[string]any {
	out := map[string]any{}
	raw, ok := input.(map[string]any)
	if !ok {
		for _, key := range vaultCompatFieldKeys {
			if value, exists := input.(map[string]any)[key]; exists {
				_ = value
			}
		}
		return out
	}
	for _, key := range vaultCompatFieldKeys {
		if !vaultCompatHasKey(raw, key) {
			continue
		}
		value := raw[key]
		if value == nil {
			out[key] = nil
			continue
		}
		if text, ok := value.(string); ok {
			out[key] = text
			continue
		}
		out[key] = fmt.Sprint(value)
	}
	return out
}

func normalizeVaultCompatFieldsFromBody(body map[string]any) (map[string]any, bool) {
	out := map[string]any{}
	found := false
	if rawFields, ok := body["fields"]; ok && rawFields != nil {
		found = true
		for _, key := range vaultCompatFieldKeys {
			if rawMap, ok := rawFields.(map[string]any); ok {
				if !vaultCompatHasKey(rawMap, key) {
					continue
				}
				value := rawMap[key]
				if value == nil {
					out[key] = nil
				} else if text, ok := value.(string); ok {
					out[key] = text
				} else {
					out[key] = fmt.Sprint(value)
				}
			}
		}
	}
	for _, key := range vaultCompatFieldKeys {
		if !vaultCompatHasKey(body, key) {
			continue
		}
		found = true
		value := body[key]
		if value == nil {
			out[key] = nil
		} else if text, ok := value.(string); ok {
			out[key] = text
		} else {
			out[key] = fmt.Sprint(value)
		}
	}
	return out, found
}

func vaultCompatHasKey(m map[string]any, key string) bool {
	_, ok := m[key]
	return ok
}

func vaultCompatFieldColumn(key string) string {
	switch key {
	case "username":
		return "username"
	case "password":
		return "password"
	case "url":
		return "url"
	case "notes":
		return "notes"
	case "customFields":
		return "custom_fields"
	case "cardNumber":
		return "card_number"
	case "cardholderName":
		return "cardholder_name"
	case "cardExpiry":
		return "card_expiry"
	case "cardCVV":
		return "card_cvv"
	case "cardPIN":
		return "card_pin"
	}
	return ""
}

func parseCompatOptionalWorkspace(body map[string]any) (present bool, workspaceID *string) {
	raw, ok := body["workspaceId"]
	if !ok {
		raw, ok = body["workspace_id"]
	}
	if !ok {
		return false, nil
	}
	present = true
	if raw == nil {
		return true, nil
	}
	text := strings.TrimSpace(stringValue(raw, 0))
	if text == "" {
		return true, nil
	}
	text = truncateRunes(text, 100)
	return true, &text
}

func (a *App) compatAttachVaultWorkspace(ctx context.Context, userID, workspaceID, kind, entityID string) error {
	_, err := a.DB.Exec(ctx, `
		INSERT INTO workspace_objects (id, workspace_id, entity_kind, entity_id, user_id, created_at)
		VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (workspace_id, entity_kind, entity_id) DO NOTHING`,
		id.New(), workspaceID, kind, entityID, userID, compatNow())
	return err
}

func (a *App) CompatCreateVaultSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to save a vault item")
	}
	title := truncateRunes(strings.TrimSpace(stringValue(body["title"], 0)), 200)
	if title == "" {
		title = truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 200)
	}
	if title == "" {
		return nil, BadRequest("Give the item a name")
	}
	itemType := truncateRunes(strings.TrimSpace(stringValue(body["type"], 0)), 40)
	if itemType == "" {
		itemType = "login"
	}
	wsPresent, workspaceID := parseCompatOptionalWorkspace(body)
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if wsPresent && workspaceID != nil {
		if !scope.keychainWorkspace[*workspaceID] || !scope.caps.WriteSet[*workspaceID] {
			return nil, Forbidden("You cannot write encrypted items in this workspace")
		}
	}
	scopedID := strings.TrimSpace(stringValue(body["id"], 0))
	scopedID = truncateRunes(scopedID, 64)
	now := compatNow()
	fields, _ := normalizeVaultCompatFieldsFromBody(body)
	incomingMetaPresent := vaultCompatHasKey(body, "metadata") && body["metadata"] != nil
	incomingMeta := map[string]any{}
	if incomingMetaPresent {
		incomingMeta = vaultCompatParseMetaInput(body["metadata"])
	}

	if scopedID != "" {
		existing, err := a.compatVaultRowByID(ctx, scopedID)
		if err != nil {
			return nil, err
		}
		if existing != nil {
			if existing.UserID != userID {
				if existing.WorkspaceID == nil || !scope.caps.WriteSet[*existing.WorkspaceID] || !scope.keychainWorkspace[*existing.WorkspaceID] {
					return nil, NotFound("Vault item not found")
				}
			}
			if existing.IsTrashed {
				return compatConflict(scopedID, "trashed", existing.UpdatedAt), nil
			}
			if expectedStale(compatExpected(body), existing.UpdatedAt) {
				return compatConflict(scopedID, "stale", existing.UpdatedAt), nil
			}
			previousMeta := existing.meta()
			if incomingMetaPresent && vaultCompatHasWorkspaceKeyMeta(previousMeta) && !vaultCompatHasWorkspaceKeyMeta(incomingMeta) {
				return compatConflict(scopedID, "stale", existing.UpdatedAt), nil
			}
			mergedMeta := cloneCompatMap(previousMeta)
			if incomingMetaPresent {
				for k, v := range incomingMeta {
					mergedMeta[k] = v
				}
			}
			if wsPresent && workspaceID != nil {
				mergedMeta["isWorkspace"] = true
				mergedMeta["workspaceId"] = *workspaceID
			}
			if _, ok := mergedMeta["itemType"]; !ok || mergedMeta["itemType"] == "" {
				mergedMeta["itemType"] = itemType
			}
			wasV2 := existing.StorageVersion >= 2
			effective := map[string]any{}
			if !wasV2 {
				effective = existing.readFields()
			}
			values := make([]any, 0, len(vaultCompatFieldKeys)+10)
			values = append(values,
				title, itemType, vaultCompatMetaJSON(mergedMeta), 2, "",
				isoValue(now), scopedID,
			)
			setParts := []string{
				"title = $1", "name = $1", "type = $2", "kind = $2", "metadata = $3::jsonb",
				"storage_version = $4", "encrypted_data = $5", "ciphertext = $5",
				"updated_at = $6::timestamptz", "iv = COALESCE(iv, '')",
			}
			_ = setParts
			columnValues := map[string]any{}
			for _, key := range vaultCompatFieldKeys {
				if key == "name" {
					continue
				}
				if value, ok := fields[key]; ok {
					columnValues[key] = value
				} else if !wasV2 {
					if value, ok := effective[key]; ok {
						columnValues[key] = value
					}
				}
			}
			if wsPresent {
				if workspaceID != nil {
					columnValues["workspaceId"] = *workspaceID
					columnValues["isWorkspace"] = true
				} else {
					columnValues["workspaceId"] = nil
					columnValues["isWorkspace"] = false
				}
			}
			assignments := []string{
				"title = $1", "name = $1", "type = $2", "kind = $2", "metadata = $3::jsonb",
				"storage_version = $4", "encrypted_data = $5", "ciphertext = $5",
				"updated_at = $6::timestamptz",
			}
			args := []any{title, itemType, vaultCompatMetaJSON(mergedMeta), 2, "", now}
			paramIdx := 7
			for key, value := range columnValues {
				col := ""
				switch key {
				case "workspaceId":
					col = "workspace_id"
				case "isWorkspace":
					col = "is_workspace"
				default:
					col = vaultCompatFieldColumn(key)
				}
				if col == "" {
					continue
				}
				assignments = append(assignments, fmt.Sprintf("%s = $%d", col, paramIdx))
				args = append(args, value)
				paramIdx++
			}
			if _, ok := columnValues["workspaceId"]; ok {
				if columnValues["workspaceId"] == nil {
					assignments = append(assignments, "is_workspace = FALSE")
				} else {
					assignments = append(assignments, fmt.Sprintf("workspace_id = $%d", paramIdx-1))
				}
			}
			// Avoid duplicate workspace assignments from the generic loop.
			assignments = dedupeCompatAssignments(assignments)
			args = append(args, scopedID)
			query := `UPDATE vault_items SET ` + strings.Join(assignments, ", ") + fmt.Sprintf(" WHERE id = $%d", paramIdx)
			if _, err := a.DB.Exec(ctx, query, args...); err != nil {
				return nil, err
			}
			if workspaceID != nil {
				_ = a.compatAttachVaultWorkspace(ctx, userID, *workspaceID, "credential", scopedID)
			}
			_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "vault", scopedID, "update", "vault_items", map[string]any{
				"id": scopedID, "title": title, "type": itemType, "updatedAt": isoValue(now),
			})
			return map[string]any{"id": scopedID, "updatedAt": isoValue(now)}, nil
		}
	}

	itemID := scopedID
	if itemID == "" {
		itemID = id.New()
	}
	rowMeta := cloneCompatMap(incomingMeta)
	if workspaceID != nil {
		rowMeta["isWorkspace"] = true
		rowMeta["workspaceId"] = *workspaceID
	}
	if _, ok := rowMeta["itemType"]; !ok || rowMeta["itemType"] == "" {
		rowMeta["itemType"] = itemType
	}
	fieldArg := func(key string) any {
		if value, ok := fields[key]; ok {
			if value == nil {
				return nil
			}
			return fmt.Sprint(value)
		}
		return nil
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO vault_items (id, user_id, name, title, kind, type, encrypted_data, ciphertext, iv, nonce,
			metadata, username, password, url, notes, custom_fields, card_number, cardholder_name,
			card_expiry, card_cvv, card_pin, is_trashed, is_workspace, workspace_id, storage_version,
			created_at, updated_at)
		VALUES ($1,$2,$3,$3,$4,$4,'','',NULL,'',$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,FALSE,$16,$17,2,$18,$18)`,
		itemID, userID, title, itemType, vaultCompatMetaJSON(rowMeta),
		fieldArg("username"), fieldArg("password"), fieldArg("url"), fieldArg("notes"), fieldArg("customFields"),
		fieldArg("cardNumber"), fieldArg("cardholderName"), fieldArg("cardExpiry"), fieldArg("cardCVV"), fieldArg("cardPIN"),
		workspaceID != nil, workspaceID, now); err != nil {
		return nil, err
	}
	if workspaceID != nil {
		_ = a.compatAttachVaultWorkspace(ctx, userID, *workspaceID, "credential", itemID)
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "vault", itemID, "create", "vault_items", map[string]any{
		"id": itemID, "title": title, "type": itemType, "isTrashed": false,
		"workspaceId": workspaceID, "createdAt": isoValue(now), "updatedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "updatedAt": isoValue(now)}, nil
}

func dedupeCompatAssignments(assignments []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(assignments))
	for _, item := range assignments {
		key := item
		if idx := strings.Index(item, " ="); idx > 0 {
			key = item[:idx]
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, item)
	}
	return out
}

func vaultCompatHasWorkspaceKeyMeta(meta map[string]any) bool {
	scheme, _ := meta["keyScheme"].(string)
	return scheme == "wdek_v1"
}

func (a *App) CompatUpdateVaultSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update a vault item")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	if itemID == "" {
		return nil, BadRequest("Missing vault item id")
	}
	row, err := a.compatVaultRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, NotFound("Vault item not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canWrite(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have write access to this vault item")
	}
	if row.IsTrashed {
		return compatConflict(itemID, "trashed", row.UpdatedAt), nil
	}
	if expectedStale(compatExpected(body), row.UpdatedAt) {
		return compatConflict(itemID, "stale", row.UpdatedAt), nil
	}
	fields, hasFields := normalizeVaultCompatFieldsFromBody(body)
	incomingMetaPresent := vaultCompatHasKey(body, "metadata") && body["metadata"] != nil
	previousMeta := row.meta()
	incomingMeta := map[string]any{}
	if incomingMetaPresent {
		incomingMeta = vaultCompatParseMetaInput(body["metadata"])
		if vaultCompatHasWorkspaceKeyMeta(previousMeta) && !vaultCompatHasWorkspaceKeyMeta(incomingMeta) && (hasFields || len(incomingMeta) > 0) {
			return compatConflict(itemID, "stale", row.UpdatedAt), nil
		}
	}
	wsPresent, workspaceID := parseCompatOptionalWorkspace(body)
	if wsPresent && workspaceID != nil {
		if !scope.keychainWorkspace[*workspaceID] || !scope.caps.WriteSet[*workspaceID] {
			return nil, Forbidden("You cannot write encrypted items in this workspace")
		}
	}
	mergedMeta := cloneCompatMap(previousMeta)
	if incomingMetaPresent {
		for k, v := range incomingMeta {
			mergedMeta[k] = v
		}
	}
	if wsPresent && workspaceID != nil {
		mergedMeta["isWorkspace"] = true
		mergedMeta["workspaceId"] = *workspaceID
	}
	title := strings.TrimSpace(stringValue(body["title"], 0))
	if title == "" {
		title = strings.TrimSpace(stringValue(body["name"], 0))
	}
	title = truncateRunes(title, 200)
	itemType := truncateRunes(strings.TrimSpace(stringValue(body["type"], 0)), 40)
	now := compatNow()
	wasV2 := row.StorageVersion >= 2
	effective := row.readFields()
	assignments := []string{"updated_at = $1"}
	args := []any{now}
	addArg := func(col string, value any) {
		args = append(args, value)
		assignments = append(assignments, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if title != "" {
		addArg("title", title)
		addArg("name", title)
	} else if !wasV2 {
		if name, _ := effective["name"].(string); name != "" {
			addArg("title", name)
			addArg("name", name)
		}
	}
	if itemType != "" {
		addArg("type", itemType)
		addArg("kind", itemType)
	}
	if !wasV2 || hasFields {
		addArg("storage_version", 2)
		addArg("encrypted_data", "")
		addArg("ciphertext", "")
	}
	for _, key := range vaultCompatFieldKeys {
		if key == "name" {
			continue
		}
		if value, ok := fields[key]; ok {
			addArg(vaultCompatFieldColumn(key), value)
		} else if !wasV2 {
			if value, ok := effective[key]; ok && value != nil {
				addArg(vaultCompatFieldColumn(key), value)
			}
		}
	}
	if incomingMetaPresent || !wasV2 || hasFields {
		addArg("metadata", vaultCompatMetaJSON(mergedMeta))
	}
	if wsPresent {
		if workspaceID != nil {
			addArg("workspace_id", *workspaceID)
			addArg("is_workspace", true)
		} else {
			addArg("workspace_id", nil)
			addArg("is_workspace", false)
		}
	}
	args = append(args, itemID)
	query := `UPDATE vault_items SET ` + strings.Join(assignments, ", ") + fmt.Sprintf(" WHERE id = $%d", len(args))
	if _, err := a.DB.Exec(ctx, query, args...); err != nil {
		return nil, err
	}
	if wsPresent && workspaceID != nil {
		_ = a.compatAttachVaultWorkspace(ctx, userID, *workspaceID, "credential", itemID)
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "vault", itemID, "update", "vault_items", map[string]any{
		"id": itemID, "updatedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatDeleteVaultSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to delete a vault item")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatVaultRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, NotFound("Vault item not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canWrite(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have write access to this vault item")
	}
	if row.IsTrashed {
		return map[string]any{"id": itemID, "updatedAt": isoValue(row.UpdatedAt)}, nil
	}
	if expectedStale(compatExpected(body), row.UpdatedAt) {
		return compatConflict(itemID, "stale", row.UpdatedAt), nil
	}
	now := compatNow()
	if _, err := a.DB.Exec(ctx, `UPDATE vault_items SET is_trashed = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1`, itemID, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, row.WorkspaceID, "vault", itemID, "delete", "vault_items", map[string]any{
		"id": itemID, "isTrashed": true, "updatedAt": isoValue(now), "deletedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatSetVaultSecretPublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to share a vault item")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatVaultRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, NotFound("Vault item not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canWrite(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have write access to this vault item")
	}
	if row.IsTrashed {
		return compatConflict(itemID, "trashed", row.UpdatedAt), nil
	}
	if expectedStale(compatExpected(body), row.UpdatedAt) {
		return compatConflict(itemID, "stale", row.UpdatedAt), nil
	}
	isPublic := boolValue(body["isPublic"])
	meta := row.meta()
	meta["isPublic"] = isPublic
	meta["isGuest"] = isPublic
	meta["isShared"] = isPublic
	now := compatNow()
	if _, err := a.DB.Exec(ctx, `
		UPDATE vault_items SET metadata = $2::jsonb, updated_at = $3,
			public_suspended = FALSE, public_suspended_at = NULL,
			public_suspension_report_count = 0, public_suspension_reason = NULL
		WHERE id = $1`, itemID, vaultCompatMetaJSON(meta), now); err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM public_vault_reports WHERE item_id = $1`, itemID)
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, row.WorkspaceID, "vault", itemID, "update", "vault_items", map[string]any{
		"id": itemID, "isPublic": isPublic, "metadata": vaultCompatMetaJSON(meta), "updatedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "isPublic": isPublic, "updatedAt": isoValue(now)}, nil
}

func (a *App) compatPublicVaultRow(ctx context.Context, itemID string) (*vaultCompatRow, error) {
	row, err := a.compatVaultRowByID(ctx, itemID)
	if err != nil || row == nil || row.IsTrashed {
		return nil, err
	}
	if !vaultCompatMetaIsShared(row.meta()) {
		return nil, nil
	}
	return row, nil
}

func (a *App) CompatGetPublicVaultSecret(ctx context.Context, itemID string) (any, error) {
	row, err := a.compatPublicVaultRow(ctx, itemID)
	if err != nil || row == nil {
		return nil, err
	}
	if row.PublicSuspended {
		return nil, nil
	}
	return row.publicView(), nil
}

func (a *App) CompatGetPublicVaultShareView(ctx context.Context, itemID string) (map[string]any, error) {
	row, err := a.compatPublicVaultRow(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		// Report lookup for a missing/private row must look unavailable either way.
		return map[string]any{"state": "unavailable"}, nil
	}
	if row.PublicSuspended {
		return map[string]any{
			"state": "suspended", "suspendedAt": isoPtr(row.PublicSuspendedAt),
			"reportCount": row.PublicReportCount, "threshold": compatPublicVaultSuspensionThreshold,
		}, nil
	}
	return map[string]any{"state": "active", "secret": row.publicView()}, nil
}

type vaultCompatTotpRow struct {
	ID              string
	UserID          string
	Account         string
	EncryptedSecret string
	MetadataRaw     []byte
	IsTrashed       bool
	DeletedAt       *time.Time
	CreatedAt       time.Time
	WorkspaceID     *string
}

const vaultCompatTotpColumns = `id, user_id, COALESCE(account, account_name, ''), COALESCE(encrypted_secret, secret_ciphertext, ''), metadata, is_trashed, deleted_at, created_at, workspace_id`

func scanVaultCompatTotp(scanner interface{ Scan(dest ...any) error }) (vaultCompatTotpRow, error) {
	var row vaultCompatTotpRow
	err := scanner.Scan(&row.ID, &row.UserID, &row.Account, &row.EncryptedSecret, &row.MetadataRaw, &row.IsTrashed, &row.DeletedAt, &row.CreatedAt, &row.WorkspaceID)
	return row, err
}

func (r vaultCompatTotpRow) meta() map[string]any { return vaultCompatMetaFromRaw(r.MetadataRaw) }

func (r vaultCompatTotpRow) updatedAt() time.Time {
	meta := r.meta()
	if value := vaultCompatMetaValue(meta, "updatedAt"); value != nil && *value != "" {
		if parsed, ok := parseISO(*value); ok {
			return *parsed
		}
	}
	return r.CreatedAt
}

func (r vaultCompatTotpRow) view(links []string, keychainSet map[string]bool) map[string]any {
	meta := r.meta()
	workspaceIDs := []string{}
	for _, ws := range links {
		if keychainSet[ws] && !containsCompatString(workspaceIDs, ws) {
			workspaceIDs = append(workspaceIDs, ws)
		}
	}
	if r.WorkspaceID != nil && *r.WorkspaceID != "" && keychainSet[*r.WorkspaceID] && !containsCompatString(workspaceIDs, *r.WorkspaceID) {
		workspaceIDs = append(workspaceIDs, *r.WorkspaceID)
	}
	var primary any
	if len(workspaceIDs) > 0 {
		primary = workspaceIDs[0]
	} else if len(workspaceIDs) == 0 && r.WorkspaceID != nil {
		primary = *r.WorkspaceID
	}
	account := r.Account
	if account == "" {
		if value := vaultCompatMetaValue(meta, "accountName"); value != nil {
			account = *value
		}
		if account == "" {
			account = "Authenticator"
		}
	}
	algorithm := "SHA1"
	if value := vaultCompatMetaValue(meta, "algorithm"); value != nil && *value != "" {
		algorithm = *value
	}
	digits := 6
	if value, ok := vaultCompatMetaNumber(meta, "digits"); ok && value > 0 {
		digits = int(value)
	}
	period := 30
	if value, ok := vaultCompatMetaNumber(meta, "period"); ok && value > 0 {
		period = int(value)
	}
	return map[string]any{
		"id": r.ID, "userId": r.UserID, "createdAt": isoValue(r.CreatedAt),
		"updatedAt": isoValue(r.updatedAt()), "account": account,
		"encryptedSecret": r.EncryptedSecret,
		"accountName":     vaultCompatStringOrNil(vaultCompatMetaValue(meta, "accountName")),
		"issuer":          vaultCompatStringOrNil(vaultCompatMetaValue(meta, "issuer")),
		"url":             vaultCompatStringOrNil(vaultCompatMetaValue(meta, "url")),
		"dek":             vaultCompatStringOrNil(vaultCompatMetaValue(meta, "dek")),
		"algorithm":       algorithm, "digits": digits, "period": period,
		"workspaceId": primary, "workspaceIds": workspaceIDs,
		"isWorkspace": len(workspaceIDs) > 0,
		"metadata":    vaultCompatMetaJSON(meta),
		"isPublic":    vaultCompatMetaBool(meta, "isPublic"),
		"isGuest":     vaultCompatMetaBool(meta, "isGuest"),
		"isShared":    vaultCompatMetaBool(meta, "isShared"),
	}
}

func (a *App) CompatGetTotpSecrets(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT `+vaultCompatTotpColumns+` FROM totp_secrets
		WHERE is_trashed = FALSE AND (
			user_id = $1
			OR workspace_id = ANY($2)
			OR (workspace_id IS NULL AND user_id = ANY($3))
			OR id IN (SELECT entity_id FROM workspace_objects WHERE entity_kind = 'totp' AND workspace_id = ANY($2))
		)
		ORDER BY created_at DESC LIMIT $4`,
		userID, scope.workspaceIDs, scope.personalOwners, vaultCompatListLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	records := []vaultCompatTotpRow{}
	ids := []string{}
	for rows.Next() {
		row, err := scanVaultCompatTotp(rows)
		if err != nil {
			return nil, err
		}
		records = append(records, row)
		ids = append(ids, row.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	links, err := a.vaultCompatLoadLinks(ctx, []string{"totp"}, ids)
	if err != nil {
		return nil, err
	}
	for _, row := range records {
		rowLinks := links[row.ID]
		accessible := []string{}
		for _, ws := range rowLinks {
			if scope.keychainWorkspace[ws] {
				accessible = append(accessible, ws)
			}
		}
		if len(rowLinks) > 0 && len(accessible) == 0 {
			if row.UserID == userID {
				if !(row.WorkspaceID != nil && scope.keychainWorkspace[*row.WorkspaceID]) {
					continue
				}
			} else if !scope.personalKeychain[row.UserID] {
				continue
			}
		}
		if row.UserID != userID && !scope.personalKeychain[row.UserID] && len(accessible) == 0 {
			continue
		}
		out = append(out, row.view(rowLinks, scope.keychainWorkspace))
	}
	return out, nil
}

func (a *App) compatTotpRowByID(ctx context.Context, itemID string) (*vaultCompatTotpRow, error) {
	row, err := scanVaultCompatTotp(a.DB.QueryRow(ctx, `SELECT `+vaultCompatTotpColumns+` FROM totp_secrets WHERE id = $1`, itemID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func (a *App) CompatCreateTotpSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to save an authenticator")
	}
	account := truncateRunes(strings.TrimSpace(stringValue(body["account"], 0)), 200)
	encryptedSecret := stringValue(body["encryptedSecret"], 0)
	if account == "" {
		return nil, BadRequest("Give the authenticator an account name")
	}
	if encryptedSecret == "" {
		return nil, BadRequest("Missing encrypted secret")
	}
	wsPresent, workspaceID := parseCompatOptionalWorkspace(body)
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if wsPresent && workspaceID != nil && (!scope.keychainWorkspace[*workspaceID] || !scope.caps.WriteSet[*workspaceID]) {
		return nil, Forbidden("You cannot write encrypted items in this workspace")
	}
	now := compatNow()
	scopedID := truncateRunes(strings.TrimSpace(stringValue(body["id"], 0)), 64)
	incomingMeta := vaultCompatParseMetaInput(body["metadata"])
	if scopedID != "" {
		existing, err := a.compatTotpRowByID(ctx, scopedID)
		if err != nil {
			return nil, err
		}
		if existing != nil {
			if existing.UserID != userID {
				if existing.WorkspaceID == nil || !scope.keychainWorkspace[*existing.WorkspaceID] || !scope.caps.WriteSet[*existing.WorkspaceID] {
					return nil, NotFound("Authenticator not found")
				}
			}
			if existing.IsTrashed {
				return compatConflict(scopedID, "trashed", existing.updatedAt()), nil
			}
			merged := cloneCompatMap(existing.meta())
			for k, v := range incomingMeta {
				merged[k] = v
			}
			merged["updatedAt"] = isoValue(now)
			if wsPresent && workspaceID != nil {
				merged["isWorkspace"] = true
				merged["workspaceId"] = *workspaceID
			}
			assignments := []string{"account = $1", "account_name = $1", "encrypted_secret = $2", "secret_ciphertext = $2", "metadata = $3::jsonb"}
			args := []any{account, encryptedSecret, vaultCompatMetaJSON(merged)}
			if wsPresent {
				if workspaceID != nil {
					assignments = append(assignments, "workspace_id = $4")
					args = append(args, *workspaceID)
				} else {
					assignments = append(assignments, "workspace_id = NULL")
				}
			}
			args = append(args, scopedID)
			if _, err := a.DB.Exec(ctx, `UPDATE totp_secrets SET `+strings.Join(assignments, ", ")+fmt.Sprintf(" WHERE id = $%d", len(args)), args...); err != nil {
				return nil, err
			}
			if workspaceID != nil {
				_ = a.compatAttachVaultWorkspace(ctx, userID, *workspaceID, "totp", scopedID)
			}
			_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "totp", scopedID, "update", "totp_secrets", map[string]any{
				"id": scopedID, "updatedAt": isoValue(now),
			})
			return map[string]any{"id": scopedID, "updatedAt": isoValue(now)}, nil
		}
	}
	itemID := scopedID
	if itemID == "" {
		itemID = id.New()
	}
	meta := cloneCompatMap(incomingMeta)
	meta["updatedAt"] = isoValue(now)
	if workspaceID != nil {
		meta["isWorkspace"] = true
		meta["workspaceId"] = *workspaceID
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO totp_secrets (id, user_id, account, account_name, encrypted_secret, secret_ciphertext,
			metadata, workspace_id, is_trashed, created_at)
		VALUES ($1,$2,$3,$3,$4,$4,$5::jsonb,$6,FALSE,$7)`,
		itemID, userID, account, encryptedSecret, vaultCompatMetaJSON(meta), workspaceID, now); err != nil {
		return nil, err
	}
	if workspaceID != nil {
		_ = a.compatAttachVaultWorkspace(ctx, userID, *workspaceID, "totp", itemID)
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "totp", itemID, "create", "totp_secrets", map[string]any{
		"id": itemID, "account": account, "createdAt": isoValue(now), "updatedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatUpdateTotpSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update an authenticator")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatTotpRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, NotFound("Authenticator not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canWrite(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have write access to this authenticator")
	}
	if row.IsTrashed {
		return compatConflict(itemID, "trashed", row.updatedAt()), nil
	}
	if expectedStale(compatExpected(body), row.updatedAt()) {
		return compatConflict(itemID, "stale", row.updatedAt()), nil
	}
	now := compatNow()
	extraMetaPresent := vaultCompatHasKey(body, "metadata") && body["metadata"] != nil
	incomingMeta := map[string]any{}
	if extraMetaPresent {
		incomingMeta = vaultCompatParseMetaInput(body["metadata"])
	}
	wsPresent, workspaceID := parseCompatOptionalWorkspace(body)
	if wsPresent && workspaceID != nil && (!scope.keychainWorkspace[*workspaceID] || !scope.caps.WriteSet[*workspaceID]) {
		return nil, Forbidden("You cannot write encrypted items in this workspace")
	}
	previous := row.meta()
	merged := cloneCompatMap(previous)
	for k, v := range incomingMeta {
		merged[k] = v
	}
	merged["updatedAt"] = isoValue(now)
	if wsPresent && workspaceID != nil {
		merged["isWorkspace"] = true
		merged["workspaceId"] = *workspaceID
	}
	assignments := []string{}
	args := []any{}
	addArg := func(col string, value any) {
		args = append(args, value)
		assignments = append(assignments, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if vaultCompatHasKey(body, "account") {
		account := truncateRunes(strings.TrimSpace(stringValue(body["account"], 0)), 200)
		if account == "" {
			return nil, BadRequest("Give the authenticator an account name")
		}
		addArg("account", account)
		addArg("account_name", account)
	}
	if vaultCompatHasKey(body, "encryptedSecret") {
		encryptedSecret := stringValue(body["encryptedSecret"], 0)
		if encryptedSecret == "" {
			return nil, BadRequest("Missing encrypted secret")
		}
		addArg("encrypted_secret", encryptedSecret)
		addArg("secret_ciphertext", encryptedSecret)
	}
	if len(assignments) > 0 || extraMetaPresent || wsPresent {
		addArg("metadata", vaultCompatMetaJSON(merged))
	}
	if wsPresent {
		if workspaceID != nil {
			addArg("workspace_id", *workspaceID)
		} else {
			assignments = append(assignments, "workspace_id = NULL")
		}
	}
	if len(assignments) > 0 {
		args = append(args, itemID)
		if _, err := a.DB.Exec(ctx, `UPDATE totp_secrets SET `+strings.Join(assignments, ", ")+fmt.Sprintf(" WHERE id = $%d", len(args)), args...); err != nil {
			return nil, err
		}
	}
	if wsPresent && workspaceID != nil {
		_ = a.compatAttachVaultWorkspace(ctx, userID, *workspaceID, "totp", itemID)
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "totp", itemID, "update", "totp_secrets", map[string]any{
		"id": itemID, "updatedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatDeleteTotpSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to delete an authenticator")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatTotpRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, NotFound("Authenticator not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canWrite(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have write access to this authenticator")
	}
	if row.IsTrashed {
		return map[string]any{"id": itemID, "updatedAt": isoValue(row.updatedAt())}, nil
	}
	if expectedStale(compatExpected(body), row.updatedAt()) {
		return compatConflict(itemID, "stale", row.updatedAt()), nil
	}
	now := compatNow()
	meta := row.meta()
	meta["updatedAt"] = isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE totp_secrets SET is_trashed = TRUE, deleted_at = $2, metadata = $3::jsonb WHERE id = $1`, itemID, now, vaultCompatMetaJSON(meta)); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, row.WorkspaceID, "totp", itemID, "delete", "totp_secrets", map[string]any{
		"id": itemID, "account": row.Account, "isTrashed": true, "updatedAt": isoValue(now), "deletedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatSetTotpSecretPublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to share an authenticator")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatTotpRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, NotFound("Authenticator not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canWrite(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have write access to this authenticator")
	}
	if row.IsTrashed {
		return compatConflict(itemID, "trashed", row.updatedAt()), nil
	}
	if expectedStale(compatExpected(body), row.updatedAt()) {
		return compatConflict(itemID, "stale", row.updatedAt()), nil
	}
	isPublic := boolValue(body["isPublic"])
	meta := row.meta()
	meta["isPublic"] = isPublic
	meta["isGuest"] = isPublic
	meta["isShared"] = isPublic
	now := compatNow()
	meta["updatedAt"] = isoValue(now)
	if _, err := a.DB.Exec(ctx, `UPDATE totp_secrets SET metadata = $2::jsonb WHERE id = $1`, itemID, vaultCompatMetaJSON(meta)); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, row.WorkspaceID, "totp", itemID, "update", "totp_secrets", map[string]any{
		"id": itemID, "isPublic": isPublic, "metadata": vaultCompatMetaJSON(meta), "updatedAt": isoValue(now),
	})
	return map[string]any{"id": itemID, "isPublic": isPublic, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatGetPublicTotpSecret(ctx context.Context, itemID string) (any, error) {
	row, err := a.compatTotpRowByID(ctx, itemID)
	if err != nil || row == nil || row.IsTrashed {
		return nil, err
	}
	meta := row.meta()
	if !vaultCompatMetaIsShared(meta) {
		return nil, nil
	}
	algorithm := "SHA1"
	if value := vaultCompatMetaValue(meta, "algorithm"); value != nil && *value != "" {
		algorithm = *value
	}
	digits := 6
	if value, ok := vaultCompatMetaNumber(meta, "digits"); ok && value > 0 {
		digits = int(value)
	}
	period := 30
	if value, ok := vaultCompatMetaNumber(meta, "period"); ok && value > 0 {
		period = int(value)
	}
	return map[string]any{
		"id": row.ID, "keyAad": vaultCompatWorkspaceKeyAAD(meta, row.ID), "account": row.Account,
		"encryptedSecret": row.EncryptedSecret,
		"issuer":          vaultCompatStringOrNil(vaultCompatMetaValue(meta, "issuer")),
		"accountName":     vaultCompatStringOrNil(vaultCompatMetaValue(meta, "accountName")),
		"url":             vaultCompatStringOrNil(vaultCompatMetaValue(meta, "url")),
		"algorithm":       algorithm, "digits": digits, "period": period,
	}, nil
}

func (a *App) CompatCreateVaultKeychain(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to set up your vault")
	}
	wrappedKey := stringValue(body["wrappedKey"], 0)
	salt := stringValue(body["salt"], 0)
	params := stringValue(body["params"], 0)
	account := truncateRunes(strings.TrimSpace(stringValue(body["account"], 0)), 120)
	if account == "" {
		account = "masterpass"
	}
	if wrappedKey == "" || salt == "" {
		return nil, BadRequest("Missing key material")
	}
	var existing string
	err := a.DB.QueryRow(ctx, `SELECT id FROM keychain WHERE user_id = $1 AND type = 'password' LIMIT 1`, userID).Scan(&existing)
	if err == nil && existing != "" {
		return nil, BadRequest("A master password already exists for this account")
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	now := compatNow()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO keychain (id, user_id, type, account, encrypted_payload, nonce, metadata, created_at, updated_at)
		VALUES ($1,$2,'password',$3,$4,$5,$6::jsonb,$7,$7)`,
		"keychain_"+userID+"_password", userID, account, wrappedKey, salt, vaultCompatMetaJSON(vaultCompatParseMetaInput(params)), now); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatSaveVaultKeychain(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update your vault")
	}
	wrappedKey := stringValue(body["wrappedKey"], 0)
	salt := stringValue(body["salt"], 0)
	params := stringValue(body["params"], 0)
	if wrappedKey == "" || salt == "" {
		return nil, BadRequest("Missing key material")
	}
	now := compatNow()
	meta := vaultCompatMetaJSON(vaultCompatParseMetaInput(params))
	var existing string
	err := a.DB.QueryRow(ctx, `SELECT id FROM keychain WHERE user_id = $1 AND type = 'password' LIMIT 1`, userID).Scan(&existing)
	if err == nil && existing != "" {
		_, err = a.DB.Exec(ctx, `
			UPDATE keychain SET account = 'masterpass', encrypted_payload = $2, nonce = $3,
				metadata = $4::jsonb, updated_at = $5
			WHERE id = $1`, existing, wrappedKey, salt, meta, now)
	} else if err != nil && errors.Is(err, pgx.ErrNoRows) {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO keychain (id, user_id, type, account, encrypted_payload, nonce, metadata, created_at, updated_at)
			VALUES ($1,$2,'password','masterpass',$3,$4,$5::jsonb,$6,$6)`,
			"keychain_"+userID+"_password", userID, wrappedKey, salt, meta, now)
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatCreateTotpTempShare(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to share an authenticator")
	}
	itemID := truncateRunes(strings.TrimSpace(stringValue(body["id"], 0)), 64)
	ciphertext := stringValue(body["ciphertext"], 0)
	if itemID == "" {
		return nil, BadRequest("Missing authenticator")
	}
	if ciphertext == "" || len(ciphertext) > 16*1024 {
		return nil, BadRequest("Invalid temporary share payload")
	}
	row, err := a.compatTotpRowByID(ctx, itemID)
	if err != nil {
		return nil, err
	}
	if row == nil || row.IsTrashed {
		return nil, NotFound("Authenticator not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canRead(userID, row.UserID, row.WorkspaceID) {
		return nil, Forbidden("You do not have access to this authenticator")
	}
	nowMs := time.Now().UnixMilli()
	_, _ = a.DB.Exec(ctx, `DELETE FROM totp_temp_shares WHERE expires_at < $1`, nowMs-3_600_000)
	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		return nil, err
	}
	token := hex.EncodeToString(tokenBytes)
	expiresAt := nowMs + 90_000
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO totp_temp_shares (id, totp_id, ciphertext, expires_at, created_at)
		VALUES ($1,$2,$3,$4,$5)`, token, row.ID, ciphertext, expiresAt, nowMs); err != nil {
		return nil, err
	}
	return map[string]any{"token": token, "expiresAt": expiresAt}, nil
}

func (a *App) CompatConsumeTotpTempShare(ctx context.Context, body map[string]any) (any, error) {
	token := truncateRunes(strings.TrimSpace(stringValue(body["token"], 0)), 128)
	if len(token) != 64 || !isCompatHex(strings.ToLower(token)) {
		return nil, nil
	}
	nowMs := time.Now().UnixMilli()
	var ciphertext string
	var expiresAt int64
	err := a.DB.QueryRow(ctx, `
		UPDATE totp_temp_shares SET consumed_at = $2
		WHERE id = $1 AND consumed_at IS NULL AND expires_at > $2
		RETURNING ciphertext, expires_at`, token, nowMs).Scan(&ciphertext, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"ciphertext": ciphertext, "expiresAt": expiresAt}, nil
}

// ---- Seal roots and managed vault provisioning ----

func vaultCompatEnvRootKey() ([]byte, error) {
	raw := strings.TrimSpace(os.Getenv("KYLRIX_MEK"))
	if raw == "" {
		if strings.EqualFold(strings.TrimSpace(os.Getenv("KYLRIX_ENV")), "production") || os.Getenv("NODE_ENV") == "production" {
			return nil, errors.New("KYLRIX_MEK must be configured in production")
		}
		raw = "kylrix-dev-master-encryption-key-local-only"
	}
	return vaultCompatParseKeyMaterial(raw), nil
}

func vaultCompatParseKeyMaterial(raw string) []byte {
	clean := strings.TrimSpace(raw)
	if len(clean) == 64 && isCompatHex(clean) {
		if decoded, err := hex.DecodeString(clean); err == nil {
			return decoded
		}
	}
	if len(clean) == 44 {
		if decoded, err := base64.StdEncoding.DecodeString(clean); err == nil {
			return decoded
		}
	}
	sum := sha256.Sum256([]byte(clean))
	return sum[:]
}

func vaultCompatFingerprint(key []byte) string {
	sum := sha256.Sum256(key)
	return hex.EncodeToString(sum[:])[:16]
}

func vaultCompatEncryptEnvelope(plaintext string, key []byte, aad []byte) (string, error) {
	if plaintext == "" {
		return "", nil
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	iv := make([]byte, 12)
	if _, err := rand.Read(iv); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nil, iv, []byte(plaintext), aad)
	tag := sealed[len(sealed)-gcm.Overhead():]
	ciphertext := sealed[:len(sealed)-gcm.Overhead()]
	return "aes-gcm:" + base64.StdEncoding.EncodeToString(iv) + ":" +
		base64.StdEncoding.EncodeToString(tag) + ":" + base64.StdEncoding.EncodeToString(ciphertext), nil
}

func vaultCompatDecryptEnvelope(envelope string, key []byte, aad []byte) (string, error) {
	if envelope == "" {
		return "", nil
	}
	if !strings.HasPrefix(envelope, "aes-gcm:") {
		return "", errors.New("Invalid KYLRIX_MEK envelope format")
	}
	parts := strings.Split(envelope, ":")
	if len(parts) != 4 {
		return "", errors.New("Malformed KYLRIX_MEK envelope format")
	}
	iv, err := base64.StdEncoding.DecodeString(parts[1])
	if err != nil {
		return "", err
	}
	tag, err := base64.StdEncoding.DecodeString(parts[2])
	if err != nil {
		return "", err
	}
	ciphertext, err := base64.StdEncoding.DecodeString(parts[3])
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	combined := append(append([]byte{}, ciphertext...), tag...)
	plaintext, err := gcm.Open(nil, iv, combined, aad)
	if err != nil {
		return "", err
	}
	return string(plaintext), nil
}

func vaultCompatSealRootAAD(version int) []byte {
	return []byte(fmt.Sprintf("kylrix:seal_root:v%d", version))
}
func vaultCompatSEKAAD(userID string) []byte { return []byte("kylrix:sek:" + userID) }

type vaultCompatSealRoot struct {
	Key     []byte
	Version int
	Origin  string
}

func (a *App) vaultCompatActiveRoot(ctx context.Context) (*vaultCompatSealRoot, error) {
	envKey, err := vaultCompatEnvRootKey()
	if err != nil {
		return nil, err
	}
	fingerprint := vaultCompatFingerprint(envKey)
	rows, err := a.DB.Query(ctx, `
		SELECT version, sealed_root, env_fingerprint, status, COALESCE(origin, 'generated')
		FROM seal_roots ORDER BY version DESC LIMIT 20`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	type rootRow struct {
		version     int
		sealedRoot  string
		fingerprint string
		status      string
		origin      string
	}
	records := []rootRow{}
	for rows.Next() {
		var row rootRow
		if err := rows.Scan(&row.version, &row.sealedRoot, &row.fingerprint, &row.status, &row.origin); err != nil {
			return nil, err
		}
		records = append(records, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	unseal := func(row rootRow) ([]byte, bool) {
		for _, aad := range [][]byte{vaultCompatSealRootAAD(row.version), nil} {
			plaintext, err := vaultCompatDecryptEnvelope(row.sealedRoot, envKey, aad)
			if err != nil {
				continue
			}
			decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(plaintext))
			if err != nil || len(decoded) == 0 {
				if raw := vaultCompatParseKeyMaterial(plaintext); len(raw) == 32 {
					return raw, true
				}
				continue
			}
			return vaultCompatParseKeyMaterial(plaintext), true
		}
		return nil, false
	}
	for _, row := range records {
		if row.fingerprint == fingerprint && row.status != "retired" {
			if key, ok := unseal(row); ok {
				return &vaultCompatSealRoot{Key: key, Version: row.version, Origin: row.origin}, nil
			}
		}
	}
	for _, row := range records {
		if row.status == "retired" {
			continue
		}
		if key, ok := unseal(row); ok {
			return &vaultCompatSealRoot{Key: key, Version: row.version, Origin: row.origin}, nil
		}
	}
	if len(records) > 0 {
		return nil, errors.New("Seal root exists but cannot be opened with the current KYLRIX_MEK")
	}
	root := make([]byte, 32)
	if _, err := rand.Read(root); err != nil {
		return nil, err
	}
	sealed, err := vaultCompatEncryptEnvelope(base64.StdEncoding.EncodeToString(root), envKey, vaultCompatSealRootAAD(1))
	if err != nil {
		return nil, err
	}
	now := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO seal_roots (id, version, sealed_root, env_fingerprint, status, origin, created_at)
		VALUES ($1, 1, $2, $3, 'active', 'generated', $4)
		ON CONFLICT (id) DO NOTHING`, "seal_root_v1", sealed, vaultCompatFingerprint(envKey), now); err != nil {
		return nil, err
	}
	var afterVersion int
	var afterSealed, afterFingerprint, afterOrigin string
	if err := a.DB.QueryRow(ctx, `
		SELECT version, sealed_root, env_fingerprint, COALESCE(origin, 'generated')
		FROM seal_roots ORDER BY version DESC LIMIT 1`).Scan(&afterVersion, &afterSealed, &afterFingerprint, &afterOrigin); err != nil {
		return nil, err
	}
	decoded, err := vaultCompatDecryptEnvelope(afterSealed, envKey, vaultCompatSealRootAAD(afterVersion))
	if err != nil {
		decoded, err = vaultCompatDecryptEnvelope(afterSealed, envKey, nil)
	}
	if err != nil {
		return nil, err
	}
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(decoded))
	if err != nil {
		key = vaultCompatParseKeyMaterial(decoded)
	}
	return &vaultCompatSealRoot{Key: key, Version: afterVersion, Origin: afterOrigin}, nil
}

func (a *App) vaultCompatUserSealKey(ctx context.Context, userID string) ([]byte, int, error) {
	root, err := a.vaultCompatActiveRoot(ctx)
	if err != nil {
		return nil, 0, err
	}
	var encrypted string
	var rootVersion int
	err = a.DB.QueryRow(ctx, `SELECT encrypted_seal_key, root_version FROM user_seal_keys WHERE user_id = $1`, userID).Scan(&encrypted, &rootVersion)
	if err == nil {
		for _, aad := range [][]byte{vaultCompatSEKAAD(userID), nil} {
			plaintext, derr := vaultCompatDecryptEnvelope(encrypted, root.Key, aad)
			if derr != nil {
				continue
			}
			key, derr := base64.StdEncoding.DecodeString(strings.TrimSpace(plaintext))
			if derr != nil {
				key = vaultCompatParseKeyMaterial(plaintext)
			}
			return key, rootVersion, nil
		}
		return nil, 0, errors.New("Could not open user seal key")
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, err
	}
	sek := make([]byte, 32)
	if _, err := rand.Read(sek); err != nil {
		return nil, 0, err
	}
	sealed, err := vaultCompatEncryptEnvelope(base64.StdEncoding.EncodeToString(sek), root.Key, vaultCompatSEKAAD(userID))
	if err != nil {
		return nil, 0, err
	}
	now := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO user_seal_keys (user_id, encrypted_seal_key, root_version, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$4) ON CONFLICT (user_id) DO NOTHING`, userID, sealed, root.Version, now); err != nil {
		return nil, 0, err
	}
	return a.vaultCompatUserSealKey(ctx, userID)
}

func (a *App) vaultCompatSealForUser(ctx context.Context, userID, plaintext string) (string, int, error) {
	key, version, err := a.vaultCompatUserSealKey(ctx, userID)
	if err != nil {
		return "", 0, err
	}
	envelope, err := vaultCompatEncryptEnvelope(plaintext, key, vaultCompatSEKAAD(userID))
	if err != nil {
		return "", 0, err
	}
	return "sek1:" + envelope, version, nil
}

func (a *App) vaultCompatOpenForUser(ctx context.Context, userID, envelope string) (string, error) {
	key, _, err := a.vaultCompatUserSealKey(ctx, userID)
	if err != nil {
		return "", err
	}
	raw := strings.TrimPrefix(envelope, "sek1:")
	for _, aad := range [][]byte{vaultCompatSEKAAD(userID), nil} {
		if plaintext, derr := vaultCompatDecryptEnvelope(raw, key, aad); derr == nil {
			return plaintext, nil
		}
	}
	return "", errors.New("Could not open user envelope")
}

func (a *App) vaultCompatHasPersonalKeychain(ctx context.Context, userID string) (bool, error) {
	var found string
	err := a.DB.QueryRow(ctx, `SELECT id FROM keychain WHERE user_id = $1 AND type IN ('password','passkey') LIMIT 1`, userID).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (a *App) vaultCompatConvenienceEnabled(ctx context.Context, userID string) (bool, error) {
	personal, err := a.vaultCompatHasPersonalKeychain(ctx, userID)
	if err != nil {
		return false, err
	}
	if !personal {
		return true, nil
	}
	var enabled bool
	err = a.DB.QueryRow(ctx, `SELECT enabled FROM convenience_settings WHERE user_id = $1`, userID).Scan(&enabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return true, nil
	}
	return enabled, err
}

func (a *App) vaultCompatSetConvenience(ctx context.Context, userID string, enabled bool) error {
	now := isoValue(compatNow())
	_, err := a.DB.Exec(ctx, `
		INSERT INTO convenience_settings (user_id, enabled, created_at, updated_at)
		VALUES ($1,$2,$3,$3)
		ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = EXCLUDED.updated_at`,
		userID, enabled, now)
	return err
}

func vaultCompatManagedPassword(length int) string {
	const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{};:,.<>?"
	maxValid := 256 - (256 % len(charset))
	out := []byte{}
	for len(out) < length {
		buffer := make([]byte, max(16, length*2))
		if _, err := rand.Read(buffer); err != nil {
			break
		}
		for _, b := range buffer {
			if int(b) < maxValid && len(out) < length {
				out = append(out, charset[int(b)%len(charset)])
			}
		}
	}
	return string(out)
}

func vaultCompatWrapMek(mek, kek []byte) (string, error) {
	block, err := aes.NewCipher(kek)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCMWithNonceSize(block, 16)
	if err != nil {
		return "", err
	}
	iv := make([]byte, 16)
	if _, err := rand.Read(iv); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nil, iv, mek, nil)
	combined := append(append([]byte{}, iv...), sealed...)
	return base64.StdEncoding.EncodeToString(combined), nil
}

func vaultCompatUnwrapMek(wrappedB64 string, kek []byte) ([]byte, error) {
	combined, err := base64.StdEncoding.DecodeString(wrappedB64)
	if err != nil || len(combined) < 33 {
		return nil, errors.New("Managed keychain row is malformed")
	}
	iv := combined[:16]
	data := combined[16:]
	block, err := aes.NewCipher(kek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCMWithNonceSize(block, 16)
	if err != nil {
		return nil, err
	}
	return gcm.Open(nil, iv, data, nil)
}

func (a *App) vaultCompatMintManagedKey(ctx context.Context, userID string, mek []byte) error {
	if len(mek) != 32 {
		return errors.New("Invalid MEK length for managed key")
	}
	managedPassword := vaultCompatManagedPassword(16)
	salt := make([]byte, 32)
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	kek := argon2.IDKey([]byte(managedPassword), salt, 3, 65_536, 4, 32)
	wrapped, err := vaultCompatWrapMek(mek, kek)
	if err != nil {
		return err
	}
	passwordSeal, passwordRoot, err := a.vaultCompatSealForUser(ctx, userID, managedPassword)
	if err != nil {
		return err
	}
	mekSeal, _, err := a.vaultCompatSealForUser(ctx, userID, base64.StdEncoding.EncodeToString(mek))
	if err != nil {
		return err
	}
	now := isoValue(compatNow())
	keychainID := "keychain_" + userID + "_managed"
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO keychain (id, user_id, account, type, encrypted_payload, nonce, metadata, created_at, updated_at)
		VALUES ($1,$2,'masterpass','managed',$3,$4,$5::jsonb,$6,$6)
		ON CONFLICT (id) DO UPDATE SET encrypted_payload = EXCLUDED.encrypted_payload,
			nonce = EXCLUDED.nonce, metadata = EXCLUDED.metadata, updated_at = EXCLUDED.updated_at`,
		keychainID, userID, wrapped, base64.StdEncoding.EncodeToString(salt),
		vaultCompatMetaJSON(map[string]any{"algo": "Argon2id", "memory": 65536, "iterations": 3, "parallelism": 4}),
		now); err != nil {
		return err
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO managed_key_seals (user_id, keychain_id, encrypted_password, encrypted_mek, root_version, created_at)
		VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (user_id) DO UPDATE SET keychain_id = EXCLUDED.keychain_id,
			encrypted_password = EXCLUDED.encrypted_password, encrypted_mek = EXCLUDED.encrypted_mek,
			root_version = EXCLUDED.root_version, rotated_at = EXCLUDED.created_at`,
		userID, keychainID, passwordSeal, mekSeal, passwordRoot, now); err != nil {
		return err
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM user_convenience_sessions WHERE user_id = $1`, userID)
	return nil
}

type vaultCompatResolvedMek struct {
	MEK    []byte
	Source string
}

func (a *App) vaultCompatResolveManagedMek(ctx context.Context, userID string) (*vaultCompatResolvedMek, error) {
	enabled, err := a.vaultCompatConvenienceEnabled(ctx, userID)
	if err != nil || !enabled {
		return nil, err
	}
	var keychainID string
	var encryptedPassword, encryptedMek *string
	err = a.DB.QueryRow(ctx, `
		SELECT keychain_id, encrypted_password, encrypted_mek FROM managed_key_seals WHERE user_id = $1`, userID).
		Scan(&keychainID, &encryptedPassword, &encryptedMek)
	if err == nil {
		var payload, nonce string
		kerr := a.DB.QueryRow(ctx, `SELECT encrypted_payload, COALESCE(nonce, '') FROM keychain WHERE id = $1`, keychainID).Scan(&payload, &nonce)
		if kerr == nil && payload != "" && nonce != "" {
			if encryptedMek != nil && *encryptedMek != "" {
				if plaintext, derr := a.vaultCompatOpenForUser(ctx, userID, *encryptedMek); derr == nil {
					if mek, derr := base64.StdEncoding.DecodeString(strings.TrimSpace(plaintext)); derr == nil && len(mek) == 32 {
						_, _ = a.DB.Exec(ctx, `UPDATE managed_key_seals SET last_used_at = $2 WHERE user_id = $1`, userID, isoValue(compatNow()))
						return &vaultCompatResolvedMek{MEK: mek, Source: "managed"}, nil
					}
				}
			}
			if encryptedPassword != nil {
				password, derr := a.vaultCompatOpenForUser(ctx, userID, *encryptedPassword)
				if derr == nil {
					salt, serr := base64.StdEncoding.DecodeString(nonce)
					if serr != nil {
						salt, _ = decodeCompatSalt(nonce)
					}
					kek := argon2.IDKey([]byte(password), salt, 3, 65_536, 4, 32)
					if mek, uerr := vaultCompatUnwrapMek(payload, kek); uerr == nil && len(mek) == 32 {
						updates := `UPDATE managed_key_seals SET last_used_at = $2`
						args := []any{userID, isoValue(compatNow())}
						if encryptedMek == nil || *encryptedMek == "" {
							if sealed, _, serr := a.vaultCompatSealForUser(ctx, userID, base64.StdEncoding.EncodeToString(mek)); serr == nil {
								updates += `, encrypted_mek = $3`
								args = append(args, sealed)
							}
						}
						updates += ` WHERE user_id = $1`
						_, _ = a.DB.Exec(ctx, updates, args...)
						return &vaultCompatResolvedMek{MEK: mek, Source: "managed"}, nil
					}
				}
			}
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	var legacyID string
	var publicKey *string
	var expiresAt *string
	err = a.DB.QueryRow(ctx, `
		SELECT id, public_key, expires_at FROM user_convenience_sessions WHERE user_id = $1 LIMIT 1`, userID).
		Scan(&legacyID, &publicKey, &expiresAt)
	if err != nil || publicKey == nil || *publicKey == "" {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if expiresAt != nil && *expiresAt != "" {
		if parsed, ok := parseISO(*expiresAt); ok && time.Now().After(*parsed) {
			_, _ = a.DB.Exec(ctx, `DELETE FROM user_convenience_sessions WHERE id = $1`, legacyID)
			return nil, nil
		}
	}
	envKey, err := vaultCompatEnvRootKey()
	if err != nil {
		return nil, nil
	}
	plaintext, err := vaultCompatDecryptEnvelope(*publicKey, envKey, nil)
	if err != nil {
		return nil, nil
	}
	mek, err := base64.StdEncoding.DecodeString(strings.TrimSpace(plaintext))
	if err != nil || len(mek) != 32 {
		return nil, nil
	}
	if err := a.vaultCompatMintManagedKey(ctx, userID, mek); err != nil {
		return nil, err
	}
	return &vaultCompatResolvedMek{MEK: mek, Source: "legacy"}, nil
}

func (a *App) CompatGetVaultSecurityStatus(ctx context.Context, userID string) (map[string]any, error) {
	empty := map[string]any{
		"enabled": false, "managed": false, "legacy": false, "needsMint": false,
		"personalKeychain": false, "managedAvailable": false, "mode": "none",
	}
	if userID == "" {
		return empty, nil
	}
	enabled, err := a.vaultCompatConvenienceEnabled(ctx, userID)
	if err != nil {
		return empty, nil
	}
	personal, err := a.vaultCompatHasPersonalKeychain(ctx, userID)
	if err != nil {
		return empty, nil
	}
	var managedSeals, managedKeychains int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM managed_key_seals WHERE user_id = $1`, userID).Scan(&managedSeals)
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM keychain WHERE user_id = $1 AND type = 'managed'`, userID).Scan(&managedKeychains)
	var legacy int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM user_convenience_sessions WHERE user_id = $1`, userID).Scan(&legacy)
	managed := managedSeals > 0 || managedKeychains > 0
	legacyBool := legacy > 0
	needsMint := enabled && !managed && !legacyBool
	mode := "none"
	if enabled {
		if managed || !personal {
			mode = "managed"
		} else {
			mode = "personal"
		}
	} else if personal {
		mode = "personal"
	}
	return map[string]any{
		"enabled": enabled, "managed": managed, "legacy": legacyBool, "needsMint": needsMint,
		"personalKeychain": personal, "managedAvailable": enabled, "mode": mode,
	}, nil
}

func (a *App) CompatEnsureVaultProvisioned(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"active": false}, nil
	}
	replaceBroken := boolValue(body["replaceBroken"])
	resolved, err := a.vaultCompatResolveManagedMek(ctx, userID)
	if err != nil {
		return map[string]any{"active": false}, nil
	}
	if resolved != nil {
		return map[string]any{
			"active": true, "rawUserMekBase64": base64.StdEncoding.EncodeToString(resolved.MEK),
			"source": resolved.Source, "provisioned": false,
		}, nil
	}
	personal, err := a.vaultCompatHasPersonalKeychain(ctx, userID)
	if err != nil || personal {
		return map[string]any{"active": false, "reason": "masterpass_required"}, nil
	}
	enabled, err := a.vaultCompatConvenienceEnabled(ctx, userID)
	if err != nil || !enabled {
		return map[string]any{"active": false, "reason": "masterpass_required"}, nil
	}
	var existingSeals, existingLegacy int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM managed_key_seals WHERE user_id = $1`, userID).Scan(&existingSeals)
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM user_convenience_sessions WHERE user_id = $1`, userID).Scan(&existingLegacy)
	if existingSeals > 0 || existingLegacy > 0 {
		if !replaceBroken {
			return map[string]any{"active": false, "reason": "masterpass_required"}, nil
		}
		_, _ = a.DB.Exec(ctx, `DELETE FROM managed_key_seals WHERE user_id = $1`, userID)
		_, _ = a.DB.Exec(ctx, `DELETE FROM user_convenience_sessions WHERE user_id = $1`, userID)
	}
	mek := make([]byte, 32)
	if _, err := rand.Read(mek); err != nil {
		return map[string]any{"active": false}, nil
	}
	if err := a.vaultCompatMintManagedKey(ctx, userID, mek); err != nil {
		return map[string]any{"active": false}, nil
	}
	if canonical, err := a.vaultCompatResolveManagedMek(ctx, userID); err == nil && canonical != nil {
		return map[string]any{
			"active": true, "rawUserMekBase64": base64.StdEncoding.EncodeToString(canonical.MEK),
			"source": canonical.Source, "provisioned": true,
		}, nil
	}
	return map[string]any{
		"active": true, "rawUserMekBase64": base64.StdEncoding.EncodeToString(mek),
		"source": "created", "provisioned": true,
	}, nil
}

func (a *App) CompatResolveConvenienceMek(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"active": false}, nil
	}
	resolved, err := a.vaultCompatResolveManagedMek(ctx, userID)
	if err != nil || resolved == nil {
		return map[string]any{"active": false}, nil
	}
	return map[string]any{
		"active": true, "rawUserMekBase64": base64.StdEncoding.EncodeToString(resolved.MEK),
		"expiresAt": nil, "source": resolved.Source,
	}, nil
}

func (a *App) CompatEnsureManagedConvenience(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Unauthorized")
	}
	enabled, err := a.vaultCompatConvenienceEnabled(ctx, userID)
	if err != nil {
		return map[string]any{"success": false}, nil
	}
	if !enabled {
		return map[string]any{"success": true, "skipped": true}, nil
	}
	_, _, _ = a.vaultCompatUserSealKey(ctx, userID)
	var count int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM managed_key_seals WHERE user_id = $1`, userID).Scan(&count)
	if count > 0 {
		return map[string]any{"success": true, "existed": true}, nil
	}
	raw := strings.TrimSpace(stringValue(body["rawUserMekBase64"], 0))
	if raw == "" {
		return map[string]any{"success": false}, nil
	}
	mek, err := base64.StdEncoding.DecodeString(raw)
	if err != nil || len(mek) != 32 {
		return map[string]any{"success": false}, nil
	}
	if err := a.vaultCompatMintManagedKey(ctx, userID, mek); err != nil {
		return map[string]any{"success": false}, nil
	}
	return map[string]any{"success": true, "managed": true}, nil
}

func (a *App) CompatEnableManagedConvenience(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Unauthorized")
	}
	if err := a.vaultCompatSetConvenience(ctx, userID, true); err != nil {
		return nil, err
	}
	_, _, _ = a.vaultCompatUserSealKey(ctx, userID)
	var count int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM managed_key_seals WHERE user_id = $1`, userID).Scan(&count)
	if count == 0 {
		raw := strings.TrimSpace(stringValue(body["rawUserMekBase64"], 0))
		mek, err := base64.StdEncoding.DecodeString(raw)
		if err != nil || len(mek) != 32 {
			return nil, BadRequest("Unlock your vault first")
		}
		if err := a.vaultCompatMintManagedKey(ctx, userID, mek); err != nil {
			return nil, err
		}
	}
	return map[string]any{"success": true, "expiresAt": nil}, nil
}

func (a *App) CompatDisableManagedConvenience(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Unauthorized")
	}
	personal, err := a.vaultCompatHasPersonalKeychain(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !personal {
		return nil, BadRequest("Set up your own master password or passkey before turning off managed unlock. Managed is the only way into this vault right now.")
	}
	if err := a.vaultCompatSetConvenience(ctx, userID, false); err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM managed_key_seals WHERE user_id = $1`, userID)
	_, _ = a.DB.Exec(ctx, `DELETE FROM user_convenience_sessions WHERE user_id = $1`, userID)
	_, _ = a.DB.Exec(ctx, `DELETE FROM keychain WHERE id = $1 OR (user_id = $2 AND type = 'managed')`, "keychain_"+userID+"_managed", userID)
	return map[string]any{"success": true}, nil
}

// ---- Share DEK reseal ----

func vaultCompatDecodeMek(raw string) ([]byte, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("Missing MEK")
	}
	if decoded, err := base64.StdEncoding.DecodeString(trimmed); err == nil && len(decoded) == 32 {
		return decoded, nil
	}
	key := vaultCompatParseKeyMaterial(trimmed)
	if len(key) != 32 {
		return nil, errors.New("Invalid MEK length")
	}
	return key, nil
}

func vaultCompatEncryptField(plaintext string, key []byte) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCMWithNonceSize(block, 16)
	if err != nil {
		return "", err
	}
	iv := make([]byte, 16)
	if _, err := rand.Read(iv); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nil, iv, []byte(plaintext), nil)
	combined := append(append([]byte{}, iv...), sealed...)
	return base64.StdEncoding.EncodeToString(combined), nil
}

func vaultCompatDecryptField(ciphertextB64 string, key []byte) (string, error) {
	combined, err := base64.StdEncoding.DecodeString(strings.TrimSpace(ciphertextB64))
	if err != nil || len(combined) <= 16 {
		return "", errors.New("Ciphertext too short")
	}
	iv := combined[:16]
	data := combined[16:]
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCMWithNonceSize(block, 16)
	if err != nil {
		return "", err
	}
	plaintext, err := gcm.Open(nil, iv, data, nil)
	if err != nil {
		return "", err
	}
	return string(plaintext), nil
}

func vaultCompatResolveDek(mek []byte, existingWrapped string) ([]byte, string, error) {
	if strings.TrimSpace(existingWrapped) != "" {
		raw, err := vaultCompatDecryptField(existingWrapped, mek)
		if err != nil {
			return nil, "", errors.New("Could not unlock the existing item key")
		}
		if decoded, derr := base64.StdEncoding.DecodeString(strings.TrimSpace(raw)); derr == nil && len(decoded) == 32 {
			return decoded, strings.TrimSpace(existingWrapped), nil
		}
		if decoded, derr := hex.DecodeString(strings.TrimSpace(raw)); derr == nil && len(decoded) == 32 {
			return decoded, strings.TrimSpace(existingWrapped), nil
		}
		if parsed := vaultCompatParseKeyMaterial(raw); len(parsed) == 32 {
			return parsed, strings.TrimSpace(existingWrapped), nil
		}
		return nil, "", errors.New("Wrapped key has invalid length")
	}
	dek := make([]byte, 32)
	if _, err := rand.Read(dek); err != nil {
		return nil, "", err
	}
	wrapped, err := vaultCompatEncryptField(base64.StdEncoding.EncodeToString(dek), mek)
	if err != nil {
		return nil, "", err
	}
	return dek, wrapped, nil
}

func vaultCompatSealFields(input map[string]any, fields []string, mek []byte, existingWrapped string) (map[string]any, string, error) {
	dek, wrapped, err := vaultCompatResolveDek(mek, existingWrapped)
	if err != nil {
		return nil, "", err
	}
	out := map[string]any{}
	for _, field := range fields {
		value, ok := input[field]
		if !ok {
			continue
		}
		if value == nil {
			out[field] = nil
			continue
		}
		text, _ := value.(string)
		if strings.TrimSpace(text) == "" {
			out[field] = nil
			continue
		}
		encrypted, err := vaultCompatEncryptField(text, dek)
		if err != nil {
			return nil, "", err
		}
		out[field] = encrypted
	}
	return out, wrapped, nil
}

func (a *App) CompatPrepareVaultShareDek(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to share this item")
	}
	mek, err := vaultCompatDecodeMek(stringValue(body["mek"], 0))
	if err != nil {
		return nil, BadRequest("Unlock your vault to create a share link")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatVaultRowByID(ctx, itemID)
	if err != nil || row == nil || row.IsTrashed {
		return nil, NotFound("Vault item not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canRead(userID, row.UserID, row.WorkspaceID) {
		return nil, NotFound("Vault item not found")
	}
	meta := row.meta()
	if vaultCompatHasWorkspaceKeyMeta(meta) {
		return nil, BadRequest("Workspace-key items must be shared and rotated on-device")
	}
	effective := row.readFields()
	patchFields, _ := normalizeVaultCompatFieldsFromBody(body)
	incoming := map[string]any{}
	for _, key := range vaultCompatFieldKeys {
		if value, ok := patchFields[key]; ok {
			incoming[key] = value
		} else if value, ok := effective[key]; ok {
			incoming[key] = value
		}
	}
	sourceDek := ""
	if value := vaultCompatMetaValue(meta, "dek"); value != nil {
		sourceDek = *value
	}
	existingWrapped := sourceDek
	if boolValue(body["rotate"]) {
		existingWrapped = ""
	}
	// Verify the existing item can be unlocked with the provided MEK before resealing.
	if sourceDek != "" {
		if _, derr := vaultCompatDecryptField(sourceDek, mek); derr != nil {
			return nil, BadRequest("Could not unlock this item with the current vault key")
		}
	}
	encryptedFields, wrappedDek, err := vaultCompatSealFields(incoming, vaultCompatFieldKeys, mek, existingWrapped)
	if err != nil {
		return nil, err
	}
	meta["itemType"] = row.itemType()
	meta["dek"] = wrappedDek
	now := compatNow()
	assignments := []string{"metadata = $1::jsonb", "storage_version = 2", "encrypted_data = ''", "ciphertext = ''", "updated_at = $2"}
	args := []any{vaultCompatMetaJSON(meta), now}
	addArg := func(col string, value any) {
		args = append(args, value)
		assignments = append(assignments, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	nameVal, _ := encryptedFields["name"].(string)
	if nameVal == "" {
		if existingName, _ := effective["name"].(string); existingName != "" {
			nameVal = existingName
		} else {
			nameVal = row.Title
		}
	}
	addArg("title", nameVal)
	addArg("name", nameVal)
	for _, key := range vaultCompatFieldKeys {
		if key == "name" {
			continue
		}
		if value, ok := encryptedFields[key]; ok {
			addArg(vaultCompatFieldColumn(key), value)
		} else {
			addArg(vaultCompatFieldColumn(key), nil)
		}
	}
	args = append(args, itemID)
	if _, err := a.DB.Exec(ctx, `UPDATE vault_items SET `+strings.Join(assignments, ", ")+fmt.Sprintf(" WHERE id = $%d", len(args)), args...); err != nil {
		return nil, err
	}
	return map[string]any{
		"dek": wrappedDek, "metadata": vaultCompatMetaJSON(meta), "fields": encryptedFields,
	}, nil
}

func (a *App) CompatPrepareTotpShareDek(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to share this code")
	}
	mek, err := vaultCompatDecodeMek(stringValue(body["mek"], 0))
	if err != nil {
		return nil, BadRequest("Unlock your vault to create a share link")
	}
	itemID := strings.TrimSpace(stringValue(body["id"], 0))
	row, err := a.compatTotpRowByID(ctx, itemID)
	if err != nil || row == nil || row.IsTrashed {
		return nil, NotFound("Authenticator not found")
	}
	scope, err := a.vaultCompatKeychainScope(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !scope.canRead(userID, row.UserID, row.WorkspaceID) {
		return nil, NotFound("Authenticator not found")
	}
	meta := row.meta()
	if vaultCompatHasWorkspaceKeyMeta(meta) {
		return nil, BadRequest("Workspace-key authenticators must be shared and rotated on-device")
	}
	sourceDek := ""
	if value := vaultCompatMetaValue(meta, "dek"); value != nil {
		sourceDek = *value
	}
	existingWrapped := sourceDek
	if boolValue(body["rotate"]) {
		existingWrapped = ""
	}
	if sourceDek != "" {
		if _, derr := vaultCompatDecryptField(sourceDek, mek); derr != nil {
			return nil, BadRequest("Could not unlock this item with the current vault key")
		}
	}
	incoming := map[string]any{}
	if rawFields, ok := body["fields"].(map[string]any); ok {
		for _, key := range []string{"issuer", "accountName", "url", "secretKey"} {
			if value, exists := rawFields[key]; exists {
				incoming[key] = value
			}
		}
	}
	for _, key := range []string{"issuer", "accountName", "url"} {
		if _, exists := incoming[key]; !exists {
			if value := vaultCompatMetaValue(meta, key); value != nil {
				incoming[key] = *value
			}
		}
	}
	if _, exists := incoming["secretKey"]; !exists {
		incoming["secretKey"] = row.EncryptedSecret
	}
	encryptedFields, wrappedDek, err := vaultCompatSealFields(incoming, []string{"issuer", "accountName", "url", "secretKey"}, mek, existingWrapped)
	if err != nil {
		return nil, err
	}
	for _, key := range []string{"issuer", "accountName", "url"} {
		if value, ok := encryptedFields[key]; ok {
			meta[key] = value
		} else {
			meta[key] = nil
		}
	}
	meta["dek"] = wrappedDek
	secret := row.EncryptedSecret
	if value, ok := encryptedFields["secretKey"].(string); ok && value != "" {
		secret = value
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE totp_secrets SET encrypted_secret = $2, secret_ciphertext = $2, metadata = $3::jsonb WHERE id = $1`,
		itemID, secret, vaultCompatMetaJSON(meta)); err != nil {
		return nil, err
	}
	return map[string]any{
		"dek": wrappedDek, "metadata": vaultCompatMetaJSON(meta),
		"fields": map[string]any{
			"issuer": encryptedFields["issuer"], "accountName": encryptedFields["accountName"],
			"url": encryptedFields["url"], "secretKey": encryptedFields["secretKey"],
		},
	}, nil
}
