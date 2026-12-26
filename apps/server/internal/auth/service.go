package auth

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

var (
	ErrUnauthorized = errors.New("missing or invalid token")
	ErrForbidden    = errors.New("forbidden")
	ErrNotFound     = errors.New("not found")
	ErrConflict     = errors.New("conflict")
)

type Service struct {
	pool *pgxpool.Pool
}

type User struct {
	ID                       string     `json:"id"`
	AccountID                string     `json:"accountId"`
	Email                    *string    `json:"email"`
	EmailVerified            bool       `json:"emailVerified"`
	Name                     string     `json:"name"`
	Username                 *string    `json:"username"`
	DisplayUsername          *string    `json:"displayUsername"`
	Image                    *string    `json:"image"`
	TwoFactorEnabled         bool       `json:"twoFactorEnabled"`
	IsContributor            bool       `json:"isContributor"`
	ContributorLastCheckedAt *time.Time `json:"contributorLastCheckedAt"`
	ContributorPrCount       int        `json:"contributorPrCount"`
	Role                     string     `json:"role"`
	IsLocked                 bool       `json:"isLocked"`
	CreatedAt                time.Time  `json:"createdAt"`
	UpdatedAt                time.Time  `json:"updatedAt"`
}

type SessionInfo struct {
	ID        string
	UserID    string
	TokenHash string
	UserAgent *string
	IPAddress *string
	ExpiresAt time.Time
	CreatedAt time.Time
	UpdatedAt time.Time
}

type TokenView struct {
	ID               string         `json:"id"`
	UserID           string         `json:"userId"`
	Name             string         `json:"name"`
	Prefix           string         `json:"prefix"`
	Scopes           []string       `json:"scopes"`
	Category         string         `json:"category"`
	Status           string         `json:"status"`
	WorkspaceID      *string        `json:"workspaceId"`
	AgentID          *string        `json:"agentId"`
	ExpiresAt        *time.Time     `json:"expiresAt"`
	LastUsedAt       *time.Time     `json:"lastUsedAt"`
	RevokedAt        *time.Time     `json:"revokedAt"`
	CreatedAt        time.Time      `json:"createdAt"`
	Grant            map[string]any `json:"grant"`
	FirstPartyClient map[string]any `json:"firstPartyClient"`
}

type IssuedToken struct {
	Token string    `json:"token"`
	View  TokenView `json:"view"`
}

type Principal struct {
	UserID      string
	TokenID     string
	TokenKind   string
	Scopes      []string
	Category    string
	WorkspaceID *string
	AgentID     *string
}

type CreateTokenInput struct {
	Name             string
	Scopes           []string
	Category         string
	WorkspaceID      *string
	AgentID          *string
	ExpiresAt        *time.Time
	Metadata         map[string]any
	FirstPartyClient bool
	Grant            map[string]any
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func (s *Service) BootstrapActor(ctx context.Context, name string) (User, IssuedToken, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "New actor"
	}
	if len(name) > 120 {
		name = name[:120]
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	user, err := insertUser(ctx, tx, name, nil, nil, false)
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	if err := ensurePersonalWorkspaceTx(ctx, tx, user.ID, name); err != nil {
		return User{}, IssuedToken{}, err
	}
	token, err := issueTokenTx(ctx, tx, user.ID, CreateTokenInput{
		Name:     "Actor bootstrap",
		Scopes:   AllScopes(),
		Category: "user_pat",
	})
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, IssuedToken{}, err
	}
	return user, token, nil
}

