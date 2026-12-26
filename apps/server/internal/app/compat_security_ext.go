package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type compatAttemptState struct {
	RetryAfterSeconds int
	AttemptsRemaining int
	LockedUntil       *string
}

const (
	unlockMaxAttempts   = 6
	unlockAttemptWindow = 5 * time.Minute
	unlockCooldown      = 2 * time.Minute
	gateTTL             = 2 * time.Hour
	gateWindowSeconds   = 7200
	codeTTL             = 10 * time.Minute
	codeResend          = 30 * time.Second
	codeMaxAttempts     = 5
)

func (a *App) lockFactors(ctx context.Context, userID string) (email string, hasTwoFactor, hasPasskey, hasMasterpass, telegramAvailable bool) {
	var emailPtr *string
	var twoFactorEnabled bool
	_ = a.DB.QueryRow(ctx, `SELECT email, COALESCE(two_factor_enabled,FALSE) FROM users WHERE id = $1`, userID).Scan(&emailPtr, &twoFactorEnabled)
	if emailPtr != nil {
		email = strings.TrimSpace(*emailPtr)
	}
	var tfVerifiedCount, tfTotal int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FILTER (WHERE verified <> FALSE), COUNT(*) FROM two_factor WHERE user_id = $1`, userID).Scan(&tfVerifiedCount, &tfTotal)
	if tfVerifiedCount > 0 {
		hasTwoFactor = twoFactorEnabled
	}
	disabledPasskeys := map[string]bool{}
	keychainAuthPasskey := false
	rows, err := a.DB.Query(ctx, `SELECT COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1`, userID)
	if err == nil {
		for rows.Next() {
			var account, nonce, metadata string
			if rows.Scan(&account, &nonce, &metadata) == nil {
				parsed := parsePasskeyMetaRow(account, nonce, metadata)
				if parsed.CredentialID != "" {
					if !parsed.AuthPasskey {
						disabledPasskeys[parsed.CredentialID] = true
					} else {
						keychainAuthPasskey = true
					}
				}
			}
		}
		rows.Close()
	}
	hasPasskey = keychainAuthPasskey
	if !hasPasskey {
		baRows, err := a.DB.Query(ctx, `SELECT credential_id FROM passkey WHERE user_id = $1`, userID)
		if err == nil {
			for baRows.Next() {
				var cred string
				if baRows.Scan(&cred) == nil && cred != "" && !disabledPasskeys[cred] {
					hasPasskey = true
					break
				}
			}
			baRows.Close()
		}
	}
	if !hasPasskey {
		// Keychain-only passkeys marked auth also count.
		rows2, err := a.DB.Query(ctx, `SELECT COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1 AND type = 'passkey'`, userID)
		if err == nil {
			for rows2.Next() {
				var account, nonce, metadata string
				if rows2.Scan(&account, &nonce, &metadata) == nil {
					parsed := parsePasskeyMetaRow(account, nonce, metadata)
					if parsed.CredentialID != "" && parsed.AuthPasskey {
						hasPasskey = true
						break
					}
				}
			}
			rows2.Close()
		}
	}
	var passwordRows int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM keychain WHERE user_id = $1 AND type = 'password'`, userID).Scan(&passwordRows)
	hasMasterpass = passwordRows > 0
	var telegram int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM telegram_connections WHERE id = $1 AND is_verified = TRUE`, userID).Scan(&telegram)
	telegramAvailable = telegram > 0
	return
}

func maskEmailAddress(email string) any {
	if email == "" {
		return nil
	}
	parts := strings.SplitN(email, "@", 2)
	if len(parts) != 2 {
		return nil
	}
	local := parts[0]
	visible := local
	if len(visible) > 2 {
		visible = visible[:2]
	}
	masked := visible + strings.Repeat("*", maxInt(1, len(local)-len(visible)))
	return masked + "@" + parts[1]
}

func attemptBlockedError(attempt compatAttemptState) map[string]any {
	return map[string]any{
		"ok": false, "error": "Too many attempts. Try again in " + itoaCompat(attempt.RetryAfterSeconds) + " seconds.",
		"retryAfterSeconds": attempt.RetryAfterSeconds, "attemptsRemaining": attempt.AttemptsRemaining,
	}
}

func itoaCompat(value int) string {
	if value == 0 {
		return "0"
	}
	neg := value < 0
	if neg {
		value = -value
	}
	buf := []byte{}
	for value > 0 {
		buf = append([]byte{byte('0' + value%10)}, buf...)
		value /= 10
	}
	if neg {
		buf = append([]byte{'-'}, buf...)
	}
	return string(buf)
}

func (a *App) loadLockAttempt(ctx context.Context, userID string, locked bool) compatAttemptState {
	if !locked {
		return compatAttemptState{AttemptsRemaining: unlockMaxAttempts}
	}
	var failed int
	var windowStart, lockedUntil *string
	err := a.DB.QueryRow(ctx, `SELECT COALESCE(failed_attempts,0), attempt_window_started_at::text, locked_until::text FROM account_lockdowns WHERE user_id = $1`, userID).Scan(&failed, &windowStart, &lockedUntil)
	if err != nil {
		return compatAttemptState{AttemptsRemaining: unlockMaxAttempts}
	}
	now := time.Now()
	if lockedUntil != nil && *lockedUntil != "" {
		if until, ok := parseISO(*lockedUntil); ok && until.After(now) {
			seconds := int(time.Until(*until).Seconds())
			if seconds < 1 {
				seconds = 1
			}
			return compatAttemptState{RetryAfterSeconds: seconds, AttemptsRemaining: 0, LockedUntil: lockedUntil}
		}
	}
	inWindow := false
	if windowStart != nil && *windowStart != "" {
		if started, ok := parseISO(*windowStart); ok && now.Sub(*started) < unlockAttemptWindow {
			inWindow = true
		}
	}
	if !inWindow {
		failed = 0
	}
	return compatAttemptState{AttemptsRemaining: maxInt(0, unlockMaxAttempts-failed)}
}

func (a *App) registerLockFailure(ctx context.Context, userID string, locked bool) compatAttemptState {
	if !locked {
		return compatAttemptState{AttemptsRemaining: unlockMaxAttempts}
	}
	now := time.Now()
	nowISO := isoValue(now)
	var existing int
	var failed int
	var windowStart, lockedUntil *string
	err := a.DB.QueryRow(ctx, `SELECT COUNT(*), COALESCE(MAX(failed_attempts),0), MAX(attempt_window_started_at)::text, MAX(locked_until)::text FROM account_lockdowns WHERE user_id = $1`, userID).Scan(&existing, &failed, &windowStart, &lockedUntil)
	_ = err
	if existing == 0 {
		return compatAttemptState{AttemptsRemaining: unlockMaxAttempts - 1}
	}
	inWindow := false
	if windowStart != nil && *windowStart != "" {
		if started, ok := parseISO(*windowStart); ok && now.Sub(*started) < unlockAttemptWindow {
			inWindow = true
		}
	}
	if !inWindow {
		failed = 0
		windowStart = &nowISO
	}
	failed++
	if failed >= unlockMaxAttempts {
		until := now.Add(unlockCooldown)
		untilISO := isoValue(until)
		_, _ = a.DB.Exec(ctx, `UPDATE account_lockdowns SET failed_attempts = 0, attempt_window_started_at = NULL, locked_until = $2, updated_at = $3 WHERE user_id = $1`, userID, untilISO, nowISO)
		return compatAttemptState{RetryAfterSeconds: int(unlockCooldown.Seconds()), AttemptsRemaining: 0, LockedUntil: &untilISO}
	}
	if windowStart == nil {
		windowStart = &nowISO
	}
	_, _ = a.DB.Exec(ctx, `UPDATE account_lockdowns SET failed_attempts = $2, attempt_window_started_at = $3, locked_until = NULL, updated_at = $4 WHERE user_id = $1`, userID, failed, *windowStart, nowISO)
	return compatAttemptState{AttemptsRemaining: maxInt(0, unlockMaxAttempts-failed)}
}

func (a *App) resetLockFailures(ctx context.Context, userID string) {
	_, _ = a.DB.Exec(ctx, `UPDATE account_lockdowns SET failed_attempts = 0, attempt_window_started_at = NULL, locked_until = NULL, updated_at = $2 WHERE user_id = $1`, userID, isoValue(compatNow()))
}

func (a *App) isAccountLocked(ctx context.Context, userID string) bool {
	var count int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM account_lockdowns WHERE user_id = $1`, userID).Scan(&count)
	return count > 0
}

