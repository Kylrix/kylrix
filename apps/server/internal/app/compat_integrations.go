package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

// ---- Billing ----

type compatBillingInfo struct {
	Tier       string
	ExpiresAt  *time.Time
	Seats      *int
	ProAccess  bool
	Teams      bool
	SelfHosted bool
}

func (a *App) resolveCompatBilling(ctx context.Context, userID string) compatBillingInfo {
	info := compatBillingInfo{Tier: "FREE"}
	selfHost := strings.EqualFold(strings.TrimSpace(os.Getenv("SELFHOSTED")), "true") || strings.EqualFold(strings.TrimSpace(os.Getenv("SELFHOST_MODE")), "true") || strings.EqualFold(strings.TrimSpace(os.Getenv("SELFHOST_MODE")), "1")
	if strings.EqualFold(strings.TrimSpace(os.Getenv("SELFHOSTED")), "1") || strings.EqualFold(strings.TrimSpace(os.Getenv("SELFHOSTED")), "yes") || strings.EqualFold(strings.TrimSpace(os.Getenv("SELFHOSTED")), "on") {
		selfHost = true
	}
	if selfHost {
		return compatBillingInfo{Tier: "TEAMS", ProAccess: true, Teams: true, SelfHosted: true}
	}
	tierRank := map[string]int{"FREE": 0, "CONTRIBUTOR": 1, "PRO": 2, "TEAMS": 3, "ORG": 4, "LIFETIME": 5}
	normalize := func(raw string) string {
		t := strings.ToUpper(strings.TrimSpace(strings.NewReplacer("-", "_", " ", "_").Replace(raw)))
		switch {
		case t == "" || t == "FREE" || t == "BASIC" || t == "STARTER":
			return "FREE"
		case strings.Contains(t, "CONTRIBUTOR"):
			return "CONTRIBUTOR"
		case strings.Contains(t, "LIFETIME"):
			return "LIFETIME"
		case t == "ORG" || t == "ORGANIZATION" || strings.Contains(t, "_ORG") || strings.HasPrefix(t, "ORG_"):
			return "ORG"
		case t == "TEAM" || strings.Contains(t, "TEAM"):
			return "TEAMS"
		case t == "PRO" || strings.Contains(t, "PRO"):
			return "PRO"
		}
		return "FREE"
	}
	var isContributor bool
	var checkedAt *time.Time
	_ = a.DB.QueryRow(ctx, `SELECT is_contributor, contributor_last_checked_at FROM users WHERE id = $1`, userID).Scan(&isContributor, &checkedAt)
	if isContributor {
		expiry := time.Time{}
		if checkedAt != nil {
			expiry = checkedAt.Add(30 * 24 * time.Hour)
		}
		if expiry.IsZero() || expiry.After(time.Now()) {
			info.Tier = "CONTRIBUTOR"
			info.ProAccess = true
			if !expiry.IsZero() {
				info.ExpiresAt = &expiry
			}
		}
	}
	rows, err := a.DB.Query(ctx, `SELECT plan, tier, status, COALESCE(current_period_end,''), COALESCE(metadata,''), COALESCE(seats, 1) FROM subscriptions WHERE user_id = $1 LIMIT 10`, userID)
	if err != nil {
		return info
	}
	defer rows.Close()
	for rows.Next() {
		var plan, tier, status, periodEnd, meta string
		var seats int
		if rows.Scan(&plan, &tier, &status, &periodEnd, &meta, &seats) != nil {
			continue
		}
		if !strings.EqualFold(strings.TrimSpace(status), "active") {
			continue
		}
		metaMap := decodeJSONMap([]byte(meta))
		subTier := normalize(tier)
		if subTier == "FREE" {
			subTier = normalize(plan)
		}
		if metaMap["contributorGrant"] == true {
			subTier = "CONTRIBUTOR"
		}
		if subTier == "FREE" {
			continue
		}
		var expiry *time.Time
		if subTier != "LIFETIME" {
			candidates := []string{periodEnd}
			if v, ok := metaMap["expiresAt"].(string); ok {
				candidates = append(candidates, v)
			}
			for _, candidate := range candidates {
				if strings.TrimSpace(candidate) == "" {
					continue
				}
				parsed, ok := parseISO(candidate)
				if !ok {
					continue
				}
				if expiry == nil || parsed.After(*expiry) {
					expiry = parsed
				}
			}
			if expiry != nil && expiry.Before(time.Now()) {
				continue
			}
		}
		if tierRank[subTier] > tierRank[info.Tier] || (subTier == info.Tier && expiry != nil && (info.ExpiresAt == nil || expiry.After(*info.ExpiresAt))) {
			info.Tier = subTier
			info.ExpiresAt = expiry
			info.ProAccess = true
			info.Teams = subTier == "TEAMS" || subTier == "ORG" || subTier == "LIFETIME"
			if subTier == "TEAMS" {
				value := seats
				info.Seats = &value
			} else {
				info.Seats = nil
			}
		}
	}
	if info.Tier == "LIFETIME" {
		info.ExpiresAt = nil
	}
	return info
}

func (a *App) CompatGetBillingStatus(ctx context.Context, userID string) (any, error) {
	if userID == "" {
		return nil, nil
	}
	info := a.resolveCompatBilling(ctx, userID)
	perMinute, perDay := 30, 500
	unverified := false
	_ = a.DB.QueryRow(ctx, `SELECT email_verified FROM users WHERE id = $1`, userID).Scan(&unverified)
	if !unverified {
		perMinute, perDay = 8, 125
	} else {
		switch info.Tier {
		case "CONTRIBUTOR", "PRO":
			perMinute, perDay = 600, 50000
		case "TEAMS", "ORG", "LIFETIME":
			perMinute, perDay = 3000, 500000
		}
	}
	dayKey := time.Now().UTC().Format("20060102")
	var callsToday int
	_ = a.DB.QueryRow(ctx, `SELECT COALESCE(SUM(hour_count),0) FROM api_user_rate_state WHERE user_id = $1 AND hour_key = $2`, userID, dayKey).Scan(&callsToday)
	txRows, _ := a.DB.Query(ctx, `
		SELECT id, COALESCE(plan,'pro'), COALESCE(amount,'0'), COALESCE(status,'completed'), COALESCE(provider,'crypto'), COALESCE(created_at,'')
		FROM billing_transactions
		WHERE user_id = $1 AND COALESCE(provider,'') <> 'manual'
		ORDER BY created_at DESC LIMIT 20`, userID)
	transactions := []map[string]any{}
	if txRows != nil {
		for txRows.Next() {
			var txID, plan, amount, status, provider, createdAt string
			if txRows.Scan(&txID, &plan, &amount, &status, &provider, &createdAt) == nil {
				if strings.HasPrefix(amount, "$") {
					amount = strings.TrimPrefix(amount, "$")
				}
				transactions = append(transactions, map[string]any{
					"id": txID, "plan": plan, "amountUsd": amount, "status": status, "provider": provider, "createdAt": createdAt,
				})
			}
		}
		txRows.Close()
	}
	var expires any
	if info.Tier != "LIFETIME" && info.ExpiresAt != nil {
		expires = isoValue(*info.ExpiresAt)
	}
	var seats any
	if info.Teams && info.Seats != nil {
		seats = *info.Seats
	}
	source := "none"
	if info.Tier != "FREE" {
		source = "subscription_row"
	}
	return map[string]any{
		"authenticated": true, "userId": userID, "active": info.ProAccess, "isPro": info.ProAccess,
		"tier": info.Tier, "seats": seats, "expiresAt": expires, "source": source,
		"usage": map[string]any{"callsToday": callsToday, "perDay": perDay, "perMinute": perMinute},
		"features": map[string]any{
			"teams": info.Teams, "scopedKeys": info.ProAccess, "securityManager": info.Teams,
			"backgroundFlows": info.ProAccess, "managedAi": info.ProAccess,
		},
		"transactions": transactions,
	}, nil
}