func (s *Service) Register(ctx context.Context, email, password, name string) (User, IssuedToken, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if !strings.Contains(email, "@") || strings.HasPrefix(email, "@") || strings.HasSuffix(email, "@") {
		return User{}, IssuedToken{}, fmt.Errorf("valid email address is required")
	}
	if len(password) < 8 {
		return User{}, IssuedToken{}, fmt.Errorf("password must be at least 8 characters")
	}
	if name = strings.TrimSpace(name); name == "" {
		name = strings.Split(email, "@")[0]
	}
	if len(name) > 120 {
		name = name[:120]
	}
	hash, err := HashPassword(password)
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE lower(email) = lower($1))`, email).Scan(&exists); err != nil {
		return User{}, IssuedToken{}, err
	}
	if exists {
		return User{}, IssuedToken{}, ErrConflict
	}
	user, err := insertUser(ctx, tx, name, &email, &hash, false)
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	if err := ensurePersonalWorkspaceTx(ctx, tx, user.ID, name); err != nil {
		return User{}, IssuedToken{}, err
	}
	token, err := issueTokenTx(ctx, tx, user.ID, CreateTokenInput{
		Name:     "CLI Session",
		Scopes:   AllScopes(),
		Category: "user_pat",
	})
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, IssuedToken{}, err
	}
	return user, token, nil
}

func (s *Service) SignIn(ctx context.Context, email, password string) (User, IssuedToken, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" || password == "" {
		return User{}, IssuedToken{}, fmt.Errorf("email and password are required")
	}
	row := s.pool.QueryRow(ctx, `
		SELECT `+userSelectColumns+`, password_hash
		FROM users WHERE lower(email) = lower($1) LIMIT 1`, email)
	var user User
	var hash *string
	if err := row.Scan(append(userScanDest(&user), &hash)...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, IssuedToken{}, ErrUnauthorized
		}
		return User{}, IssuedToken{}, err
	}
	if user.IsLocked || hash == nil || !VerifyPassword(password, *hash) {
		return User{}, IssuedToken{}, ErrUnauthorized
	}
	token, err := s.IssueToken(ctx, user.ID, CreateTokenInput{
		Name:     "CLI Session",
		Scopes:   AllScopes(),
		Category: "user_pat",
	})
	if err != nil {
		return User{}, IssuedToken{}, err
	}
	user.AccountID = user.ID
	return user, token, nil
}

func (s *Service) RegisterUser(ctx context.Context, email, password, name string) (User, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if !strings.Contains(email, "@") || strings.HasPrefix(email, "@") || strings.HasSuffix(email, "@") {
		return User{}, fmt.Errorf("valid email address is required")
	}
	if len(password) < 8 {
		return User{}, fmt.Errorf("password must be at least 8 characters")
	}
	name = strings.TrimSpace(name)
	if name == "" {
		name = strings.Split(email, "@")[0]
	}
	if len(name) > 120 {
		name = name[:120]
	}
	hash, err := HashPassword(password)
	if err != nil {
		return User{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE lower(email) = lower($1))`, email).Scan(&exists); err != nil {
		return User{}, err
	}
	if exists {
		return User{}, ErrConflict
	}
	user, err := insertUser(ctx, tx, name, &email, &hash, false)
	if err != nil {
		return User{}, err
	}
	if err := ensurePersonalWorkspaceTx(ctx, tx, user.ID, name); err != nil {
		return User{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, err
	}
	return user, nil
}

func (s *Service) VerifyCredentials(ctx context.Context, email, password string) (User, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" || password == "" {
		return User{}, ErrUnauthorized
	}
	var user User
	var hash *string
	err := s.pool.QueryRow(ctx, `
		SELECT `+userSelectColumns+`, password_hash FROM users WHERE lower(email) = lower($1) LIMIT 1`, email).
		Scan(append(userScanDest(&user), &hash)...)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, ErrUnauthorized
		}
		return User{}, err
	}
	if user.IsLocked || hash == nil || !VerifyPassword(password, *hash) {
		return User{}, ErrUnauthorized
	}
	user.AccountID = user.ID
	return user, nil
}

func (s *Service) CreateSession(ctx context.Context, userID, ipAddress, userAgent string) (SessionInfo, string, error) {
	raw, err := NewSessionToken()
	if err != nil {
		return SessionInfo{}, "", err
	}
	sessionID := id.New()
	now := time.Now().UTC()
	expiresAt := now.Add(7 * 24 * time.Hour)
	_, err = s.pool.Exec(ctx, `
		INSERT INTO sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, last_used_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$7)`,
		sessionID, userID, HashToken(raw), nilString(userAgent), nilString(ipAddress), expiresAt, now)
	if err != nil {
		return SessionInfo{}, "", err
	}
	return SessionInfo{ID: sessionID, UserID: userID, TokenHash: HashToken(raw), UserAgent: &userAgent, IPAddress: &ipAddress, ExpiresAt: expiresAt, CreatedAt: now, UpdatedAt: now}, raw, nil
}