func (a *App) revokeAccountCredentials(ctx context.Context, userID, keepSessionID string) {
	now := compatNow()
	if keepSessionID != "" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1 AND id <> $2`, userID, keepSessionID)
	} else {
		_, _ = a.DB.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1`, userID)
	}
	_, _ = a.DB.Exec(ctx, `UPDATE personal_access_tokens SET status = 'revoked', revoked_at = COALESCE(revoked_at, $2) WHERE user_id = $1 AND status = 'active'`, userID, now)
	_, _ = a.DB.Exec(ctx, `UPDATE token_grants SET revoked_at = COALESCE(revoked_at, $2) WHERE owner_id = $1`, userID, isoValue(now))
	_, _ = a.DB.Exec(ctx, `UPDATE oauth_access_token SET revoked = $2 WHERE user_id = $1`, userID, now.UnixMilli())
	_, _ = a.DB.Exec(ctx, `UPDATE oauth_refresh_token SET revoked = $2 WHERE user_id = $1`, userID, now.UnixMilli())
	_, _ = a.DB.Exec(ctx, `DELETE FROM oauth_consent WHERE user_id = $1`, userID)
	_, _ = a.DB.Exec(ctx, `UPDATE pairing_requests SET status = 'revoked', updated_at = $2 WHERE user_id = $1 AND status = 'pending'`, userID, isoValue(now))
}

func (a *App) CompatGetAccountLockdownStatus(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return map[string]any{
			"authenticated": false, "locked": false, "lockedAt": nil,
			"factors":         map[string]any{"twoFactor": false, "passkey": false, "masterpass": false, "emailCode": false},
			"preferredMethod": nil, "email": nil, "telegramAvailable": false,
			"attemptsRemaining": 0, "retryAfterSeconds": 0, "lockedUntil": nil,
		}, nil
	}
	locked := a.isAccountLocked(ctx, userID)
	var lockedAt *string
	_ = a.DB.QueryRow(ctx, `SELECT locked_at::text FROM account_lockdowns WHERE user_id = $1`, userID).Scan(&lockedAt)
	email, hasTwo, hasPass, hasMaster, telegram := a.lockFactors(ctx, userID)
	factors := map[string]any{
		"twoFactor": hasTwo, "passkey": hasPass, "masterpass": hasMaster, "emailCode": email != "",
	}
	var preferred any
	if locked {
		switch {
		case hasTwo:
			preferred = "two_factor"
		case hasPass:
			preferred = "passkey"
		case hasMaster:
			preferred = "masterpass"
		case email != "":
			preferred = "email_code"
		}
	}
	attempt := a.loadLockAttempt(ctx, userID, locked)
	return map[string]any{
		"authenticated": true, "locked": locked, "lockedAt": nullableNonEmpty(stringPtrValueString(lockedAt)),
		"factors": factors, "preferredMethod": preferred, "email": maskEmailAddress(email),
		"telegramAvailable": telegram, "attemptsRemaining": attempt.AttemptsRemaining,
		"retryAfterSeconds": attempt.RetryAfterSeconds, "lockedUntil": nullableNonEmpty(stringPtrValueString(attempt.LockedUntil)),
	}, nil
}

