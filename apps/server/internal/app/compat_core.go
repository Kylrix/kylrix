package app

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type CompatCaps struct {
	ReadIDs              []string
	WriteIDs             []string
	AdminIDs             []string
	ReadSet              map[string]bool
	WriteSet             map[string]bool
	AdminSet             map[string]bool
	KeychainSet          map[string]bool
	PersonalReadOwners   map[string]bool
	PersonalWriteOwners  map[string]bool
	PersonalKeychain     map[string]bool
	PersonalReadList     []string
	PersonalKeychainList []string
}

func (c CompatCaps) CanWrite(userID, ownerID string, workspaceID *string) bool {
	if ownerID == userID {
		return true
	}
	if workspaceID != nil && *workspaceID != "" {
		return c.WriteSet[*workspaceID]
	}
	return false
}

func (c CompatCaps) CanRead(userID, ownerID string, workspaceID *string) bool {
	if ownerID == userID {
		return true
	}
	if workspaceID != nil && *workspaceID != "" {
		return c.ReadSet[*workspaceID]
	}
	return ownerID == userID || c.PersonalReadOwners[ownerID]
}

func (c CompatCaps) CanUseKeychain(ownerID string, workspaceID *string, encrypted bool) bool {
	if !encrypted {
		return true
	}
	if workspaceID != nil && *workspaceID != "" {
		return c.KeychainSet[*workspaceID]
	}
	return c.KeychainSet[ownerID] || c.PersonalKeychain[ownerID]
}