func (s *Service) GetSession(ctx context.Context, rawToken string) (SessionInfo, User, error) {
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" {
		return SessionInfo{}, User{}, ErrUnauthorized
	}
	var session SessionInfo
	var user User
	var tokenHash string
	err := s.pool.QueryRow(ctx, `
		SELECT s.id, s.user_id, s.token_hash, s.user_agent, s.ip_address, s.expires_at, s.created_at,
			s.updated_at, `+prefixedUserSelectColumns("u")+`
		FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > now() LIMIT 1`, HashToken(rawToken)).Scan(
		&session.ID, &session.UserID, &tokenHash, &session.UserAgent, &session.IPAddress, &session.ExpiresAt,
		&session.CreatedAt, &session.UpdatedAt,
		&user.ID, &user.Email, &user.EmailVerified, &user.Name, &user.Username, &user.DisplayUsername,
		&user.Image, &user.TwoFactorEnabled, &user.IsContributor, &user.ContributorLastCheckedAt,
		&user.ContributorPrCount, &user.Role, &user.IsLocked, &user.CreatedAt, &user.UpdatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SessionInfo{}, User{}, ErrUnauthorized
		}
		return SessionInfo{}, User{}, err
	}
	session.TokenHash = tokenHash
	user.AccountID = user.ID
	if user.IsLocked {
		return session, user, ErrForbidden
	}
	_, _ = s.pool.Exec(ctx, `UPDATE sessions SET last_used_at = now(), updated_at = now() WHERE id = $1`, session.ID)
	return session, user, nil
}

func (s *Service) DeleteSession(ctx context.Context, rawToken string) error {
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" {
		return nil
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, HashToken(rawToken))
	return err
}

func (s *Service) DeleteUserSessions(ctx context.Context, userID, exceptToken string) error {
	if exceptToken != "" {
		_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, userID, HashToken(exceptToken))
		return err
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1`, userID)
	return err
}

func (s *Service) UpdateUser(ctx context.Context, userID, name, image string, setImage bool, username string, setUsername bool) (User, error) {
	var imagePtr *string
	if strings.TrimSpace(image) != "" {
		value := strings.TrimSpace(image)
		imagePtr = &value
	}
	username = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(username), "@"))
	var usernamePtr *string
	if username != "" {
		usernamePtr = &username
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE users SET
			name = CASE WHEN $2 <> '' THEN $2 ELSE name END,
			image = CASE WHEN $3 THEN $4 ELSE image END,
			username = CASE WHEN $5 THEN $6 ELSE username END,
			display_username = CASE WHEN $5 AND $6 IS NOT NULL THEN $6 ELSE display_username END,
			updated_at = now()
		WHERE id = $1`, userID, strings.TrimSpace(name), setImage, imagePtr, setUsername && usernamePtr != nil, usernamePtr)
	if err != nil {
		return User{}, err
	}
	return s.GetUser(ctx, userID)
}

func (s *Service) ChangePassword(ctx context.Context, userID, currentPassword, newPassword string) error {
	if len(newPassword) < 8 {
		return fmt.Errorf("password must be at least 8 characters")
	}
	var hash *string
	err := s.pool.QueryRow(ctx, `SELECT password_hash FROM users WHERE id = $1`, userID).Scan(&hash)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		return err
	}
	if hash == nil || !VerifyPassword(currentPassword, *hash) {
		return ErrUnauthorized
	}
	newHash, err := HashPassword(newPassword)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, userID, newHash)
	return err
}

func (s *Service) ListSessions(ctx context.Context, userID string) ([]SessionInfo, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, user_id, token_hash, user_agent, ip_address, expires_at, created_at, updated_at
		FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY created_at DESC LIMIT 50`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SessionInfo, 0)
	for rows.Next() {
		var item SessionInfo
		if err := rows.Scan(&item.ID, &item.UserID, &item.TokenHash, &item.UserAgent, &item.IPAddress, &item.ExpiresAt, &item.CreatedAt, &item.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (s *Service) RevokeSessionByID(ctx context.Context, userID, sessionID string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE id = $1 AND user_id = $2`, sessionID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Service) IssueToken(ctx context.Context, userID string, input CreateTokenInput) (IssuedToken, error) {
	return issueTokenTx(ctx, s.pool, userID, input)
}