func (a *App) CompatResolveGiftRecipient(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in to gift a plan."}, nil
	}
	raw := strings.TrimSpace(stringValue(body["query"], 0))
	if raw == "" {
		return map[string]any{"ok": false, "error": "Enter a recipient username or user ID."}, nil
	}
	handle := strings.ToLower(strings.TrimPrefix(raw, "@"))
	var recipientID, username, displayName string
	err := a.DB.QueryRow(ctx, `SELECT user_id, username, COALESCE(display_name,'') FROM profiles WHERE username = $1 LIMIT 1`, handle).Scan(&recipientID, &username, &displayName)
	if err == nil {
		name := displayName
		if name == "" {
			name = "@" + username
		}
		return map[string]any{"ok": true, "userId": recipientID, "name": name, "username": username}, nil
	}
	var name string
	var uname *string
	err = a.DB.QueryRow(ctx, `SELECT id, COALESCE(name,''), username FROM users WHERE id = $1 LIMIT 1`, raw).Scan(&recipientID, &name, &uname)
	if errors.Is(err, pgx.ErrNoRows) {
		err = a.DB.QueryRow(ctx, `SELECT id, COALESCE(name,''), username FROM users WHERE lower(username) = $1 LIMIT 1`, handle).Scan(&recipientID, &name, &uname)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"ok": false, "error": "No matching account found for that username or user ID."}, nil
	}
	if err != nil {
		return nil, err
	}
	if name == "" {
		if uname != nil && *uname != "" {
			name = "@" + *uname
		} else {
			name = recipientID
		}
	}
	return map[string]any{"ok": true, "userId": recipientID, "name": name, "username": stringPtrValue(uname)}, nil
}

// ---- Sponsorships ----

func sponsorTierForAmount(amount float64) string {
	switch {
	case amount >= 500:
		return "sovereign"
	case amount >= 100:
		return "builder"
	case amount >= 25:
		return "patron"
	default:
		return "supporter"
	}
}

