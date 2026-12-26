package app

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

type RealtimeEvent struct {
	Seq         int64
	UserID      *string
	WorkspaceID *string
	Kind        string
	RowID       string
	Action      string
	TableID     string
	Payload     map[string]any
	CreatedAt   time.Time
}

func (e RealtimeEvent) View() map[string]any {
	return map[string]any{
		"seq": e.Seq, "id": itoa(int(e.Seq)), "userId": e.UserID, "workspaceId": e.WorkspaceID,
		"kind": e.Kind, "rowId": e.RowID, "row_id": e.RowID, "action": e.Action,
		"tableId": e.TableID, "table_id": e.TableID, "payload": e.Payload, "createdAt": e.CreatedAt,
	}
}

func (a *App) ListRealtimeEvents(ctx context.Context, userID string, workspaceID *string, since int64, limit int) ([]RealtimeEvent, error) {
	limit = limitValue(limit)
	if limit > 200 {
		limit = 200
	}
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `
			SELECT seq, user_id, workspace_id, kind, row_id, action, table_id, payload, created_at
			FROM realtime_events
			WHERE workspace_id = $1 AND seq > $2
			ORDER BY seq ASC LIMIT $3`, *ws, since, limit)
	} else {
		rows, err = a.DB.Query(ctx, `
			SELECT seq, user_id, workspace_id, kind, row_id, action, table_id, payload, created_at
			FROM realtime_events
			WHERE user_id = $1 AND workspace_id IS NULL AND seq > $2
			ORDER BY seq ASC LIMIT $3`, userID, since, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]RealtimeEvent, 0)
	for rows.Next() {
		var ev RealtimeEvent
		var payloadJSON []byte
		if err := rows.Scan(&ev.Seq, &ev.UserID, &ev.WorkspaceID, &ev.Kind, &ev.RowID, &ev.Action, &ev.TableID, &payloadJSON, &ev.CreatedAt); err != nil {
			return nil, err
		}
		ev.Payload = decodeJSONMap(payloadJSON)
		out = append(out, ev)
	}
	return out, rows.Err()
}

func (a *App) LatestRealtimeSeq(ctx context.Context, userID string, workspaceID *string) (int64, error) {
	ws := normalizeWorkspaceID(workspaceID)
	var seq int64
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return 0, err
		}
		err = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(seq), 0) FROM realtime_events WHERE workspace_id = $1`, *ws).Scan(&seq)
	} else {
		err = a.DB.QueryRow(ctx, `SELECT COALESCE(MAX(seq), 0) FROM realtime_events WHERE user_id = $1 AND workspace_id IS NULL`, userID).Scan(&seq)
	}
	return seq, err
}

func (a *App) CleanupOldRealtimeEvents(ctx context.Context, olderThan time.Duration) (int64, error) {
	cutoff := time.Now().UTC().Add(-olderThan)
	tag, err := a.DB.Exec(ctx, `DELETE FROM realtime_events WHERE created_at < $1`, cutoff)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}