func (a *App) CompatActivateAccountLockdown(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	sessionID := RequestMetaFromContext(ctx).SessionID
	var existing string
	if err := a.DB.QueryRow(ctx, `SELECT locked_at::text FROM account_lockdowns WHERE user_id = $1`, userID).Scan(&existing); err == nil && existing != "" {
		return map[string]any{"ok": true, "lockedAt": existing}, nil
	}
	a.revokeAccountCredentials(ctx, userID, sessionID)
	lockedAt := isoValue(compatNow())
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO account_lockdowns (user_id, locked_at, locked_by_session_id, failed_attempts, updated_at)
		VALUES ($1,$2,$3,0,$2)
		ON CONFLICT (user_id) DO NOTHING`, userID, lockedAt, nullableString(sessionID)); err != nil {
		return nil, err
	}
	a.auditBy(ctx, userID, "security.lockdown.enabled", "account", userID, map[string]any{"keptSessionId": sessionID})
	return map[string]any{"ok": true, "lockedAt": lockedAt}, nil
}

func (a *App) completeLockdownUnlock(ctx context.Context, userID, method string) map[string]any {
	sessionID := RequestMetaFromContext(ctx).SessionID
	a.revokeAccountCredentials(ctx, userID, sessionID)
	_, _ = a.DB.Exec(ctx, `DELETE FROM account_lockdowns WHERE user_id = $1`, userID)
	a.resetLockFailures(ctx, userID)
	a.auditBy(ctx, userID, "security.lockdown.unlocked", "account", userID, map[string]any{"method": method})
	return map[string]any{"ok": true}
}

func (a *App) CompatGetLockdownPasskeyOptions(ctx context.Context, userID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	if !a.isAccountLocked(ctx, userID) {
		return map[string]any{"success": false, "error": "Account is not locked."}, nil
	}
	attempt := a.loadLockAttempt(ctx, userID, true)
	if attempt.RetryAfterSeconds > 0 {
		return map[string]any{"success": false, "error": "Too many attempts. Try again in " + itoaCompat(attempt.RetryAfterSeconds) + " seconds.", "retryAfterSeconds": attempt.RetryAfterSeconds}, nil
	}
	return a.CompatGetPasskeyLoginOptionsAuth(ctx, userID)
}

func (a *App) CompatVerifyLockdownTwoFactor(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	if !a.isAccountLocked(ctx, userID) {
		return map[string]any{"ok": true}, nil
	}
	attempt := a.loadLockAttempt(ctx, userID, true)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	code := strings.TrimSpace(stringValue(body["code"], 0))
	if code == "" {
		return map[string]any{"ok": false, "error": "Enter your verification code."}, nil
	}
	mode := "totp"
	if stringValue(body["mode"], 0) == "backup" {
		mode = "backup"
	}
	if !a.verifyTwoFactorCode(ctx, userID, code, mode) {
		failed := a.registerLockFailure(ctx, userID, true)
		if failed.RetryAfterSeconds > 0 {
			result := attemptBlockedError(failed)
			delete(result, "ok")
			result["ok"] = false
			return result, nil
		}
		return map[string]any{"ok": false, "error": "That code was not valid. Try again.", "attemptsRemaining": failed.AttemptsRemaining, "retryAfterSeconds": 0}, nil
	}
	return a.completeLockdownUnlock(ctx, userID, "two_factor"), nil
}

func (a *App) CompatVerifyLockdownPasskey(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	if !a.isAccountLocked(ctx, userID) {
		return map[string]any{"ok": true}, nil
	}
	attempt := a.loadLockAttempt(ctx, userID, true)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	authResp, _ := body["authResp"].(map[string]any)
	if _, _, err := a.verifyPasskeyForUser(ctx, userID, authResp, stringValue(body["challengeToken"], 0)); err != nil {
		failed := a.registerLockFailure(ctx, userID, true)
		if failed.RetryAfterSeconds > 0 {
			result := attemptBlockedError(failed)
			result["error"] = "Too many attempts. Try again in " + itoaCompat(failed.RetryAfterSeconds) + " seconds."
			return result, nil
		}
		return map[string]any{"ok": false, "error": err.Error(), "attemptsRemaining": failed.AttemptsRemaining, "retryAfterSeconds": 0}, nil
	}
	return a.completeLockdownUnlock(ctx, userID, "passkey"), nil
}

func (a *App) CompatVerifyLockdownMasterpass(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	if !a.isAccountLocked(ctx, userID) {
		return map[string]any{"ok": true}, nil
	}
	attempt := a.loadLockAttempt(ctx, userID, true)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	password := stringValue(body["password"], 0)
	if password == "" {
		return map[string]any{"ok": false, "error": "Enter your master password."}, nil
	}
	if !a.verifyMasterpass(ctx, userID, password) {
		failed := a.registerLockFailure(ctx, userID, true)
		if failed.RetryAfterSeconds > 0 {
			result := attemptBlockedError(failed)
			result["error"] = "Too many attempts. Try again in " + itoaCompat(failed.RetryAfterSeconds) + " seconds."
			return result, nil
		}
		return map[string]any{"ok": false, "error": "That master password was not correct.", "attemptsRemaining": failed.AttemptsRemaining, "retryAfterSeconds": 0}, nil
	}
	return a.completeLockdownUnlock(ctx, userID, "masterpass"), nil
}

// ---- Verification codes ----

func compatCodeSecret(scope string) string {
	if secret := strings.TrimSpace(os.Getenv("BETTER_AUTH_SECRET")); secret != "" {
		return secret
	}
	if scope == "lockdown" {
		return "kylrix-lockdown-code-fallback"
	}
	return "kylrix-authorize-gate-code-fallback"
}

func compatCodeHash(scope, userID, sessionID, code string) string {
	material := userID + ":" + code
	if scope == "authorize_gate" {
		material = userID + ":" + sessionID + ":" + code
	}
	mac := hmac.New(sha256.New, []byte(compatCodeSecret(scope)))
	mac.Write([]byte(material))
	return hex.EncodeToString(mac.Sum(nil))
}

func (a *App) sendTelegramNotification(ctx context.Context, userID, text string) bool {
	token := telegramBotToken()
	if token == "" {
		return false
	}
	var chatID string
	var verified bool
	err := a.DB.QueryRow(ctx, `SELECT COALESCE(tg_chat_id,''), COALESCE(is_verified,FALSE) FROM telegram_connections WHERE id = $1 LIMIT 1`, userID).Scan(&chatID, &verified)
	if err != nil || !verified || strings.TrimSpace(chatID) == "" {
		return false
	}
	payload, _ := json.Marshal(map[string]any{"chat_id": chatID, "text": text, "parse_mode": "HTML", "disable_web_page_preview": true})
	client := &http.Client{Timeout: 10 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+token+"/sendMessage", strings.NewReader(string(payload)))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	var result map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&result)
	return resp.StatusCode >= 200 && resp.StatusCode < 300 && boolValue(result["ok"])
}

func (a *App) sendLoopsCodeEmail(ctx context.Context, to, template, subject, title, bodyText, code, codeLabel, expiryNote, recipientName string) (bool, string) {
	apiKey := strings.TrimSpace(os.Getenv("LOOPS_API"))
	if apiKey == "" {
		apiKey = strings.TrimSpace(os.Getenv("LOOPS_API_KEY"))
	}
	if apiKey == "" {
		return false, "LOOPS_API is not configured"
	}
	if strings.TrimSpace(to) == "" {
		return false, "No email recipient provided"
	}
	templateIDs := map[string]string{
		"notification": "cmxuj6d4s0jhq01b6uk0z4703", "loginCode": "cmxusv0en0mlk0kyedag4wrxc",
		"passwordReset": "cmxusv47r0mup0k1hsxkcdc8b", "twoFactor": "cmxusv7w40mv10kzvw32k4e0b",
		"accountUnlock": "cmxusvbkt0n0z0kzv6at6hw4z",
	}
	envKeys := map[string]string{
		"notification": "LOOPS_NOTIFICATION_TEMPLATE_ID", "loginCode": "LOOPS_LOGIN_TEMPLATE_ID",
		"passwordReset": "LOOPS_PASSWORD_RESET_TEMPLATE_ID", "twoFactor": "LOOPS_TWO_FACTOR_TEMPLATE_ID",
		"accountUnlock": "LOOPS_ACCOUNT_UNLOCK_TEMPLATE_ID",
	}
	transactionalID := templateIDs[template]
	if envKey := envKeys[template]; envKey != "" {
		if value := strings.TrimSpace(os.Getenv(envKey)); value != "" {
			transactionalID = value
		}
	}
	if recipientName == "" {
		recipientName = strings.SplitN(to, "@", 2)[0]
	}
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("BETTER_AUTH_URL")), "/")
	if baseURL == "" {
		baseURL = strings.TrimRight(strings.TrimSpace(os.Getenv("NEXT_PUBLIC_APP_URL")), "/")
	}
	if baseURL == "" {
		baseURL = "https://kylrix.tech"
	}
	payload := map[string]any{
		"email": to, "transactionalId": transactionalID, "addToAudience": false,
		"dataVariables": map[string]any{
			"subject": subject, "previewText": bodyText, "fromName": "Kylrix", "eyebrow": "KYLRIX ACCOUNT",
			"title": title, "recipientName": recipientName, "ctaText": "Review security settings",
			"ctaUrl": baseURL + "/settings?tab=security", "footerLabel": "Kylrix will never ask you for this code.",
			"body": bodyText, "code": code, "codeLabel": codeLabel, "expiryNote": expiryNote,
		},
	}
	raw, _ := json.Marshal(payload)
	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://app.loops.so/api/v1/transactional", strings.NewReader(string(raw)))
	if err != nil {
		return false, "Email delivery failed"
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Idempotency-Key", id.New())
	resp, err := client.Do(req)
	if err != nil {
		return false, "Email delivery failed"
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<18))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var parsed map[string]any
		if json.Unmarshal(respBody, &parsed) == nil {
			if message := stringValue(parsed["message"], 0); message != "" {
				return false, message
			}
		}
		return false, "Email delivery failed"
	}
	return true, ""
}

func (a *App) loadStoredCode(ctx context.Context, scope, userID, sessionID string) (map[string]any, error) {
	identifier := userID
	if scope == "authorize_gate" {
		identifier = userID + ":" + sessionID
	}
	var raw string
	err := a.DB.QueryRow(ctx, `SELECT code_hash FROM compat_verification_codes WHERE user_id = $1 AND scope = $2 AND identifier = $3 AND consumed_at IS NULL LIMIT 1`, userID, scope, identifier).Scan(&raw)
	if err != nil {
		return nil, err
	}
	var stored map[string]any
	if json.Unmarshal([]byte(raw), &stored) != nil {
		return nil, errors.New("invalid stored code")
	}
	return stored, nil
}

func (a *App) storeCode(ctx context.Context, scope, userID, sessionID, channel, hash string, sentAt int64, expiresAt int64, attempts int) error {
	identifier := userID
	if scope == "authorize_gate" {
		identifier = userID + ":" + sessionID
	}
	stored := map[string]any{"hash": hash, "sentAt": sentAt, "expiresAt": expiresAt, "channel": channel, "attempts": attempts}
	encoded, _ := json.Marshal(stored)
	now := compatNow()
	_, _ = a.DB.Exec(ctx, `DELETE FROM compat_verification_codes WHERE user_id = $1 AND scope = $2 AND identifier = $3`, userID, scope, identifier)
	_, err := a.DB.Exec(ctx, `
		INSERT INTO compat_verification_codes (id, user_id, session_id, scope, identifier, code_hash, method, attempts, max_attempts, expires_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
		id.New(), userID, nullableString(sessionID), scope, identifier, string(encoded), channel, attempts, codeMaxAttempts, time.UnixMilli(expiresAt), now)
	return err
}

