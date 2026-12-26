package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

var compatRateMu sync.Mutex
var compatRateBuckets = map[string]struct {
	Count   int
	ResetAt time.Time
}{}

func (a *App) checkRate(bucket string, limit int, window time.Duration) error {
	if limit <= 0 {
		return nil
	}
	now := time.Now()
	compatRateMu.Lock()
	defer compatRateMu.Unlock()
	if len(compatRateBuckets) > 5000 {
		for key, entry := range compatRateBuckets {
			if !entry.ResetAt.After(now) {
				delete(compatRateBuckets, key)
			}
		}
	}
	entry, ok := compatRateBuckets[bucket]
	if !ok || !entry.ResetAt.After(now) {
		compatRateBuckets[bucket] = struct {
			Count   int
			ResetAt time.Time
		}{Count: 1, ResetAt: now.Add(window)}
		return nil
	}
	if entry.Count >= limit {
		seconds := int(math.Ceil(time.Until(entry.ResetAt).Seconds()))
		if seconds < 1 {
			seconds = 1
		}
		return Err(429, "rate_limited", fmt.Sprintf("Too many requests. Try again in %d seconds.", seconds))
	}
	entry.Count++
	compatRateBuckets[bucket] = entry
	return nil
}

func sensitiveAuditKey(key string) bool {
	lower := strings.ToLower(key)
	for _, marker := range []string{"password", "secret", "token", "code", "authorization", "cookie", "masterpass", "privatekey", "private_key", "apikey", "api_key", "credential"} {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

func sanitizeAuditValue(value any, depth int) any {
	if depth > 5 {
		return "[truncated]"
	}
	switch v := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, entry := range v {
			if sensitiveAuditKey(key) {
				out[key] = "[redacted]"
				continue
			}
			out[key] = sanitizeAuditValue(entry, depth+1)
		}
		return out
	case []any:
		if len(v) > 100 {
			v = v[:100]
		}
		out := make([]any, 0, len(v))
		for _, entry := range v {
			out = append(out, sanitizeAuditValue(entry, depth+1))
		}
		return out
	case string:
		if len(v) > 2000 {
			return v[:2000]
		}
		return v
	default:
		return value
	}
}

func (a *App) recordAuditEvent(ctx context.Context, userID, action, resourceType, resourceID, status string, metadata map[string]any) {
	if strings.TrimSpace(action) == "" {
		return
	}
	if status == "" {
		status = "success"
	}
	if userID == "" {
		userID = "anonymous"
	}
	meta := RequestMetaFromContext(ctx)
	accountUser := truncateRunes(userID, 128)
	redacted := sanitizeAuditValue(jsonMap(metadata), 0)
	payload, err := json.Marshal(redacted)
	if err != nil || len(payload) > 4096 {
		payload = []byte("{}")
	}
	var actorEmail *string
	var actorUser *string
	if userID != "anonymous" {
		actorUser = &userID
		var email *string
		_ = a.DB.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, userID).Scan(&email)
		if email != nil && strings.TrimSpace(*email) != "" {
			value := truncateRunes(strings.TrimSpace(*email), 320)
			actorEmail = &value
		}
	}
	var ip, ua, method, path, source *string
	if meta.IP != "" {
		v := truncateRunes(meta.IP, 64)
		ip = &v
	}
	if meta.UserAgent != "" {
		v := truncateRunes(meta.UserAgent, 512)
		ua = &v
	}
	if meta.Method != "" {
		v := truncateRunes(meta.Method, 16)
		method = &v
	}
	if meta.Path != "" {
		v := truncateRunes(meta.Path, 512)
		path = &v
	}
	if meta.Source != "" {
		v := truncateRunes(meta.Source, 32)
		source = &v
	}
	workspaceID := strings.TrimSpace(stringValue(metadata["workspaceId"], 100))
	var ws *string
	if workspaceID != "" {
		ws = &workspaceID
	}
	var resType, resID *string
	if resourceType != "" {
		v := truncateRunes(resourceType, 80)
		resType = &v
	}
	if resourceID != "" {
		v := truncateRunes(resourceID, 256)
		resID = &v
	}
	actorType := "user"
	if userID == "anonymous" {
		actorType = "public"
	}
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO team_audit_logs
			(id, workspace_id, user_id, actor_email, actor_user_id, actor_type, actor_id,
			 on_behalf_of_user_id, action, resource_type, resource_id, status, source, method, path, ip, user_agent, metadata, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
		id.New(), ws, truncateRunes(accountUser, 128), actorEmail, actorUser, actorType, actorUser,
		actorUser, truncateRunes(action, 160), resType, resID, truncateRunes(status, 32), source, method, path, ip, ua, string(payload), compatNow()); err != nil {
		a.Logger.Warn("audit write failed", "action", action, "error", err.Error())
	}
}

