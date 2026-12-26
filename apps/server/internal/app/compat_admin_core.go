package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func isEmailInAdmins(email string) bool {
	normalized := strings.ToLower(strings.TrimSpace(email))
	if normalized == "" {
		return false
	}
	for _, entry := range strings.Split(os.Getenv("ADMINS"), ",") {
		value := strings.ToLower(strings.TrimSpace(entry))
		if value != "" && !strings.HasPrefix(value, "id:") && value == normalized {
			return true
		}
	}
	return false
}

func isUserIDInAdmins(userID string) bool {
	normalized := strings.TrimSpace(userID)
	if normalized == "" {
		return false
	}
	for _, entry := range strings.Split(os.Getenv("ADMINS"), ",") {
		entry = strings.TrimSpace(entry)
		if strings.HasPrefix(entry, "id:") && strings.TrimPrefix(entry, "id:") == normalized {
			return true
		}
	}
	for _, entry := range strings.Split(os.Getenv("ADMIN_USER_IDS"), ",") {
		if strings.TrimSpace(entry) == normalized {
			return true
		}
	}
	return false
}

type adminActor struct {
	ID            string
	Name          string
	Email         string
	EmailVerified bool
}

func (a *App) isAdminAccount(ctx context.Context, userID string) (*adminActor, error) {
	user, err := a.Auth.GetUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	email := ""
	if user.Email != nil {
		email = *user.Email
	}
	actor := &adminActor{ID: user.ID, Name: user.Name, Email: email, EmailVerified: user.EmailVerified}
	isAdmin := isUserIDInAdmins(user.ID) || (user.EmailVerified && isEmailInAdmins(email))
	if !isAdmin {
		return actor, Err(403, "forbidden", "Forbidden: admin privileges required")
	}
	return actor, nil
}

func (a *App) requireAdmin(ctx context.Context, userID string) (*adminActor, error) {
	if userID == "" {
		return nil, Err(401, "unauthorized", "Unauthorized")
	}
	actor, err := a.isAdminAccount(ctx, userID)
	if err != nil {
		if errors.Is(err, errAdminForbidden()) || (actor != nil && actor.ID != "") {
			reason := "email_not_in_admins_allowlist"
			if actor != nil && isEmailInAdmins(actor.Email) {
				reason = "admin_email_not_verified"
			}
			a.recordAuditEvent(ctx, userID, "admin.access.denied", "admin", "audit", "denied", map[string]any{"reason": reason})
		}
		return nil, err
	}
	return actor, nil
}

func errAdminForbidden() error {
	return Err(403, "forbidden", "Forbidden: admin privileges required")
}

func (a *App) adminAudit(ctx context.Context, actor *adminActor, action, resourceType, resourceID, status string, metadata map[string]any) {
	if status == "" {
		status = "success"
	}
	a.recordAuditEvent(ctx, actor.ID, action, resourceType, resourceID, status, metadata)
}

func (a *App) CompatGetAdminGate(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{"state": "unauthenticated"}, nil
	}
	user, err := a.Auth.GetUser(ctx, userID)
	if err != nil {
		return map[string]any{"state": "unauthenticated"}, nil
	}
	email := ""
	if user.Email != nil {
		email = *user.Email
	}
	allowed := isUserIDInAdmins(user.ID) || (user.EmailVerified && isEmailInAdmins(email))
	if !allowed {
		reason := "email_not_in_admins_allowlist"
		if isEmailInAdmins(email) {
			reason = "admin_email_not_verified"
		}
		a.recordAuditEvent(ctx, user.ID, "admin.access.denied", "admin", "audit", "denied", map[string]any{"reason": reason})
		return map[string]any{"state": "forbidden"}, nil
	}
	actor := &adminActor{ID: user.ID, Name: user.Name, Email: email, EmailVerified: user.EmailVerified}
	a.adminAudit(ctx, actor, "admin.access", "admin", "", "success", map[string]any{"surface": "/admin"})
	name := user.Name
	if name == "" {
		name = email
	}
	return map[string]any{"state": "admin", "admin": map[string]any{"id": user.ID, "name": name, "email": email}}, nil
}

func (a *App) adminCount(ctx context.Context, query string, args ...any) int {
	var count int
	if err := a.DB.QueryRow(ctx, query, args...).Scan(&count); err != nil {
		return 0
	}
	return count
}

func (a *App) adminSumFloat(ctx context.Context, query string, args ...any) float64 {
	var value *float64
	if err := a.DB.QueryRow(ctx, query, args...).Scan(&value); err != nil || value == nil {
		return 0
	}
	return *value
}

func roundUSD(value float64) float64 {
	return float64(int64(value*100+0.5)) / 100
}

func parseAmountUSD(raw string) float64 {
	cleaned := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(raw), "$"))
	var value float64
	_, _ = fmt.Sscanf(cleaned, "%f", &value)
	return value
}