func (a *App) deleteCode(ctx context.Context, scope, userID, sessionID string) {
	identifier := userID
	if scope == "authorize_gate" {
		identifier = userID + ":" + sessionID
	}
	_, _ = a.DB.Exec(ctx, `DELETE FROM compat_verification_codes WHERE user_id = $1 AND scope = $2 AND identifier = $3`, userID, scope, identifier)
}

func (a *App) requestVerificationCode(ctx context.Context, scope, userID, sessionID string, body map[string]any) (map[string]any, error) {
	channelInput := strings.TrimSpace(stringValue(body["channel"], 0))
	if channelInput != "telegram" && channelInput != "email" {
		channelInput = "auto"
	}
	email, _, _, _, telegramAvailable := a.lockFactors(ctx, userID)
	if scope == "lockdown" && !a.isAccountLocked(ctx, userID) {
		return map[string]any{"ok": false, "error": "Account is not locked."}, nil
	}
	if scope == "lockdown" && email == "" {
		return map[string]any{"ok": false, "error": "No email address is available on this account."}, nil
	}
	if stored, err := a.loadStoredCode(ctx, scope, userID, sessionID); err == nil {
		if sentAt, ok := queryFloat(stored, "sentAt"); ok {
			nowMs := time.Now().UnixMilli()
			if elapsed := nowMs - int64(sentAt); elapsed < int64(codeResend.Milliseconds()) {
				retry := int((int64(codeResend.Milliseconds()) - elapsed + 999) / 1000)
				return map[string]any{"ok": false, "error": "Wait " + itoaCompat(retry) + " seconds before requesting another code.", "retryAfterSeconds": retry}, nil
			}
		}
	}
	if channelInput == "telegram" && !telegramAvailable {
		return map[string]any{"ok": false, "error": "Telegram is not connected for this account. Use email instead."}, nil
	}
	if channelInput == "email" && email == "" {
		return map[string]any{"ok": false, "error": "No email address is available on this account."}, nil
	}
	chosen := "email"
	if channelInput == "telegram" {
		chosen = "telegram"
	} else if channelInput == "auto" && telegramAvailable {
		chosen = "telegram"
	}
	if chosen == "email" && email == "" {
		return map[string]any{"ok": false, "error": "No verification method is available on this account."}, nil
	}
	code, err := randomDigits(6)
	if err != nil {
		return nil, err
	}
	delivered := false
	if chosen == "telegram" {
		text := "🔐 <b>Kylrix authorization code</b>\n\nYour code is <code>" + code + "</code>\n\nIt expires in 10 minutes. Never share it with anyone."
		if scope == "lockdown" {
			text = "🔐 <b>Kylrix unlock code</b>\n\nYour code is <code>" + code + "</code>\n\nIt expires in 10 minutes. Never share it with anyone."
		}
		delivered = a.sendTelegramNotification(ctx, userID, text)
		if !delivered && channelInput == "auto" && email != "" {
			chosen = "email"
		} else if !delivered {
			return map[string]any{"ok": false, "error": "Could not deliver the code to Telegram. Try email instead."}, nil
		}
	}
	if !delivered && chosen == "email" {
		recipientName := ""
		if user, err := a.Auth.GetUser(ctx, userID); err == nil {
			recipientName = user.Name
		}
		template := "twoFactor"
		subject := "Your Kylrix authorization code"
		title := "Confirm client authorization"
		bodyText := "Enter this one-time code to confirm that you are authorizing a client to access your Kylrix account."
		codeLabel := "AUTHORIZATION CODE"
		expiryNote := "This code expires in 10 minutes. If you did not try to authorize a client, ignore this message."
		if scope == "lockdown" {
			template = "accountUnlock"
			subject = "Your Kylrix unlock code"
			title = "Unlock your Kylrix account"
			bodyText = "Enter this one-time code to unlock your Kylrix account."
			codeLabel = "UNLOCK CODE"
			expiryNote = "This code expires in 10 minutes. If you did not request an account unlock, ignore this message."
		}
		ok, errMsg := a.sendLoopsCodeEmail(ctx, email, template, subject, title, bodyText, code, codeLabel, expiryNote, recipientName)
		if !ok {
			if scope == "lockdown" {
				return map[string]any{"ok": false, "error": errMsg}, nil
			}
			return map[string]any{"ok": false, "error": "Could not send the authorization code by email."}, nil
		}
	}
	sentAt := time.Now().UnixMilli()
	expiresAt := sentAt + codeTTL.Milliseconds()
	if err := a.storeCode(ctx, scope, userID, sessionID, chosen, compatCodeHash(scope, userID, sessionID, code), sentAt, expiresAt, 0); err != nil {
		return nil, err
	}
	result := map[string]any{"ok": true, "channel": chosen, "error": nil, "retryAfterSeconds": 30}
	if scope == "authorize_gate" {
		result["expiresInSeconds"] = 600
	}
	return result, nil
}

