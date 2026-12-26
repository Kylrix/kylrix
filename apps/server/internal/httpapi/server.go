package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/auth"
	"github.com/kylrix/kylrix/apps/server/internal/config"
	"github.com/kylrix/kylrix/apps/server/internal/id"
)

const maxBodyBytes = 4 << 20

type Server struct {
	App       *app.App
	Config    config.Config
	Logger    *slog.Logger
	startedAt time.Time

	limitMu sync.Mutex
	limits  map[string]*rateWindow
}

type rateWindow struct {
	windowStart time.Time
	count       int
}

func New(application *app.App, cfg config.Config, logger *slog.Logger) *Server {
	if logger == nil {
		logger = slog.Default()
	}
	return &Server{
		App: application, Config: cfg, Logger: logger, startedAt: time.Now().UTC(),
		limits: make(map[string]*rateWindow),
	}
}

type requestContext struct {
	server    *Server
	w         http.ResponseWriter
	r         *http.Request
	requestID string
	principal *auth.Principal
	bodyRead  bool
	body      map[string]any
}

func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		requestID := strings.TrimSpace(r.Header.Get("X-Request-Id"))
		if requestID == "" || len(requestID) > 120 {
			requestID = id.New()
		}
		w.Header().Set("X-Request-Id", requestID)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		s.applyCORS(w, r)

		status := http.StatusOK
		method := r.Method
		path := r.URL.Path
		var recovered any
		defer func() {
			if recovered != nil {
				s.Logger.Error("panic recovered", "requestId", requestID, "method", method, "path", path, "panic", fmt.Sprintf("%v", recovered))
				if status == http.StatusOK {
					status = http.StatusInternalServerError
				}
			}
			s.Logger.Info("request", "requestId", requestID, "method", method, "path", path, "status", status, "durationMs", time.Since(start).Milliseconds())
		}()
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			status = http.StatusNoContent
			return
		}
		defer func() {
			if rec := recover(); rec != nil {
				recovered = rec
				writeError(w, app.Internal(errors.New("unexpected panic")))
			}
		}()
		sw := &statusWriter{ResponseWriter: w, status: status}
		rc := &requestContext{server: s, w: sw, r: r, requestID: requestID}
		sw.rc = rc
		rc.dispatch()
		status = sw.status
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
	wrote  bool
	rc     *requestContext
}

func (sw *statusWriter) WriteHeader(code int) {
	if !sw.wrote {
		sw.status = code
		sw.wrote = true
	}
	sw.ResponseWriter.WriteHeader(code)
}

func (sw *statusWriter) Write(data []byte) (int, error) {
	if !sw.wrote {
		sw.status = http.StatusOK
		sw.wrote = true
	}
	return sw.ResponseWriter.Write(data)
}

func (sw *statusWriter) Flush() {
	if flusher, ok := sw.ResponseWriter.(http.Flusher); ok {
		flusher.Flush()
	}
}

func (sw *statusWriter) Unwrap() http.ResponseWriter { return sw.ResponseWriter }

func (s *Server) applyCORS(w http.ResponseWriter, r *http.Request) {
	origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/")
	if origin == "" {
		return
	}
	allowed := false
	for _, candidate := range s.Config.AllowedOrigins {
		if strings.EqualFold(strings.TrimRight(candidate, "/"), origin) {
			allowed = true
			break
		}
	}
	if !allowed {
		return
	}
	w.Header().Set("Access-Control-Allow-Origin", origin)
	w.Header().Set("Vary", "Origin")
	w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Authorization,Content-Type,X-API-Key,X-Request-Id,X-Mek,X-Kylrix-Agent-Token")
	w.Header().Set("Access-Control-Allow-Credentials", "true")
	w.Header().Set("Access-Control-Max-Age", "600")
}