func (a *App) CompatGetAdminStats(ctx context.Context, userID string) (map[string]any, error) {
	if _, err := a.requireAdmin(ctx, userID); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	dayStart := now.Truncate(24 * time.Hour)
	since7 := now.Add(-7 * 24 * time.Hour)
	since30 := now.Add(-30 * 24 * time.Hour)
	activeSubs := []map[string]any{}
	rows, err := a.DB.Query(ctx, `SELECT user_id, COALESCE(plan,''), COALESCE(tier,''), COALESCE(status,''), COALESCE(metadata,'') FROM subscriptions WHERE lower(COALESCE(status,'')) = 'active' LIMIT 20000`)
	if err == nil {
		for rows.Next() {
			var uid, plan, tier, status, meta string
			if rows.Scan(&uid, &plan, &tier, &status, &meta) == nil {
				if strings.Contains(meta, "contributorGrant") {
					continue
				}
				activeSubs = append(activeSubs, map[string]any{"userId": uid, "plan": plan, "tier": tier})
			}
		}
		rows.Close()
	}
	proSet, paidSet := map[string]bool{}, map[string]bool{}
	for _, sub := range activeSubs {
		uid := stringValue(sub["userId"], 0)
		label := strings.ToUpper(strings.TrimSpace(stringValue(sub["plan"], 0) + " " + stringValue(sub["tier"], 0)))
		if strings.Contains(label, "PRO") {
			proSet[uid] = true
		}
		if strings.Contains(label, "PRO") || strings.Contains(label, "TEAM") || strings.Contains(label, "ORG") || strings.Contains(label, "LIFE") {
			paidSet[uid] = true
		}
	}
	teamsUsers := a.adminCount(ctx, `SELECT COUNT(DISTINCT user_id) FROM subscriptions WHERE UPPER(COALESCE(NULLIF(plan,''), tier)) IN ('TEAMS','ORG') AND status = 'active'`)
	completedWhere := `lower(COALESCE(status,'')) IN ('completed','paid','succeeded','success')`
	pendingWhere := `lower(COALESCE(status,'')) IN ('pending','processing')`
	failedWhere := `lower(COALESCE(status,'')) IN ('failed','error','cancelled','canceled','expired')`
	refundedWhere := `lower(COALESCE(status,'')) IN ('refunded','disputed','chargeback')`
	cardWhere := `(lower(COALESCE(provider,'')) LIKE '%bachs%' OR lower(COALESCE(provider,'')) LIKE '%card%')`
	cryptoWhere := `(lower(COALESCE(provider,'')) LIKE '%blockbee%' OR lower(COALESCE(provider,'')) LIKE '%kelviq%' OR lower(COALESCE(provider,'')) = 'crypto')`
	revenue := 0.0
	if txRows, err := a.DB.Query(ctx, `SELECT COALESCE(amount,''), COALESCE(created_at, '') FROM billing_transactions WHERE `+completedWhere); err == nil {
		for txRows.Next() {
			var amount, createdAt string
			if txRows.Scan(&amount, &createdAt) == nil {
				revenue += parseAmountUSD(amount)
			}
		}
		txRows.Close()
	}
	revenue7 := 0.0
	revenue30 := 0.0
	if txRows, err := a.DB.Query(ctx, `SELECT COALESCE(amount,''), COALESCE(EXTRACT(EPOCH FROM created_at)*1000, 0)::BIGINT FROM billing_transactions WHERE `+completedWhere); err == nil {
		for txRows.Next() {
			var amount string
			var ts int64
			if txRows.Scan(&amount, &ts) == nil {
				when := time.UnixMilli(ts)
				if when.After(since7) {
					revenue7 += parseAmountUSD(amount)
				}
				if when.After(since30) {
					revenue30 += parseAmountUSD(amount)
				}
			}
		}
		txRows.Close()
	}
	recentUsers := []map[string]any{}
	if rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(name,'User'), COALESCE(email,''), created_at FROM users ORDER BY created_at DESC LIMIT 8`); err == nil {
		for rows.Next() {
			var uid, name, email string
			var created time.Time
			if rows.Scan(&uid, &name, &email, &created) == nil {
				recentUsers = append(recentUsers, map[string]any{"id": uid, "name": name, "email": email, "date": isoValue(created)})
			}
		}
		rows.Close()
	}
	recentTx := []map[string]any{}
	if rows, err := a.DB.Query(ctx, `SELECT t.id, COALESCE(t.provider_payment_id,''), COALESCE(u.email,''), COALESCE(t.plan,''), COALESCE(t.amount,'0'), COALESCE(t.status,'unknown'), COALESCE(t.provider,''), COALESCE(t.created_at,'') FROM billing_transactions t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 8`); err == nil {
		for rows.Next() {
			var tid, payment, email, plan, amount, status, provider, created string
			if rows.Scan(&tid, &payment, &email, &plan, &amount, &status, &provider, &created) == nil {
				recentTx = append(recentTx, map[string]any{
					"id": tid, "paymentId": payment, "userEmail": email, "plan": plan,
					"amountUsd": parseAmountUSD(amount), "status": status, "provider": provider, "date": created,
				})
			}
		}
		rows.Close()
	}
	analytics := []map[string]any{}
	for i := 13; i >= 0; i-- {
		day := now.AddDate(0, 0, -i)
		dayStr := day.Format("2006-01-02")
		start := time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, time.UTC)
		end := start.Add(24 * time.Hour)
		users := a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE created_at >= $1 AND created_at < $2`, start, end)
		txCount := a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+completedWhere+` AND created_at >= $1 AND created_at < $2`, start, end)
		txRev := a.adminSumFloat(ctx, `SELECT COALESCE(SUM(CAST(NULLIF(REPLACE(COALESCE(amount,'0'),'$',''), '') AS DOUBLE PRECISION)),0) FROM billing_transactions WHERE `+completedWhere+` AND created_at >= $1 AND created_at < $2`, start, end)
		analytics = append(analytics, map[string]any{
			"date": dayStr, "name": day.Weekday().String()[:3],
			"users": users, "transactions": txCount, "revenueUsd": roundUSD(txRev),
		})
	}
	ideas := a.adminCount(ctx, `SELECT COUNT(*) FROM ideas`)
	lastWebhook := any(nil)
	var lastWebhookTime *time.Time
	_ = a.DB.QueryRow(ctx, `SELECT MAX(created_at) FROM billing_webhook_logs`).Scan(&lastWebhookTime)
	if lastWebhookTime != nil {
		lastWebhook = isoValue(*lastWebhookTime)
	}
	apiToday := a.adminCount(ctx, `SELECT COALESCE(SUM(hour_count),0) FROM api_user_rate_state WHERE hour_key = $1`, dayStart.Format("20060102"))
	stats := map[string]any{
		"totalUsers":       a.adminCount(ctx, `SELECT COUNT(*) FROM users`),
		"newUsers7d":       a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE created_at >= $1`, since7),
		"newUsers30d":      a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE created_at >= $1`, since30),
		"activeSessions":   a.adminCount(ctx, `SELECT COUNT(*) FROM sessions WHERE expires_at > now()`),
		"workspaces":       a.adminCount(ctx, `SELECT COUNT(*) FROM workspaces`),
		"workspaceObjects": a.adminCount(ctx, `SELECT COUNT(*) FROM workspace_objects`),
		"workspaceMembers": a.adminCount(ctx, `SELECT COUNT(*) FROM workspace_members`),
		"notes":            ideas, "ideas": ideas,
		"goals": a.adminCount(ctx, `SELECT COUNT(*) FROM goals`), "events": a.adminCount(ctx, `SELECT COUNT(*) FROM events`),
		"forms": a.adminCount(ctx, `SELECT COUNT(*) FROM forms`), "vaultItems": a.adminCount(ctx, `SELECT COUNT(*) FROM vault_items`),
		"totpSecrets": a.adminCount(ctx, `SELECT COUNT(*) FROM totp_secrets`), "workflows": a.adminCount(ctx, `SELECT COUNT(*) FROM workflows`),
		"threads": a.adminCount(ctx, `SELECT COUNT(*) FROM threads`), "threadMessages": a.adminCount(ctx, `SELECT COUNT(*) FROM thread_messages`),
		"comments": a.adminCount(ctx, `SELECT COUNT(*) FROM comments`), "tags": a.adminCount(ctx, `SELECT COUNT(*) FROM tags`),
		"apiRequestsToday": apiToday, "apiKeysActive": a.adminCount(ctx, `SELECT COUNT(*) FROM personal_access_tokens WHERE status = 'active'`),
		"auditEvents24h":         a.adminCount(ctx, `SELECT COUNT(*) FROM team_audit_logs WHERE created_at >= now() - interval '1 day'`),
		"securityEvents24h":      a.adminCount(ctx, `SELECT COUNT(*) FROM security_logs WHERE created_at >= now() - interval '1 day'`),
		"tokenSecurityEvents24h": a.adminCount(ctx, `SELECT COUNT(*) FROM token_security_events WHERE created_at::timestamptz >= now() - interval '1 day'`),
		"lockedAccounts":         a.adminCount(ctx, `SELECT COUNT(*) FROM account_lockdowns`),
		"proUsers":               len(proSet), "teamsUsers": teamsUsers, "paidUsers": len(paidSet),
		"contributorUsers":          a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE is_contributor = TRUE`),
		"transactionsTotal":         a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions`),
		"transactionsCompleted":     a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+completedWhere),
		"transactionsPending":       a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+pendingWhere),
		"transactionsFailed":        a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+failedWhere),
		"transactionsRefunded":      a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+refundedWhere),
		"cardTransactions":          a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+cardWhere),
		"cryptoTransactions":        a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+cryptoWhere),
		"otherProviderTransactions": a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE NOT `+cardWhere+` AND NOT `+cryptoWhere),
		"revenueUsd":                roundUSD(revenue), "revenue7dUsd": roundUSD(revenue7), "revenue30dUsd": roundUSD(revenue30),
		"activeSubscriptions": a.adminCount(ctx, `SELECT COUNT(*) FROM subscriptions WHERE lower(COALESCE(status,'')) = 'active'`),
		"webhooksTotal":       a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs`),
		"webhooks24h":         a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs WHERE created_at::timestamptz >= now() - interval '1 day'`),
		"webhookFailures24h":  a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs WHERE lower(COALESCE(status,'')) IN ('failed','signature_failed','error') AND created_at::timestamptz >= now() - interval '1 day'`),
		"webhookFailures7d":   a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs WHERE lower(COALESCE(status,'')) IN ('failed','signature_failed','error') AND created_at::timestamptz >= now() - interval '7 day'`),
		"lastWebhookAt":       lastWebhook,
		"couponsActive":       a.adminCount(ctx, `SELECT COUNT(*) FROM coupons WHERE lower(COALESCE(status,'active')) = 'active'`),
		"couponsRedeemed":     a.adminCount(ctx, `SELECT COALESCE(SUM(COALESCE(redemption_count, used_count, 0)),0)::INT FROM coupons`),
		"sponsorshipsTotal":   a.adminCount(ctx, `SELECT COUNT(*) FROM sponsorships`),
		"sponsorshipsUsd":     roundUSD(a.adminSumFloat(ctx, `SELECT COALESCE(SUM(CAST(NULLIF(amount,'') AS DOUBLE PRECISION)),0) FROM sponsorships`)),
		"publicVaultReports":  a.adminCount(ctx, `SELECT COUNT(*) FROM vault_items WHERE public_suspended = TRUE`),
		"recentUsers":         recentUsers, "recentTransactions": recentTx, "analytics": analytics,
		"generatedAt": isoValue(compatNow()),
	}
	return stats, nil
}

func (a *App) CompatListAdminUsers(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	search := strings.ToLower(truncateRunes(strings.TrimSpace(stringValue(body["search"], 0)), 200))
	verifiedOnly := boolValue(body["verifiedOnly"])
	limit := intValue(body["limit"], 100)
	if limit < 1 {
		limit = 100
	}
	if limit > 200 {
		limit = 200
	}
	where := []string{"TRUE"}
	args := []any{}
	if search != "" {
		args = append(args, "%"+search+"%")
		p := fmt.Sprintf("$%d", len(args))
		where = append(where, fmt.Sprintf("(lower(COALESCE(id,'')) LIKE %s OR lower(COALESCE(name,'')) LIKE %s OR lower(COALESCE(email,'')) LIKE %s OR lower(COALESCE(username,'')) LIKE %s)", p, p, p, p))
	}
	if verifiedOnly {
		where = append(where, "email_verified = TRUE")
	}
	whereSQL := strings.Join(where, " AND ")
	rawTotal := a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE `+whereSQL, args...)
	args = append(args, limit)
	rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(name,'Anonymous'), COALESCE(email,''), username, email_verified, created_at FROM users WHERE `+whereSQL+fmt.Sprintf(" ORDER BY created_at DESC LIMIT $%d", len(args)), args...)
	if err != nil {
		return map[string]any{"users": []any{}, "total": 0, "rawTotal": 0, "hasMore": false}, nil
	}
	defer rows.Close()
	users := []map[string]any{}
	for rows.Next() {
		var uid, name, email string
		var username *string
		var verified bool
		var created time.Time
		if rows.Scan(&uid, &name, &email, &username, &verified, &created) != nil {
			continue
		}
		isAdmin := isUserIDInAdmins(uid) || (verified && isEmailInAdmins(email))
		role := "user"
		labels := []string{}
		if isAdmin {
			role = "admin"
			labels = append(labels, "admin")
		}
		users = append(users, map[string]any{
			"id": uid, "name": name, "email": email, "username": stringPtrValue(username),
			"status": "active", "role": role, "joinDate": created.UTC().Format("Jan 02, 2006"),
			"emailVerification": verified, "labels": labels,
		})
	}
	a.adminAudit(ctx, actor, "admin.users.view", "admin_users", "", "success", map[string]any{"search": nullableNonEmpty(search), "verifiedOnly": verifiedOnly, "limit": limit, "returned": len(users)})
	return map[string]any{"users": users, "total": len(users), "rawTotal": rawTotal, "hasMore": rawTotal > len(users)}, nil
}

// ---- Coupons ----

func (a *App) loadCouponRows(ctx context.Context, where string, args ...any) ([]map[string]any, error) {
	query := `SELECT id, COALESCE(title,''), COALESCE(note,''), COALESCE(status,'active'), COALESCE(discount_percent, discount_percentage, 0),
		COALESCE(redemption_limit,1), COALESCE(redemption_count, used_count, 0), COALESCE(target_user_id,''),
		COALESCE(expires_at,''), COALESCE(metadata,''), COALESCE(created_at,''), COALESCE(created_by,'')
		FROM coupons `
	if where != "" {
		query += "WHERE " + where + " "
	}
	query += "ORDER BY created_at DESC LIMIT 500"
	rows, err := a.DB.Query(ctx, query, args...)
	if err != nil {
		return []map[string]any{}, nil
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var cid, title, note, status, target, expires, metadata, created, createdBy string
		var discount, redemptionLimit, redemptionCount int
		if rows.Scan(&cid, &title, &note, &status, &discount, &redemptionLimit, &redemptionCount, &target, &expires, &metadata, &created, &createdBy) == nil {
			out = append(out, map[string]any{
				"id": cid, "title": nullableNonEmpty(title), "note": nullableNonEmpty(note), "status": status,
				"discountPercent": discount, "redemptionLimit": redemptionLimit, "redemptionCount": redemptionCount,
				"targetUserId": nullableNonEmpty(target), "expiresAt": nullableNonEmpty(expires),
				"metadata": nullableNonEmpty(metadata), "createdAt": created, "createdBy": createdBy,
			})
		}
	}
	return out, nil
}

func (a *App) CompatListAdminCoupons(ctx context.Context, userID string) ([]map[string]any, error) {
	if _, err := a.requireAdmin(ctx, userID); err != nil {
		return nil, err
	}
	return a.loadCouponRows(ctx, "")
}

func (a *App) CompatCreateAdminCoupon(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":coupons", 30, time.Minute); err != nil {
		return nil, err
	}
	targets := bodyStringSlice(body, "userIds")
	if len(targets) > 100 {
		targets = targets[:100]
	}
	if len(targets) == 0 {
		targets = []string{""}
	}
	scope := "open"
	if targets[0] != "" {
		scope = "targeted"
	}
	now := isoValue(compatNow())
	planID := strings.ToUpper(strings.TrimSpace(stringValue(body["planId"], 0)))
	if planID == "" {
		planID = "PRO_MONTH"
	}
	isLifetime := strings.Contains(planID, "LIFETIME")
	months := intValue(body["months"], 1)
	discount := intValue(body["discountPercent"], 0)
	if discount < 0 {
		discount = 0
	}
	if discount > 100 {
		discount = 100
	}
	status := strings.ToLower(strings.TrimSpace(stringValue(body["status"], 0)))
	if status == "" {
		status = "active"
	}
	created := []map[string]any{}
	for _, target := range targets {
		couponID := id.New()
		redemptionLimit := intValue(body["redemptionLimit"], 1)
		if target != "" {
			redemptionLimit = 1
		} else if redemptionLimit < 1 {
			redemptionLimit = 1
		}
		metadataMap := map[string]any{"scope": scope, "source": "admin.coupons", "months": months, "planId": planID, "isLifetime": isLifetime}
		if isLifetime {
			metadataMap["months"] = nil
		}
		metadataJSON, _ := json.Marshal(metadataMap)
		var targetPtr, expiresPtr, titlePtr, notePtr *string
		if target != "" {
			targetPtr = &target
		}
		if !isLifetime {
			expiresPtr = nullableStr(body["expiresAt"])
		}
		titlePtr = nullableStr(body["title"])
		notePtr = nullableStr(body["note"])
		_, err := a.DB.Exec(ctx, `
			INSERT INTO coupons (id, created_by, title, note, target_user_id, status, discount_percent, discount_percentage,
				redemption_limit, redemption_count, seats, expires_at, metadata, created_at, updated_at, code, max_uses, used_count, is_active)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,0,1,$9,$10,$11,$11,$1,$8,0,TRUE)`,
			couponID, actor.ID, titlePtr, notePtr, targetPtr, status, discount, redemptionLimit, expiresPtr, string(metadataJSON), now)
		if err != nil {
			return nil, err
		}
		created = append(created, map[string]any{
			"id": couponID, "title": stringPtrValue(titlePtr), "note": stringPtrValue(notePtr), "status": status,
			"discountPercent": discount, "redemptionLimit": redemptionLimit, "redemptionCount": 0,
			"targetUserId": stringPtrValue(targetPtr), "expiresAt": stringPtrValue(expiresPtr),
			"metadata": string(metadataJSON), "createdAt": now, "createdBy": actor.ID,
		})
	}
	a.adminAudit(ctx, actor, "admin.coupon.create", "coupon", "", "success", map[string]any{"count": len(created), "scope": scope, "discountPercent": discount, "planId": planID})
	return map[string]any{"count": len(created), "coupons": created}, nil
}

func (a *App) CompatRevokeAdminCoupon(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":coupons", 60, time.Minute); err != nil {
		return nil, err
	}
	couponID := strings.TrimSpace(stringValue(body["couponId"], 0))
	if couponID == "" {
		return nil, BadRequest("Coupon ID is required")
	}
	if _, err := a.DB.Exec(ctx, `UPDATE coupons SET status = 'revoked', is_active = FALSE, updated_at = $2 WHERE id = $1`, couponID, isoValue(compatNow())); err != nil {
		return nil, err
	}
	a.adminAudit(ctx, actor, "admin.coupon.revoke", "coupon", couponID, "success", nil)
	return map[string]any{"ok": true}, nil
}

func (a *App) CompatDeleteAdminCoupon(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":coupons", 60, time.Minute); err != nil {
		return nil, err
	}
	couponID := strings.TrimSpace(stringValue(body["couponId"], 0))
	if couponID == "" {
		return nil, BadRequest("Coupon ID is required")
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM coupons WHERE id = $1`, couponID); err != nil {
		return nil, err
	}
	a.adminAudit(ctx, actor, "admin.coupon.delete", "coupon", couponID, "success", nil)
	return map[string]any{"ok": true}, nil
}