type dbtx interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func issueTokenTx(ctx context.Context, q dbtx, userID string, input CreateTokenInput) (IssuedToken, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		name = "API token"
	}
	if len(name) > 160 {
		name = name[:160]
	}
	scopes := input.Scopes
	if len(scopes) == 0 {
		scopes = AllScopes()
	}
	normalized, err := NormalizeScopes(scopes)
	if err != nil {
		return IssuedToken{}, err
	}
	category := strings.TrimSpace(input.Category)
	if category == "" {
		category = "user_pat"
	}
	raw, err := GenerateToken(TokenPrefixForCategory(category))
	if err != nil {
		return IssuedToken{}, err
	}
	tokenID := id.New()
	scopesJSON, err := json.Marshal(normalized)
	if err != nil {
		return IssuedToken{}, err
	}
	var expiresAt *time.Time
	if input.ExpiresAt != nil {
		expiresAt = input.ExpiresAt
	}
	metadata := map[string]any{"category": category}
	for key, value := range input.Metadata {
		metadata[key] = value
	}
	if input.AgentID != nil && *input.AgentID != "" {
		metadata["agentId"] = *input.AgentID
	}
	if input.WorkspaceID != nil && *input.WorkspaceID != "" {
		metadata["workspaceId"] = *input.WorkspaceID
	}
	metadataJSON, err := json.Marshal(metadata)
	if err != nil {
		return IssuedToken{}, err
	}
	grant := input.Grant
	if grant == nil {
		grant = map[string]any{}
	}
	grantJSON, err := json.Marshal(grant)
	if err != nil {
		return IssuedToken{}, err
	}
	_, err = q.Exec(ctx, `
		INSERT INTO personal_access_tokens
			(id, user_id, name, prefix, token_hash, scopes, category, workspace_id, agent_id, metadata, "grant", first_party_client, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13)`,
		tokenID, userID, name, TokenPrefix(raw), HashToken(raw), string(scopesJSON), category, input.WorkspaceID, input.AgentID, string(metadataJSON), string(grantJSON), input.FirstPartyClient, expiresAt)
	if err != nil {
		return IssuedToken{}, err
	}
	view, err := getTokenView(ctx, q, tokenID, userID)
	if err != nil {
		return IssuedToken{}, err
	}
	return IssuedToken{Token: raw, View: view}, nil
}

func decodeTokenExtras(view *TokenView, scopesJSON, grantJSON, metadataJSON []byte, firstParty bool) {
	if err := json.Unmarshal(scopesJSON, &view.Scopes); err != nil {
		view.Scopes = []string{}
	}
	var grant map[string]any
	if len(grantJSON) > 0 && string(grantJSON) != "null" {
		_ = json.Unmarshal(grantJSON, &grant)
	}
	if len(grant) == 0 {
		view.Grant = nil
	} else {
		view.Grant = grant
	}
	var meta map[string]any
	if len(metadataJSON) > 0 {
		_ = json.Unmarshal(metadataJSON, &meta)
	}
	if meta != nil {
		if stamp, ok := meta["firstPartyClient"].(map[string]any); ok && len(stamp) > 0 {
			view.FirstPartyClient = stamp
		}
		if view.Category == "" || view.Category == "user_pat" {
			if category, ok := meta["category"].(string); ok && category != "" {
				view.Category = category
			}
		}
		if view.AgentID == nil {
			if agentID, ok := meta["agentId"].(string); ok && agentID != "" {
				view.AgentID = &agentID
			}
		}
		if view.WorkspaceID == nil {
			if workspaceID, ok := meta["workspaceId"].(string); ok && workspaceID != "" {
				view.WorkspaceID = &workspaceID
			}
		}
	}
	if view.FirstPartyClient == nil && firstParty {
		view.FirstPartyClient = map[string]any{"kind": "cli"}
	}
}

func getTokenView(ctx context.Context, q dbtx, tokenID, userID string) (TokenView, error) {
	var view TokenView
	var scopesJSON, grantJSON, metadataJSON []byte
	var firstParty bool
	err := q.QueryRow(ctx, `
		SELECT id, user_id, name, prefix, scopes, category, status, workspace_id, agent_id,
			expires_at, last_used_at, revoked_at, created_at, COALESCE("grant", '{}'::jsonb),
			COALESCE(metadata, '{}'::jsonb), first_party_client
		FROM personal_access_tokens WHERE id = $1 AND user_id = $2`, tokenID, userID).Scan(
		&view.ID, &view.UserID, &view.Name, &view.Prefix, &scopesJSON, &view.Category, &view.Status,
		&view.WorkspaceID, &view.AgentID, &view.ExpiresAt, &view.LastUsedAt, &view.RevokedAt, &view.CreatedAt,
		&grantJSON, &metadataJSON, &firstParty)
	if err != nil {
		return TokenView{}, err
	}
	decodeTokenExtras(&view, scopesJSON, grantJSON, metadataJSON, firstParty)
	return view, nil
}