func (a *App) CompatCapabilities(ctx context.Context, userID string) (CompatCaps, error) {
	caps := CompatCaps{
		ReadSet: map[string]bool{}, WriteSet: map[string]bool{}, AdminSet: map[string]bool{}, KeychainSet: map[string]bool{},
		PersonalReadOwners: map[string]bool{}, PersonalWriteOwners: map[string]bool{}, PersonalKeychain: map[string]bool{},
	}
	if strings.TrimSpace(userID) == "" {
		return caps, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT w.id, w.creator_id, w.owner_id, wm.role, wm.access_scope, wm.keychain_scope
		FROM workspaces w
		LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = $1
		WHERE w.deleted_at IS NULL AND (w.creator_id = $1 OR w.owner_id = $1 OR wm.user_id IS NOT NULL)`, userID)
	if err != nil {
		return caps, err
	}
	defer rows.Close()
	for rows.Next() {
		var workspaceID, creatorID, ownerID string
		var role, accessScope *string
		var keychain *bool
		if err := rows.Scan(&workspaceID, &creatorID, &ownerID, &role, &accessScope, &keychain); err != nil {
			return caps, err
		}
		owned := creatorID == userID || ownerID == userID
		r := ""
		if role != nil {
			r = *role
		}
		scope := "write"
		if owned || r == "owner" || r == "admin" {
			scope = "admin"
		} else if accessScope != nil {
			switch *accessScope {
			case "read", "write", "admin":
				scope = *accessScope
			}
		}
		hasKeychain := owned || r == "owner" || (keychain != nil && *keychain)
		caps.ReadSet[workspaceID] = true
		caps.ReadIDs = append(caps.ReadIDs, workspaceID)
		if scope == "write" || scope == "admin" {
			caps.WriteSet[workspaceID] = true
			caps.WriteIDs = append(caps.WriteIDs, workspaceID)
		}
		if scope == "admin" {
			caps.AdminSet[workspaceID] = true
			caps.AdminIDs = append(caps.AdminIDs, workspaceID)
		}
		if hasKeychain {
			caps.KeychainSet[workspaceID] = true
		}
		personalOwner := ""
		if workspaceID == ownerID {
			personalOwner = ownerID
		} else if workspaceID == creatorID {
			personalOwner = creatorID
		}
		if personalOwner != "" && !caps.PersonalReadOwners[personalOwner] {
			caps.PersonalReadOwners[personalOwner] = true
			caps.PersonalReadList = append(caps.PersonalReadList, personalOwner)
		}
		if personalOwner != "" && (scope == "write" || scope == "admin") {
			caps.PersonalWriteOwners[personalOwner] = true
		}
		if personalOwner != "" && hasKeychain {
			if !caps.PersonalKeychain[personalOwner] {
				caps.PersonalKeychain[personalOwner] = true
				caps.PersonalKeychainList = append(caps.PersonalKeychainList, personalOwner)
			}
		}
	}
	return caps, rows.Err()
}

func (c CompatCaps) personalReadOthers(userID string) []string {
	out := make([]string, 0, len(c.PersonalReadList))
	for _, owner := range c.PersonalReadList {
		if owner != userID {
			out = append(out, owner)
		}
	}
	return out
}

func isoValue(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

func compatNow() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }
func isoPtr(t *time.Time) any {
	if t == nil {
		return nil
	}
	return isoValue(*t)
}

func expectedStale(expected any, current time.Time) bool {
	text, ok := expected.(string)
	if !ok {
		return false
	}
	text = strings.TrimSpace(text)
	if text == "" {
		return false
	}
	return text != isoValue(current)
}

func compatConflict(recordID, kind string, current time.Time) map[string]any {
	return map[string]any{"id": recordID, "conflict": kind, "currentUpdatedAt": isoValue(current)}
}

func compatExpected(body map[string]any) any {
	value, _ := pick(body, "expectedUpdatedAt", "expected_updated_at")
	return value
}

func compatResponseID(body map[string]any) string { return resolveRecordID(body) }

func parseISO(value any) (*time.Time, bool) {
	text := strings.TrimSpace(stringValue(value, 80))
	if text == "" {
		return nil, false
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02T15:04:05", "2006-01-02"} {
		if parsed, err := time.Parse(layout, text); err == nil {
			utc := parsed.UTC()
			return &utc, true
		}
	}
	return nil, false
}

func parseTagsJSON(raw []byte) []string {
	out := []string{}
	if len(raw) == 0 {
		return out
	}
	var parsed []any
	if err := json.Unmarshal(raw, &parsed); err == nil {
		for _, item := range parsed {
			if text, ok := item.(string); ok {
				if trimmed := strings.TrimSpace(text); trimmed != "" {
					out = append(out, trimmed)
				}
			}
		}
		return out
	}
	var single string
	if err := json.Unmarshal(raw, &single); err == nil {
		for _, part := range strings.Split(single, ",") {
			if trimmed := strings.TrimSpace(part); trimmed != "" {
				out = append(out, trimmed)
			}
		}
	}
	return out
}

func normalizeTags(value any) []string {
	slice := stringSlice(value)
	out := make([]string, 0, len(slice))
	for _, tag := range slice {
		tag = strings.TrimSpace(tag)
		if tag == "" {
			continue
		}
		if utf8.RuneCountInString(tag) > 40 {
			tag = string([]rune(tag)[:40])
		}
		out = append(out, tag)
		if len(out) >= 30 {
			break
		}
	}
	return out
}

func truncateRunes(text string, max int) string {
	if max <= 0 {
		return text
	}
	if utf8.RuneCountInString(text) <= max {
		return text
	}
	return string([]rune(text)[:max])
}

func (c CompatCaps) canListRecord(userID, ownerID string, workspaceID *string, encrypted bool) bool {
	if workspaceID != nil && *workspaceID != "" {
		if !c.ReadSet[*workspaceID] {
			return false
		}
		return !encrypted || c.KeychainSet[*workspaceID]
	}
	if ownerID == userID {
		return true
	}
	if !c.PersonalReadOwners[ownerID] {
		return false
	}
	return !encrypted || c.KeychainSet[ownerID]
}

func (c CompatCaps) canModifyRecord(userID, ownerID string, workspaceID *string, encrypted bool) bool {
	if workspaceID != nil && *workspaceID != "" {
		if !c.WriteSet[*workspaceID] {
			return false
		}
		return !encrypted || c.KeychainSet[*workspaceID]
	}
	return ownerID == userID
}

func (a *App) CompatEnsurePersonalWorkspace(ctx context.Context, userID string) error {
	if userID == "" {
		return Unauthorized("")
	}
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := ensurePersonalWorkspaceCompatTx(ctx, tx, userID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func ensurePersonalWorkspaceCompatTx(ctx context.Context, q dbtx, userID string) error {
	var creatorID, ownerID string
	var inviteCode *string
	err := q.QueryRow(ctx, `SELECT creator_id, owner_id, invite_code FROM workspaces WHERE id = $1`, userID).
		Scan(&creatorID, &ownerID, &inviteCode)
	now := compatNow()
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		name := "Personal"
		var displayName *string
		if nameErr := q.QueryRow(ctx, `SELECT name FROM users WHERE id = $1`, userID).Scan(&displayName); nameErr == nil && displayName != nil && strings.TrimSpace(*displayName) != "" {
			name = strings.TrimSpace(*displayName)
		}
		code := id.New()
		if _, err := q.Exec(ctx, `
			INSERT INTO workspaces (id, creator_id, owner_id, name, description, invite_code, key_scheme, is_public, is_agentic, is_locked, created_at, updated_at)
			VALUES ($1,$1,$1,$2,'',$3,'pending',FALSE,FALSE,FALSE,$4,$4)
			ON CONFLICT (id) DO NOTHING`, userID, name, code, now); err != nil {
			return err
		}
	} else {
		if creatorID != userID && ownerID != userID {
			return Forbidden("Personal workspace is unavailable.")
		}
		if inviteCode == nil || strings.TrimSpace(*inviteCode) == "" {
			if _, err := q.Exec(ctx, `UPDATE workspaces SET invite_code = $2, updated_at = $3 WHERE id = $1`, userID, id.New(), now); err != nil {
				return err
			}
		}
	}
	_, err = q.Exec(ctx, `
		INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope, created_at, updated_at)
		VALUES ($1,$2,$2,'owner','admin',TRUE,$3,$3)
		ON CONFLICT (workspace_id, user_id) DO NOTHING`, id.New(), userID, now)
	return err
}

func (a *App) CompatGetCurrentSession(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, nil
	}
	user, err := a.Auth.GetUser(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var username any
	if user.EmailVerified && user.Username != nil && strings.TrimSpace(*user.Username) != "" {
		username = strings.TrimSpace(*user.Username)
	}
	email := ""
	if user.Email != nil {
		email = *user.Email
	}
	return map[string]any{
		"id": user.ID, "name": user.Name, "email": email, "username": username,
		"image": user.Image, "emailVerified": user.EmailVerified, "locked": user.IsLocked,
	}, nil
}

func (a *App) CompatGetAuthMethods() map[string]any {
	return map[string]any{
		"google": strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID")) != "" && strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_SECRET")) != "",
		"github": strings.TrimSpace(os.Getenv("GITHUB_CLIENT_ID")) != "" && strings.TrimSpace(os.Getenv("GITHUB_CLIENT_SECRET")) != "",
	}
}

var compatStatusMu sync.Mutex
var compatStatusAttempts = map[string]struct {
	Count   int
	ResetAt time.Time
}{}

func compatThrottled(key string, max int) bool {
	now := time.Now()
	if len(compatStatusAttempts) > 10000 {
		for k, v := range compatStatusAttempts {
			if !v.ResetAt.After(now) {
				delete(compatStatusAttempts, k)
			}
		}
	}
	entry, ok := compatStatusAttempts[key]
	if !ok || !entry.ResetAt.After(now) {
		compatStatusAttempts[key] = struct {
			Count   int
			ResetAt time.Time
		}{Count: 1, ResetAt: now.Add(time.Minute)}
		return false
	}
	entry.Count++
	compatStatusAttempts[key] = entry
	return entry.Count > max
}

func compatAuthPolicy() map[string]any {
	passwordless := authFlagValue("AUTH_PASSWORDLESS_MODE", false)
	signup := false
	if !passwordless {
		signup = authFlagValue("AUTH_EMAIL_PASSWORD_SIGNUP", true)
	}
	return map[string]any{
		"emailPasswordSignup": signup,
		"emailPasswordSignin": !passwordless,
		"passkeySignup":       authFlagValue("AUTH_PASSKEY_SIGNUP", false),
		"passwordless":        passwordless,
	}
}

func authFlagValue(name string, fallback bool) bool {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv(name)))
	if raw == "" {
		return fallback
	}
	switch raw {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

func (a *App) CompatCheckEmailAuthStatus(ctx context.Context, email, ip string) (map[string]any, error) {
	policy := compatAuthPolicy()
	unavailable := func(message string) map[string]any {
		out := map[string]any{"success": false, "error": message, "exists": false}
		for k, v := range policy {
			out[k] = v
		}
		return out
	}
	clean := strings.ToLower(strings.TrimSpace(email))
	if clean == "" {
		return unavailable("Email is required"), nil
	}
	compatStatusMu.Lock()
	throttled := compatThrottled("status:ip:"+ip, 30) || compatThrottled("status:email:"+hashHex(clean), 10)
	compatStatusMu.Unlock()
	if throttled {
		return unavailable("Too many attempts. Wait a minute and try again."), nil
	}
	var exists bool
	if err := a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE lower(email) = $1)`, clean).Scan(&exists); err != nil {
		return unavailable("Could not check that email"), nil
	}
	out := map[string]any{"success": true, "exists": exists}
	for k, v := range policy {
		out[k] = v
	}
	return out, nil
}

