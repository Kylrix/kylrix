package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kylrix/kylrix/apps/server/internal/auth"
	"github.com/kylrix/kylrix/apps/server/internal/config"
	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type App struct {
	DB     *pgxpool.Pool
	Auth   *auth.Service
	Config config.Config
	Logger *slog.Logger
}

func New(pool *pgxpool.Pool, cfg config.Config, logger *slog.Logger) *App {
	if logger == nil {
		logger = slog.Default()
	}
	return &App{
		DB:     pool,
		Auth:   auth.NewService(pool),
		Config: cfg,
		Logger: logger,
	}
}

type dbtx interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

type changeEvent struct {
	UserID      string
	WorkspaceID *string
	EntityKind  string
	EntityID    string
	Operation   string
	TableID     string
	Payload     map[string]any
	ClientID    *string
	QueueJob    bool
}

func (a *App) recordChange(ctx context.Context, q dbtx, ev changeEvent) error {
	payload, err := json.Marshal(jsonMap(ev.Payload))
	if err != nil {
		return err
	}
	action := "create"
	switch ev.Operation {
	case "update":
		action = "update"
	case "delete":
		action = "delete"
	case "create":
		action = "create"
	default:
		action = ev.Operation
	}
	tableID := ev.TableID
	if tableID == "" {
		tableID = ev.EntityKind
	}
	if _, err := q.Exec(ctx, `
		INSERT INTO realtime_events (user_id, workspace_id, kind, row_id, action, table_id, payload)
		VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
		ev.UserID, ev.WorkspaceID, ev.EntityKind, ev.EntityID, action, tableID, string(payload)); err != nil {
		return err
	}
	if ev.EntityKind != "workspace_object" && ev.EntityKind != "form_response" && ev.EntityKind != "realtime" {
		if _, err := q.Exec(ctx, `
			INSERT INTO sync_changes (user_id, workspace_id, entity_kind, entity_id, operation, payload, client_id)
			VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
			ev.UserID, ev.WorkspaceID, ev.EntityKind, ev.EntityID, ev.Operation, string(payload), ev.ClientID); err != nil {
			return err
		}
	}
	if ev.QueueJob {
		jobPayload, _ := json.Marshal(map[string]any{
			"userId":      ev.UserID,
			"workspaceId": ev.WorkspaceID,
			"kind":        ev.EntityKind,
			"action":      ev.Operation,
			"id":          ev.EntityID,
			"row":         ev.Payload,
		})
		if _, err := q.Exec(ctx, `
			INSERT INTO outbox_jobs (id, kind, payload)
			VALUES ($1, 'flow.event', $2::jsonb)`, id.New(), string(jobPayload)); err != nil {
			return err
		}
	}
	return nil
}

func (a *App) withTx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	tx, err := a.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func wrapDBError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return NotFound("")
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505":
			return Conflict("A record with that value already exists")
		case "23503":
			return BadRequest("Referenced record does not exist")
		case "23514":
			return BadRequest("Value violates a database constraint")
		}
	}
	return err
}

func workspaceIDFromBody(body map[string]any) *string {
	if value, ok := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id"); ok {
		return value
	}
	return nil
}

func limitValue(limit int) int {
	if limit <= 0 {
		return 200
	}
	if limit > 500 {
		return 500
	}
	return limit
}

func (a *App) audit(ctx context.Context, q dbtx, userID *string, action, resourceKind, resourceID string, metadata map[string]any) {
	if q == nil {
		q = a.DB
	}
	payload, _ := json.Marshal(jsonMap(metadata))
	if _, err := q.Exec(ctx, `
		INSERT INTO audit_logs (id, user_id, action, resource_kind, resource_id, metadata)
		VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
		id.New(), userID, action, nullableString(resourceKind), nullableString(resourceID), string(payload)); err != nil {
		a.Logger.Warn("audit write failed", "action", action, "error", err.Error())
	}
}

func nullableString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func (a *App) Audit(ctx context.Context, userID *string, action, resourceKind, resourceID string, metadata map[string]any) {
	a.audit(ctx, a.DB, userID, action, resourceKind, resourceID, metadata)
}

func (a *App) Health(ctx context.Context) error {
	return a.health(ctx)
}

func (a *App) health(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return a.DB.Ping(ctx)
}

func (a *App) Version() string {
	return "0.1.0-additive"
}

func safeError(err error) string {
	if err == nil {
		return ""
	}
	return fmt.Sprintf("%T: %v", err, err)
}