func (a *App) auditBy(ctx context.Context, userID, action, resourceType, resourceID string, metadata map[string]any) {
	a.recordAuditEvent(ctx, userID, action, resourceType, resourceID, "success", metadata)
}

func queryString(body map[string]any, keys ...string) string {
	for _, key := range keys {
		if value, ok := body[key]; ok {
			if text, ok := value.(string); ok {
				return strings.TrimSpace(text)
			}
		}
	}
	return ""
}

func queryFloat(body map[string]any, keys ...string) (float64, bool) {
	for _, key := range keys {
		value, ok := body[key]
		if !ok || value == nil {
			continue
		}
		switch v := value.(type) {
		case float64:
			return v, true
		case int:
			return float64(v), true
		case int64:
			return float64(v), true
		case json.Number:
			if f, err := v.Float64(); err == nil {
				return f, true
			}
		case string:
			var f float64
			if _, err := fmt.Sscanf(strings.TrimSpace(v), "%f", &f); err == nil {
				return f, true
			}
		}
	}
	return 0, false
}

func bodyStringSlice(body map[string]any, keys ...string) []string {
	for _, key := range keys {
		if raw, ok := body[key]; ok {
			return stringSlice(raw)
		}
	}
	return []string{}
}

func bodyBoolDefault(body map[string]any, fallback bool, keys ...string) bool {
	for _, key := range keys {
		if raw, ok := body[key]; ok {
			return boolValue(raw)
		}
	}
	return fallback
}

func randomDigits(n int) (string, error) {
	out := make([]byte, n)
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	for i, b := range buf {
		out[i] = byte('0' + int(b)%10)
	}
	return string(out), nil
}

func randomHex(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func isoOrNil(value *time.Time) any {
	if value == nil {
		return nil
	}
	return isoValue(*value)
}

func stringPtrValue(value *string) any {
	if value == nil {
		return nil
	}
	return *value
}

func nullableStr(value any) *string {
	text := strings.TrimSpace(stringValue(value, 0))
	if text == "" {
		return nil
	}
	return &text
}

func sanitizeSlugHandle(raw string) string {
	raw = strings.ToLower(strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(raw), "@")))
	var b strings.Builder
	for _, r := range raw {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' || r == '.' || r == '-' {
			b.WriteRune(r)
		}
		if b.Len() >= 32 {
			break
		}
	}
	return b.String()
}

func sanitizeExternalURL(raw string, max int) *string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(trimmed, "//") {
		return nil
	}
	if strings.Contains(lower, ":") && !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return nil
	}
	if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		trimmed = "https://" + trimmed
	}
	if len(trimmed) > max {
		trimmed = trimmed[:max]
	}
	return &trimmed
}