func (a *App) verifyStoredCode(ctx context.Context, scope, userID, sessionID, code string) (channel string, ok bool, errMsg string, retryAfter int) {
	stored, err := a.loadStoredCode(ctx, scope, userID, sessionID)
	if err != nil {
		return "", false, "That code expired. Request a new one.", 0
	}
	expiresAt, _ := queryFloat(stored, "expiresAt")
	nowMs := time.Now().UnixMilli()
	if int64(expiresAt) <= nowMs {
		return "", false, "That code expired. Request a new one.", 0
	}
	attempts := intValue(stored["attempts"], 0)
	if attempts >= codeMaxAttempts {
		return "", false, "Too many attempts for this code. Request a new one.", 0
	}
	expected, _ := hex.DecodeString(stringValue(stored["hash"], 0))
	actual, _ := hex.DecodeString(compatCodeHash(scope, userID, sessionID, code))
	if len(expected) == 0 || len(expected) != len(actual) || subtle.ConstantTimeCompare(expected, actual) != 1 {
		stored["attempts"] = attempts + 1
		sentAt, _ := queryFloat(stored, "sentAt")
		channelValue := stringValue(stored["channel"], 0)
		_ = a.storeCode(ctx, scope, userID, sessionID, channelValue, stringValue(stored["hash"], 0), int64(sentAt), int64(expiresAt), attempts+1)
		return "", false, "That code was not valid. Try again.", 0
	}
	return stringValue(stored["channel"], 0), true, "", 0
}

