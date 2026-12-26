package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/auth"
)

const sessionCookieName = "better-auth.session_token"
const secureSessionCookieName = "__Secure-better-auth.session_token"
const sessionMaxAgeSeconds = 7 * 24 * 60 * 60

func (rc *requestContext) handleBetterAuth(rest string) {
	path := strings.Trim(strings.TrimSpace(rest), "/")
	switch {
	case path == "" || path == "ok":
		rc.writeAuthJSON(http.StatusOK, map[string]any{"ok": true})
	case path == "get-session" && (rc.r.Method == http.MethodGet || rc.r.Method == http.MethodPost):
		rc.betterAuthGetSession()
	case path == "sign-in/email" && rc.r.Method == http.MethodPost:
		rc.betterAuthSignInEmail()
	case path == "sign-up/email" && rc.r.Method == http.MethodPost:
		rc.betterAuthSignUpEmail()
	case path == "sign-out" && rc.r.Method == http.MethodPost:
		rc.betterAuthSignOut()
	case path == "update-user" && rc.r.Method == http.MethodPost:
		rc.betterAuthUpdateUser()
	case path == "list-sessions" && rc.r.Method == http.MethodGet:
		rc.betterAuthListSessions()
	case path == "revoke-session" && rc.r.Method == http.MethodPost:
		rc.betterAuthRevokeSession()
	case path == "revoke-other-sessions" && rc.r.Method == http.MethodPost:
		rc.betterAuthRevokeOtherSessions()
	case path == "multi-session/list-device-sessions" && rc.r.Method == http.MethodGet:
		rc.betterAuthListDeviceSessions()
	case path == "multi-session/set-active" && rc.r.Method == http.MethodPost:
		rc.betterAuthSetActiveSession()
	case path == "multi-session/revoke" && rc.r.Method == http.MethodPost:
		rc.betterAuthRevokeTokenSession()
	default:
		rc.writeAuthError(http.StatusNotImplemented, "This auth endpoint is not implemented by the Go backend", "NOT_IMPLEMENTED")
	}
}

func (rc *requestContext) writeAuthJSON(status int, body any) {
	rc.w.Header().Set("Content-Type", "application/json; charset=utf-8")
	rc.w.Header().Set("Cache-Control", "no-store")
	if body == nil {
		rc.w.WriteHeader(status)
		_, _ = rc.w.Write([]byte("null"))
		return
	}
	rc.writeJSONBody(status, body)
}

func (rc *requestContext) writeJSONBody(status int, body any) {
	// writeJSON sets headers and status; reuse its marshaling without clobbering cache headers.
	raw, err := json.Marshal(body)
	if err != nil {
		status = http.StatusInternalServerError
		raw = []byte(`{"message":"Failed to encode response","code":"internal_error"}`)
	}
	rc.w.WriteHeader(status)
	_, _ = rc.w.Write(raw)
}

func (rc *requestContext) writeAuthError(status int, message, code string) {
	rc.writeAuthJSON(status, map[string]any{"message": message, "code": code})
}

func (rc *requestContext) sessionTokenFromRequest() string {
	if token := sessionCookieToken(rc.r); token != "" {
		return token
	}
	authHeader := strings.TrimSpace(rc.r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
		token := strings.TrimSpace(authHeader[7:])
		if strings.HasPrefix(token, "kyl_ses_") {
			return token
		}
	}
	return ""
}

func (rc *requestContext) currentSessionUser() (auth.SessionInfo, auth.User, string, bool, error) {
	token := rc.sessionTokenFromRequest()
	if token == "" {
		return auth.SessionInfo{}, auth.User{}, "", false, nil
	}
	session, user, err := rc.server.App.Auth.GetSession(rc.r.Context(), token)
	if err != nil {
		if errors.Is(err, auth.ErrUnauthorized) || errors.Is(err, auth.ErrForbidden) {
			return auth.SessionInfo{}, auth.User{}, token, false, nil
		}
		return auth.SessionInfo{}, auth.User{}, token, false, err
	}
	return session, user, token, true, nil
}

func userCompatView(user auth.User) map[string]any {
	return map[string]any{
		"id":                       user.ID,
		"name":                     user.Name,
		"email":                    user.Email,
		"emailVerified":            user.EmailVerified,
		"username":                 user.Username,
		"displayUsername":          user.DisplayUsername,
		"image":                    user.Image,
		"twoFactorEnabled":         user.TwoFactorEnabled,
		"isContributor":            user.IsContributor,
		"contributorLastCheckedAt": timeValue(user.ContributorLastCheckedAt),
		"contributorPrCount":       user.ContributorPrCount,
		"createdAt":                isoTime(user.CreatedAt),
		"updatedAt":                isoTime(user.UpdatedAt),
	}
}