func (a *App) CompatGetSponsorPageData(ctx context.Context, userID string) (map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, sponsor_name, sponsor_url, sponsor_message, amount, COALESCE(currency,'USD'),
		       COALESCE(provider,'crypto'), COALESCE(tier,'supporter'), COALESCE(status,'completed'), tx_hash,
		       COALESCE(is_public,TRUE), COALESCE(is_anonymous,FALSE), COALESCE(created_at,'')
		FROM sponsorships WHERE status = 'completed' AND is_public = TRUE
		ORDER BY created_at DESC LIMIT 60`)
	if err != nil {
		return nil, err
	}
	sponsors := []map[string]any{}
	for rows.Next() {
		var sid string
		var uid *string
		var name, website, message, currency, provider, tier, status, txHash, createdAt *string
		var amountRaw string
		var isPublic, isAnon bool
		if rows.Scan(&sid, &uid, &name, &website, &message, &amountRaw, &currency, &provider, &tier, &status, &txHash, &isPublic, &isAnon, &createdAt) == nil {
			var amount float64
			_, _ = fmt.Sscanf(strings.TrimSpace(amountRaw), "%f", &amount)
			if isAnon {
				name = nil
			}
			sponsors = append(sponsors, map[string]any{
				"id": sid, "userId": stringPtrValue(uid), "sponsorName": stringPtrValue(name),
				"sponsorUrl": stringPtrValue(website), "sponsorMessage": stringPtrValue(message),
				"amount": amount, "currency": stringPtrValueString(currency), "provider": stringPtrValueString(provider),
				"tier": stringPtrValueString(tier), "status": stringPtrValueString(status),
				"txHash": stringPtrValue(txHash), "isPublic": isPublic, "isAnonymous": isAnon,
				"createdAt": stringPtrValueString(createdAt),
			})
		}
	}
	rows.Close()
	badges := []map[string]any{}
	var viewerName, viewerUsername any
	if userID != "" {
		if rows, err := a.DB.Query(ctx, `
			SELECT id, badge_id, tier, name, description, icon, awarded_at, sponsorship_id
			FROM user_badges WHERE user_id = $1 ORDER BY awarded_at DESC LIMIT 20`, userID); err == nil {
			for rows.Next() {
				var bid, badgeID, name string
				var tier, description, icon, awardedAt, sponsorshipID *string
				if rows.Scan(&bid, &badgeID, &tier, &name, &description, &icon, &awardedAt, &sponsorshipID) == nil {
					badges = append(badges, map[string]any{
						"id": bid, "badgeId": badgeID, "tier": stringPtrValue(tier), "name": name,
						"description": stringPtrValue(description), "icon": stringPtrValue(icon),
						"awardedAt": stringPtrValue(awardedAt), "sponsorshipId": stringPtrValue(sponsorshipID),
					})
				}
			}
			rows.Close()
		}
		user, err := a.Auth.GetUser(ctx, userID)
		if err == nil {
			viewerName = user.Name
			if user.Username != nil && strings.TrimSpace(*user.Username) != "" {
				viewerUsername = strings.TrimSpace(*user.Username)
			} else {
				var profileUsername *string
				if err := a.DB.QueryRow(ctx, `SELECT username FROM profiles WHERE user_id = $1 LIMIT 1`, userID).Scan(&profileUsername); err == nil && profileUsername != nil && strings.TrimSpace(*profileUsername) != "" {
					viewerUsername = strings.TrimSpace(*profileUsername)
				}
			}
		}
	}
	return map[string]any{
		"sponsors": sponsors, "badges": badges, "viewerName": viewerName,
		"viewerUsername": viewerUsername, "signedIn": userID != "",
	}, nil
}

func (a *App) CompatCreateSponsorshipCheckout(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	amount, _ := queryFloat(body, "amountUsd")
	if amount < 1 {
		return map[string]any{"ok": false, "error": "Minimum sponsorship amount is $1.00 USD."}, nil
	}
	if amount > 100000 {
		return map[string]any{"ok": false, "error": "That amount is larger than we can process here."}, nil
	}
	method := strings.ToUpper(strings.TrimSpace(stringValue(body["method"], 0)))
	if method == "" {
		method = "CRYPTO"
	}
	if method == "CARD" {
		return map[string]any{"ok": false, "error": "Crypto is the only supported payment method for sponsorships."}, nil
	}
	apiKey := strings.TrimSpace(os.Getenv("BLOCKBEE_API"))
	if apiKey == "" {
		return map[string]any{"ok": false, "error": "Sponsorship checkout is not configured on this deployment."}, nil
	}
	tier := sponsorTierForAmount(amount)
	planID := "SPONSOR_" + strings.ToUpper(tier)
	payer := userID
	if payer == "" {
		payer = "guest_sponsor"
	}
	base := strings.TrimRight(strings.TrimSpace(os.Getenv("BILLING_CALLBACK_BASE_URL")), "/")
	if base == "" {
		base = strings.TrimRight(strings.TrimSpace(os.Getenv("BETTER_AUTH_URL")), "/")
	}
	if base == "" {
		base = "https://kylrix.tech"
	}
	notify := strings.TrimSpace(os.Getenv("BILLING_NOTIFY_URL"))
	if notify == "" {
		notify = base + "/billing/notify"
	}
	redirect := strings.TrimSpace(os.Getenv("BILLING_SUCCESS_URL"))
	if redirect == "" {
		redirect = base + "/billing/success"
	}
	notifyURL, err := url.Parse(notify)
	if err == nil {
		q := notifyURL.Query()
		q.Set("order_id", payer)
		q.Set("plan_id", planID)
		q.Set("is_sponsorship", "1")
		q.Set("tier", tier)
		notifyURL.RawQuery = q.Encode()
		notify = notifyURL.String()
	}
	redirectURL, err := url.Parse(redirect)
	if err == nil {
		q := redirectURL.Query()
		q.Set("order_id", payer)
		q.Set("sponsor", "1")
		redirectURL.RawQuery = q.Encode()
		redirect = redirectURL.String()
	}
	var sponsorEmail string
	if userID != "" {
		_ = a.DB.QueryRow(ctx, `SELECT COALESCE(email,'') FROM users WHERE id = $1`, userID).Scan(&sponsorEmail)
	}
	apiBase := strings.TrimRight(strings.TrimSpace(os.Getenv("BLOCKBEE_API_BASE")), "/")
	if apiBase == "" {
		apiBase = "https://api.blockbee.io"
	}
	params := url.Values{}
	params.Set("apikey", apiKey)
	params.Set("value", fmt.Sprintf("%.2f", amount))
	params.Set("currency", "USD")
	params.Set("redirect_url", redirect)
	params.Set("notify_url", notify)
	params.Set("post", "1")
	if sponsorEmail != "" {
		params.Set("customer_email", sponsorEmail)
	}
	client := &http.Client{Timeout: 25 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiBase+"/checkout/request/?"+params.Encode(), nil)
	if err != nil {
		return map[string]any{"ok": false, "error": "Could not start sponsorship checkout. Please try again."}, nil
	}
	resp, err := client.Do(req)
	if err != nil {
		return map[string]any{"ok": false, "error": "Could not start sponsorship checkout. Please try again."}, nil
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		return map[string]any{"ok": false, "error": "Could not start sponsorship checkout. Please try again."}, nil
	}
	if stringValue(data["status"], 0) != "success" {
		return map[string]any{"ok": false, "error": "Could not start sponsorship checkout. Please try again."}, nil
	}
	paymentID := stringValue(data["payment_id"], 0)
	paymentURL := stringValue(data["payment_url"], 0)
	if paymentID == "" || paymentURL == "" {
		return map[string]any{"ok": false, "error": "Could not start sponsorship checkout. Please try again."}, nil
	}
	meta := map[string]any{
		"providerAdapterId": "blockbee", "payerUserId": payer, "planId": planID, "amountUsd": amount,
		"isSponsorship": true, "tier": tier, "isPublic": bodyBoolDefault(body, true, "isPublic"),
		"isAnonymous": boolValue(body["isAnonymous"]), "sponsorName": stringValue(body["sponsorName"], 120),
		"sponsorUrl": stringValue(body["sponsorUrl"], 300), "sponsorEmail": sponsorEmail,
		"sponsorMessage": stringValue(body["sponsorMessage"], 500), "createdAt": isoValue(compatNow()),
	}
	encodedMeta, _ := json.Marshal(meta)
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO billing_transactions (id, user_id, provider, provider_payment_id, amount, currency, status, plan, metadata, created_at, updated_at)
		VALUES ($1,$2,'blockbee',$3,$4,'USD','pending',$5,$6,$7,$7)
		ON CONFLICT DO NOTHING`,
		"bbp_"+paymentID, payer, paymentID, fmt.Sprintf("$%.2f", amount), planID, string(encodedMeta), isoValue(compatNow()))
	return map[string]any{"ok": true, "url": paymentURL}, nil
}

// ---- Telegram ----

var telegramCommands = []map[string]string{
	{"command": "menu", "description": "Open interactive workspace menu"},
	{"command": "ideas", "description": "View and manage your ideas"},
	{"command": "idea", "description": "Create idea: /idea Title | Content"},
	{"command": "goals", "description": "View and track your goals"},
	{"command": "goal", "description": "Create goal: /goal Title"},
	{"command": "agent", "description": "Run agent task: /agent <prompt>"},
	{"command": "search", "description": "Search items: /search <keyword>"},
	{"command": "workspaces", "description": "List and switch workspaces"},
	{"command": "switch", "description": "Switch workspace: /switch <name or id>"},
	{"command": "settings", "description": "Notification settings and status"},
	{"command": "help", "description": "Open dashboard and quick menu"},
}

func telegramBotToken() string {
	if value := strings.TrimSpace(os.Getenv("TELEGRAM_BOT_TOKEN")); value != "" {
		return value
	}
	return strings.TrimSpace(os.Getenv("TELEGRAM_BOT_API"))
}

func telegramBotUsername() string {
	if value := strings.TrimSpace(os.Getenv("TELEGRAM_BOT_USERNAME")); value != "" {
		return value
	}
	return "KylrixBot"
}

func (a *App) CompatGetTelegramStatus(ctx context.Context, userID string) (map[string]any, error) {
	configured := telegramBotToken() != ""
	if userID == "" {
		return map[string]any{
			"signedIn": false, "configured": configured, "isVerified": false,
			"tgUsername": nil, "pairCode": nil, "deepLink": nil, "createdAt": nil,
		}, nil
	}
	var pairCode, tgUsername, createdAt *string
	var isVerified bool
	err := a.DB.QueryRow(ctx, `SELECT pair_code, tg_username, is_verified, created_at FROM telegram_connections WHERE id = $1`, userID).Scan(&pairCode, &tgUsername, &isVerified, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		pairCode, tgUsername, isVerified, createdAt = nil, nil, false, nil
	} else if err != nil {
		return nil, err
	}
	var deepLink any
	if pairCode != nil && *pairCode != "" {
		deepLink = fmt.Sprintf("https://t.me/%s?start=%s_%s", telegramBotUsername(), userID, *pairCode)
	}
	return map[string]any{
		"signedIn": true, "configured": configured, "isVerified": isVerified,
		"tgUsername": stringPtrValue(tgUsername), "pairCode": stringPtrValue(pairCode),
		"deepLink": deepLink, "createdAt": stringPtrValue(createdAt),
	}, nil
}