func (a *App) ensureProfileForUser(ctx context.Context, userID string) (map[string]any, error) {
	return a.ensureProfileRow(ctx, userID)
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func stringPtrValueString(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

func (a *App) ensureProfileRow(ctx context.Context, userID string) (map[string]any, error) {
	var exists bool
	if err := a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM profiles WHERE user_id = $1)`, userID).Scan(&exists); err != nil {
		return nil, err
	}
	if exists {
		return a.loadProfileDetails(ctx, userID)
	}
	var accountName, accountUsername, accountImage, accountEmail *string
	if err := a.DB.QueryRow(ctx, `SELECT name, username, image, email FROM users WHERE id = $1`, userID).
		Scan(&accountName, &accountUsername, &accountImage, &accountEmail); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	base := sanitizeSlugHandle(stringPtrValueString(accountUsername))
	if base == "" && accountEmail != nil {
		if idx := strings.Index(*accountEmail, "@"); idx > 0 {
			base = sanitizeSlugHandle((*accountEmail)[:idx])
		}
	}
	if base == "" {
		base = "user"
	}
	candidate := base
	var taken bool
	_ = a.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM profiles WHERE lower(username) = lower($1) AND user_id <> $2) OR EXISTS(SELECT 1 FROM users WHERE lower(username) = lower($1) AND id <> $2)`, candidate, userID).Scan(&taken)
	if taken {
		suffix := strings.ToLower(userID)
		if len(suffix) > 6 {
			suffix = suffix[len(suffix)-6:]
		}
		if len(candidate) > 24 {
			candidate = candidate[:24]
		}
		candidate = sanitizeSlugHandle(candidate + "_" + suffix)
	}
	displayName := strings.TrimSpace(stringPtrValueString(accountName))
	if displayName == "" {
		displayName = candidate
	}
	nowISO := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO profiles (id, user_id, username, display_name, avatar, avatar_url, status, is_public, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$5,'active',TRUE,$6,$6)
		ON CONFLICT (user_id) DO NOTHING`, id.New(), userID, candidate, displayName, accountImage, nowISO); err != nil {
		return nil, err
	}
	return a.loadProfileDetails(ctx, userID)
}

func (a *App) loadProfileDetails(ctx context.Context, userID string) (map[string]any, error) {
	var displayName, bio, website, metadata *string
	err := a.DB.QueryRow(ctx, `SELECT display_name, bio, website, metadata FROM profiles WHERE user_id = $1`, userID).
		Scan(&displayName, &bio, &website, &metadata)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	meta := map[string]any{}
	if metadata != nil && strings.TrimSpace(*metadata) != "" {
		_ = json.Unmarshal([]byte(*metadata), &meta)
	}
	var banner any
	if b, ok := meta["banner"]; ok {
		banner = b
	}
	var websiteClean any
	if website != nil && strings.TrimSpace(*website) != "" {
		if clean := sanitizeExternalURL(*website, 300); clean != nil {
			websiteClean = *clean
		}
	}
	var display any
	if displayName != nil {
		display = *displayName
	}
	var bioValue any
	if bio != nil {
		bioValue = *bio
	}
	return map[string]any{
		"displayName": display,
		"bio":         bioValue,
		"website":     websiteClean,
		"banner":      banner,
	}, nil
}

func (a *App) CompatGetMyProfileDetails(ctx context.Context, userID string) (any, error) {
	if userID == "" {
		return nil, nil
	}
	if _, err := a.ensureProfileRow(ctx, userID); err != nil {
		return nil, err
	}
	return a.loadProfileDetails(ctx, userID)
}

func (a *App) CompatUpdateProfileDetailsNew(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, Unauthorized("Sign in to edit your profile")
	}
	if _, err := a.ensureProfileRow(ctx, userID); err != nil {
		return nil, err
	}
	var displayName, bio, website, metadata *string
	if err := a.DB.QueryRow(ctx, `SELECT display_name, bio, website, metadata FROM profiles WHERE user_id = $1`, userID).
		Scan(&displayName, &bio, &website, &metadata); err != nil {
		return nil, err
	}
	setDisplay, setBio, setWebsite, setMetadata := false, false, false, false
	if raw, ok := body["displayName"]; ok {
		setDisplay = true
		text := strings.TrimSpace(stringValue(raw, 0))
		if len([]rune(text)) > 120 {
			text = string([]rune(text)[:120])
		}
		if text == "" {
			displayName = nil
		} else {
			displayName = &text
		}
	}
	if raw, ok := body["bio"]; ok {
		setBio = true
		text := strings.TrimSpace(stringValue(raw, 0))
		if len([]rune(text)) > 500 {
			text = string([]rune(text)[:500])
		}
		if text == "" {
			bio = nil
		} else {
			bio = &text
		}
	}
	if raw, ok := body["website"]; ok {
		setWebsite = true
		website = sanitizeExternalURL(stringValue(raw, 0), 300)
	}
	meta := map[string]any{}
	if metadata != nil && strings.TrimSpace(*metadata) != "" {
		_ = json.Unmarshal([]byte(*metadata), &meta)
	}
	if raw, ok := body["banner"]; ok {
		setMetadata = true
		if raw == nil {
			delete(meta, "banner")
		} else if bannerMap, ok := raw.(map[string]any); ok && len(bannerMap) > 0 {
			meta["banner"] = bannerMap
		}
	}
	var metadataJSON *string
	if len(meta) > 0 {
		encoded, _ := json.Marshal(meta)
		value := string(encoded)
		metadataJSON = &value
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE profiles SET
			display_name = CASE WHEN $2 THEN $3 ELSE display_name END,
			bio = CASE WHEN $4 THEN $5 ELSE bio END,
			website = CASE WHEN $6 THEN $7 ELSE website END,
			metadata = CASE WHEN $8 THEN $9 ELSE metadata END,
			updated_at = $10
		WHERE user_id = $1`,
		userID, setDisplay, displayName, setBio, bio, setWebsite, website,
		setMetadata, metadataJSON, isoValue(compatNow())); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