func (a *App) CompatRequestLockdownEmailCode(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	return a.requestVerificationCode(ctx, "lockdown", userID, "", body)
}

func (a *App) CompatVerifyLockdownEmailCode(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to manage lockdown.")
	}
	if !a.isAccountLocked(ctx, userID) {
		return map[string]any{"ok": true}, nil
	}
	attempt := a.loadLockAttempt(ctx, userID, true)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	code := strings.ReplaceAll(strings.ReplaceAll(strings.TrimSpace(stringValue(body["code"], 0)), " ", ""), "\t", "")
	if code == "" {
		return map[string]any{"ok": false, "error": "Enter the code we sent you."}, nil
	}
	_, ok, errMsg, _ := a.verifyStoredCode(ctx, "lockdown", userID, "", code)
	if !ok {
		failed := a.registerLockFailure(ctx, userID, true)
		if failed.RetryAfterSeconds > 0 {
			result := attemptBlockedError(failed)
			result["error"] = "Too many attempts. Try again in " + itoaCompat(failed.RetryAfterSeconds) + " seconds."
			return result, nil
		}
		return map[string]any{"ok": false, "error": errMsg, "attemptsRemaining": failed.AttemptsRemaining, "retryAfterSeconds": 0}, nil
	}
	a.deleteCode(ctx, "lockdown", userID, "")
	a.resetLockFailures(ctx, userID)
	return a.completeLockdownUnlock(ctx, userID, "email_code"), nil
}

// ---- Authorize gate ----

func gateID(userID, sessionID string) string {
	return userID + ":" + sessionID
}

func (a *App) loadGateRow(ctx context.Context, userID, sessionID string) (verifiedAt, expiresAt, method *string, failed int, windowStart, lockedUntil *string, exists bool) {
	var v, e, m *string
	err := a.DB.QueryRow(ctx, `
		SELECT verified_at, expires_at, method, COALESCE(failed_attempts,0),
		       attempt_window_started_at, locked_until
		FROM authorize_gate_verifications WHERE user_id = $1 AND session_id = $2 LIMIT 1`, userID, sessionID).
		Scan(&v, &e, &m, &failed, &windowStart, &lockedUntil)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, nil, 0, nil, nil, false
	}
	if err != nil {
		return nil, nil, nil, 0, nil, nil, false
	}
	return v, e, m, failed, windowStart, lockedUntil, true
}