func hashHex(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

var prefsKeyRe = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,64}$`)

const prefsMaxDepth = 6
const prefsMaxEntries = 100
const prefsMaxString = 4000
const prefsMaxBytes = 16384

func sanitizeJSONValue(value any, depth int) (any, bool) {
	if depth > prefsMaxDepth {
		return nil, false
	}
	switch v := value.(type) {
	case nil:
		return nil, true
	case string:
		return truncateRunes(v, prefsMaxString), true
	case bool:
		return v, true
	case float64:
		return v, true
	case json.Number:
		f, err := v.Float64()
		if err != nil {
			return nil, false
		}
		return f, true
	case []any:
		if len(v) > prefsMaxEntries {
			v = v[:prefsMaxEntries]
		}
		out := make([]any, 0, len(v))
		for _, entry := range v {
			clean, ok := sanitizeJSONValue(entry, depth+1)
			if ok {
				out = append(out, clean)
			}
		}
		return out, true
	case map[string]any:
		keys := make([]string, 0, len(v))
		for k := range v {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		if len(keys) > prefsMaxEntries {
			keys = keys[:prefsMaxEntries]
		}
		out := map[string]any{}
		for _, key := range keys {
			if !prefsKeyRe.MatchString(key) {
				continue
			}
			clean, ok := sanitizeJSONValue(v[key], depth+1)
			if ok {
				out[key] = clean
			}
		}
		return out, true
	}
	return nil, false
}

func normalizePreferences(raw any) map[string]any {
	record, ok := raw.(map[string]any)
	if !ok || record == nil {
		return map[string]any{}
	}
	keys := make([]string, 0, len(record))
	for k := range record {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	if len(keys) > prefsMaxEntries {
		keys = keys[:prefsMaxEntries]
	}
	result := map[string]any{}
	for _, key := range keys {
		if !prefsKeyRe.MatchString(key) {
			continue
		}
		clean, ok := sanitizeJSONValue(record[key], 0)
		if ok {
			result[key] = clean
		}
	}
	if theme, ok := result["theme"]; ok {
		text, isString := theme.(string)
		if !isString || (text != "system" && text != "light" && text != "dark") {
			delete(result, "theme")
		}
	}
	if value, ok := result["activeWorkspaceId"]; ok {
		switch v := value.(type) {
		case nil:
			result["activeWorkspaceId"] = nil
		case string:
			trimmed := truncateRunes(strings.TrimSpace(v), 128)
			if trimmed == "" {
				result["activeWorkspaceId"] = nil
			} else {
				result["activeWorkspaceId"] = trimmed
			}
		default:
			delete(result, "activeWorkspaceId")
		}
	}
	encoded, err := json.Marshal(result)
	if err != nil || len(encoded) > prefsMaxBytes {
		return map[string]any{}
	}
	return result
}

func mergePreferenceObjects(base, patch map[string]any, depth int) map[string]any {
	next := map[string]any{}
	for k, v := range base {
		next[k] = v
	}
	for key, value := range patch {
		current, hasCurrent := next[key]
		baseMap, baseOK := current.(map[string]any)
		patchMap, patchOK := value.(map[string]any)
		if hasCurrent && baseOK && patchOK && depth < prefsMaxDepth {
			next[key] = mergePreferenceObjects(baseMap, patchMap, depth+1)
		} else {
			next[key] = value
		}
	}
	return next
}

func mergePreferences(base, patch any) map[string]any {
	merged := mergePreferenceObjects(normalizePreferences(base), normalizePreferences(patch), 0)
	return normalizePreferences(merged)
}

func parsePreferencesOuter(raw *string) map[string]any {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return map[string]any{}
	}
	var parsed any
	if err := json.Unmarshal([]byte(*raw), &parsed); err != nil {
		return map[string]any{}
	}
	if record, ok := parsed.(map[string]any); ok && record != nil {
		return record
	}
	return map[string]any{}
}

func preferenceRevision(outer map[string]any) any {
	if value, ok := outer["_userPrefsRevision"]; ok {
		switch v := value.(type) {
		case float64:
			return v
		case int64:
			return v
		case int:
			return v
		}
	}
	return nil
}

func preferenceNumberRevision(outer map[string]any) float64 {
	if value, ok := outer["_userPrefsRevision"]; ok {
		if f, ok := value.(float64); ok {
			return f
		}
	}
	return 0
}

func readSyncedPreferences(outer map[string]any, fallbackTheme *string) map[string]any {
	synced := normalizePreferences(outer["userPrefs"])
	if theme, ok := synced["theme"].(string); !ok || theme == "" {
		if fallbackTheme != nil && (*fallbackTheme == "system" || *fallbackTheme == "light" || *fallbackTheme == "dark") {
			synced["theme"] = *fallbackTheme
		}
	}
	return synced
}

func (a *App) CompatGetMyPreferences(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, nil
	}
	var preferences, updatedAt *string
	var theme *string
	err := a.DB.QueryRow(ctx, `SELECT preferences, theme, updated_at FROM user_settings WHERE user_id = $1`, userID).
		Scan(&preferences, &theme, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"preferences": map[string]any{}, "updatedAt": nil, "revision": nil}, nil
	}
	if err != nil {
		return nil, err
	}
	outer := parsePreferencesOuter(preferences)
	return map[string]any{
		"preferences": readSyncedPreferences(outer, theme),
		"updatedAt":   updatedAt,
		"revision":    preferenceRevision(outer),
	}, nil
}

func (a *App) CompatUpdateMyPreferences(ctx context.Context, userID string, rawPatch any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update preferences")
	}
	if wrapper, ok := rawPatch.(map[string]any); ok {
		if inner, exists := wrapper["preferences"]; exists {
			rawPatch = inner
		}
	}
	patch := normalizePreferences(rawPatch)
	if len(patch) == 0 {
		return a.CompatGetMyPreferences(ctx, userID)
	}
	now := time.Now().UTC()
	nowISO := isoValue(now)
	var previews, updatedAt, theme *string
	err := a.DB.QueryRow(ctx, `SELECT preferences, theme, updated_at FROM user_settings WHERE user_id = $1`, userID).
		Scan(&previews, &theme, &updatedAt)
	existsRow := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	outer := parsePreferencesOuter(previews)
	current := readSyncedPreferences(outer, theme)
	next := mergePreferences(current, patch)
	previousRevision := preferenceNumberRevision(outer)
	revision := float64(now.UnixMilli())
	if revision < previousRevision+1 {
		revision = previousRevision + 1
	}
	nextOuter := map[string]any{}
	for k, v := range outer {
		nextOuter[k] = v
	}
	nextOuter["userPrefs"] = next
	nextOuter["_userPrefsRevision"] = revision
	var nextTheme *string
	if themeValue, ok := next["theme"].(string); ok && (themeValue == "system" || themeValue == "light" || themeValue == "dark") {
		nextTheme = &themeValue
	}
	encoded, err := json.Marshal(nextOuter)
	if err != nil {
		return nil, err
	}
	if existsRow {
		_, err = a.DB.Exec(ctx, `UPDATE user_settings SET preferences = $2, theme = $3, updated_at = $4 WHERE user_id = $1`,
			userID, string(encoded), nextTheme, nowISO)
	} else {
		_, err = a.DB.Exec(ctx, `INSERT INTO user_settings (id, user_id, preferences, security_flags, theme, created_at, updated_at)
			VALUES ($1,$2,$3,'{}',$4,$5,$5)`, "settings-"+userID, userID, string(encoded), nextTheme, nowISO)
	}
	if err != nil {
		return nil, err
	}
	if err := a.insertRealtimeEvent(ctx, a.DB, userID, nil, "preferences", userID, "update", "user_settings", map[string]any{
		"preferences": next, "updatedAt": nowISO, "revision": revision,
	}); err != nil {
		return nil, err
	}
	return map[string]any{"preferences": next, "updatedAt": nowISO, "revision": revision}, nil
}

func (a *App) insertRealtimeEvent(ctx context.Context, q dbtx, userID string, workspaceID *string, kind, rowID, action, tableID string, payload map[string]any) error {
	encoded, err := json.Marshal(jsonMap(payload))
	if err != nil {
		return err
	}
	var uid *string
	if userID != "" {
		uid = &userID
	}
	_, err = q.Exec(ctx, `
		INSERT INTO realtime_events (user_id, workspace_id, kind, row_id, action, table_id, payload)
		VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
		uid, workspaceID, kind, rowID, action, tableID, string(encoded))
	return err
}

