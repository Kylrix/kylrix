package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type eventRecord struct {
	ID             string
	CreatorID      string
	Title          string
	Description    string
	StartsAt       *time.Time
	EndsAt         *time.Time
	AllDay         bool
	Location       *string
	MeetingURL     *string
	RecurrenceRule *string
	WorkspaceID    *string
	IsPublic       bool
	IsPublished    bool
	IsTrashed      bool
	Metadata       map[string]any
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

func (e eventRecord) view() map[string]any {
	return map[string]any{
		"id":             e.ID,
		"creatorId":      e.CreatorID,
		"title":          e.Title,
		"description":    e.Description,
		"startsAt":       timeString(e.StartsAt),
		"endsAt":         timeString(e.EndsAt),
		"allDay":         e.AllDay,
		"location":       e.Location,
		"meetingUrl":     e.MeetingURL,
		"recurrenceRule": e.RecurrenceRule,
		"workspaceId":    e.WorkspaceID,
		"isPublic":       e.IsPublic || e.IsPublished,
		"isPublished":    e.IsPublished || e.IsPublic,
		"isTrashed":      e.IsTrashed,
		"metadata":       e.Metadata,
		"createdAt":      e.CreatedAt,
		"updatedAt":      e.UpdatedAt,
	}
}

const eventColumns = `id, creator_id, title, description, starts_at, ends_at, all_day, location,
	meeting_url, recurrence_rule, workspace_id, is_public, is_published, is_trashed, metadata,
	created_at, updated_at`

func scanEvent(scanner rowScanner) (eventRecord, error) {
	var e eventRecord
	var metadataJSON []byte
	err := scanner.Scan(&e.ID, &e.CreatorID, &e.Title, &e.Description, &e.StartsAt, &e.EndsAt, &e.AllDay,
		&e.Location, &e.MeetingURL, &e.RecurrenceRule, &e.WorkspaceID, &e.IsPublic, &e.IsPublished,
		&e.IsTrashed, &metadataJSON, &e.CreatedAt, &e.UpdatedAt)
	if err != nil {
		return e, err
	}
	e.Metadata = decodeJSONMap(metadataJSON)
	return e, nil
}

func (a *App) ListEvents(ctx context.Context, userID string, workspaceID *string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `SELECT `+eventColumns+` FROM events e
			WHERE e.is_trashed = FALSE AND (
				e.workspace_id = $2 OR EXISTS (
					SELECT 1 FROM workspace_objects wo
					WHERE wo.entity_kind = 'event' AND wo.entity_id = e.id AND wo.workspace_id = $2
				)
			) ORDER BY e.starts_at ASC NULLS LAST, e.updated_at DESC LIMIT $1`, limit, *ws)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+eventColumns+` FROM events
			WHERE creator_id = $1 AND workspace_id IS NULL AND is_trashed = FALSE
			ORDER BY starts_at ASC NULLS LAST, updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanEvent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetEvent(ctx context.Context, userID, eventID string) (map[string]any, error) {
	rec, err := scanEvent(a.DB.QueryRow(ctx, `SELECT `+eventColumns+` FROM events WHERE id = $1 AND is_trashed = FALSE`, eventID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Event not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.CreatorID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func (a *App) CreateEvent(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title", "name"), 206))
	if title == "" {
		return nil, BadRequest("Give the event a title")
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	startsAt, err := parseTimeValue(firstPresent(body, "startsAt", "starts_at", "start"))
	if err != nil {
		return nil, BadRequest(err.Error())
	}
	endsAt, err := parseTimeValue(firstPresent(body, "endsAt", "ends_at", "end"))
	if err != nil {
		return nil, BadRequest(err.Error())
	}
	allDay := boolValue(firstPresent(body, "allDay", "all_day"))
	location := optionalString(firstPresent(body, "location"), 300)
	meetingURL := optionalString(firstPresent(body, "meetingUrl", "meeting_url"), 500)
	recurrence := optionalString(firstPresent(body, "recurrenceRule", "recurrence_rule"), 300)
	published := boolValue(firstPresent(body, "isPublished", "is_published")) || boolValue(firstPresent(body, "isPublic", "is_public"))
	description := stringValue(firstPresent(body, "description"), 20000)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	eventID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO events (id, creator_id, title, description, starts_at, ends_at, all_day, location,
				meeting_url, recurrence_rule, workspace_id, is_public, is_published, metadata, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13::jsonb,$14,$14)`,
			eventID, userID, title, description, startsAt, endsAt, allDay, location, meetingURL, recurrence,
			workspaceID, published, string(metadataJSON), now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "event", eventID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "event", EntityID: eventID,
			Operation: "create", TableID: "events",
			Payload: map[string]any{
				"id": eventID, "title": title, "description": description,
				"startsAt": timeString(startsAt), "endsAt": timeString(endsAt), "allDay": allDay,
				"location": location, "meetingUrl": meetingURL, "recurrenceRule": recurrence,
				"workspaceId": workspaceID, "isPublic": published, "isPublished": published,
				"createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetEvent(ctx, userID, eventID)
}

func (a *App) UpdateEvent(ctx context.Context, userID, eventID string, body map[string]any) (map[string]any, error) {
	rec, err := scanEvent(a.DB.QueryRow(ctx, `SELECT `+eventColumns+` FROM events WHERE id = $1 AND is_trashed = FALSE`, eventID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Event not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.CreatorID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	newWorkspace, workspaceChanged, err := a.applyWorkspaceFields(ctx, body, rec.WorkspaceID)
	if err != nil {
		return nil, err
	}
	if workspaceChanged {
		newWorkspace, err = a.resolveWriteWorkspace(ctx, userID, newWorkspace)
		if err != nil {
			return nil, err
		}
	}
	title := rec.Title
	if value, ok := pickString(body, "title", "name"); ok && strings.TrimSpace(value) != "" {
		title = stringValue(strings.TrimSpace(value), 206)
	}
	description := rec.Description
	if value, ok := pickString(body, "description"); ok {
		description = stringValue(value, 20000)
	}
	startsAt := rec.StartsAt
	if value, present := pick(body, "startsAt", "starts_at", "start"); present {
		parsed, err := parseTimeValue(value)
		if err != nil {
			return nil, BadRequest(err.Error())
		}
		startsAt = parsed
	}
	endsAt := rec.EndsAt
	if value, present := pick(body, "endsAt", "ends_at", "end"); present {
		parsed, err := parseTimeValue(value)
		if err != nil {
			return nil, BadRequest(err.Error())
		}
		endsAt = parsed
	}
	allDay := rec.AllDay
	if value, ok := pickBool(body, "allDay", "all_day"); ok {
		allDay = value
	}
	location := rec.Location
	if value, ok := pickOptionalString(body, "location"); ok {
		location = value
	}
	meetingURL := rec.MeetingURL
	if value, ok := pickOptionalString(body, "meetingUrl", "meeting_url"); ok {
		meetingURL = value
	}
	recurrence := rec.RecurrenceRule
	if value, ok := pickOptionalString(body, "recurrenceRule", "recurrence_rule"); ok {
		recurrence = value
	}
	published := rec.IsPublished
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
		published = value
	} else if value, ok := pickBool(body, "isPublic", "is_public"); ok {
		published = value
	}
	metadata := rec.Metadata
	if value, ok := pick(body, "metadata"); ok {
		merged, err := mergeMetadata(mustJSON(metadata), value)
		if err != nil {
			return nil, wrapDBError(err)
		}
		metadata = decodeJSONMap(merged)
	}
	metadataJSON, _ := json.Marshal(metadata)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE events SET title=$2, description=$3, starts_at=$4, ends_at=$5, all_day=$6, location=$7,
				meeting_url=$8, recurrence_rule=$9, workspace_id=$10, is_public=$11, is_published=$11,
				metadata=$12::jsonb, updated_at=$13 WHERE id=$1`,
			eventID, title, description, startsAt, endsAt, allDay, location, meetingURL, recurrence,
			newWorkspace, published, string(metadataJSON), now); err != nil {
			return err
		}
		if workspaceChanged {
			if err := a.setWorkspaceLinkTx(ctx, tx, rec.CreatorID, "event", eventID, newWorkspace); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.CreatorID, WorkspaceID: newWorkspace, EntityKind: "event", EntityID: eventID,
			Operation: "update", TableID: "events",
			Payload: map[string]any{
				"id": eventID, "title": title, "description": description,
				"startsAt": timeString(startsAt), "endsAt": timeString(endsAt), "allDay": allDay,
				"location": location, "meetingUrl": meetingURL, "recurrenceRule": recurrence,
				"workspaceId": newWorkspace, "isPublic": published, "isPublished": published, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetEvent(ctx, userID, eventID)
}

func (a *App) DeleteEvent(ctx context.Context, userID, eventID string) (map[string]any, error) {
	rec, err := scanEvent(a.DB.QueryRow(ctx, `SELECT `+eventColumns+` FROM events WHERE id = $1 AND is_trashed = FALSE`, eventID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Event not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.CreatorID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE events SET is_trashed = TRUE, updated_at = $2 WHERE id = $1`, eventID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.CreatorID, WorkspaceID: rec.WorkspaceID, EntityKind: "event", EntityID: eventID,
			Operation: "delete", TableID: "events", Payload: map[string]any{"id": eventID},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": eventID, "success": true}, nil
}