// ---- Audit logs ----

func optionalAdminText(body map[string]any, key string, max int) *string {
	if raw, ok := body[key]; ok {
		if text, ok := raw.(string); ok && strings.TrimSpace(text) != "" {
			value := truncateRunes(strings.TrimSpace(text), max)
			return &value
		}
	}
	return nil
}

func (a *App) CompatGetAdminAuditLogs(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if _, err := a.requireAdmin(ctx, userID); err != nil {
		return nil, err
	}
	limit := intValue(body["limit"], 50)
	if limit < 1 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	conditions := []string{}
	args := []any{}
	add := func(sql string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(sql, len(args)))
	}
	if v := optionalAdminText(body, "action", 200); v != nil {
		add("action = $%d", *v)
	}
	if v := optionalAdminText(body, "actionPrefix", 120); v != nil {
		add("action LIKE $%d", strings.ReplaceAll(strings.ReplaceAll(*v, "%", ""), "_", "")+"%")
	}
	if v := optionalAdminText(body, "workspaceId", 100); v != nil {
		add("workspace_id = $%d", *v)
	}
	if v := optionalAdminText(body, "actorUserId", 120); v != nil {
		add("actor_user_id = $%d", *v)
	}
	if v := optionalAdminText(body, "onBehalfOfUserId", 120); v != nil {
		add("on_behalf_of_user_id = $%d", *v)
	}
	if v := optionalAdminText(body, "resourceType", 80); v != nil {
		add("resource_type = $%d", *v)
	}
	if v := optionalAdminText(body, "resourceId", 200); v != nil {
		add("resource_id = $%d", *v)
	}
	if v := optionalAdminText(body, "status", 32); v != nil {
		add("status = $%d", *v)
	}
	if v := optionalAdminText(body, "source", 32); v != nil {
		add("source = $%d", *v)
	}
	before := optionalAdminText(body, "before", 64)
	beforeID := optionalAdminText(body, "beforeId", 128)
	if before != nil && beforeID != nil {
		args = append(args, *before, *before, *beforeID)
		conditions = append(conditions, fmt.Sprintf("(created_at < $%d::timestamptz OR (created_at = $%d::timestamptz AND id < $%d))", len(args)-2, len(args)-1, len(args)))
	} else if before != nil {
		add("created_at < $%d::timestamptz", *before)
	}
	where := ""
	if len(conditions) > 0 {
		where = "WHERE " + strings.Join(conditions, " AND ")
	}
	args = append(args, limit+1)
	rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(workspace_id::text,''), COALESCE(user_id,''), COALESCE(actor_email,''), COALESCE(actor_user_id,''), COALESCE(actor_type,''), COALESCE(actor_id,''), COALESCE(on_behalf_of_user_id,''), action, COALESCE(resource_type,''), COALESCE(resource_id,''), COALESCE(status,'success'), COALESCE(source,''), COALESCE(method,''), COALESCE(path,''), COALESCE(ip,''), COALESCE(user_agent,''), COALESCE(metadata::text,''), created_at FROM team_audit_logs `+where+fmt.Sprintf(" ORDER BY created_at DESC, id DESC LIMIT $%d", len(args)), args...)
	if err != nil {
		return map[string]any{"entries": []any{}, "nextCursor": nil, "nextCursorId": nil, "hasMore": false}, nil
	}
	defer rows.Close()
	entries := []map[string]any{}
	for rows.Next() {
		var entryID, workspaceID, uid, actorEmail, actorUser, actorType, actorID, onBehalf, action, resType, resID, status, source, method, path, ip, ua, metadata string
		var createdAt time.Time
		if rows.Scan(&entryID, &workspaceID, &uid, &actorEmail, &actorUser, &actorType, &actorID, &onBehalf, &action, &resType, &resID, &status, &source, &method, &path, &ip, &ua, &metadata, &createdAt) == nil {
			entries = append(entries, map[string]any{
				"id": entryID, "workspaceId": nullableNonEmpty(workspaceID), "userId": uid,
				"actorEmail": nullableNonEmpty(actorEmail), "actorUserId": nullableNonEmpty(actorUser),
				"actorType": nullableNonEmpty(actorType), "actorId": nullableNonEmpty(actorID),
				"onBehalfOfUserId": nullableNonEmpty(onBehalf), "action": action,
				"resourceType": nullableNonEmpty(resType), "resourceId": nullableNonEmpty(resID),
				"status": status, "source": nullableNonEmpty(source), "method": nullableNonEmpty(method),
				"path": nullableNonEmpty(path), "ip": nullableNonEmpty(ip), "userAgent": nullableNonEmpty(ua),
				"metadata": nullableNonEmpty(metadata), "createdAt": isoValue(createdAt),
			})
		}
	}
	hasMore := len(entries) > limit
	if hasMore {
		entries = entries[:limit]
	}
	var nextCursor, nextCursorID any
	if hasMore && len(entries) > 0 {
		last := entries[len(entries)-1]
		nextCursor = last["createdAt"]
		nextCursorID = last["id"]
	}
	return map[string]any{"entries": entries, "nextCursor": nextCursor, "nextCursorId": nextCursorID, "hasMore": hasMore}, nil
}

// ---- Admin email send ----

func (a *App) CompatSendAdminEmails(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":emails", 5, time.Minute); err != nil {
		return nil, err
	}
	recipientIDs := bodyStringSlice(body, "recipientIds")
	if len(recipientIDs) > 100 {
		recipientIDs = recipientIDs[:100]
	}
	if len(recipientIDs) == 0 {
		return nil, BadRequest("Select at least one recipient.")
	}
	templateID := stringValue(body["templateId"], 0)
	subjects := map[string]string{
		"welcome": "Your Kylrix account is ready", "security-alert": "Important security update for your account",
		"maintenance": "Scheduled Kylrix maintenance", "subscription-update": "Your Kylrix subscription is active",
	}
	bodies := map[string]string{
		"welcome":             "Your Kylrix account is ready. You can open your workspace and review your account settings at any time.",
		"security-alert":      "A security event was recorded on your Kylrix account. If this was you, no action is needed. If not, review your active sessions and security settings.",
		"maintenance":         "Kylrix will undergo brief scheduled maintenance. Your data stays safe and synced.",
		"subscription-update": "Your Kylrix subscription is active. You can review your plan and billing details in your account settings.",
	}
	ctas := map[string][2]string{
		"welcome": {"Open Kylrix", "/app"}, "security-alert": {"Review security settings", "/settings?tab=security"},
		"maintenance": {"Open Kylrix", "/app"}, "subscription-update": {"Manage billing", "/settings?tab=billing"},
	}
	if _, ok := subjects[templateID]; !ok {
		templateID = "welcome"
	}
	type recipient struct {
		id, name, email string
		verified        bool
	}
	recipients := []recipient{}
	for _, rid := range recipientIDs {
		var r recipient
		err := a.DB.QueryRow(ctx, `SELECT id, COALESCE(name,''), COALESCE(email,''), email_verified FROM users WHERE id = $1`, rid).Scan(&r.id, &r.name, &r.email, &r.verified)
		if err == nil {
			recipients = append(recipients, r)
		}
	}
	if len(recipients) == 0 {
		return nil, BadRequest("No valid recipients found.")
	}
	for _, r := range recipients {
		if !r.verified {
			emailDisplay := r.email
			if emailDisplay == "" {
				emailDisplay = r.id
			}
			return nil, BadRequest("Email is not verified for " + emailDisplay)
		}
	}
	results := []map[string]any{}
	sent := 0
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("BETTER_AUTH_URL")), "/")
	if baseURL == "" {
		baseURL = strings.TrimRight(strings.TrimSpace(os.Getenv("NEXT_PUBLIC_APP_URL")), "/")
	}
	if baseURL == "" {
		baseURL = "https://kylrix.tech"
	}
	for _, r := range recipients {
		recipientName := r.name
		if recipientName == "" {
			recipientName = strings.SplitN(r.email, "@", 2)[0]
		}
		cta := ctas[templateID]
		ok, errMsg := a.sendLoopsCodeEmail(ctx, r.email, "notification", subjects[templateID], subjects[templateID], bodies[templateID], "", "", "", recipientName)
		_ = cta
		_ = baseURL
		status := "failed"
		if ok {
			status = "sent"
			sent++
		} else if errMsg != "" {
			status = errMsg
		}
		results = append(results, map[string]any{"email": r.email, "status": status})
	}
	a.adminAudit(ctx, actor, "admin.email.send", "admin_email", "", "success", map[string]any{"templateId": templateID, "recipientCount": len(recipients), "sent": sent})
	return map[string]any{"ok": true, "sent": sent, "results": results}, nil
}

// ---- Admin email templates ----

type compatEmailTemplate struct {
	ID                string
	Name              string
	Description       string
	Subject           string
	PreviewText       string
	FromName          string
	FromEmail         string
	ReplyToEmail      string
	Body              string
	Category          string
	IsSeeded          bool
	LoopsCampaignID   *string
	LoopsEmailMessage *string
	LoopsCampaignURL  *string
	LoopsRevisionID   *string
	LoopsSyncedAt     *string
	CreatedBy         *string
	CreatedAt         string
	UpdatedAt         string
}

func (a *App) ensureAdminEmailTemplateSeeded(ctx context.Context) {
	var marker string
	if err := a.DB.QueryRow(ctx, `SELECT value FROM admin_email_settings WHERE key = 'email_template_seeded' LIMIT 1`).Scan(&marker); err == nil {
		return
	}
	now := isoValue(compatNow())
	body := "Hey {username},\n\nIt's nath. nathfavour from Kylrix.\n\nKylrix: zero-exposure secrets and persistent memory for agents.\n\nConnect any MCP-capable agent: https://kylrix.tech/mcp\n\n— nathfavour\nKylrix"
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO admin_email_templates (id, name, description, subject, preview_text, from_name, from_email, reply_to_email, body, category, is_seeded, created_by, created_at, updated_at)
		VALUES ('tpl_kylrix_letter','nathfavour from Kylrix','Founder note for Kylrix users.','mom thinks I''m a founder now', 'the only email you''re getting from me this year','nathfavour from Kylrix','nathfavour@mail.kylrix.tech','nathfavour@mail.kylrix.tech',$1,'',TRUE,'system:seed',$2,$2)
		ON CONFLICT (id) DO NOTHING`, body, now)
	_, _ = a.DB.Exec(ctx, `INSERT INTO admin_email_settings (key, value, updated_at) VALUES ('email_template_seeded', $1, $1) ON CONFLICT (key) DO NOTHING`, now)
}