func (a *App) CompatListNotifications(ctx context.Context, userID string) ([]map[string]any, error) {
	out := make([]map[string]any, 0)
	if userID == "" {
		return out, nil
	}
	target := string(mustJSON(userID))
	rows, err := a.DB.Query(ctx, `
		SELECT id, type, metadata, is_read, target_pointer, created_at
		FROM notifications
		WHERE strpos(targets, $1) > 0
		ORDER BY created_at DESC LIMIT 200`, target)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var notifID string
		var notifType, metadata, pointer, createdAt *string
		var isRead bool
		if err := rows.Scan(&notifID, &notifType, &metadata, &isRead, &pointer, &createdAt); err != nil {
			return nil, err
		}
		title, body := "", ""
		if metadata != nil && strings.TrimSpace(*metadata) != "" {
			var meta map[string]any
			if err := json.Unmarshal([]byte(*metadata), &meta); err == nil {
				if t, ok := meta["title"].(string); ok {
					title = t
				}
				if b, ok := meta["body"].(string); ok {
					body = b
				}
			}
		}
		if title == "" {
			title = "Notification"
		}
		typ := "direct"
		if notifType != nil && *notifType != "" {
			typ = *notifType
		}
		created := ""
		if createdAt != nil {
			created = *createdAt
		}
		out = append(out, map[string]any{
			"id": notifID, "title": title, "body": body, "type": typ, "pointer": pointer,
			"isRead": isRead, "createdAt": created,
		})
	}
	return out, rows.Err()
}