func (a *App) CompatInitializeTelegramConnection(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	var pairCode, tgUsername, createdAt *string
	var isVerified bool
	err := a.DB.QueryRow(ctx, `SELECT pair_code, tg_username, is_verified, created_at FROM telegram_connections WHERE id = $1`, userID).Scan(&pairCode, &tgUsername, &isVerified, &createdAt)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if isVerified {
		return map[string]any{
			"ok": true, "pairCode": "", "deepLink": "https://t.me/" + telegramBotUsername(),
			"isVerified": true, "tgUsername": stringPtrValue(tgUsername), "createdAt": stringPtrValue(createdAt),
		}, nil
	}
	force := boolValue(body["force"])
	if !force && pairCode != nil && *pairCode != "" && createdAt != nil && *createdAt != "" {
		if issued, ok := parseISO(*createdAt); ok && time.Since(*issued) < 3*time.Minute {
			return map[string]any{
				"ok": true, "pairCode": *pairCode,
				"deepLink":   fmt.Sprintf("https://t.me/%s?start=%s_%s", telegramBotUsername(), userID, *pairCode),
				"isVerified": false, "tgUsername": nil, "createdAt": *createdAt,
			}, nil
		}
	}
	code, err := randomDigits(6)
	if err != nil {
		return nil, err
	}
	if code[0] == '0' {
		code = "1" + code[1:]
	}
	nowISO := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO telegram_connections (id, pair_code, tg_chat_id, tg_username, is_verified, created_at)
		VALUES ($1,$2,NULL,NULL,FALSE,$3)
		ON CONFLICT (id) DO UPDATE SET pair_code = EXCLUDED.pair_code, tg_chat_id = NULL, tg_username = NULL,
			is_verified = FALSE, created_at = EXCLUDED.created_at`, userID, code, nowISO); err != nil {
		return nil, err
	}
	return map[string]any{
		"ok": true, "pairCode": code,
		"deepLink":   fmt.Sprintf("https://t.me/%s?start=%s_%s", telegramBotUsername(), userID, code),
		"isVerified": false, "tgUsername": nil, "createdAt": nowISO,
	}, nil
}

func (a *App) CompatDisconnectTelegram(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM telegram_connections WHERE id = $1`, userID); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

func validTelegramWebhookURL(raw string) bool {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" || parsed.User != nil {
		return false
	}
	if parsed.Port() != "" && parsed.Port() != "443" {
		return false
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "localhost" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") || host == "::1" || strings.HasPrefix(host, "127.") || strings.HasPrefix(host, "10.") || strings.HasPrefix(host, "192.168.") || strings.HasPrefix(host, "169.254.") {
		return false
	}
	return strings.TrimRight(parsed.Path, "/") == "/api/telegram/webhook"
}

func (a *App) CompatSyncTelegramBotCommands(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	token := telegramBotToken()
	if token == "" {
		return map[string]any{"ok": false, "success": false, "error": "Telegram bot token is not configured"}, nil
	}
	client := &http.Client{Timeout: 10 * time.Second}
	commandsSynced := false
	payload, _ := json.Marshal(map[string]any{"commands": telegramCommands})
	if req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+token+"/setMyCommands", strings.NewReader(string(payload))); err == nil {
		req.Header.Set("Content-Type", "application/json")
		if resp, err := client.Do(req); err == nil {
			var result map[string]any
			_ = json.NewDecoder(resp.Body).Decode(&result)
			resp.Body.Close()
			commandsSynced = boolValue(result["ok"])
		}
	}
	webhook := map[string]any{"configured": false}
	appURL := strings.TrimSpace(os.Getenv("NEXT_PUBLIC_APP_URL"))
	if appURL == "" {
		appURL = strings.TrimSpace(os.Getenv("APP_URL"))
	}
	if appURL != "" {
		webhookURL := strings.TrimRight(appURL, "/") + "/api/telegram/webhook"
		if !validTelegramWebhookURL(webhookURL) {
			webhook["error"] = "Disallowed or insecure webhook URL"
		} else {
			body := map[string]any{"url": webhookURL, "allowed_updates": []string{"message", "callback_query"}, "drop_pending_updates": false}
			if secret := strings.TrimSpace(os.Getenv("TELEGRAM_WEBHOOK_SECRET")); secret != "" {
				body["secret_token"] = secret
			}
			raw, _ := json.Marshal(body)
			if req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+token+"/setWebhook", strings.NewReader(string(raw))); err == nil {
				req.Header.Set("Content-Type", "application/json")
				if resp, err := client.Do(req); err == nil {
					var result map[string]any
					_ = json.NewDecoder(resp.Body).Decode(&result)
					resp.Body.Close()
					if boolValue(result["ok"]) {
						webhook = map[string]any{"configured": true, "url": webhookURL}
					} else if desc, ok := result["description"].(string); ok && desc != "" {
						webhook["error"] = desc
					} else {
						webhook["error"] = "Failed to set webhook"
					}
				}
			}
		}
	}
	return map[string]any{"ok": commandsSynced, "success": commandsSynced, "commandsSynced": commandsSynced, "webhook": webhook}, nil
}

func defaultTelegramPrefs() map[string]any {
	return map[string]any{
		"enabled":            true,
		"actions":            map[string]any{"invites": true, "calls": true, "messages": true, "mentions": true, "task_updates": true, "general": true},
		"objects":            map[string]any{"note": true, "project": true, "task": true, "secret": true, "totp": true, "call": true, "huddle": true, "event": true, "form": true},
		"watchedResourceIds": []any{},
	}
}

func parseTelegramPrefs(raw any) map[string]any {
	defaults := defaultTelegramPrefs()
	input, ok := raw.(map[string]any)
	if !ok {
		return defaults
	}
	out := defaults
	if enabled, ok := input["enabled"].(bool); ok {
		out["enabled"] = enabled
	}
	actionsInput, _ := input["actions"].(map[string]any)
	actions := out["actions"].(map[string]any)
	for key := range actions {
		if value, ok := actionsInput[key].(bool); ok {
			actions[key] = value
		}
	}
	objectsInput, _ := input["objects"].(map[string]any)
	objects := out["objects"].(map[string]any)
	for key := range objects {
		if value, ok := objectsInput[key].(bool); ok {
			objects[key] = value
		}
	}
	watched := []any{}
	if rawWatched, ok := input["watchedResourceIds"].([]any); ok {
		for _, entry := range rawWatched {
			if text, ok := entry.(string); ok && strings.TrimSpace(text) != "" {
				watched = append(watched, strings.TrimSpace(text))
			}
		}
	} else if rawWatched, ok := input["watchedResourceIds"].([]string); ok {
		for _, text := range rawWatched {
			if strings.TrimSpace(text) != "" {
				watched = append(watched, strings.TrimSpace(text))
			}
		}
	}
	out["watchedResourceIds"] = watched
	return out
}

func parseOuterPrefs(raw *string) map[string]any {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return map[string]any{}
	}
	var out map[string]any
	if json.Unmarshal([]byte(*raw), &out) != nil || out == nil {
		return map[string]any{}
	}
	return out
}