func (rc *requestContext) dispatch() {
	path := rc.r.URL.Path
	if strings.HasPrefix(path, "/_kylrix/rpc/") {
		rc.handleRPC(strings.TrimPrefix(path, "/_kylrix/rpc/"))
		return
	}
	if path == "/api/auth" || strings.HasPrefix(path, "/api/auth/") {
		rc.handleBetterAuth(strings.TrimPrefix(strings.TrimPrefix(path, "/api/auth"), "/"))
		return
	}
	if path == "/health" || path == "/api/health" || path == "/api/v1/health" {
		rc.handleHealth()
		return
	}
	if path == "/ready" || path == "/api/ready" || path == "/api/v1/ready" {
		rc.handleReady()
		return
	}
	if path == "/metrics" || path == "/api/v1/metrics" {
		rc.handleMetrics()
		return
	}
	if path == "/mcp" || path == "/api/v1/mcp" || path == "/api/mcp" {
		rc.handleMCP()
		return
	}
	suffix := ""
	switch {
	case path == "/api/v1" || path == "/api/v1/":
		rc.writeJSON(http.StatusOK, map[string]any{
			"name": "Kylrix API", "version": "v1", "node": "kylrixd-go-additive",
		})
		return
	case strings.HasPrefix(path, "/api/v1/"):
		suffix = strings.TrimPrefix(path, "/api/v1/")
	case strings.HasPrefix(path, "/api/"):
		suffix = strings.TrimPrefix(path, "/api/")
	default:
		suffix = strings.TrimPrefix(path, "/")
	}
	segments := splitPath(suffix)
	if len(segments) == 0 {
		rc.writeJSON(http.StatusOK, map[string]any{
			"name": "Kylrix API", "version": "v1", "node": "kylrixd-go-additive",
		})
		return
	}
	rc.route(segments)
}

func splitPath(path string) []string {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if part == "" {
			continue
		}
		out = append(out, part)
	}
	return out
}

func (rc *requestContext) readBody() (map[string]any, error) {
	if rc.bodyRead {
		return rc.body, nil
	}
	rc.bodyRead = true
	rc.body = map[string]any{}
	if rc.r.Body == nil {
		return rc.body, nil
	}
	limited := http.MaxBytesReader(rc.w, rc.r.Body, maxBodyBytes)
	defer limited.Close()
	raw, err := io.ReadAll(limited)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			return nil, app.Err(http.StatusRequestEntityTooLarge, "payload_too_large", "Request body is too large")
		}
		return nil, app.BadRequest("Could not read request body")
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return rc.body, nil
	}
	if err := json.Unmarshal(raw, &rc.body); err != nil {
		return nil, app.BadRequest("Request body must be valid JSON")
	}
	if rc.body == nil {
		rc.body = map[string]any{}
	}
	return rc.body, nil
}

func (rc *requestContext) authenticated() (*auth.Principal, error) {
	if rc.principal != nil {
		return rc.principal, nil
	}
	token := extractToken(rc.r)
	if token == "" {
		return nil, app.Unauthorized("Missing or invalid token")
	}
	principal, err := rc.server.App.Auth.Authenticate(rc.r.Context(), token)
	if err != nil {
		if errors.Is(err, auth.ErrForbidden) {
			return nil, app.Forbidden("This account is locked")
		}
		return nil, app.Unauthorized("Missing or invalid token")
	}
	if !rc.server.allowRequest(principal.UserID, principal.TokenID, rc.r) {
		return nil, app.Err(http.StatusTooManyRequests, "rate_limited", "Rate limit exceeded. Slow down and try again.")
	}
	rc.principal = &principal
	return rc.principal, nil
}

func (rc *requestContext) requireScope(resource, field string) (*auth.Principal, error) {
	principal, err := rc.authenticated()
	if err != nil {
		return nil, err
	}
	if !scopeAllowed(principal.Scopes, resource, field) {
		return nil, app.Forbidden("This token lacks the required scope")
	}
	return principal, nil
}

func (rc *requestContext) requireAnyScope(pairs ...string) (*auth.Principal, error) {
	principal, err := rc.authenticated()
	if err != nil {
		return nil, err
	}
	for i := 0; i+1 < len(pairs); i += 2 {
		if scopeAllowed(principal.Scopes, pairs[i], pairs[i+1]) {
			return principal, nil
		}
	}
	return nil, app.Forbidden("This token lacks the required scope")
}