func (a *App) CompatCountUnreadNotifications(ctx context.Context, userID string) (int, error) {
	if userID == "" {
		return 0, nil
	}
	var total int
	err := a.DB.QueryRow(ctx, `SELECT count(*) FROM notifications WHERE strpos(targets, $1) > 0 AND is_read = FALSE`, string(mustJSON(userID))).Scan(&total)
	return total, err
}

func (a *App) CompatMarkNotificationRead(ctx context.Context, userID, notifID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update notifications")
	}
	_, err := a.DB.Exec(ctx, `UPDATE notifications SET is_read = TRUE WHERE id = $1 AND strpos(targets, $2) > 0`, notifID, string(mustJSON(userID)))
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": notifID}, nil
}

func (a *App) CompatMarkAllNotificationsRead(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update notifications")
	}
	_, err := a.DB.Exec(ctx, `UPDATE notifications SET is_read = TRUE WHERE strpos(targets, $1) > 0`, string(mustJSON(userID)))
	if err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

var compatRealtimeMu sync.Mutex
var compatRealtimeProcessSecret string

func compatRealtimeSecret() string {
	if configured := strings.TrimSpace(os.Getenv("KYLRIX_REALTIME_SECRET")); configured != "" {
		return configured
	}
	if configured := strings.TrimSpace(os.Getenv("BETTER_AUTH_SECRET")); configured != "" {
		return configured
	}
	compatRealtimeMu.Lock()
	defer compatRealtimeMu.Unlock()
	if compatRealtimeProcessSecret == "" {
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err != nil {
			compatRealtimeProcessSecret = id.New() + id.New()
		} else {
			compatRealtimeProcessSecret = hex.EncodeToString(buf)
		}
	}
	return compatRealtimeProcessSecret
}