func (s *Service) ListTokens(ctx context.Context, userID string) ([]TokenView, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, user_id, name, prefix, scopes, category, status, workspace_id, agent_id,
			expires_at, last_used_at, revoked_at, created_at, COALESCE("grant", '{}'::jsonb),
			COALESCE(metadata, '{}'::jsonb), first_party_client
		FROM personal_access_tokens WHERE user_id = $1
		ORDER BY created_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]TokenView, 0)
	for rows.Next() {
		var view TokenView
		var scopesJSON, grantJSON, metadataJSON []byte
		var firstParty bool
		if err := rows.Scan(&view.ID, &view.UserID, &view.Name, &view.Prefix, &scopesJSON, &view.Category, &view.Status,
			&view.WorkspaceID, &view.AgentID, &view.ExpiresAt, &view.LastUsedAt, &view.RevokedAt, &view.CreatedAt,
			&grantJSON, &metadataJSON, &firstParty); err != nil {
			return nil, err
		}
		decodeTokenExtras(&view, scopesJSON, grantJSON, metadataJSON, firstParty)
		out = append(out, view)
	}
	return out, rows.Err()
}

func (s *Service) ChangePasswordAndRevokeOthers(ctx context.Context, userID, currentPassword, newPassword, keepSessionToken string) error {
	if err := s.ChangePassword(ctx, userID, currentPassword, newPassword); err != nil {
		return err
	}
	return s.DeleteUserSessions(ctx, userID, keepSessionToken)
}

func (s *Service) UpdateTokenScopes(ctx context.Context, userID, tokenID string, scopes []string) (TokenView, error) {
	normalized, err := NormalizeScopes(scopes)
	if err != nil {
		return TokenView{}, err
	}
	raw, err := json.Marshal(normalized)
	if err != nil {
		return TokenView{}, err
	}
	tag, err := s.pool.Exec(ctx, `UPDATE personal_access_tokens SET scopes = $3::jsonb, updated_at = now() WHERE id = $1 AND user_id = $2 AND status = 'active'`, tokenID, userID, string(raw))
	if err != nil {
		return TokenView{}, err
	}
	if tag.RowsAffected() == 0 {
		return TokenView{}, ErrNotFound
	}
	return getTokenView(ctx, s.pool, tokenID, userID)
}