func (a *App) CompatGetTelegramNotificationPreferences(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	var raw *string
	_ = a.DB.QueryRow(ctx, `SELECT preferences FROM user_settings WHERE user_id = $1`, userID).Scan(&raw)
	outer := parseOuterPrefs(raw)
	return map[string]any{"ok": true, "preferences": parseTelegramPrefs(outer["telegram_notification_prefs"])}, nil
}

func (a *App) CompatUpdateTelegramNotificationPreferences(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	raw := any(body)
	if inner, ok := body["preferences"]; ok {
		raw = inner
	}
	prefs := parseTelegramPrefs(raw)
	var existing *string
	err := a.DB.QueryRow(ctx, `SELECT preferences FROM user_settings WHERE user_id = $1`, userID).Scan(&existing)
	outer := parseOuterPrefs(existing)
	outer["telegram_notification_prefs"] = prefs
	encoded, _ := json.Marshal(outer)
	nowISO := isoValue(compatNow())
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = a.DB.Exec(ctx, `INSERT INTO user_settings (id, user_id, preferences, security_flags, created_at, updated_at) VALUES ($1,$2,$3,'{}',$4,$4)`,
			"settings-"+userID, userID, string(encoded), nowISO)
	} else if err == nil {
		_, err = a.DB.Exec(ctx, `UPDATE user_settings SET preferences = $2, updated_at = $3 WHERE user_id = $1`, userID, string(encoded), nowISO)
	}
	if err != nil {
		return map[string]any{"ok": false, "error": "Could not save notification rules."}, nil
	}
	return map[string]any{"ok": true, "preferences": prefs}, nil
}

// ---- Discord ----

func discordApplicationID() any {
	raw := strings.TrimSpace(os.Getenv("DISCORD_APPLICATION_ID"))
	if raw == "" {
		raw = strings.TrimSpace(os.Getenv("NEXT_PUBLIC_DISCORD_APPLICATION_ID"))
	}
	if raw == "" {
		return nil
	}
	return raw
}

func (a *App) CompatGetDiscordConfig() map[string]any {
	idValue := discordApplicationID()
	if idValue == nil {
		return map[string]any{"applicationId": ""}
	}
	return map[string]any{"applicationId": idValue}
}

func (a *App) CompatGetDiscordStatus(ctx context.Context, userID string) (map[string]any, error) {
	appID := discordApplicationID()
	configured := appID != nil
	if userID == "" {
		return map[string]any{
			"signedIn": false, "configured": configured, "applicationId": appID, "connected": false,
			"discordName": nil, "activeWorkspaceName": nil, "connectedAt": nil, "connectionCount": 0, "connections": []any{},
		}, nil
	}
	connections := []map[string]any{}
	rows, err := a.DB.Query(ctx, `
		SELECT id, discord_name, active_workspace_id, active_workspace_name, created_at, updated_at
		FROM discord_connections WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100`, userID)
	if err == nil {
		for rows.Next() {
			var cid string
			var name, wsID, wsName, createdAt, updatedAt *string
			if rows.Scan(&cid, &name, &wsID, &wsName, &createdAt, &updatedAt) == nil {
				connections = append(connections, map[string]any{
					"id": cid, "discordName": stringPtrValue(name), "activeWorkspaceId": stringPtrValue(wsID),
					"activeWorkspaceName": stringPtrValue(wsName), "createdAt": stringPtrValue(createdAt),
					"updatedAt": stringPtrValue(updatedAt), "source": "discord",
				})
			}
		}
		rows.Close()
	}
	seen := map[string]bool{}
	for _, conn := range connections {
		seen[stringValue(conn["id"], 0)] = true
	}
	legacyRows, err := a.DB.Query(ctx, `SELECT id, reference_id, created_at FROM oauth_consent WHERE client_id = 'discord_account' AND user_id = $1 LIMIT 100`, userID)
	if err == nil {
		for legacyRows.Next() {
			var consentID string
			var referenceID *string
			var createdAt *int64
			if legacyRows.Scan(&consentID, &referenceID, &createdAt) == nil {
				entryID := consentID
				if referenceID != nil && strings.TrimSpace(*referenceID) != "" {
					entryID = strings.TrimSpace(*referenceID)
				}
				if seen[entryID] {
					continue
				}
				seen[entryID] = true
				var created any
				if createdAt != nil {
					created = time.UnixMilli(*createdAt).UTC().Format(time.RFC3339Nano)
				}
				connections = append(connections, map[string]any{
					"id": entryID, "discordName": nil, "activeWorkspaceId": nil, "activeWorkspaceName": nil,
					"createdAt": created, "updatedAt": created, "source": "legacy",
				})
			}
		}
		legacyRows.Close()
	}
	var latest map[string]any
	if len(connections) > 0 {
		latest = connections[0]
	}
	return map[string]any{
		"signedIn": true, "configured": configured, "applicationId": appID,
		"connected": len(connections) > 0, "discordName": valueOrNil(latest, "discordName"),
		"activeWorkspaceName": valueOrNil(latest, "activeWorkspaceName"),
		"connectedAt":         firstNonNil(valueOrNil(latest, "createdAt"), valueOrNil(latest, "updatedAt")),
		"connectionCount":     len(connections), "connections": connections,
	}, nil
}

func valueOrNil(m map[string]any, key string) any {
	if m == nil {
		return nil
	}
	return m[key]
}

func firstNonNil(values ...any) any {
	for _, value := range values {
		if value != nil && value != "" {
			return value
		}
	}
	return nil
}