func compatHMAC(key, value string) []byte {
	mac := hmac.New(sha256.New, []byte(key))
	_, _ = mac.Write([]byte(value))
	return mac.Sum(nil)
}

func (a *App) CompatRealtimeAuth(userID string) map[string]any {
	if userID == "" {
		return nil
	}
	secret := compatRealtimeSecret()
	token := base64.RawURLEncoding.EncodeToString(compatHMAC(secret, "room:"+userID))
	if len(token) > 32 {
		token = token[:32]
	}
	signing := compatHMAC(secret, "sign:"+userID)
	return map[string]any{
		"room":       "user-" + userID + "-" + token,
		"signingKey": hex.EncodeToString(signing),
	}
}

func (a *App) CompatPollRealtimeEvents(ctx context.Context, userID string, cursor *int64) (map[string]any, error) {
	empty := map[string]any{"cursor": nil, "events": []any{}}
	if userID == "" {
		return empty, nil
	}
	var locked bool
	if err := a.DB.QueryRow(ctx, `SELECT is_locked FROM users WHERE id = $1`, userID).Scan(&locked); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return empty, nil
		}
		return nil, err
	}
	if locked {
		return empty, nil
	}
	var maxSeq int64
	if err := a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(seq), 0) FROM realtime_events`).Scan(&maxSeq); err != nil {
		return nil, err
	}
	if cursor == nil {
		return map[string]any{"cursor": maxSeq, "events": []any{}}, nil
	}
	if maxSeq <= *cursor {
		return map[string]any{"cursor": maxSeq, "events": []any{}}, nil
	}
	wsRows, err := a.DB.Query(ctx, `
		SELECT wm.workspace_id FROM workspace_members wm WHERE wm.user_id = $1
		UNION SELECT w.id FROM workspaces w WHERE w.creator_id = $1 OR w.owner_id = $1`, userID)
	if err != nil {
		return nil, err
	}
	workspaceIDs := make([]string, 0)
	for wsRows.Next() {
		var wsID string
		if err := wsRows.Scan(&wsID); err == nil && wsID != "" {
			workspaceIDs = append(workspaceIDs, wsID)
		}
	}
	wsRows.Close()
	rows, err := a.DB.Query(ctx, `
		SELECT seq, workspace_id, kind, row_id, action, table_id, payload, created_at
		FROM realtime_events
		WHERE seq > $1 AND seq <= $2 AND (user_id = $3 OR workspace_id = ANY($4))
		ORDER BY seq ASC LIMIT 250`, *cursor, maxSeq, userID, workspaceIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := make([]map[string]any, 0)
	var lastSeq int64
	for rows.Next() {
		var seq int64
		var workspaceID, payloadJSON *string
		var kind, rowID, action, tableID string
		var createdAt *time.Time
		if err := rows.Scan(&seq, &workspaceID, &kind, &rowID, &action, &tableID, &payloadJSON, &createdAt); err != nil {
			return nil, err
		}
		var payload map[string]any
		if payloadJSON != nil && *payloadJSON != "" {
			_ = json.Unmarshal([]byte(*payloadJSON), &payload)
		}
		ws := workspaceID
		if ws == nil && payload != nil {
			if v, ok := payload["workspaceId"].(string); ok && v != "" {
				ws = &v
			} else if v, ok := payload["projectId"].(string); ok && v != "" {
				ws = &v
			}
		}
		normAction := "update"
		if action == "delete" {
			normAction = "delete"
		} else if action == "create" {
			normAction = "create"
		}
		eventType := "mutation"
		if normAction == "delete" {
			eventType = "delete"
		}
		channel := tableID
		if channel == "" {
			channel = kind
		}
		var ts int64
		if createdAt != nil {
			ts = createdAt.UnixMilli()
		}
		var payloadAny any
		if payload != nil {
			payloadAny = payload
		}
		events = append(events, map[string]any{
			"type": eventType, "action": normAction, "channel": channel, "kind": kind,
			"id": rowID, "rowId": rowID, "workspaceId": ws, "projectId": ws,
			"tableId": tableID, "timestamp": ts, "payload": payloadAny, "data": payloadAny,
		})
		lastSeq = seq
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	nextCursor := maxSeq
	if len(events) == 250 && lastSeq > 0 && lastSeq < maxSeq {
		nextCursor = lastSeq
	}
	return map[string]any{"cursor": nextCursor, "events": events}, nil
}

func (a *App) CompatListTags(ctx context.Context, userID string) ([]map[string]any, error) {
	if userID == "" {
		return []map[string]any{}, nil
	}
	type summary struct {
		Tag   string
		Ideas int
		Goals int
		Total int
	}
	counts := map[string]*summary{}
	bump := func(tag string, kind string) {
		key := strings.ToLower(tag)
		entry, ok := counts[key]
		if !ok {
			entry = &summary{Tag: tag}
			counts[key] = entry
		}
		if kind == "ideas" {
			entry.Ideas++
		} else {
			entry.Goals++
		}
		entry.Total++
	}
	load := func(table string, kind string) error {
		rows, err := a.DB.Query(ctx, `SELECT tags FROM `+table+` WHERE user_id = $1 AND is_trashed = FALSE LIMIT 2000`, userID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var raw []byte
			if err := rows.Scan(&raw); err != nil {
				return err
			}
			for _, tag := range parseTagsJSON(raw) {
				bump(tag, kind)
			}
		}
		return rows.Err()
	}
	if err := load("ideas", "ideas"); err != nil {
		return nil, err
	}
	if err := load("goals", "goals"); err != nil {
		return nil, err
	}
	list := make([]*summary, 0, len(counts))
	for _, entry := range counts {
		list = append(list, entry)
	}
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].Total != list[j].Total {
			return list[i].Total > list[j].Total
		}
		li, lj := strings.ToLower(list[i].Tag), strings.ToLower(list[j].Tag)
		if li != lj {
			return li < lj
		}
		return list[i].Tag < list[j].Tag
	})
	out := make([]map[string]any, 0, len(list))
	for _, entry := range list {
		out = append(out, map[string]any{"tag": entry.Tag, "ideas": entry.Ideas, "goals": entry.Goals, "total": entry.Total})
	}
	return out, nil
}

func (a *App) CompatUpdateProfileDetails(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to update your profile")
	}
	name := strings.TrimSpace(stringValue(body["name"], 0))
	image := strings.TrimSpace(stringValue(body["image"], 0))
	username := strings.TrimSpace(strings.TrimLeft(stringValue(body["username"], 0), "@"))
	var currentName, currentImage, currentUsername string
	if err := a.DB.QueryRow(ctx, `SELECT name, COALESCE(image,''), COALESCE(username,'') FROM users WHERE id = $1`, userID).
		Scan(&currentName, &currentImage, &currentUsername); err != nil {
		return nil, err
	}
	nameSet := false
	if _, ok := body["name"]; ok {
		nameSet = true
		if name == "" {
			return nil, BadRequest("Give your profile a name")
		}
		currentName = truncateRunes(name, 120)
	}
	imageSet := false
	if _, ok := body["image"]; ok {
		imageSet = true
		currentImage = image
	}
	usernameSet := false
	if _, ok := body["username"]; ok {
		usernameSet = true
		if username != "" && len(username) > 60 {
			return nil, BadRequest("Username is too long")
		}
		currentUsername = username
	}
	_ = nameSet
	_ = imageSet
	_ = usernameSet
	if _, err := a.DB.Exec(ctx, `UPDATE users SET name = $2, image = NULLIF($3, ''), username = NULLIF($4, ''), updated_at = $5 WHERE id = $1`,
		userID, currentName, currentImage, currentUsername, compatNow()); err != nil {
		return nil, err
	}
	return a.CompatGetCurrentSession(ctx, userID)
}

func truncateRunesValue(value string, max int) string { return truncateRunes(value, max) }