func parseSocialLinks(raw *string) any {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil
	}
	var value map[string]any
	if err := json.Unmarshal([]byte(*raw), &value); err != nil || len(value) == 0 {
		return nil
	}
	out := map[string]string{}
	for key, entry := range value {
		if text, ok := entry.(string); ok && strings.TrimSpace(text) != "" {
			out[key] = strings.TrimSpace(text)
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func (a *App) profilePublished(ctx context.Context, userID string) []map[string]any {
	rows, err := a.DB.Query(ctx, `
		SELECT id, title, summary, body, category, href, cover_color, metadata, published_at, created_at, updated_at
		FROM feed_items WHERE user_id = $1 AND is_deleted = FALSE AND is_published = TRUE
		ORDER BY COALESCE(published_at, created_at) DESC LIMIT 100`, userID)
	if err != nil {
		return []map[string]any{}
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var itemID, title, body, category string
		var summary, href, coverColor *string
		var metadata []byte
		var publishedAt, createdAt, updatedAt time.Time
		if err := rows.Scan(&itemID, &title, &summary, &body, &category, &href, &coverColor, &metadata, &publishedAt, &createdAt, &updatedAt); err != nil {
			break
		}
		out = append(out, map[string]any{
			"id": itemID, "title": title, "summary": summary, "body": body, "category": category,
			"href": href, "coverColor": coverColor, "metadata": compatJSONMapBytes(metadata),
			"publishedAt": isoValue(publishedAt), "createdAt": isoValue(createdAt), "updatedAt": isoValue(updatedAt),
		})
	}
	return out
}

func (a *App) CompatGetPublicProfilePage(ctx context.Context, viewerID, rawUsername string) (map[string]any, error) {
	if viewerID != "" {
		if _, err := a.ensureProfileRow(ctx, viewerID); err != nil {
			return nil, err
		}
	}
	username := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(rawUsername), "@")))
	empty := map[string]any{"signedIn": false, "profile": nil, "viewer": nil, "ownProfile": nil}
	if username == "" {
		return empty, nil
	}
	var userID, usernameValue string
	var displayName, bio, website, socialLinks, metadata, avatarURL *string
	var createdAt *time.Time
	err := a.DB.QueryRow(ctx, `
		SELECT p.user_id, p.username, COALESCE(NULLIF(p.display_name,''), NULLIF(u.username,''), u.name, p.username),
		       p.bio, p.website, p.social_links, p.metadata, COALESCE(NULLIF(p.avatar_url,''), NULLIF(p.avatar,''), u.image),
		       p.created_at
		FROM profiles p JOIN users u ON u.id = p.user_id
		WHERE lower(p.username) = lower($1) LIMIT 1`, username).
		Scan(&userID, &usernameValue, &displayName, &bio, &website, &socialLinks, &metadata, &avatarURL, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		var accountName string
		var accountUsername, accountImage *string
		err = a.DB.QueryRow(ctx, `
			SELECT id, name, username, image, created_at FROM users
			WHERE lower(username) = lower($1) OR username = $2
			LIMIT 1`, username, strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(rawUsername), "@"))).
			Scan(&userID, &accountName, &accountUsername, &accountImage, &createdAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return empty, nil
		}
		if err != nil {
			return nil, err
		}
		if accountUsername == nil || *accountUsername == "" {
			return empty, nil
		}
		usernameValue = *accountUsername
		if accountName == "" {
			accountName = usernameValue
		}
		displayName = &accountName
		avatarURL = accountImage
	} else if err != nil {
		return nil, err
	}
	var web any
	if website != nil && strings.TrimSpace(*website) != "" {
		if clean := sanitizeExternalURL(*website, 300); clean != nil {
			web = *clean
		}
	}
	meta := map[string]any{}
	if metadata != nil && strings.TrimSpace(*metadata) != "" {
		_ = json.Unmarshal([]byte(*metadata), &meta)
	}
	var banner any
	if b, ok := meta["banner"]; ok {
		banner = b
	}
	profile := map[string]any{
		"userId": userID, "username": usernameValue, "displayName": stringPtrValue(displayName),
		"bio": stringPtrValue(bio), "avatarUrl": stringPtrValue(avatarURL), "website": web,
		"socialLinks": parseSocialLinks(socialLinks), "banner": banner,
		"joinedAt": isoOrNil(createdAt), "isSelf": viewerID != "" && viewerID == userID,
		"published": a.profilePublished(ctx, userID),
	}
	var viewer any
	signedIn := viewerID != ""
	var ownProfile any
	if signedIn {
		user, err := a.Auth.GetUser(ctx, viewerID)
		if err != nil {
			return empty, nil
		}
		username := any(nil)
		if user.Username != nil && strings.TrimSpace(*user.Username) != "" {
			username = strings.TrimSpace(*user.Username)
		}
		email := ""
		if user.Email != nil {
			email = *user.Email
		}
		viewer = map[string]any{
			"id": user.ID, "name": user.Name, "email": email, "username": username,
			"image": user.Image, "emailVerified": user.EmailVerified,
		}
		if viewerID == userID {
			ownProfile, _ = a.loadProfileDetails(ctx, viewerID)
		}
	}
	return map[string]any{
		"signedIn": signedIn, "profile": profile, "viewer": viewer, "ownProfile": ownProfile,
	}, nil
}