func mapAdminEmailTemplateRow(row compatEmailTemplate) map[string]any {
	return map[string]any{
		"id": row.ID, "name": row.Name, "description": row.Description, "subject": row.Subject,
		"previewText": row.PreviewText, "fromName": row.FromName, "fromEmail": row.FromEmail,
		"replyToEmail": row.ReplyToEmail, "body": row.Body, "category": row.Category, "isSeeded": row.IsSeeded,
		"loopsCampaignId": stringPtrValue(row.LoopsCampaignID), "loopsEmailMessageId": stringPtrValue(row.LoopsEmailMessage),
		"loopsCampaignUrl": stringPtrValue(row.LoopsCampaignURL), "loopsRevisionId": stringPtrValue(row.LoopsRevisionID),
		"loopsSyncedAt": stringPtrValue(row.LoopsSyncedAt), "createdBy": stringPtrValue(row.CreatedBy),
		"createdAt": row.CreatedAt, "updatedAt": row.UpdatedAt,
	}
}

func (a *App) loadEmailTemplate(ctx context.Context, templateID string) (*compatEmailTemplate, error) {
	var row compatEmailTemplate
	err := a.DB.QueryRow(ctx, `
		SELECT id, name, description, subject, preview_text, from_name, from_email, reply_to_email, body, category,
		       COALESCE(is_seeded,FALSE), loops_campaign_id, loops_email_message_id, loops_campaign_url, loops_revision_id,
		       loops_synced_at, created_by, created_at, updated_at
		FROM admin_email_templates WHERE id = $1 LIMIT 1`, templateID).
		Scan(&row.ID, &row.Name, &row.Description, &row.Subject, &row.PreviewText, &row.FromName, &row.FromEmail, &row.ReplyToEmail, &row.Body, &row.Category, &row.IsSeeded, &row.LoopsCampaignID, &row.LoopsEmailMessage, &row.LoopsCampaignURL, &row.LoopsRevisionID, &row.LoopsSyncedAt, &row.CreatedBy, &row.CreatedAt, &row.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func emailText(body map[string]any, key string, max int) string {
	raw, ok := body[key]
	if !ok || raw == nil {
		return ""
	}
	var text string
	if s, ok := raw.(string); ok {
		text = strings.TrimSpace(s)
	} else {
		text = strings.TrimSpace(fmt.Sprint(raw))
	}
	if len(text) > max {
		text = text[:max]
	}
	return text
}

func validateEmailBody(raw string) (string, error) {
	body := strings.TrimSpace(raw)
	if len(body) > 50000 {
		return "", BadRequest("Email body is too long (max 50,000 characters).")
	}
	return body, nil
}

func (a *App) CompatListAdminEmailTemplates(ctx context.Context, userID string) ([]map[string]any, error) {
	if _, err := a.requireAdmin(ctx, userID); err != nil {
		return nil, err
	}
	a.ensureAdminEmailTemplateSeeded(ctx)
	rows, err := a.DB.Query(ctx, `
		SELECT id, name, description, subject, preview_text, from_name, from_email, reply_to_email, body, category,
		       COALESCE(is_seeded,FALSE), loops_campaign_id, loops_email_message_id, loops_campaign_url, loops_revision_id,
		       loops_synced_at, created_by, created_at, updated_at
		FROM admin_email_templates ORDER BY updated_at DESC LIMIT 100`)
	if err != nil {
		return []map[string]any{}, nil
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var row compatEmailTemplate
		if rows.Scan(&row.ID, &row.Name, &row.Description, &row.Subject, &row.PreviewText, &row.FromName, &row.FromEmail, &row.ReplyToEmail, &row.Body, &row.Category, &row.IsSeeded, &row.LoopsCampaignID, &row.LoopsEmailMessage, &row.LoopsCampaignURL, &row.LoopsRevisionID, &row.LoopsSyncedAt, &row.CreatedBy, &row.CreatedAt, &row.UpdatedAt) == nil {
			out = append(out, mapAdminEmailTemplateRow(row))
		}
	}
	return out, nil
}

func (a *App) CompatCreateAdminEmailTemplate(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-templates-write", 30, time.Minute); err != nil {
		return nil, err
	}
	name := emailText(body, "name", 120)
	if name == "" {
		return nil, BadRequest("Template name is required.")
	}
	subject := emailText(body, "subject", 240)
	if subject == "" {
		return nil, BadRequest("Email subject is required.")
	}
	bodyText, err := validateEmailBody(emailText(body, "body", 60000))
	if err != nil {
		return nil, err
	}
	if bodyText == "" {
		return nil, BadRequest("Email body is required.")
	}
	now := isoValue(compatNow())
	templateID := "tpl_" + id.New()
	_, insertErr := a.DB.Exec(ctx, `
		INSERT INTO admin_email_templates (id, name, description, subject, preview_text, from_name, from_email, reply_to_email, body, category, is_seeded, created_by, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,FALSE,$11,$12,$12)`,
		templateID, name, emailText(body, "description", 500), subject, emailText(body, "previewText", 300),
		emailText(body, "fromName", 120), emailText(body, "fromEmail", 200), emailText(body, "replyToEmail", 200),
		bodyText, emailText(body, "category", 60), actor.Email, now)
	if insertErr != nil {
		return nil, insertErr
	}
	row, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil || row == nil {
		return nil, BadRequest("Could not create the email template.")
	}
	a.adminAudit(ctx, actor, "admin.email.template.create", "admin_email_template", templateID, "success", map[string]any{"name": name, "subject": subject, "category": row.Category})
	return mapAdminEmailTemplateRow(*row), nil
}

func (a *App) CompatUpdateAdminEmailTemplate(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-templates-write", 30, time.Minute); err != nil {
		return nil, err
	}
	templateID := emailText(body, "templateId", 120)
	if templateID == "" {
		templateID = emailText(body, "id", 120)
	}
	if templateID == "" {
		return nil, BadRequest("Template id is required.")
	}
	existing, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, BadRequest("Email template not found.")
	}
	updates := map[string]any{}
	allowed := map[string]int{"name": 120, "description": 500, "subject": 240, "previewText": 300, "fromName": 120, "fromEmail": 200, "replyToEmail": 200, "category": 60}
	for key, max := range allowed {
		if _, present := body[key]; present {
			value := emailText(body, key, max)
			if (key == "name" || key == "subject") && value == "" {
				if key == "name" {
					return nil, BadRequest("Template name is required.")
				}
				return nil, BadRequest("Email subject is required.")
			}
			updates[key] = value
		}
	}
	if _, present := body["body"]; present {
		value, err := validateEmailBody(emailText(body, "body", 60000))
		if err != nil {
			return nil, err
		}
		if value == "" {
			return nil, BadRequest("Email body is required.")
		}
		updates["body"] = value
	}
	if len(updates) == 0 {
		return nil, BadRequest("No template fields to update.")
	}
	sets := []string{"updated_at = $1"}
	args := []any{isoValue(compatNow())}
	order := []string{"name", "description", "subject", "previewText", "fromName", "fromEmail", "replyToEmail", "body", "category"}
	for _, key := range order {
		if value, ok := updates[key]; ok {
			args = append(args, value)
			column := map[string]string{"previewText": "preview_text", "fromName": "from_name", "fromEmail": "from_email", "replyToEmail": "reply_to_email"}[key]
			if column == "" {
				column = key
			}
			sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
		}
	}
	args = append(args, templateID)
	if _, err := a.DB.Exec(ctx, `UPDATE admin_email_templates SET `+strings.Join(sets, ", ")+fmt.Sprintf(" WHERE id = $%d", len(args)), args...); err != nil {
		return nil, err
	}
	row, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil || row == nil {
		return nil, BadRequest("Email template not found after update.")
	}
	a.adminAudit(ctx, actor, "admin.email.template.update", "admin_email_template", templateID, "success", map[string]any{"fields": len(updates), "name": row.Name, "subject": row.Subject})
	return mapAdminEmailTemplateRow(*row), nil
}