func extractToken(r *http.Request) string {
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if authHeader != "" {
		parts := strings.SplitN(authHeader, " ", 2)
		if len(parts) == 2 && strings.EqualFold(parts[0], "Bearer") {
			return strings.TrimSpace(parts[1])
		}
		return authHeader
	}
	if apiKey := strings.TrimSpace(r.Header.Get("X-API-Key")); apiKey != "" {
		return apiKey
	}
	return sessionCookieToken(r)
}

func sessionCookieToken(r *http.Request) string {
	for _, name := range []string{"__Secure-better-auth.session_token", "better-auth.session_token", "kylrix_session"} {
		cookie, err := r.Cookie(name)
		if err != nil || cookie == nil {
			continue
		}
		raw := strings.TrimSpace(cookie.Value)
		if decoded, decodeErr := url.QueryUnescape(raw); decodeErr == nil {
			raw = strings.TrimSpace(decoded)
		}
		if index := strings.LastIndex(raw, "."); index > 0 {
			raw = raw[:index]
		}
		if raw != "" {
			return raw
		}
	}
	return ""
}

func scopeAllowed(scopes []string, resource, field string) bool {
	for _, scope := range scopes {
		if field == "read" {
			if scope == resource+":read" || scope == resource+":write" {
				return true
			}
		} else if scope == resource+":write" {
			return true
		}
	}
	return false
}

func (s *Server) allowRequest(userID, tokenID string, r *http.Request) bool {
	if s.Config.RateLimitsDisabled {
		return true
	}
	key := userID
	if tokenID != "" {
		key = tokenID
	}
	if key == "" {
		key = clientIP(r)
	}
	now := time.Now()
	s.limitMu.Lock()
	defer s.limitMu.Unlock()
	if len(s.limits) > 20000 {
		for k, w := range s.limits {
			if now.Sub(w.windowStart) > 2*time.Minute {
				delete(s.limits, k)
			}
		}
	}
	window, ok := s.limits[key]
	if !ok || now.Sub(window.windowStart) >= time.Minute {
		s.limits[key] = &rateWindow{windowStart: now, count: 1}
		return true
	}
	window.count++
	return window.count <= 600
}

func clientIP(r *http.Request) string {
	if forwarded := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); forwarded != "" {
		return forwarded
	}
	if forwarded := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); forwarded != "" {
		parts := strings.Split(forwarded, ",")
		return strings.TrimSpace(parts[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (rc *requestContext) writeJSON(status int, body any) {
	raw, err := json.Marshal(body)
	if err != nil {
		status = http.StatusInternalServerError
		raw = []byte(`{"error":"Failed to encode response","code":"internal_error"}`)
	}
	rc.w.Header().Set("Content-Type", "application/json; charset=utf-8")
	rc.w.WriteHeader(status)
	_, _ = rc.w.Write(raw)
}

func (rc *requestContext) writeError(err error) {
	writeError(rc.w, err)
}

func writeError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	payload := map[string]any{"error": "Internal server error", "code": "internal_error"}
	var appErr *app.Error
	if errors.As(err, &appErr) {
		status = appErr.Status
		message := appErr.Message
		if message == "" {
			message = http.StatusText(status)
		}
		payload = map[string]any{"error": message, "code": appErr.Code}
		if appErr.RetryAfter > 0 {
			payload["retryAfter"] = appErr.RetryAfter
		}
	} else if errors.Is(err, auth.ErrUnauthorized) {
		status = http.StatusUnauthorized
		payload = map[string]any{"error": "Missing or invalid token", "code": "unauthorized"}
	} else if errors.Is(err, auth.ErrForbidden) {
		status = http.StatusForbidden
		payload = map[string]any{"error": "Forbidden", "code": "forbidden"}
	} else if errors.Is(err, auth.ErrNotFound) {
		status = http.StatusNotFound
		payload = map[string]any{"error": "Not found", "code": "not_found"}
	} else if errors.Is(err, auth.ErrConflict) {
		status = http.StatusConflict
		payload = map[string]any{"error": "Conflict", "code": "conflict"}
	}
	raw, _ := json.Marshal(payload)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(raw)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status": "ok", "app": "kylrix", "version": s.App.Version(), "node": "go-additive",
		"timestamp": time.Now().UTC(),
	})
}