func (a *App) loadGateAttempt(ctx context.Context, userID, sessionID string) compatAttemptState {
	_, _, _, failed, windowStart, lockedUntil, exists := a.loadGateRow(ctx, userID, sessionID)
	if !exists {
		return compatAttemptState{AttemptsRemaining: unlockMaxAttempts}
	}
	now := time.Now()
	if lockedUntil != nil && *lockedUntil != "" {
		if until, ok := parseISO(*lockedUntil); ok && until.After(now) {
			seconds := int(time.Until(*until).Seconds())
			if seconds < 1 {
				seconds = 1
			}
			return compatAttemptState{RetryAfterSeconds: seconds, AttemptsRemaining: 0, LockedUntil: lockedUntil}
		}
	}
	inWindow := false
	if windowStart != nil && *windowStart != "" {
		if started, ok := parseISO(*windowStart); ok && now.Sub(*started) < unlockAttemptWindow {
			inWindow = true
		}
	}
	if !inWindow {
		failed = 0
	}
	return compatAttemptState{AttemptsRemaining: maxInt(0, unlockMaxAttempts-failed)}
}

func (a *App) registerGateFailure(ctx context.Context, userID, sessionID string) compatAttemptState {
	_, _, _, failed, windowStart, _, exists := a.loadGateRow(ctx, userID, sessionID)
	now := time.Now()
	nowISO := isoValue(now)
	untilISO := ""
	inWindow := false
	if windowStart != nil && *windowStart != "" {
		if started, ok := parseISO(*windowStart); ok && now.Sub(*started) < unlockAttemptWindow {
			inWindow = true
		}
	}
	if !inWindow {
		failed = 0
		windowStart = &nowISO
	}
	failed++
	if failed >= unlockMaxAttempts {
		until := now.Add(unlockCooldown)
		value := isoValue(until)
		untilISO = value
		failed = 0
		windowStart = nil
	}
	if !exists {
		_, _ = a.DB.Exec(ctx, `
			INSERT INTO authorize_gate_verifications (id, user_id, session_id, failed_attempts, attempt_window_started_at, locked_until, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id, session_id) DO NOTHING`,
			gateID(userID, sessionID), userID, sessionID, failed, windowStart, nullableString(untilISO), nowISO)
	} else {
		_, _ = a.DB.Exec(ctx, `UPDATE authorize_gate_verifications SET failed_attempts = $3, attempt_window_started_at = $4, locked_until = $5, updated_at = $6 WHERE user_id = $1 AND session_id = $2`,
			userID, sessionID, failed, windowStart, nullableString(untilISO), nowISO)
	}
	if untilISO != "" {
		return compatAttemptState{RetryAfterSeconds: int(unlockCooldown.Seconds()), AttemptsRemaining: 0, LockedUntil: &untilISO}
	}
	return compatAttemptState{AttemptsRemaining: maxInt(0, unlockMaxAttempts-failed)}
}

func (a *App) markGateVerified(ctx context.Context, userID, sessionID, method string) (string, string) {
	now := time.Now()
	verifiedAt := isoValue(now)
	expiresAt := isoValue(now.Add(gateTTL))
	_, _ = a.DB.Exec(ctx, `
		INSERT INTO authorize_gate_verifications (id, user_id, session_id, verified_at, expires_at, method, failed_attempts, attempt_window_started_at, locked_until, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,0,NULL,NULL,$4)
		ON CONFLICT (user_id, session_id) DO UPDATE SET verified_at = EXCLUDED.verified_at, expires_at = EXCLUDED.expires_at,
			method = EXCLUDED.method, failed_attempts = 0, attempt_window_started_at = NULL, locked_until = NULL, updated_at = EXCLUDED.updated_at`,
		gateID(userID, sessionID), userID, sessionID, verifiedAt, expiresAt, method)
	a.auditBy(ctx, userID, "security.authorize_gate.verified", "account", userID, map[string]any{"method": method, "verifiedAt": verifiedAt, "expiresAt": expiresAt})
	return verifiedAt, expiresAt
}

func (a *App) CompatGetAuthorizeGateStatus(ctx context.Context, userID string) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return map[string]any{
			"authenticated": false, "fresh": false, "verifiedAt": nil, "expiresAt": nil, "method": nil,
			"windowSeconds": gateWindowSeconds,
			"factors":       map[string]any{"passkey": false, "masterpass": false, "twoFactor": false, "telegramCode": false, "emailCode": false},
			"email":         nil, "attemptsRemaining": 0, "retryAfterSeconds": 0, "lockedUntil": nil,
		}, nil
	}
	email, hasTwo, hasPass, hasMaster, telegram := a.lockFactors(ctx, userID)
	verifiedAt, expiresAt, method, _, _, _, exists := a.loadGateRow(ctx, userID, sessionID)
	fresh := false
	if exists && expiresAt != nil && *expiresAt != "" {
		if parsed, ok := parseISO(*expiresAt); ok && parsed.After(time.Now()) {
			fresh = true
		}
	}
	var methodValue any
	if fresh && method != nil {
		methodValue = *method
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	return map[string]any{
		"authenticated": true, "fresh": fresh, "verifiedAt": nullableNonEmpty(stringPtrValueString(verifiedAt)),
		"expiresAt": nullableNonEmpty(stringPtrValueString(expiresAt)), "method": methodValue,
		"windowSeconds": gateWindowSeconds,
		"factors": map[string]any{
			"passkey": hasPass, "masterpass": hasMaster, "twoFactor": hasTwo,
			"telegramCode": telegram, "emailCode": email != "",
		},
		"email": maskEmailAddress(email), "attemptsRemaining": attempt.AttemptsRemaining,
		"retryAfterSeconds": attempt.RetryAfterSeconds, "lockedUntil": nullableNonEmpty(stringPtrValueString(attempt.LockedUntil)),
	}, nil
}