func (a *App) CompatDeleteAdminEmailTemplate(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-templates-write", 30, time.Minute); err != nil {
		return nil, err
	}
	templateID := emailText(body, "templateId", 120)
	if templateID == "" {
		templateID = emailText(body, "id", 120)
	}
	if templateID == "" {
		return nil, BadRequest("Template id is required.")
	}
	row, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, BadRequest("Email template not found.")
	}
	if _, err := a.DB.Exec(ctx, `DELETE FROM admin_email_templates WHERE id = $1`, templateID); err != nil {
		return nil, err
	}
	loopsDraftDeleted := false
	var warning any
	if row.LoopsCampaignID != nil && *row.LoopsCampaignID != "" {
		if loopsAPIKey() == "" {
			warning = "Loops is not configured; the template was deleted locally but its Loops draft campaign was left untouched."
		} else if err := a.loopsRequest(ctx, httpMethodDelete, "/v1/campaigns/"+*row.LoopsCampaignID, nil); err != nil {
			warning = "Template deleted locally, but deleting the Loops draft failed: " + err.Error()
		} else {
			loopsDraftDeleted = true
		}
	}
	a.adminAudit(ctx, actor, "admin.email.template.delete", "admin_email_template", templateID, "success", map[string]any{"name": row.Name, "loopsCampaignId": stringPtrValue(row.LoopsCampaignID), "loopsDraftDeleted": loopsDraftDeleted})
	return map[string]any{"ok": true, "deletedId": templateID, "loopsDraftDeleted": loopsDraftDeleted, "warning": warning}, nil
}