func (a *App) CompatDisconnectDiscordConnection(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	cid := strings.TrimSpace(stringValue(body["id"], 0))
	if cid == "" {
		return map[string]any{"ok": false, "error": "Missing Discord connection."}, nil
	}
	var discordID string
	err := a.DB.QueryRow(ctx, `SELECT id FROM discord_connections WHERE id = $1 AND user_id = $2 LIMIT 1`, cid, userID).Scan(&discordID)
	if errors.Is(err, pgx.ErrNoRows) {
		var consentID string
		var referenceID *string
		rows, qErr := a.DB.Query(ctx, `SELECT id, reference_id FROM oauth_consent WHERE client_id = 'discord_account' AND user_id = $1 LIMIT 100`, userID)
		if qErr == nil {
			for rows.Next() {
				var rowID string
				var ref *string
				if rows.Scan(&rowID, &ref) == nil {
					refValue := ""
					if ref != nil {
						refValue = strings.TrimSpace(*ref)
					}
					if rowID == cid || refValue == cid || "consent:"+rowID == cid {
						consentID = rowID
						referenceID = ref
						break
					}
				}
			}
			rows.Close()
		}
		if consentID == "" {
			return map[string]any{"ok": false, "error": "Discord connection not found."}, nil
		}
		if referenceID != nil && strings.TrimSpace(*referenceID) != "" {
			_, _ = a.DB.Exec(ctx, `DELETE FROM discord_connections WHERE id = $1`, strings.TrimSpace(*referenceID))
		}
		_, _ = a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE id = $1 AND user_id = $2`, consentID, userID)
		return map[string]any{"ok": true}, nil
	}
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM discord_connections WHERE id = $1 AND user_id = $2`, discordID, userID)
	_, _ = a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE client_id = 'discord_account' AND user_id = $1 AND (id = $2 OR reference_id = $2)`, userID, discordID)
	return map[string]any{"ok": true}, nil
}

// ---- Identities / authorized apps ----

func (a *App) CompatListIdentities(ctx context.Context, userID string) (map[string]any, error) {
	identities := []map[string]any{}
	apps := []map[string]any{}
	if userID == "" {
		return map[string]any{"identities": identities, "apps": apps}, nil
	}
	rows, err := a.DB.Query(ctx, `SELECT id, provider, provider_account_id, created_at FROM identities WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, userID)
	if err == nil {
		for rows.Next() {
			var identityID, provider, accountID string
			var createdAt time.Time
			if rows.Scan(&identityID, &provider, &accountID, &createdAt) == nil {
				if strings.EqualFold(provider, "appwrite") {
					continue
				}
				identities = append(identities, map[string]any{
					"id": identityID, "provider": strings.ToLower(provider), "accountId": accountID,
					"connected": true, "createdAt": isoValue(createdAt),
				})
			}
		}
		rows.Close()
	}
	appRows, err := a.DB.Query(ctx, `
		SELECT c.id, c.client_id, c.name, c.uri, c.icon, c.created_at
		FROM oauth_consent c JOIN oauth_client cl ON cl.client_id = c.client_id
		WHERE c.user_id = $1 AND c.client_id NOT IN ('discord_account','telegram_account')
		LIMIT 100`, userID)
	if err == nil {
		for appRows.Next() {
			var consentID, clientID string
			var name, uri, icon *string
			var createdAt *int64
			if appRows.Scan(&consentID, &clientID, &name, &uri, &icon, &createdAt) == nil {
				var created any
				if createdAt != nil {
					created = time.UnixMilli(*createdAt).UTC().Format(time.RFC3339Nano)
				}
				apps = append(apps, map[string]any{
					"consentId": consentID, "clientId": clientID, "name": stringPtrValue(name),
					"uri": stringPtrValue(uri), "icon": stringPtrValue(icon), "createdAt": created,
				})
			}
		}
		appRows.Close()
	}
	return map[string]any{"identities": identities, "apps": apps}, nil
}