func (a *App) CompatContributorOverview(ctx context.Context, userID string) (any, error) {
	if userID == "" {
		return nil, nil
	}
	var isContributor bool
	var lastChecked *time.Time
	err := a.DB.QueryRow(ctx, `SELECT is_contributor, contributor_last_checked_at FROM users WHERE id = $1`, userID).Scan(&isContributor, &lastChecked)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var githubUsername any
	var graceEndsAt *time.Time
	rows, err := a.DB.Query(ctx, `SELECT metadata FROM subscriptions WHERE user_id = $1 LIMIT 10`, userID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var raw *string
			if rows.Scan(&raw) == nil && raw != nil {
				var meta map[string]any
				if json.Unmarshal([]byte(*raw), &meta) == nil {
					if meta["contributorGrant"] == true {
						isContributor = true
					}
					if gh, ok := meta["githubUsername"].(string); ok && gh != "" {
						githubUsername = gh
					}
					if exp, ok := meta["expiresAt"].(string); ok && exp != "" {
						if parsed, err := time.Parse(time.RFC3339Nano, exp); err == nil {
							graceEndsAt = &parsed
						} else if parsed, err := time.Parse(time.RFC3339, exp); err == nil {
							graceEndsAt = &parsed
						}
					}
				}
			}
		}
	}
	var accountID *string
	_ = a.DB.QueryRow(ctx, `SELECT provider_account_id FROM identities WHERE user_id = $1 AND provider = 'github' LIMIT 1`, userID).Scan(&accountID)
	if githubUsername == nil && accountID != nil && strings.TrimSpace(*accountID) != "" {
		// Only report the GitHub identity if an account link exists; network enrichment is not fabricated.
		githubUsername = nil
	}
	if graceEndsAt == nil && lastChecked != nil {
		grace := lastChecked.Add(30 * 24 * time.Hour)
		graceEndsAt = &grace
	}
	if isContributor && graceEndsAt != nil && graceEndsAt.Before(time.Now()) {
		isContributor = false
	}
	return map[string]any{
		"isContributor":  isContributor,
		"githubUsername": githubUsername,
		"recentCommits":  []any{},
		"graceEndsAt":    isoOrNil(graceEndsAt),
		"checkedAt":      isoOrNil(lastChecked),
	}, nil
}

func (a *App) CompatContributorOverviewForUsername(ctx context.Context, rawUsername string) (any, error) {
	raw := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(rawUsername), "@"))
	if raw == "" {
		return nil, nil
	}
	handle := strings.ToLower(raw)
	var userID string
	err := a.DB.QueryRow(ctx, `SELECT user_id FROM profiles WHERE username = $1 LIMIT 1`, handle).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = a.DB.QueryRow(ctx, `SELECT id FROM users WHERE id = $1 LIMIT 1`, raw).Scan(&userID)
		if errors.Is(err, pgx.ErrNoRows) {
			err = a.DB.QueryRow(ctx, `SELECT id FROM users WHERE username = $1 LIMIT 1`, handle).Scan(&userID)
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return a.CompatContributorOverview(ctx, userID)
}