func (a *App) CompatGetMyAuditLogs(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to view audit logs")
	}
	if !a.userTeamsAccess(ctx, userID) {
		return nil, BadRequest("Forbidden: audit logs require a Teams plan")
	}
	workspaceIDs := []string{}
	rows, err := a.DB.Query(ctx, `SELECT workspace_id FROM workspace_members WHERE user_id = $1 UNION SELECT id FROM workspaces WHERE (owner_id = $1 OR creator_id = $1) AND deleted_at IS NULL`, userID)
	if err == nil {
		for rows.Next() {
			var wsID string
			if rows.Scan(&wsID) == nil && wsID != "" {
				workspaceIDs = append(workspaceIDs, wsID)
			}
		}
		rows.Close()
	}
	requestedWorkspace := optionalAdminText(body, "workspaceId", 100)
	if requestedWorkspace != nil {
		found := false
		for _, wsID := range workspaceIDs {
			if wsID == *requestedWorkspace {
				found = true
				break
			}
		}
		if !found {
			return nil, BadRequest("Forbidden: workspace is outside your account")
		}
	}
	limit := intValue(body["limit"], 50)
	if limit < 1 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	conditions := []string{}
	args := []any{userID}
	conditions = append(conditions, `(user_id = $1 OR on_behalf_of_user_id = $1 OR actor_user_id = $1)`)
	if len(workspaceIDs) > 0 {
		args = append(args, workspaceIDs)
		conditions = append(conditions, fmt.Sprintf("workspace_id = ANY($%d)", len(args)))
	}
	add := func(sql string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(sql, len(args)))
	}
	if v := optionalAdminText(body, "action", 200); v != nil {
		add("action = $%d", *v)
	}
	if v := optionalAdminText(body, "actionPrefix", 120); v != nil {
		add("action LIKE $%d", strings.ReplaceAll(strings.ReplaceAll(*v, "%", ""), "_", "")+"%")
	}
	if requestedWorkspace != nil {
		add("workspace_id = $%d", *requestedWorkspace)
	}
	if v := optionalAdminText(body, "actorUserId", 120); v != nil {
		add("actor_user_id = $%d", *v)
	}
	if v := optionalAdminText(body, "onBehalfOfUserId", 120); v != nil {
		add("on_behalf_of_user_id = $%d", *v)
	}
	if v := optionalAdminText(body, "resourceType", 80); v != nil {
		add("resource_type = $%d", *v)
	}
	if v := optionalAdminText(body, "resourceId", 200); v != nil {
		add("resource_id = $%d", *v)
	}
	if v := optionalAdminText(body, "status", 32); v != nil {
		add("status = $%d", *v)
	}
	if v := optionalAdminText(body, "source", 32); v != nil {
		add("source = $%d", *v)
	}
	before := optionalAdminText(body, "before", 64)
	beforeID := optionalAdminText(body, "beforeId", 128)
	if before != nil && beforeID != nil {
		args = append(args, *before, *before, *beforeID)
		conditions = append(conditions, fmt.Sprintf("(created_at < $%d::timestamptz OR (created_at = $%d::timestamptz AND id < $%d))", len(args)-2, len(args)-1, len(args)))
	} else if before != nil {
		add("created_at < $%d::timestamptz", *before)
	}
	args = append(args, limit+1)
	query := `SELECT id, COALESCE(workspace_id::text,''), COALESCE(user_id,''), COALESCE(actor_email,''), COALESCE(actor_user_id,''), COALESCE(actor_type,''), COALESCE(actor_id,''), COALESCE(on_behalf_of_user_id,''), action, COALESCE(resource_type,''), COALESCE(resource_id,''), COALESCE(status,'success'), COALESCE(source,''), COALESCE(method,''), COALESCE(path,''), COALESCE(ip,''), COALESCE(user_agent,''), COALESCE(metadata::text,''), created_at FROM team_audit_logs WHERE ` + strings.Join(conditions, " AND ") + fmt.Sprintf(" ORDER BY created_at DESC, id DESC LIMIT $%d", len(args))
	rows, err = a.DB.Query(ctx, query, args...)
	if err != nil {
		return map[string]any{"entries": []any{}, "nextCursor": nil, "nextCursorId": nil, "hasMore": false}, nil
	}
	defer rows.Close()
	entries := []map[string]any{}
	for rows.Next() {
		var entryID, wsID, uid, actorEmail, actorUser, actorType, actorID, onBehalf, action, resType, resID, status, source, method, path, ip, ua, metadata string
		var createdAt time.Time
		if rows.Scan(&entryID, &wsID, &uid, &actorEmail, &actorUser, &actorType, &actorID, &onBehalf, &action, &resType, &resID, &status, &source, &method, &path, &ip, &ua, &metadata, &createdAt) == nil {
			entries = append(entries, map[string]any{
				"id": entryID, "workspaceId": nullableNonEmpty(wsID), "userId": uid,
				"actorEmail": nullableNonEmpty(actorEmail), "actorUserId": nullableNonEmpty(actorUser),
				"actorType": nullableNonEmpty(actorType), "actorId": nullableNonEmpty(actorID),
				"onBehalfOfUserId": nullableNonEmpty(onBehalf), "action": action,
				"resourceType": nullableNonEmpty(resType), "resourceId": nullableNonEmpty(resID),
				"status": status, "source": nullableNonEmpty(source), "method": nullableNonEmpty(method),
				"path": nullableNonEmpty(path), "ip": nullableNonEmpty(ip), "userAgent": nullableNonEmpty(ua),
				"metadata": nullableNonEmpty(metadata), "createdAt": isoValue(createdAt),
			})
		}
	}
	hasMore := len(entries) > limit
	if hasMore {
		entries = entries[:limit]
	}
	var nextCursor, nextCursorID any
	if hasMore && len(entries) > 0 {
		last := entries[len(entries)-1]
		nextCursor = last["createdAt"]
		nextCursorID = last["id"]
	}
	return map[string]any{"entries": entries, "nextCursor": nextCursor, "nextCursorId": nextCursorID, "hasMore": hasMore}, nil
}
