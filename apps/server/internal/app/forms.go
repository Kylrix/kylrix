package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

type formRecord struct {
	ID            string
	UserID        string
	Title         string
	Description   string
	Fields        []any
	Schema        map[string]any
	Metadata      map[string]any
	IsPublic      bool
	IsPublished   bool
	IsClosed      bool
	IsWorkspace   bool
	WorkspaceID   *string
	ResponseCount int
	IsTrashed     bool
	DeletedAt     *time.Time
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

func (f formRecord) view() map[string]any {
	return map[string]any{
		"id":            f.ID,
		"userId":        f.UserID,
		"title":         f.Title,
		"description":   f.Description,
		"fields":        f.Fields,
		"schema":        f.Fields,
		"fieldCount":    len(f.Fields),
		"responseCount": f.ResponseCount,
		"isPublic":      f.IsPublic || f.IsPublished,
		"isPublished":   f.IsPublished || f.IsPublic,
		"isClosed":      f.IsClosed,
		"isWorkspace":   f.IsWorkspace,
		"workspaceId":   f.WorkspaceID,
		"metadata":      f.Metadata,
		"createdAt":     f.CreatedAt,
		"updatedAt":     f.UpdatedAt,
	}
}

const formColumns = `f.id, f.user_id, f.title, f.description, f.fields, f.schema_json, f.metadata,
	f.is_public, f.is_published, f.is_closed, f.is_workspace, f.workspace_id,
	(SELECT count(*) FROM form_responses fr WHERE fr.form_id = f.id) AS response_count,
	f.is_trashed, f.deleted_at, f.created_at, f.updated_at`

func scanForm(scanner rowScanner) (formRecord, error) {
	var f formRecord
	var fieldsJSON, schemaJSON, metadataJSON []byte
	err := scanner.Scan(&f.ID, &f.UserID, &f.Title, &f.Description, &fieldsJSON, &schemaJSON, &metadataJSON,
		&f.IsPublic, &f.IsPublished, &f.IsClosed, &f.IsWorkspace, &f.WorkspaceID, &f.ResponseCount,
		&f.IsTrashed, &f.DeletedAt, &f.CreatedAt, &f.UpdatedAt)
	if err != nil {
		return f, err
	}
	f.Fields = decodeJSONSlice(fieldsJSON)
	f.Schema = decodeJSONMap(schemaJSON)
	f.Metadata = decodeJSONMap(metadataJSON)
	return f, nil
}

func normalizeFormFieldsJSON(value any) ([]any, []byte, map[string]any) {
	if text, ok := value.(string); ok {
		var parsed any
		if err := json.Unmarshal([]byte(text), &parsed); err == nil {
			value = parsed
		} else {
			value = []any{}
		}
	}
	rawList, ok := value.([]any)
	if !ok {
		if value == nil {
			rawList = []any{}
		} else {
			rawList = []any{}
		}
	}
	out := make([]any, 0, len(rawList))
	for _, entry := range rawList {
		if len(out) >= 50 {
			break
		}
		switch item := entry.(type) {
		case string:
			label := strings.TrimSpace(stringValue(item, 200))
			if label != "" {
				out = append(out, map[string]any{"id": id.New(), "label": label, "type": "text", "required": false, "options": []any{}})
			}
		case map[string]any:
			label := strings.TrimSpace(stringValue(firstPresent(item, "label", "title"), 200))
			if label == "" {
				continue
			}
			fieldID := strings.TrimSpace(stringValue(firstPresent(item, "id"), 120))
			if fieldID == "" {
				fieldID = id.New()
			}
			fieldType := strings.TrimSpace(stringValue(firstPresent(item, "type"), 40))
			switch fieldType {
			case "text", "textarea", "long_text", "email", "number", "select", "radio", "checkbox":
			default:
				fieldType = "text"
			}
			options := []any{}
			if list, ok := item["options"].([]any); ok {
				for _, option := range list {
					if len(options) >= 20 {
						break
					}
					if text := strings.TrimSpace(stringValue(option, 200)); text != "" {
						options = append(options, text)
					}
				}
			}
			if list, ok := item["options"].([]string); ok {
				for _, option := range list {
					if len(options) >= 20 {
						break
					}
					if text := strings.TrimSpace(stringValue(option, 200)); text != "" {
						options = append(options, text)
					}
				}
			}
			normalized := map[string]any{
				"id": fieldID, "label": label, "type": fieldType,
				"required": boolValue(firstPresent(item, "required")), "options": options,
			}
			for key, v := range item {
				if _, exists := normalized[key]; !exists {
					normalized[key] = v
				}
			}
			out = append(out, normalized)
		}
	}
	raw, _ := json.Marshal(out)
	return out, raw, map[string]any{"fields": out}
}

func (a *App) ListForms(ctx context.Context, userID string, workspaceID *string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `SELECT `+formColumns+` FROM forms f
			WHERE f.is_trashed = FALSE AND f.deleted_at IS NULL AND (
				f.workspace_id = $2 OR EXISTS (
					SELECT 1 FROM workspace_objects wo
					WHERE wo.entity_kind = 'form' AND wo.entity_id = f.id AND wo.workspace_id = $2
				)
			) ORDER BY f.updated_at DESC LIMIT $1`, limit, *ws)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+formColumns+` FROM forms f
			WHERE f.user_id = $1 AND f.workspace_id IS NULL AND f.is_workspace = FALSE
				AND f.is_trashed = FALSE AND f.deleted_at IS NULL
			ORDER BY f.updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanForm(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetForm(ctx context.Context, userID, formID string) (map[string]any, error) {
	rec, err := scanForm(a.DB.QueryRow(ctx, `SELECT `+formColumns+` FROM forms f WHERE f.id = $1 AND f.is_trashed = FALSE AND f.deleted_at IS NULL`, formID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Form not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func (a *App) CreateForm(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	title := strings.TrimSpace(stringValue(firstPresent(body, "title"), 200))
	if title == "" {
		return nil, BadRequest("Give the form a title")
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	fields, fieldsJSON, schemaMap := normalizeFormFieldsJSON(firstPresent(body, "fields", "schema"))
	schemaJSON, _ := json.Marshal(schemaMap)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	description := stringValue(firstPresent(body, "description"), 2000)
	published := boolValue(firstPresent(body, "isPublished", "is_published"))
	closed := boolValue(firstPresent(body, "isClosed", "is_closed"))
	formID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO forms (id, user_id, title, description, fields, schema_json, metadata,
				is_public, is_published, is_closed, is_workspace, workspace_id, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$8,$9,$10,$11,$12,$12)`,
			formID, userID, title, description, string(fieldsJSON), string(schemaJSON), string(metadataJSON),
			published, closed, workspaceID != nil, workspaceID, now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "form", formID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "form", EntityID: formID,
			Operation: "create", TableID: "forms",
			Payload: map[string]any{
				"id": formID, "title": title, "description": description, "fields": fields,
				"isPublished": published, "isClosed": closed, "responseCount": 0,
				"workspaceId": workspaceID, "createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if published {
		_ = a.syncPublishedFormToFeed(ctx, userID, formID, true)
	}
	return a.GetForm(ctx, userID, formID)
}