func sessionCompatView(session auth.SessionInfo, rawToken string) map[string]any {
	return map[string]any{
		"id":        session.ID,
		"token":     rawToken,
		"userId":    session.UserID,
		"expiresAt": isoTime(session.ExpiresAt),
		"createdAt": isoTime(session.CreatedAt),
		"updatedAt": isoTime(session.UpdatedAt),
		"ipAddress": session.IPAddress,
		"userAgent": session.UserAgent,
	}
}

func (rc *requestContext) betterAuthGetSession() {
	session, user, token, ok, err := rc.currentSessionUser()
	if err != nil {
		rc.writeAuthError(http.StatusInternalServerError, "Could not read session", "INTERNAL_ERROR")
		return
	}
	if !ok {
		rc.writeAuthJSON(http.StatusOK, nil)
		return
	}
	rc.writeAuthJSON(http.StatusOK, map[string]any{
		"session": sessionCompatView(session, token),
		"user":    userCompatView(user),
	})
}

func (rc *requestContext) betterAuthSignInEmail() {
	body, err := rc.readBody()
	if err != nil {
		rc.writeAuthError(http.StatusBadRequest, "Invalid request body", "INVALID_BODY")
		return
	}
	user, err := rc.server.App.Auth.VerifyCredentials(rc.r.Context(), stringFrom(body, "email"), stringFrom(body, "password"))
	if err != nil {
		if errors.Is(err, auth.ErrUnauthorized) {
			rc.writeAuthError(http.StatusUnauthorized, "Invalid email or password", "INVALID_EMAIL_OR_PASSWORD")
			return
		}
		rc.writeAuthError(http.StatusInternalServerError, "Could not sign in", "INTERNAL_ERROR")
		return
	}
	session, raw, err := rc.server.App.Auth.CreateSession(rc.r.Context(), user.ID, clientIP(rc.r), rc.r.UserAgent())
	if err != nil {
		rc.writeAuthError(http.StatusInternalServerError, "Could not create session", "INTERNAL_ERROR")
		return
	}
	rc.setSessionCookie(raw)
	rc.server.App.Audit(rc.r.Context(), &user.ID, "auth.signin", "auth", user.ID, map[string]any{"source": "better-auth"})
	rc.writeAuthJSON(http.StatusOK, map[string]any{
		"token":   raw,
		"user":    userCompatView(user),
		"session": sessionCompatView(session, raw),
	})
}