func (a *App) CompatUnlinkIdentity(ctx context.Context, userID, identityID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage connected accounts")
	}
	if strings.TrimSpace(identityID) == "" {
		return nil, BadRequest("Connected account is missing")
	}
	tag, err := a.DB.Exec(ctx, `DELETE FROM identities WHERE id = $1 AND user_id = $2`, identityID, userID)
	if err != nil {
		return nil, err
	}
	consentTag, _ := a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE id = $1 AND user_id = $2`, identityID, userID)
	if tag.RowsAffected() == 0 && consentTag.RowsAffected() == 0 {
		return nil, BadRequest("That connected account no longer exists")
	}
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatRevokeAuthorizedApp(ctx context.Context, userID, consentID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage connected apps")
	}
	if strings.TrimSpace(consentID) == "" {
		return nil, BadRequest("Authorized app is missing")
	}
	var clientID string
	err := a.DB.QueryRow(ctx, `SELECT client_id FROM oauth_consent WHERE id = $1 AND user_id = $2 LIMIT 1`, consentID, userID).Scan(&clientID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, BadRequest("That authorized app no longer exists")
	}
	if err != nil {
		return nil, err
	}
	if clientID == "discord_account" || clientID == "telegram_account" {
		return nil, BadRequest("First-party connections are managed from their own client card")
	}
	now := time.Now().UnixMilli()
	_, _ = a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE id = $1 AND user_id = $2`, consentID, userID)
	_, _ = a.DB.Exec(ctx, `UPDATE oauth_access_token SET revoked = $3 WHERE user_id = $1 AND client_id = $2`, userID, clientID, now)
	_, _ = a.DB.Exec(ctx, `UPDATE oauth_refresh_token SET revoked = $3 WHERE user_id = $1 AND client_id = $2`, userID, clientID, now)
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatRevokeAllAuthorizedApps(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage connected apps")
	}
	rows, err := a.DB.Query(ctx, `SELECT id, client_id FROM oauth_consent WHERE user_id = $1 AND client_id NOT IN ('discord_account','telegram_account') LIMIT 500`, userID)
	if err != nil {
		return nil, err
	}
	type consent struct{ id, clientID string }
	list := []consent{}
	clientSet := map[string]bool{}
	for rows.Next() {
		var c consent
		if rows.Scan(&c.id, &c.clientID) == nil {
			list = append(list, c)
			clientSet[c.clientID] = true
		}
	}
	rows.Close()
	if len(list) == 0 {
		return map[string]any{"ok": true, "revoked": 0}, nil
	}
	now := time.Now().UnixMilli()
	for _, item := range list {
		_, _ = a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE id = $1 AND user_id = $2`, item.id, userID)
	}
	for clientID := range clientSet {
		_, _ = a.DB.Exec(ctx, `UPDATE oauth_access_token SET revoked = $3 WHERE user_id = $1 AND client_id = $2`, userID, clientID, now)
		_, _ = a.DB.Exec(ctx, `UPDATE oauth_refresh_token SET revoked = $3 WHERE user_id = $1 AND client_id = $2`, userID, clientID, now)
	}
	return map[string]any{"ok": true, "revoked": len(list)}, nil
}

// ---- OAuth clients ----

func oauthClientSummary(clientID, name, uri string, redirectURIs, scopes, grants []string, applicationType, authMethod string, createdAt *int64) map[string]any {
	if applicationType != "native" {
		applicationType = "web"
	}
	if authMethod == "" {
		authMethod = "client_secret_basic"
	}
	isPublic := authMethod == "none"
	kind := "web"
	if applicationType == "native" {
		kind = "native"
	} else if isPublic {
		kind = "spa"
	}
	var created any
	if createdAt != nil {
		created = time.UnixMilli(*createdAt).UTC().Format(time.RFC3339Nano)
	}
	return map[string]any{
		"clientId": clientID, "name": name, "uri": nullableNonEmpty(uri), "redirectUris": redirectURIs,
		"scopes": scopes, "applicationType": applicationType, "tokenEndpointAuthMethod": authMethod,
		"kind": kind, "isPublic": isPublic, "grantTypes": grants, "createdAt": created,
	}
}

func decodeStringSliceJSON(raw []byte) []string {
	if len(raw) == 0 {
		return []string{}
	}
	var out []string
	if json.Unmarshal(raw, &out) == nil {
		return out
	}
	var single string
	if json.Unmarshal(raw, &single) == nil && strings.TrimSpace(single) != "" {
		return strings.Fields(single)
	}
	return []string{}
}

func (a *App) CompatListOAuthClients(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT client_id, COALESCE(name,''), COALESCE(uri,''), redirect_uris, scopes, grant_types,
		       COALESCE(application_type,'web'), COALESCE(token_endpoint_auth_method,''), created_at
		FROM oauth_client WHERE user_id = $1 AND COALESCE(disabled,FALSE) = FALSE
		ORDER BY created_at DESC LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var cid, name, uri, appType, authMethod string
		var redirectRaw, scopesRaw, grantsRaw []byte
		var createdAt *int64
		if err := rows.Scan(&cid, &name, &uri, &redirectRaw, &scopesRaw, &grantsRaw, &appType, &authMethod, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, oauthClientSummary(cid, name, uri, decodeStringSliceJSON(redirectRaw), decodeStringSliceJSON(scopesRaw), decodeStringSliceJSON(grantsRaw), appType, authMethod, createdAt))
	}
	return out, rows.Err()
}

func normalizeOAuthMutation(body map[string]any) (name, homepage string, redirects, scopes []string, kind, applicationType, authMethod string) {
	kind = strings.ToLower(strings.TrimSpace(stringValue(body["kind"], 0)))
	if kind != "native" && kind != "spa" {
		kind = "web"
	}
	name = truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 120)
	homepage = truncateRunes(strings.TrimSpace(stringValue(body["homepageUrl"], 0)), 500)
	seenR := map[string]bool{}
	for _, uri := range stringSlice(body["redirectUris"]) {
		if trimmed := strings.TrimSpace(uri); trimmed != "" && !seenR[trimmed] {
			seenR[trimmed] = true
			redirects = append(redirects, trimmed)
		}
	}
	seenS := map[string]bool{}
	for _, scope := range stringSlice(body["scopes"]) {
		if trimmed := strings.TrimSpace(scope); trimmed != "" && !seenS[trimmed] {
			seenS[trimmed] = true
			scopes = append(scopes, trimmed)
		}
	}
	applicationType = "web"
	if kind == "native" {
		applicationType = "native"
	}
	authMethod = "none"
	if kind == "web" {
		authMethod = "client_secret_basic"
	}
	return
}

func (a *App) CompatCreateOAuthClient(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage OAuth clients")
	}
	name, homepage, redirects, scopes, kind, appType, authMethod := normalizeOAuthMutation(body)
	if name == "" {
		return nil, BadRequest("App name is required")
	}
	if len(redirects) == 0 {
		return nil, BadRequest("Add at least one redirect URI")
	}
	if len(scopes) == 0 {
		return nil, BadRequest("Select at least one scope")
	}
	randomSuffix, err := randomHex(12)
	if err != nil {
		return nil, err
	}
	clientID := "kyl_oc_" + randomSuffix
	var secret *string
	if authMethod != "none" {
		rawSecret, _ := randomHex(24)
		value := "kyl_ocs_" + rawSecret
		secret = &value
	}
	now := time.Now().UnixMilli()
	redirectJSON, _ := json.Marshal(redirects)
	scopesJSON, _ := json.Marshal(scopes)
	grantsJSON, _ := json.Marshal([]string{"authorization_code", "refresh_token"})
	responsesJSON, _ := json.Marshal([]string{"code"})
	_, err = a.DB.Exec(ctx, `
		INSERT INTO oauth_client (id, client_id, client_secret, disabled, user_id, created_at, updated_at, name, uri,
			redirect_uris, token_endpoint_auth_method, application_type, grant_types, response_types, scopes, scope)
		VALUES ($1,$2,$3,FALSE,$4,$5,$5,$6,$7,$8::jsonb,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14)
		ON CONFLICT (client_id) DO NOTHING`,
		id.New(), clientID, secret, userID, now, name, homepage, string(redirectJSON), authMethod, appType,
		string(grantsJSON), string(responsesJSON), string(scopesJSON), strings.Join(scopes, " "))
	if err != nil {
		// oauth_client in production Drizzle has no scope column; retry without it.
		_, err = a.DB.Exec(ctx, `
			INSERT INTO oauth_client (id, client_id, client_secret, disabled, user_id, created_at, updated_at, name, uri,
				redirect_uris, token_endpoint_auth_method, application_type, grant_types, response_types, scopes)
			VALUES ($1,$2,$3,FALSE,$4,$5,$5,$6,$7,$8::jsonb,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb)
			ON CONFLICT (client_id) DO NOTHING`,
			id.New(), clientID, secret, userID, now, name, homepage, string(redirectJSON), authMethod, appType,
			string(grantsJSON), string(responsesJSON), string(scopesJSON))
		if err != nil {
			return nil, err
		}
	}
	summary := oauthClientSummary(clientID, name, homepage, redirects, scopes, []string{"authorization_code", "refresh_token"}, appType, authMethod, &now)
	if secret != nil {
		summary["clientSecret"] = *secret
	} else {
		summary["clientSecret"] = nil
	}
	a.auditBy(ctx, userID, "oauth_client.create", "oauth_client", clientID, map[string]any{"name": name, "kind": kind})
	return summary, nil
}

func (a *App) CompatUpdateOAuthClient(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage OAuth clients")
	}
	clientID := strings.TrimSpace(stringValue(body["clientId"], 0))
	if clientID == "" {
		return nil, BadRequest("OAuth client is missing")
	}
	name, homepage, redirects, scopes, _, _, _ := normalizeOAuthMutation(body)
	if name == "" {
		return nil, BadRequest("App name is required")
	}
	if len(redirects) == 0 {
		return nil, BadRequest("Add at least one redirect URI")
	}
	if len(scopes) == 0 {
		return nil, BadRequest("Select at least one scope")
	}
	var existingAppType, authMethod string
	var createdAt *int64
	err := a.DB.QueryRow(ctx, `SELECT COALESCE(application_type,'web'), COALESCE(token_endpoint_auth_method,'client_secret_basic'), created_at FROM oauth_client WHERE client_id = $1 AND user_id = $2 LIMIT 1`, clientID, userID).Scan(&existingAppType, &authMethod, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("OAuth client not found")
	}
	if err != nil {
		return nil, err
	}
	redirectJSON, _ := json.Marshal(redirects)
	scopesJSON, _ := json.Marshal(scopes)
	_, err = a.DB.Exec(ctx, `UPDATE oauth_client SET name = $3, uri = $4, redirect_uris = $5::jsonb, scopes = $6::jsonb, updated_at = $7 WHERE client_id = $1 AND user_id = $2`,
		clientID, userID, name, homepage, string(redirectJSON), string(scopesJSON), time.Now().UnixMilli())
	if err != nil {
		return nil, err
	}
	a.auditBy(ctx, userID, "oauth_client.update", "oauth_client", clientID, map[string]any{"name": name})
	return oauthClientSummary(clientID, name, homepage, redirects, scopes, []string{"authorization_code", "refresh_token"}, existingAppType, authMethod, createdAt), nil
}

func (a *App) CompatRotateOAuthClientSecret(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage OAuth clients")
	}
	clientID := strings.TrimSpace(stringValue(body["clientId"], 0))
	if clientID == "" {
		return nil, BadRequest("OAuth client is missing")
	}
	var name, uri, appType, authMethod string
	var redirectRaw, scopesRaw, grantsRaw []byte
	var createdAt *int64
	err := a.DB.QueryRow(ctx, `SELECT COALESCE(name,''), COALESCE(uri,''), redirect_uris, scopes, grant_types, COALESCE(application_type,'web'), COALESCE(token_endpoint_auth_method,'client_secret_basic'), created_at FROM oauth_client WHERE client_id = $1 AND user_id = $2 LIMIT 1`, clientID, userID).
		Scan(&name, &uri, &redirectRaw, &scopesRaw, &grantsRaw, &appType, &authMethod, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("OAuth client not found")
	}
	if err != nil {
		return nil, err
	}
	rawSecret, err := randomHex(24)
	if err != nil {
		return nil, err
	}
	secret := "kyl_ocs_" + rawSecret
	if _, err := a.DB.Exec(ctx, `UPDATE oauth_client SET client_secret = $3, updated_at = $4 WHERE client_id = $1 AND user_id = $2`, clientID, userID, secret, time.Now().UnixMilli()); err != nil {
		return nil, err
	}
	if authMethod == "" {
		authMethod = "client_secret_basic"
	}
	if authMethod == "none" {
		authMethod = "client_secret_basic"
		_, _ = a.DB.Exec(ctx, `UPDATE oauth_client SET token_endpoint_auth_method = $3 WHERE client_id = $1 AND user_id = $2`, clientID, userID, authMethod)
	}
	summary := oauthClientSummary(clientID, name, uri, decodeStringSliceJSON(redirectRaw), decodeStringSliceJSON(scopesRaw), decodeStringSliceJSON(grantsRaw), appType, authMethod, createdAt)
	summary["clientSecret"] = secret
	a.auditBy(ctx, userID, "oauth_client.rotate_secret", "oauth_client", clientID, nil)
	return summary, nil
}

func (a *App) CompatDeleteOAuthClient(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage OAuth clients")
	}
	clientID := strings.TrimSpace(stringValue(body["clientId"], 0))
	if clientID == "" {
		return nil, BadRequest("OAuth client is missing")
	}
	tag, err := a.DB.Exec(ctx, `DELETE FROM oauth_client WHERE client_id = $1 AND user_id = $2`, clientID, userID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, NotFound("OAuth client not found")
	}
	a.auditBy(ctx, userID, "oauth_client.delete", "oauth_client", clientID, nil)
	return map[string]any{"ok": true}, nil
}

// ---- MCP clients ----

func (a *App) CompatListMcpClients(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	tokens, err := a.Auth.ListTokens(ctx, userID)
	if err != nil {
		return nil, err
	}
	agentCategories := map[string]bool{"agentic_pat": true, "agent_provisioning_key": true, "agent_enclave_token": true, "workspace_pat": true}
	for _, token := range tokens {
		if token.Status != "active" || (token.ExpiresAt != nil && token.ExpiresAt.Before(time.Now())) {
			continue
		}
		if token.AgentID == nil && !agentCategories[token.Category] {
			continue
		}
		name := strings.TrimSpace(token.Name)
		if name == "" {
			name = "Agent key"
		}
		var lastActive any
		if token.LastUsedAt != nil {
			lastActive = isoValue(*token.LastUsedAt)
		}
		out = append(out, map[string]any{
			"id": token.ID, "kind": "token", "name": name, "detail": nullableNonEmpty(token.Prefix),
			"category": token.Category, "lastClient": nil, "scopes": token.Scopes,
			"connectedAt": isoValue(token.CreatedAt), "lastActiveAt": lastActive,
		})
	}
	nowMillis := time.Now().UnixMilli()
	rows, err := a.DB.Query(ctx, `
		SELECT t.client_id, COALESCE(c.name,''), c.uri, t.scopes, t.resources, t.created_at
		FROM oauth_access_token t
		LEFT JOIN oauth_client c ON c.client_id = t.client_id
		WHERE t.user_id = $1 AND (t.revoked IS NULL OR t.revoked = 0) AND (t.expires_at IS NULL OR t.expires_at > $2)
		LIMIT 200`, userID, nowMillis)
	if err == nil {
		seen := map[string]int{}
		for rows.Next() {
			var clientID, name string
			var uri *string
			var scopesRaw, resourcesRaw []byte
			var createdAt *int64
			if rows.Scan(&clientID, &name, &uri, &scopesRaw, &resourcesRaw, &createdAt) == nil {
				scopes := decodeStringSliceJSON(scopesRaw)
				hasMCP := false
				// MCP tokens are identified by an /mcp resource or explicit MCP client consent.
				var resList []string
				if json.Unmarshal(resourcesRaw, &resList) == nil {
					for _, res := range resList {
						if strings.HasSuffix(strings.TrimRight(strings.TrimSpace(res), "/"), "/mcp") {
							hasMCP = true
						}
					}
				}
				var consentCount int
				_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM oauth_consent WHERE user_id = $1 AND client_id = $2`, userID, clientID).Scan(&consentCount)
				var resourceCount int
				_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM oauth_client_resource r JOIN oauth_consent c ON c.client_id = r.client_id WHERE c.user_id = $1 AND r.client_id = $2 AND lower(r.resource_id) LIKE '%/mcp'`, userID, clientID).Scan(&resourceCount)
				if !hasMCP && consentCount == 0 && resourceCount == 0 {
					continue
				}
				if stringValue(name, 0) == "" {
					name = "MCP client"
				}
				if idx, ok := seen[clientID]; ok {
					existingScopes := out[idx]["scopes"].([]string)
					merged := append(existingScopes, scopes...)
					out[idx]["scopes"] = merged
					continue
				}
				seen[clientID] = len(out)
				var connected any
				if createdAt != nil {
					connected = time.UnixMilli(*createdAt).UTC().Format(time.RFC3339Nano)
				}
				out = append(out, map[string]any{
					"id": clientID, "kind": "oauth", "name": name, "detail": clientID,
					"category": nil, "lastClient": nil, "scopes": scopes, "connectedAt": connected, "lastActiveAt": nil,
				})
			}
		}
		rows.Close()
	}
	return out, nil
}

func (a *App) CompatRevokeMcpClient(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"ok": false, "error": "Sign in first."}, nil
	}
	kind := strings.TrimSpace(stringValue(body["kind"], 0))
	if kind != "token" {
		kind = "oauth"
	}
	clientID := strings.TrimSpace(stringValue(body["id"], 0))
	if clientID == "" {
		return map[string]any{"ok": false, "error": "Missing MCP client."}, nil
	}
	if kind == "token" {
		if err := a.Auth.RevokeToken(ctx, userID, clientID); err != nil {
			return map[string]any{"ok": false, "error": "Token not found."}, nil
		}
		return map[string]any{"ok": true}, nil
	}
	var consents, access, refresh int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM oauth_consent WHERE user_id = $1 AND client_id = $2`, userID, clientID).Scan(&consents)
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM oauth_access_token WHERE user_id = $1 AND client_id = $2`, userID, clientID).Scan(&access)
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM oauth_refresh_token WHERE user_id = $1 AND client_id = $2`, userID, clientID).Scan(&refresh)
	if consents+access+refresh == 0 {
		return map[string]any{"ok": false, "error": "MCP client not found."}, nil
	}
	now := time.Now().UnixMilli()
	_, _ = a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE user_id = $1 AND client_id = $2`, userID, clientID)
	_, _ = a.DB.Exec(ctx, `UPDATE oauth_access_token SET revoked = $3 WHERE user_id = $1 AND client_id = $2`, userID, clientID, now)
	_, _ = a.DB.Exec(ctx, `UPDATE oauth_refresh_token SET revoked = $3 WHERE user_id = $1 AND client_id = $2`, userID, clientID, now)
	return map[string]any{"ok": true}, nil
}
