package auth

import (
	"context"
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
	ID            string    `json:"id"`
	AccountID     string    `json:"accountId"`
	Email         *string   `json:"email"`
	EmailVerified bool      `json:"emailVerified"`
	Name          string    `json:"name"`
	Username      *string   `json:"username"`
	Role          string    `json:"role"`
	IsLocked      bool      `json:"isLocked"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

type TokenView struct {
	ID          string     `json:"id"`
	UserID      string     `json:"userId"`
	Name        string     `json:"name"`
	Prefix      string     `json:"prefix"`
	Scopes      []string   `json:"scopes"`
	Category    string     `json:"category"`
	Status      string     `json:"status"`
	WorkspaceID *string    `json:"workspaceId"`
	AgentID     *string    `json:"agentId"`
	ExpiresAt   *time.Time `json:"expiresAt"`
	LastUsedAt  *time.Time `json:"lastUsedAt"`
	RevokedAt   *time.Time `json:"revokedAt"`
	CreatedAt   time.Time  `json:"createdAt"`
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
	Name        string
	Scopes      []string
	Category    string
	WorkspaceID *string
	AgentID     *string
	ExpiresAt   *time.Time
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
		SELECT id, email, email_verified, name, username, role, is_locked, password_hash, created_at, updated_at
		FROM users WHERE lower(email) = lower($1) LIMIT 1`, email)
	var user User
	var hash *string
	if err := row.Scan(&user.ID, &user.Email, &user.EmailVerified, &user.Name, &user.Username, &user.Role, &user.IsLocked, &hash, &user.CreatedAt, &user.UpdatedAt); err != nil {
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
	raw, err := NewPATToken()
	if err != nil {
		return IssuedToken{}, err
	}
	category := strings.TrimSpace(input.Category)
	if category == "" {
		category = "user_pat"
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
	_, err = q.Exec(ctx, `
		INSERT INTO personal_access_tokens
			(id, user_id, name, prefix, token_hash, scopes, category, workspace_id, agent_id, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)`,
		tokenID, userID, name, TokenPrefix(raw), HashToken(raw), string(scopesJSON), category, input.WorkspaceID, input.AgentID, expiresAt)
	if err != nil {
		return IssuedToken{}, err
	}
	view, err := getTokenView(ctx, q, tokenID, userID)
	if err != nil {
		return IssuedToken{}, err
	}
	return IssuedToken{Token: raw, View: view}, nil
}

func getTokenView(ctx context.Context, q dbtx, tokenID, userID string) (TokenView, error) {
	var view TokenView
	var scopesJSON []byte
	err := q.QueryRow(ctx, `
		SELECT id, user_id, name, prefix, scopes, category, status, workspace_id, agent_id,
			expires_at, last_used_at, revoked_at, created_at
		FROM personal_access_tokens WHERE id = $1 AND user_id = $2`, tokenID, userID).Scan(
		&view.ID, &view.UserID, &view.Name, &view.Prefix, &scopesJSON, &view.Category, &view.Status,
		&view.WorkspaceID, &view.AgentID, &view.ExpiresAt, &view.LastUsedAt, &view.RevokedAt, &view.CreatedAt)
	if err != nil {
		return TokenView{}, err
	}
	if err := json.Unmarshal(scopesJSON, &view.Scopes); err != nil {
		view.Scopes = []string{}
	}
	return view, nil
}

func (s *Service) ListTokens(ctx context.Context, userID string) ([]TokenView, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, user_id, name, prefix, scopes, category, status, workspace_id, agent_id,
			expires_at, last_used_at, revoked_at, created_at
		FROM personal_access_tokens WHERE user_id = $1
		ORDER BY created_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]TokenView, 0)
	for rows.Next() {
		var view TokenView
		var scopesJSON []byte
		if err := rows.Scan(&view.ID, &view.UserID, &view.Name, &view.Prefix, &scopesJSON, &view.Category, &view.Status,
			&view.WorkspaceID, &view.AgentID, &view.ExpiresAt, &view.LastUsedAt, &view.RevokedAt, &view.CreatedAt); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(scopesJSON, &view.Scopes); err != nil {
			view.Scopes = []string{}
		}
		out = append(out, view)
	}
	return out, rows.Err()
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

func getUser(ctx context.Context, q dbtx, userID string) (User, error) {
	var user User
	err := q.QueryRow(ctx, `
		SELECT id, email, email_verified, name, username, role, is_locked, created_at, updated_at
		FROM users WHERE id = $1`, userID).Scan(
		&user.ID, &user.Email, &user.EmailVerified, &user.Name, &user.Username, &user.Role,
		&user.IsLocked, &user.CreatedAt, &user.UpdatedAt)
	user.AccountID = user.ID
	return user, err
}

func insertUser(ctx context.Context, q dbtx, name string, email, passwordHash *string, emailVerified bool) (User, error) {
	userID := id.New()
	var user User
	err := q.QueryRow(ctx, `
		INSERT INTO users (id, email, email_verified, name, password_hash)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, email, email_verified, name, username, role, is_locked, created_at, updated_at`,
		userID, email, emailVerified, name, passwordHash).Scan(
		&user.ID, &user.Email, &user.EmailVerified, &user.Name, &user.Username, &user.Role,
		&user.IsLocked, &user.CreatedAt, &user.UpdatedAt)
	user.AccountID = user.ID
	return user, err
}

func ensurePersonalWorkspaceTx(ctx context.Context, q dbtx, userID, name string) error {
	workspaceID := id.New()
	workspaceName := "Personal"
	if strings.TrimSpace(name) != "" {
		workspaceName = "Personal"
	}
	inviteCode := id.New()
	if _, err := q.Exec(ctx, `
		INSERT INTO workspaces (id, creator_id, owner_id, name, description, invite_code, visibility, key_scheme)
		VALUES ($1, $2, $2, $3, '', $4, 'private', 'pending')`,
		workspaceID, userID, workspaceName, inviteCode); err != nil {
		return err
	}
	_, err := q.Exec(ctx, `
		INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, keychain_scope)
		VALUES ($1, $2, $3, 'owner', 'admin', TRUE)`, id.New(), workspaceID, userID)
	return err
}