func authFlag(name string, fallback bool) bool {
	raw := strings.ToLower(strings.TrimSpace(envValue(name)))
	if raw == "" {
		return fallback
	}
	switch raw {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

func passwordlessModeEnabled() bool { return authFlag("AUTH_PASSWORDLESS_MODE", false) }

func emailPasswordSignupEnabled() bool {
	if passwordlessModeEnabled() {
		return false
	}
	return authFlag("AUTH_EMAIL_PASSWORD_SIGNUP", true)
}

func (rc *requestContext) betterAuthSignUpEmail() {
	body, err := rc.readBody()
	if err != nil {
		rc.writeAuthError(http.StatusBadRequest, "Invalid request body", "INVALID_BODY")
		return
	}
	if !emailPasswordSignupEnabled() {
		rc.writeAuthError(http.StatusForbidden, "Email and password signup is disabled", "SIGNUP_DISABLED")
		return
	}
	email := stringFrom(body, "email")
	password := stringFrom(body, "password")
	name := stringFrom(body, "name")
	if len(password) < 16 {
		rc.writeAuthError(http.StatusBadRequest, "Password must be at least 16 characters", "PASSWORD_TOO_SHORT")
		return
	}
	user, err := rc.server.App.Auth.RegisterUser(rc.r.Context(), email, password, name)
	if err != nil {
		if errors.Is(err, auth.ErrConflict) {
			rc.writeAuthError(http.StatusUnprocessableEntity, "An account with that email already exists", "USER_ALREADY_EXISTS")
			return
		}
		rc.writeAuthError(http.StatusBadRequest, err.Error(), "BAD_REQUEST")
		return
	}
	session, raw, err := rc.server.App.Auth.CreateSession(rc.r.Context(), user.ID, clientIP(rc.r), rc.r.UserAgent())
	if err != nil {
		rc.writeAuthError(http.StatusInternalServerError, "Could not create session", "INTERNAL_ERROR")
		return
	}
	rc.setSessionCookie(raw)
	rc.server.App.Audit(rc.r.Context(), &user.ID, "auth.signup", "auth", user.ID, map[string]any{"source": "better-auth"})
	rc.writeAuthJSON(http.StatusOK, map[string]any{
		"token":   raw,
		"user":    userCompatView(user),
		"session": sessionCompatView(session, raw),
	})
}

func (rc *requestContext) betterAuthSignOut() {
	token := rc.sessionTokenFromRequest()
	if token != "" {
		_ = rc.server.App.Auth.DeleteSession(rc.r.Context(), token)
	}
	rc.clearSessionCookies()
	rc.writeAuthJSON(http.StatusOK, map[string]any{"success": true})
}

func (rc *requestContext) betterAuthUpdateUser() {
	session, user, _, ok, err := rc.currentSessionUser()
	if err != nil || !ok {
		rc.writeAuthError(http.StatusUnauthorized, "Sign in to update your profile", "UNAUTHORIZED")
		return
	}
	_ = session
	body, err := rc.readBody()
	if err != nil {
		rc.writeAuthError(http.StatusBadRequest, "Invalid request body", "INVALID_BODY")
		return
	}
	if _, present := body["email"]; present {
		rc.writeAuthError(http.StatusBadRequest, "Email cannot be updated here", "EMAIL_NOT_UPDATABLE")
		return
	}
	name := ""
	if value, ok := body["name"].(string); ok {
		name = strings.TrimSpace(value)
		if len(name) > 120 {
			name = name[:120]
		}
	}
	image := ""
	setImage := false
	if raw, ok := body["image"]; ok {
		setImage = true
		if text, isString := raw.(string); isString {
			image = strings.TrimSpace(text)
		}
	}
	username := ""
	setUsername := false
	if raw, ok := body["username"]; ok {
		setUsername = true
		if text, isString := raw.(string); isString {
			username = strings.TrimPrefix(strings.TrimSpace(text), "@")
			if len(username) > 60 {
				username = username[:60]
			}
		}
	}
	updated, err := rc.server.App.Auth.UpdateUser(rc.r.Context(), user.ID, name, image, setImage, username, setUsername)
	if err != nil {
		rc.writeAuthError(http.StatusInternalServerError, "Could not update profile", "INTERNAL_ERROR")
		return
	}
	rc.writeAuthJSON(http.StatusOK, map[string]any{"status": true, "user": userCompatView(updated)})
}

func (rc *requestContext) betterAuthListSessions() {
	_, user, _, ok, err := rc.currentSessionUser()
	if err != nil || !ok {
		rc.writeAuthError(http.StatusUnauthorized, "Sign in to view sessions", "UNAUTHORIZED")
		return
	}
	sessions, err := rc.server.App.Auth.ListSessions(rc.r.Context(), user.ID)
	if err != nil {
		rc.writeAuthError(http.StatusInternalServerError, "Could not list sessions", "INTERNAL_ERROR")
		return
	}
	token := rc.sessionTokenFromRequest()
	out := make([]map[string]any, 0, len(sessions))
	for _, item := range sessions {
		view := sessionCompatView(item, "")
		if item.ID == "" {
			continue
		}
		if currentSessionID(rc, token) == item.ID {
			view["token"] = token
		}
		out = append(out, view)
	}
	rc.writeAuthJSON(http.StatusOK, out)
}

func currentSessionID(rc *requestContext, token string) string {
	if token == "" {
		return ""
	}
	session, _, err := rc.server.App.Auth.GetSession(rc.r.Context(), token)
	if err != nil {
		if errors.Is(err, auth.ErrForbidden) && session.ID != "" {
			return session.ID
		}
		return ""
	}
	return session.ID
}

func (rc *requestContext) betterAuthRevokeSession() {
	_, user, _, ok, err := rc.currentSessionUser()
	if err != nil || !ok {
		rc.writeAuthError(http.StatusUnauthorized, "Sign in to revoke sessions", "UNAUTHORIZED")
		return
	}
	body, err := rc.readBody()
	if err != nil {
		rc.writeAuthError(http.StatusBadRequest, "Invalid request body", "INVALID_BODY")
		return
	}
	sessionID := stringFrom(body, "sessionId")
	if sessionID == "" {
		sessionID = stringFrom(body, "id")
	}
	if sessionID == "" {
		rc.writeAuthError(http.StatusBadRequest, "Session id is required", "BAD_REQUEST")
		return
	}
	if err := rc.server.App.Auth.RevokeSessionByID(rc.r.Context(), user.ID, sessionID); err != nil {
		rc.writeAuthError(http.StatusNotFound, "Session not found", "SESSION_NOT_FOUND")
		return
	}
	rc.writeAuthJSON(http.StatusOK, map[string]any{"success": true})
}

func (rc *requestContext) betterAuthRevokeOtherSessions() {
	session, user, _, ok, err := rc.currentSessionUser()
	if err != nil || !ok {
		rc.writeAuthError(http.StatusUnauthorized, "Sign in to revoke sessions", "UNAUTHORIZED")
		return
	}
	_ = session
	if err := rc.server.App.Auth.DeleteUserSessions(rc.r.Context(), user.ID, rc.sessionTokenFromRequest()); err != nil {
		rc.writeAuthError(http.StatusInternalServerError, "Could not revoke sessions", "INTERNAL_ERROR")
		return
	}
	rc.writeAuthJSON(http.StatusOK, map[string]any{"success": true})
}

func (rc *requestContext) betterAuthListDeviceSessions() {
	session, user, token, ok, err := rc.currentSessionUser()
	if err != nil || !ok {
		rc.writeAuthError(http.StatusUnauthorized, "Sign in to view sessions", "UNAUTHORIZED")
		return
	}
	rc.writeAuthJSON(http.StatusOK, []map[string]any{{
		"session": sessionCompatView(session, token),
		"user":    userCompatView(user),
	}})
}

func (rc *requestContext) betterAuthSetActiveSession() {
	body, err := rc.readBody()
	if err != nil {
		rc.writeAuthError(http.StatusBadRequest, "Invalid request body", "INVALID_BODY")
		return
	}
	token := strings.TrimSpace(stringFrom(body, "sessionToken"))
	if token == "" {
		rc.writeAuthError(http.StatusBadRequest, "Session token is required", "BAD_REQUEST")
		return
	}
	session, user, err := rc.server.App.Auth.GetSession(rc.r.Context(), token)
	if err != nil {
		rc.writeAuthError(http.StatusUnauthorized, "Invalid session", "UNAUTHORIZED")
		return
	}
	rc.setSessionCookie(token)
	rc.writeAuthJSON(http.StatusOK, map[string]any{
		"session": sessionCompatView(session, token),
		"user":    userCompatView(user),
	})
}

func (rc *requestContext) betterAuthRevokeTokenSession() {
	body, err := rc.readBody()
	if err != nil {
		rc.writeAuthError(http.StatusBadRequest, "Invalid request body", "INVALID_BODY")
		return
	}
	token := strings.TrimSpace(stringFrom(body, "sessionToken"))
	if token == "" {
		token = rc.sessionTokenFromRequest()
	}
	if token != "" {
		_ = rc.server.App.Auth.DeleteSession(rc.r.Context(), token)
	}
	rc.writeAuthJSON(http.StatusOK, map[string]any{"success": true})
}

func (rc *requestContext) setSessionCookie(rawToken string) {
	secure := requestIsSecure(rc.r)
	name := sessionCookieName
	if secure {
		name = secureSessionCookieName
	}
	http.SetCookie(rc.w, &http.Cookie{
		Name:     name,
		Value:    rawToken,
		Path:     "/",
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   sessionMaxAgeSeconds,
	})
}

func (rc *requestContext) clearSessionCookies() {
	secure := requestIsSecure(rc.r)
	for _, name := range []string{sessionCookieName, secureSessionCookieName} {
		http.SetCookie(rc.w, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			HttpOnly: true,
			Secure:   secure || strings.HasPrefix(name, "__Secure-"),
			SameSite: http.SameSiteLaxMode,
			MaxAge:   -1,
			Expires:  time.Unix(0, 0),
		})
	}
}

func requestIsSecure(r *http.Request) bool {
	if r.TLS != nil {
		return true
	}
	return strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https")
}

func isoTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339Nano)
}