func (a *App) CompatVerifyAuthorizeGateTwoFactor(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return nil, BadRequest("Sign in to confirm this authorization.")
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	code := strings.TrimSpace(stringValue(body["code"], 0))
	if code == "" {
		return map[string]any{"ok": false, "error": "Enter your verification code."}, nil
	}
	mode := "totp"
	if stringValue(body["mode"], 0) == "backup" {
		mode = "backup"
	}
	if !a.verifyTwoFactorCode(ctx, userID, code, mode) {
		failed := a.registerGateFailure(ctx, userID, sessionID)
		return gateFailureResult(failed, "That code was not valid. Try again."), nil
	}
	verifiedAt, expiresAt := a.markGateVerified(ctx, userID, sessionID, "two_factor")
	return map[string]any{"ok": true, "method": "two_factor", "verifiedAt": verifiedAt, "expiresAt": expiresAt}, nil
}

func gateFailureResult(failed compatAttemptState, message string) map[string]any {
	errMsg := message
	if failed.RetryAfterSeconds > 0 {
		errMsg = "Too many attempts. Try again in " + itoaCompat(failed.RetryAfterSeconds) + " seconds."
	}
	return map[string]any{
		"ok": false, "error": errMsg, "attemptsRemaining": failed.AttemptsRemaining,
		"retryAfterSeconds": failed.RetryAfterSeconds,
	}
}

func (a *App) CompatGetAuthorizeGatePasskeyOptions(ctx context.Context, userID string) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return nil, BadRequest("Sign in to confirm this authorization.")
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	if attempt.RetryAfterSeconds > 0 {
		return map[string]any{"success": false, "error": "Too many attempts. Try again in " + itoaCompat(attempt.RetryAfterSeconds) + " seconds.", "retryAfterSeconds": attempt.RetryAfterSeconds}, nil
	}
	_, _, hasPass, _, _ := a.lockFactors(ctx, userID)
	if !hasPass {
		return map[string]any{"success": false, "error": "No passkey is available for this account."}, nil
	}
	return a.CompatGetPasskeyLoginOptionsAuth(ctx, userID)
}

func (a *App) CompatVerifyAuthorizeGatePasskey(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return nil, BadRequest("Sign in to confirm this authorization.")
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	authResp, _ := body["authResp"].(map[string]any)
	if _, _, err := a.verifyPasskeyForUser(ctx, userID, authResp, stringValue(body["challengeToken"], 0)); err != nil {
		failed := a.registerGateFailure(ctx, userID, sessionID)
		return gateFailureResult(failed, err.Error()), nil
	}
	verifiedAt, expiresAt := a.markGateVerified(ctx, userID, sessionID, "passkey")
	return map[string]any{"ok": true, "method": "passkey", "verifiedAt": verifiedAt, "expiresAt": expiresAt}, nil
}

func (a *App) CompatVerifyAuthorizeGateMasterpass(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return nil, BadRequest("Sign in to confirm this authorization.")
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	password := stringValue(body["password"], 0)
	if password == "" {
		return map[string]any{"ok": false, "error": "Enter your master password."}, nil
	}
	if !a.verifyMasterpass(ctx, userID, password) {
		failed := a.registerGateFailure(ctx, userID, sessionID)
		return gateFailureResult(failed, "That master password was not correct."), nil
	}
	verifiedAt, expiresAt := a.markGateVerified(ctx, userID, sessionID, "masterpass")
	return map[string]any{"ok": true, "method": "masterpass", "verifiedAt": verifiedAt, "expiresAt": expiresAt}, nil
}

func (a *App) CompatRequestAuthorizeGateCode(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return nil, BadRequest("Sign in to confirm this authorization.")
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	return a.requestVerificationCode(ctx, "authorize_gate", userID, sessionID, body)
}

func (a *App) CompatVerifyAuthorizeGateCode(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	sessionID := RequestMetaFromContext(ctx).SessionID
	if userID == "" || sessionID == "" {
		return nil, BadRequest("Sign in to confirm this authorization.")
	}
	attempt := a.loadGateAttempt(ctx, userID, sessionID)
	if attempt.RetryAfterSeconds > 0 {
		return attemptBlockedError(attempt), nil
	}
	code := strings.ReplaceAll(strings.ReplaceAll(strings.TrimSpace(stringValue(body["code"], 0)), " ", ""), "\t", "")
	if code == "" {
		return map[string]any{"ok": false, "error": "Enter the code we sent you."}, nil
	}
	channel, ok, errMsg, _ := a.verifyStoredCode(ctx, "authorize_gate", userID, sessionID, code)
	if !ok {
		failed := a.registerGateFailure(ctx, userID, sessionID)
		return gateFailureResult(failed, errMsg), nil
	}
	a.deleteCode(ctx, "authorize_gate", userID, sessionID)
	method := "email_code"
	if channel == "telegram" {
		method = "telegram_code"
	}
	verifiedAt, expiresAt := a.markGateVerified(ctx, userID, sessionID, method)
	return map[string]any{"ok": true, "method": method, "verifiedAt": verifiedAt, "expiresAt": expiresAt}, nil
}