func (a *App) UpdateForm(ctx context.Context, userID, formID string, body map[string]any) (map[string]any, error) {
	rec, err := scanForm(a.DB.QueryRow(ctx, `SELECT `+formColumns+` FROM forms f WHERE f.id = $1 AND f.is_trashed = FALSE AND f.deleted_at IS NULL`, formID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Form not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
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
	if value, ok := pickString(body, "title"); ok {
		if trimmed := strings.TrimSpace(value); trimmed == "" {
			return nil, BadRequest("Give the form a title")
		} else {
			title = stringValue(trimmed, 200)
		}
	}
	description := rec.Description
	if value, ok := pickString(body, "description"); ok {
		description = stringValue(value, 2000)
	}
	fields := rec.Fields
	fieldsJSON := mustJSON(fields)
	schemaJSON := mustJSON(rec.Schema)
	if value, present := pick(body, "fields", "schema"); present {
		var fieldsRaw []byte
		var schemaMap map[string]any
		fields, fieldsRaw, schemaMap = normalizeFormFieldsJSON(value)
		fieldsJSON = fieldsRaw
		schemaMap["fields"] = fields
		schemaJSON, _ = json.Marshal(schemaMap)
	}
	published := rec.IsPublished || rec.IsPublic
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
		published = value
	}
	closed := rec.IsClosed
	if value, ok := pickBool(body, "isClosed", "is_closed"); ok {
		closed = value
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
			UPDATE forms SET title=$2, description=$3, fields=$4::jsonb, schema_json=$5::jsonb,
				metadata=$6::jsonb, is_public=$7, is_published=$7, is_closed=$8, is_workspace=$9,
				workspace_id=$10, updated_at=$11 WHERE id=$1`,
			formID, title, description, string(fieldsJSON), string(schemaJSON), string(metadataJSON),
			published, closed, newWorkspace != nil, newWorkspace, now); err != nil {
			return err
		}
		if workspaceChanged {
			if err := a.setWorkspaceLinkTx(ctx, tx, rec.UserID, "form", formID, newWorkspace); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: newWorkspace, EntityKind: "form", EntityID: formID,
			Operation: "update", TableID: "forms",
			Payload: map[string]any{
				"id": formID, "title": title, "description": description, "fields": fields,
				"isPublished": published, "isClosed": closed, "workspaceId": newWorkspace, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if published || rec.IsPublished || rec.IsPublic {
		_ = a.syncPublishedFormToFeed(ctx, rec.UserID, formID, published)
	}
	return a.GetForm(ctx, userID, formID)
}

func (a *App) DeleteForm(ctx context.Context, userID, formID string) (map[string]any, error) {
	rec, err := scanForm(a.DB.QueryRow(ctx, `SELECT `+formColumns+` FROM forms f WHERE f.id = $1 AND f.is_trashed = FALSE AND f.deleted_at IS NULL`, formID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Form not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE forms SET is_trashed = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1`, formID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: rec.WorkspaceID, EntityKind: "form", EntityID: formID,
			Operation: "delete", TableID: "forms", Payload: map[string]any{"id": formID, "deletedAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": formID, "trashed": true, "success": true}, nil
}

func (a *App) ListFormResponses(ctx context.Context, userID, formID string) ([]map[string]any, error) {
	rec, err := scanForm(a.DB.QueryRow(ctx, `SELECT `+formColumns+` FROM forms f WHERE f.id = $1 AND f.is_trashed = FALSE AND f.deleted_at IS NULL`, formID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Form not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, data, metadata, created_at FROM form_responses
		WHERE form_id = $1 ORDER BY created_at DESC LIMIT 1000`, formID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var responseID string
		var dataJSON, metadataJSON []byte
		var createdAt time.Time
		if err := rows.Scan(&responseID, &dataJSON, &metadataJSON, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": responseID, "formId": formID, "data": decodeJSONMap(dataJSON),
			"metadata": decodeJSONMap(metadataJSON), "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) SubmitFormResponse(ctx context.Context, actorUserID *string, formID string, data map[string]any, metadata map[string]any) (map[string]any, error) {
	if data == nil {
		data = map[string]any{}
	}
	var ownerID string
	var workspaceID *string
	var isPublished, isPublic, isClosed, isTrashed bool
	err := a.DB.QueryRow(ctx, `
		SELECT user_id, workspace_id, is_published, is_public, is_closed, is_trashed
		FROM forms WHERE id = $1 AND deleted_at IS NULL`, formID).
		Scan(&ownerID, &workspaceID, &isPublished, &isPublic, &isClosed, &isTrashed)
	if errors.Is(err, pgx.ErrNoRows) || isTrashed {
		return nil, NotFound("Form not found")
	}
	if err != nil {
		return nil, err
	}
	if actorUserID == nil {
		if !isPublished && !isPublic {
			return nil, NotFound("Form is not open")
		}
		if isClosed {
			return nil, BadRequest("This form is closed")
		}
	} else if *actorUserID != ownerID {
		if !a.canReadRecord(ctx, *actorUserID, ownerID, workspaceID) && !isPublished && !isPublic {
			return nil, NotFound("Form not found")
		}
	}
	responseID := id.New()
	dataJSON, _ := json.Marshal(jsonMap(data))
	metadataJSON, _ := json.Marshal(jsonMap(metadata))
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO form_responses (id, form_id, user_id, data, metadata, created_at)
			VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6)`,
			responseID, formID, actorUserID, string(dataJSON), string(metadataJSON), now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE forms SET response_count = (SELECT count(*) FROM form_responses WHERE form_id = $1), updated_at = $2
			WHERE id = $1`, formID, now); err != nil {
			return err
		}
		userID := ownerID
		if actorUserID != nil {
			userID = *actorUserID
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "form_response", EntityID: responseID,
			Operation: "create", TableID: "form_responses",
			Payload: map[string]any{
				"id": responseID, "formId": formID, "data": decodeJSONMap(dataJSON), "createdAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	if _, err := a.DB.Exec(ctx, `UPDATE forms SET response_count = (SELECT count(*) FROM form_responses WHERE form_id = $1) WHERE id = $1`, formID); err != nil {
		a.Logger.Warn("form response count refresh failed", "formId", formID, "error", err.Error())
	}
	return map[string]any{"id": responseID, "formId": formID, "data": data, "createdAt": now}, nil
}