func (s *Service) RevokeToken(ctx context.Context, userID, tokenID string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE personal_access_tokens SET status = 'revoked', revoked_at = now()
		WHERE id = $1 AND user_id = $2 AND status = 'active'`, tokenID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Service) Authenticate(ctx context.Context, rawToken string) (Principal, error) {
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" {
		return Principal{}, ErrUnauthorized
	}
	hash := HashToken(rawToken)
	if strings.HasPrefix(rawToken, "kyl_ses_") {
		return s.authenticateSession(ctx, hash)
	}
	row := s.pool.QueryRow(ctx, `
		SELECT t.id, t.user_id, t.scopes, t.category, t.workspace_id, t.agent_id, u.is_locked
		FROM personal_access_tokens t
		JOIN users u ON u.id = t.user_id
		WHERE t.token_hash = $1 AND t.status = 'active' AND t.revoked_at IS NULL
			AND (t.expires_at IS NULL OR t.expires_at > now())
		LIMIT 1`, hash)
	var principal Principal
	var scopesJSON []byte
	var locked bool
	if err := row.Scan(&principal.TokenID, &principal.UserID, &scopesJSON, &principal.Category, &principal.WorkspaceID, &principal.AgentID, &locked); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Principal{}, ErrUnauthorized
		}
		return Principal{}, err
	}
	if locked {
		return Principal{}, ErrForbidden
	}
	if err := json.Unmarshal(scopesJSON, &principal.Scopes); err != nil {
		principal.Scopes = []string{}
	}
	principal.TokenKind = "pat"
	_, _ = s.pool.Exec(ctx, `UPDATE personal_access_tokens SET last_used_at = now() WHERE id = $1`, principal.TokenID)
	return principal, nil
}

func (s *Service) authenticateSession(ctx context.Context, hash string) (Principal, error) {
	row := s.pool.QueryRow(ctx, `
		SELECT s.id, s.user_id, u.is_locked
		FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > now()
		LIMIT 1`, hash)
	var principal Principal
	var locked bool
	if err := row.Scan(&principal.TokenID, &principal.UserID, &locked); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Principal{}, ErrUnauthorized
		}
		return Principal{}, err
	}
	if locked {
		return Principal{}, ErrForbidden
	}
	principal.TokenKind = "session"
	principal.Scopes = AllScopes()
	_, _ = s.pool.Exec(ctx, `UPDATE sessions SET last_used_at = now() WHERE id = $1`, principal.TokenID)
	return principal, nil
}

func (s *Service) GetUser(ctx context.Context, userID string) (User, error) {
	user, err := getUser(ctx, s.pool, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return user, err
}

const userSelectColumns = `id, email, email_verified, name, username, display_username, image,
	two_factor_enabled, is_contributor, contributor_last_checked_at, contributor_pr_count,
	role, is_locked, created_at, updated_at`

func prefixedUserSelectColumns(alias string) string {
	prefix := alias + "."
	return prefix + "id, " + prefix + "email, " + prefix + "email_verified, " + prefix + "name, " +
		prefix + "username, " + prefix + "display_username, " + prefix + "image, " +
		prefix + "two_factor_enabled, " + prefix + "is_contributor, " + prefix + "contributor_last_checked_at, " +
		prefix + "contributor_pr_count, " + prefix + "role, " + prefix + "is_locked, " +
		prefix + "created_at, " + prefix + "updated_at"
}

func userScanDest(user *User) []any {
	return []any{
		&user.ID, &user.Email, &user.EmailVerified, &user.Name, &user.Username, &user.DisplayUsername,
		&user.Image, &user.TwoFactorEnabled, &user.IsContributor, &user.ContributorLastCheckedAt,
		&user.ContributorPrCount, &user.Role, &user.IsLocked, &user.CreatedAt, &user.UpdatedAt,
	}
}

func scanUser(scanner interface{ Scan(dest ...any) error }) (User, error) {
	var user User
	err := scanner.Scan(userScanDest(&user)...)
	user.AccountID = user.ID
	return user, err
}

func getUser(ctx context.Context, q dbtx, userID string) (User, error) {
	user, err := scanUser(q.QueryRow(ctx, `SELECT `+userSelectColumns+` FROM users WHERE id = $1`, userID))
	return user, err
}

func insertUser(ctx context.Context, q dbtx, name string, email, passwordHash *string, emailVerified bool) (User, error) {
	userID := id.New()
	var user User
	err := q.QueryRow(ctx, `
		INSERT INTO users (id, email, email_verified, name, password_hash)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING `+userSelectColumns,
		userID, email, emailVerified, name, passwordHash).Scan(userScanDest(&user)...)
	user.AccountID = user.ID
	return user, err
}

func ensurePersonalWorkspaceTx(ctx context.Context, q dbtx, userID, fallbackName string) error {
	handle := ""
	var username *string
	var name string
	if err := q.QueryRow(ctx, `SELECT username, name FROM users WHERE id = $1`, userID).Scan(&username, &name); err == nil {
		if username != nil {
			handle = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(*username), "@"))
		}
		if handle == "" {
			handle = strings.TrimSpace(name)
		}
	} else {
		handle = strings.TrimSpace(fallbackName)
	}
	workspaceName := "My workspace"
	if handle != "" {
		workspaceName = handle + "'s workspace"
	}
	var creatorID, ownerID string
	err := q.QueryRow(ctx, `SELECT creator_id, owner_id FROM workspaces WHERE id = $1`, userID).Scan(&creatorID, &ownerID)
	if err == nil {
		if creatorID != userID || ownerID != userID {
			return fmt.Errorf("personal workspace is unavailable")
		}
	} else if errors.Is(err, pgx.ErrNoRows) {
		inviteCode, inviteErr := NewInviteCode()
		if inviteErr != nil {
			return inviteErr
		}
		_, err = q.Exec(ctx, `
			INSERT INTO workspaces (id, creator_id, owner_id, name, description, invite_code, visibility, key_scheme, created_at, updated_at)
			VALUES ($1, $2, $2, $3, '', $4, 'private', 'pending', now(), now())
			ON CONFLICT (id) DO NOTHING`,
			userID, userID, workspaceName, inviteCode)
		if err != nil {
			return err
		}
	} else {
		return err
	}
	if _, err := q.Exec(ctx, `
		INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope)
		VALUES ($1, $2, $3, 'owner', 'admin', TRUE)
		ON CONFLICT (workspace_id, user_id) DO NOTHING`, id.New(), userID, userID); err != nil {
		return err
	}
	return nil
}

func NewInviteCode() (string, error) {
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	out := make([]byte, len(raw))
	for i, b := range raw {
		out[i] = alphabet[int(b)%len(alphabet)]
	}
	return string(out), nil
}

func nilString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}