func timeValue(t *time.Time) any {
	if t == nil {
		return nil
	}
	return isoTime(*t)
}

func (rc *requestContext) optionalAuthenticated() (*auth.Principal, bool) {
	if rc.principal != nil {
		return rc.principal, true
	}
	token := extractToken(rc.r)
	if token == "" {
		return nil, false
	}
	principal, err := rc.server.App.Auth.Authenticate(rc.r.Context(), token)
	if err != nil {
		return nil, false
	}
	if !rc.server.allowRequest(principal.UserID, principal.TokenID, rc.r) {
		return nil, false
	}
	rc.principal = &principal
	return rc.principal, true
}

func (rc *requestContext) requireUserID() (string, error) {
	principal, err := rc.authenticated()
	if err != nil {
		return "", err
	}
	return principal.UserID, nil
}

func (rc *requestContext) optionalUserID() string {
	principal, ok := rc.optionalAuthenticated()
	if !ok || principal == nil {
		return ""
	}
	return principal.UserID
}

func (rc *requestContext) context() context.Context { return rc.r.Context() }

func (rc *requestContext) notImplemented(name string) {
	rc.writeError(app.Err(http.StatusNotImplemented, "not_implemented", "Server function "+name+" is not implemented by the Go backend yet"))
}

func envValue(name string) string { return os.Getenv(name) }
