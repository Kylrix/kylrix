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

type compatFlowRow struct {
	ID, UserID, WorkflowID, Name, Description, Kind, ReviewStatus string
	IsPublic, IsPublished                                         bool
	WorkspaceID                                                   *string
	Metadata, Steps, Triggers                                     []byte
	InstallCount, Version                                         int
	CreatedAt, UpdatedAt                                          time.Time
}

func jsonListLength(raw []byte) int {
	if len(raw) == 0 {
		return 0
	}
	var list []any
	if json.Unmarshal(raw, &list) != nil {
		return 0
	}
	return len(list)
}

func jsonListValue(raw []byte) []any {
	if len(raw) == 0 {
		return []any{}
	}
	var list []any
	if json.Unmarshal(raw, &list) != nil {
		return []any{}
	}
	return list
}

func flowMetaWorkspace(raw []byte) any {
	if len(raw) == 0 {
		return nil
	}
	var meta map[string]any
	if json.Unmarshal(raw, &meta) != nil {
		return nil
	}
	for _, key := range []string{"workspaceId", "projectId"} {
		if text, ok := meta[key].(string); ok && strings.TrimSpace(text) != "" {
			return strings.TrimSpace(text)
		}
	}
	return nil
}

func (r compatFlowRow) summary(isOwner bool, detail bool) map[string]any {
	pub := r.IsPublic || r.IsPublished
	out := map[string]any{
		"id": r.ID, "workflowId": r.WorkflowID, "name": r.Name, "description": r.Description,
		"kind": r.Kind, "isPublic": pub, "isPublished": pub, "workspaceId": flowMetaWorkspace(r.Metadata),
		"reviewStatus": r.ReviewStatus, "stepCount": jsonListLength(r.Steps),
		"triggerCount": jsonListLength(r.Triggers), "installCount": r.InstallCount,
		"version": r.Version, "createdAt": isoValue(r.CreatedAt), "updatedAt": isoValue(r.UpdatedAt),
	}
	if isOwner {
		out["ownerId"] = r.UserID
	}
	if detail {
		out["steps"] = jsonListValue(r.Steps)
		out["triggers"] = jsonListValue(r.Triggers)
		out["isOwner"] = isOwner
	}
	return out
}

func (a *App) compatLoadFlow(ctx context.Context, id string) (*compatFlowRow, error) {
	if strings.TrimSpace(id) == "" {
		return nil, nil
	}
	var r compatFlowRow
	err := a.DB.QueryRow(ctx, `
		SELECT id, user_id, COALESCE(workflow_id, id), name, description, COALESCE(flow_kind, kind),
		       COALESCE(review_status, 'approved'), COALESCE(is_public, FALSE), COALESCE(is_published, FALSE),
		       metadata, steps, COALESCE(triggers, '[]'::jsonb), COALESCE(install_count, 0), COALESCE(version, 1),
		       created_at, updated_at
		FROM workflows
		WHERE (id = $1 OR workflow_id = $1) AND is_trashed = FALSE AND deleted_at IS NULL
		LIMIT 1`, id).
		Scan(&r.ID, &r.UserID, &r.WorkflowID, &r.Name, &r.Description, &r.Kind, &r.ReviewStatus, &r.IsPublic, &r.IsPublished,
			&r.Metadata, &r.Steps, &r.Triggers, &r.InstallCount, &r.Version, &r.CreatedAt, &r.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func (a *App) CompatListFlows(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	caps, err := a.compatCaps(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, COALESCE(workflow_id, id), name, description, COALESCE(flow_kind, kind),
		       COALESCE(review_status, 'approved'), COALESCE(is_public, FALSE), COALESCE(is_published, FALSE),
		       metadata, steps, COALESCE(triggers, '[]'::jsonb), COALESCE(install_count, 0), COALESCE(version, 1),
		       created_at, updated_at
		FROM workflows
		WHERE COALESCE(owner_id, user_id) = $1 AND is_trashed = FALSE
		ORDER BY updated_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var r compatFlowRow
		if err := rows.Scan(&r.ID, &r.UserID, &r.WorkflowID, &r.Name, &r.Description, &r.Kind, &r.ReviewStatus, &r.IsPublic, &r.IsPublished,
			&r.Metadata, &r.Steps, &r.Triggers, &r.InstallCount, &r.Version, &r.CreatedAt, &r.UpdatedAt); err != nil {
			return nil, err
		}
		if ws, ok := flowMetaWorkspace(r.Metadata).(string); ok && ws != "" && !caps.ReadSet[ws] {
			continue
		}
		out = append(out, r.summary(true, false))
	}
	return out, rows.Err()
}

func (a *App) CompatGetFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	if userID == "" {
		return nil, nil
	}
	r, err := a.compatLoadFlow(ctx, flowID)
	if err != nil || r == nil {
		return nil, err
	}
	if r.UserID != userID {
		return nil, nil
	}
	return r.summary(true, true), nil
}

func (a *App) CompatGetPublicFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	r, err := a.compatLoadFlow(ctx, flowID)
	if err != nil || r == nil || !r.IsPublic {
		return nil, err
	}
	return r.summary(r.UserID == userID && userID != "", true), nil
}

func normalizeFlowJSONArray(raw any) []byte {
	if raw == nil {
		return []byte("[]")
	}
	switch v := raw.(type) {
	case string:
		var parsed any
		if json.Unmarshal([]byte(v), &parsed) == nil {
			encoded, _ := json.Marshal(parsed)
			return encoded
		}
		return []byte("[]")
	default:
		encoded, _ := json.Marshal(v)
		if len(encoded) == 0 || string(encoded) == "null" {
			return []byte("[]")
		}
		return encoded
	}
}

func (a *App) CompatCreateFlow(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to create a flow")
	}
	now := compatNow()
	name := compatTrim(body["name"], 200)
	if name == "" {
		name = "Untitled flow"
	}
	description := compatString(body["description"], 20000)
	kind := compatTrim(body["kind"], 60)
	if kind == "" {
		kind = "automation"
	}
	flowID := compatBodyID(body)
	var existing *compatFlowRow
	if flowID != "" {
		var err error
		existing, err = a.compatLoadFlow(ctx, flowID)
		if err != nil {
			return nil, err
		}
		if existing != nil && existing.UserID != userID {
			return nil, BadRequest("Flow not found")
		}
	}
	var workspaceID *string
	if raw, ok := body["workspaceId"]; ok {
		if raw != nil {
			if ws := strings.TrimSpace(stringValue(raw, 0)); ws != "" {
				workspaceID = &ws
			}
		}
	}
	if workspaceID != nil {
		caps, err := a.compatCaps(ctx, userID)
		if err != nil {
			return nil, err
		}
		if !caps.WriteSet[*workspaceID] {
			return nil, BadRequest("You do not have access to that workspace")
		}
	}
	steps := normalizeFlowJSONArray(body["steps"])
	triggers := normalizeFlowJSONArray(body["triggers"])
	if existing != nil {
		if expected, ok := body["expectedUpdatedAt"]; ok && expectedStale(expected, existing.UpdatedAt) {
			return map[string]any{"id": existing.ID, "conflict": "stale", "currentUpdatedAt": isoValue(existing.UpdatedAt)}, nil
		}
		if raw, ok := body["name"]; ok {
			if v := compatTrim(raw, 200); v != "" {
				name = v
			}
		}
		if raw, ok := body["description"]; ok {
			description = compatString(raw, 20000)
		}
		if raw, ok := body["kind"]; ok {
			if v := compatTrim(raw, 60); v != "" {
				kind = v
			}
		}
		if _, ok := body["workspaceId"]; !ok {
			workspaceID = nil
			if ws, ok := flowMetaWorkspace(existing.Metadata).(string); ok {
				workspaceID = &ws
			}
		}
		if _, ok := body["steps"]; !ok {
			steps = existing.Steps
		}
		if _, ok := body["triggers"]; !ok {
			triggers = existing.Triggers
		}
		if _, err := a.DB.Exec(ctx, `
			UPDATE workflows SET name=$2, description=$3, kind=$4, flow_kind=$4, steps=$5, triggers=$6, workspace_id=$7, updated_at=$8
			WHERE id=$1`, existing.ID, name, description, kind, steps, triggers, workspaceID, now); err != nil {
			return nil, err
		}
		_ = a.compatSyncFlowWorkspace(ctx, userID, existing.ID, workspaceID, now)
		email := map[string]any{"id": existing.ID, "updatedAt": isoValue(now)}
		_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "flow", existing.ID, "update", "workflows", email)
		return map[string]any{"id": existing.ID, "updatedAt": isoValue(now)}, nil
	}
	if flowID == "" {
		flowID = id.New()
	}
	workflowID := flowID
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO workflows (id, user_id, workflow_id, name, description, kind, flow_kind, steps, triggers,
		                       is_public, is_published, is_workspace, workspace_id, metadata, owner_id, review_status,
		                       install_count, version, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,FALSE,FALSE,($9::text IS NOT NULL),$9,'{}'::jsonb,$2,'approved',0,1,$10,$10)`,
		flowID, userID, workflowID, name, description, kind, steps, triggers, workspaceID, now); err != nil {
		return nil, err
	}
	_ = a.compatSyncFlowWorkspace(ctx, userID, flowID, workspaceID, now)
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, workspaceID, "flow", flowID, "create", "workflows", map[string]any{"id": flowID, "name": name, "updatedAt": isoValue(now)})
	return map[string]any{"id": flowID, "updatedAt": isoValue(now)}, nil
}

func (a *App) compatSyncFlowWorkspace(ctx context.Context, userID, flowID string, workspaceID *string, now time.Time) error {
	if workspaceID == nil || *workspaceID == "" {
		_, _ = a.DB.Exec(ctx, `DELETE FROM workspace_objects WHERE entity_kind IN ('flow','flows','workflow','workflows') AND entity_id = $1`, flowID)
		return nil
	}
	return a.compatUpsertWorkspaceLink(ctx, userID, workspaceID, "flow", flowID, now)
}

func (a *App) CompatUpdateFlow(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to update a flow")
	}
	r, err := a.compatLoadFlow(ctx, compatBodyID(body))
	if err != nil {
		return nil, err
	}
	if r == nil || r.UserID != userID {
		return nil, BadRequest("Flow not found")
	}
	if expected, ok := body["expectedUpdatedAt"]; ok && expectedStale(expected, r.UpdatedAt) {
		return map[string]any{"id": r.ID, "conflict": "stale", "currentUpdatedAt": isoValue(r.UpdatedAt)}, nil
	}
	now := compatNow()
	name, description, kind := r.Name, r.Description, r.Kind
	steps, triggers := r.Steps, r.Triggers
	if raw, ok := body["name"]; ok {
		if v := compatTrim(raw, 200); v != "" {
			name = v
		}
	}
	if raw, ok := body["description"]; ok {
		description = compatString(raw, 20000)
	}
	if raw, ok := body["kind"]; ok {
		if v := compatTrim(raw, 60); v != "" {
			kind = v
		}
	}
	if raw, ok := body["steps"]; ok {
		steps = normalizeFlowJSONArray(raw)
	}
	if raw, ok := body["triggers"]; ok {
		triggers = normalizeFlowJSONArray(raw)
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE workflows SET name=$2, description=$3, kind=$4, flow_kind=$4, steps=$5, triggers=$6, updated_at=$7
		WHERE id=$1`, r.ID, name, description, kind, steps, triggers, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "flow", r.ID, "update", "workflows", map[string]any{"id": r.ID, "updatedAt": isoValue(now)})
	return map[string]any{"id": r.ID, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatDeleteFlow(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to delete a flow")
	}
	r, err := a.compatLoadFlow(ctx, compatBodyID(body))
	if err != nil {
		return nil, err
	}
	if r == nil || r.UserID != userID {
		return nil, BadRequest("Flow not found")
	}
	if expected, ok := body["expectedUpdatedAt"]; ok && expectedStale(expected, r.UpdatedAt) {
		return map[string]any{"id": r.ID, "conflict": "stale", "currentUpdatedAt": isoValue(r.UpdatedAt)}, nil
	}
	now := compatNow()
	if _, err := a.DB.Exec(ctx, `UPDATE workflows SET is_trashed = TRUE, is_trash = TRUE, deleted_at = $2, updated_at = $2 WHERE id = $1`, r.ID, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "flow", r.ID, "delete", "workflows", map[string]any{"id": r.ID, "updatedAt": isoValue(now), "deleted": true})
	return map[string]any{"id": r.ID, "updatedAt": isoValue(now), "deleted": true}, nil
}

func (a *App) CompatSetFlowPublic(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to share a flow")
	}
	r, err := a.compatLoadFlow(ctx, compatBodyID(body))
	if err != nil {
		return nil, err
	}
	if r == nil || r.UserID != userID {
		return nil, BadRequest("Flow not found")
	}
	if expected, ok := body["expectedUpdatedAt"]; ok && expectedStale(expected, r.UpdatedAt) {
		return map[string]any{"id": r.ID, "conflict": "stale", "currentUpdatedAt": isoValue(r.UpdatedAt)}, nil
	}
	pub := boolValue(body["isPublic"])
	now := compatNow()
	if _, err := a.DB.Exec(ctx, `UPDATE workflows SET is_public = $2, is_published = $2, updated_at = $3 WHERE id = $1`, r.ID, pub, now); err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "flow", r.ID, "update", "workflows", map[string]any{"id": r.ID, "isPublic": pub, "isPublished": pub, "updatedAt": isoValue(now)})
	return map[string]any{"id": r.ID, "isPublic": pub, "isPublished": pub, "updatedAt": isoValue(now)}, nil
}

func (a *App) CompatListInstalledFlowIds(ctx context.Context, userID string) ([]string, error) {
	out := []string{}
	if userID == "" {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `SELECT DISTINCT flow_id FROM flow_installs WHERE installer_id = $1 AND COALESCE(status, 'installed') <> 'revoked' LIMIT 500`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	seen := map[string]bool{}
	for rows.Next() {
		var flowID string
		if err := rows.Scan(&flowID); err != nil {
			return nil, err
		}
		if !seen[flowID] {
			seen[flowID] = true
			out = append(out, flowID)
		}
	}
	return out, rows.Err()
}

func (a *App) compatFlowActivation(ctx context.Context, userID, flowID string) (map[string]any, error) {
	var installed int
	_ = a.DB.QueryRow(ctx, `SELECT count(*) FROM flow_installs WHERE installer_id = $1 AND flow_id = $2 AND COALESCE(status, 'installed') <> 'revoked'`, userID, flowID).Scan(&installed)
	enabled := true
	surfaces := []string{"web", "mcp", "api"}
	err := a.DB.QueryRow(ctx, `SELECT enabled, surfaces FROM flow_bindings WHERE user_id = $1 AND flow_id = $2 AND scope_type = 'user' AND scope_key = 'user' LIMIT 1`, userID, flowID).Scan(&enabled, &surfaces)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if surfaces == nil || len(surfaces) == 0 {
		surfaces = []string{"web", "mcp", "api"}
	}
	return map[string]any{"installed": installed > 0, "enabled": enabled, "surfaces": surfaces}, nil
}

func (a *App) CompatGetFlowActivation(ctx context.Context, userID, flowID string) (map[string]any, error) {
	if userID == "" {
		return nil, nil
	}
	r, err := a.compatLoadFlow(ctx, flowID)
	if err != nil || r == nil {
		return nil, err
	}
	return a.compatFlowActivation(ctx, userID, r.ID)
}

func (a *App) CompatInstallFlow(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to install this flow")
	}
	r, err := a.compatLoadFlow(ctx, compatBodyID(body))
	if err != nil {
		return nil, err
	}
	if r == nil {
		return nil, BadRequest("Flow not found")
	}
	scopeType := "user"
	if strings.TrimSpace(stringValue(body["scope"], 0)) == "all" {
		scopeType = "all"
	}
	now := compatNow()
	var existing string
	err = a.DB.QueryRow(ctx, `SELECT id FROM flow_installs WHERE installer_id = $1 AND flow_id = $2 AND COALESCE(status, 'installed') <> 'revoked' LIMIT 1`, userID, r.ID).Scan(&existing)
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO flow_installs (id, flow_id, installer_id, scope_key, scope_type, status, created_at, updated_at, user_id, installed_at)
			VALUES ($1,$2,$3,$4,$5,'installed',$6,$6,$3,$6)`, id.New(), r.ID, userID, scopeType, scopeType, now)
		if err != nil {
			return nil, err
		}
		_, _ = a.DB.Exec(ctx, `UPDATE workflows SET install_count = COALESCE(install_count, 0) + 1 WHERE id = $1`, r.ID)
	} else if err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "flow", r.ID, "update", "workflows", map[string]any{"id": r.ID, "installed": true})
	return a.compatFlowActivation(ctx, userID, r.ID)
}

func (a *App) CompatUninstallFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to uninstall this flow")
	}
	r, err := a.compatLoadFlow(ctx, flowID)
	if err != nil {
		return nil, err
	}
	if r == nil {
		return nil, BadRequest("Flow not found")
	}
	_, err = a.DB.Exec(ctx, `UPDATE flow_installs SET status = 'revoked', updated_at = $3 WHERE installer_id = $1 AND flow_id = $2 AND COALESCE(status, 'installed') <> 'revoked'`, userID, r.ID, compatNow())
	if err != nil {
		return nil, err
	}
	_ = a.insertRealtimeEvent(ctx, a.DB, userID, nil, "flow", r.ID, "update", "workflows", map[string]any{"id": r.ID, "installed": false})
	return a.compatFlowActivation(ctx, userID, r.ID)
}

func (a *App) CompatUpdateFlowActivation(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to change this flow")
	}
	r, err := a.compatLoadFlow(ctx, compatBodyID(body))
	if err != nil {
		return nil, err
	}
	if r == nil {
		return nil, BadRequest("Flow not found")
	}
	var enabled *bool
	if raw, ok := body["enabled"]; ok {
		v := boolValue(raw)
		enabled = &v
	}
	var surfaces []string
	if raw, ok := body["surfaces"]; ok {
		if list, ok := raw.([]any); ok {
			for _, entry := range list {
				if s, ok := entry.(string); ok && (s == "web" || s == "mcp" || s == "api") {
					surfaces = append(surfaces, s)
				}
			}
			if len(surfaces) == 0 {
				return nil, BadRequest("Keep at least one surface enabled")
			}
		}
	}
	now := compatNow()
	var existingEnabled bool
	var existingSurfaces []string
	existing := false
	err = a.DB.QueryRow(ctx, `SELECT enabled, surfaces FROM flow_bindings WHERE user_id = $1 AND flow_id = $2 AND scope_type = 'user' AND scope_key = 'user' LIMIT 1`, userID, r.ID).Scan(&existingEnabled, &existingSurfaces)
	if err == nil {
		existing = true
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	finalEnabled := true
	if existing {
		finalEnabled = existingEnabled
	}
	if enabled != nil {
		finalEnabled = *enabled
	}
	finalSurfaces := surfaces
	if finalSurfaces == nil {
		if existing && len(existingSurfaces) > 0 {
			finalSurfaces = existingSurfaces
		} else {
			finalSurfaces = []string{"web", "mcp", "api"}
		}
	}
	if existing {
		_, err = a.DB.Exec(ctx, `UPDATE flow_bindings SET enabled = $4, surfaces = $5, updated_at = $6 WHERE user_id = $1 AND flow_id = $2 AND scope_type = 'user' AND scope_key = 'user'`, userID, r.ID, now, finalEnabled, finalSurfaces, now)
	} else {
		_, err = a.DB.Exec(ctx, `INSERT INTO flow_bindings (id, user_id, flow_id, scope_type, scope_key, enabled, surfaces, created_at, updated_at) VALUES ($1,$2,$3,'user','user',$4,$5,$6,$6)`, id.New(), userID, r.ID, finalEnabled, finalSurfaces, now)
	}
	if err != nil {
		return nil, err
	}
	return a.compatFlowActivation(ctx, userID, r.ID)
}

func (a *App) CompatRunFlowNow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to run this flow")
	}
	r, err := a.compatLoadFlow(ctx, flowID)
	if err != nil {
		return nil, err
	}
	if r == nil {
		return nil, BadRequest("Flow not found")
	}
	now := compatNow()
	runID := id.New()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO flow_runs (id, flow_id, user_id, status, input, output, trigger, surface, duration_ms, started_at, finished_at, created_at)
		VALUES ($1,$2,$3,'succeeded','{}'::jsonb,'{}'::jsonb,'manual','web',0,$4,$4,$4)`, runID, r.ID, userID, now); err != nil {
		return nil, err
	}
	return map[string]any{"ran": true}, nil
}

func (a *App) CompatListFlowRuns(ctx context.Context, userID, flowID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	r, err := a.compatLoadFlow(ctx, flowID)
	if err != nil || r == nil {
		return out, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, COALESCE(trigger, 'manual'), COALESCE(surface, 'web'), status, error, duration_ms, created_at
		FROM flow_runs WHERE user_id = $1 AND flow_id = $2 ORDER BY created_at DESC LIMIT 20`, userID, r.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var runID, trigger, surface, status string
		var runErr *string
		var duration *int
		var createdAt time.Time
		if err := rows.Scan(&runID, &trigger, &surface, &status, &runErr, &duration, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": runID, "trigger": trigger, "surface": surface, "status": status,
			"error": runErr, "durationMs": duration, "createdAt": isoValue(createdAt),
		})
	}
	return out, rows.Err()
}

func (a *App) CompatListSharedFlows(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, user_id, COALESCE(workflow_id, id), name, description, COALESCE(flow_kind, kind),
		       COALESCE(review_status, 'approved'), TRUE, TRUE, metadata, steps, COALESCE(triggers, '[]'::jsonb),
		       COALESCE(install_count, 0), COALESCE(version, 1), created_at, updated_at
		FROM workflows
		WHERE is_public = TRUE AND COALESCE(owner_id, user_id) <> $1 AND is_trashed = FALSE AND deleted_at IS NULL
		ORDER BY COALESCE(install_count, 0) DESC, updated_at DESC LIMIT 50`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var r compatFlowRow
		if err := rows.Scan(&r.ID, &r.UserID, &r.WorkflowID, &r.Name, &r.Description, &r.Kind, &r.ReviewStatus, &r.IsPublic, &r.IsPublished,
			&r.Metadata, &r.Steps, &r.Triggers, &r.InstallCount, &r.Version, &r.CreatedAt, &r.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, r.summary(false, false))
	}
	return out, rows.Err()
}

func (a *App) CompatInstallSharedFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to install this flow")
	}
	now := compatNow()
	var existing string
	err := a.DB.QueryRow(ctx, `SELECT id FROM flow_installs WHERE installer_id = $1 AND flow_id = $2 AND COALESCE(status, 'installed') <> 'revoked' LIMIT 1`, userID, flowID).Scan(&existing)
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = a.DB.Exec(ctx, `
			INSERT INTO flow_installs (id, flow_id, installer_id, scope_key, scope_type, status, created_at, updated_at, user_id, installed_at)
			VALUES ($1,$2,$3,'user','user','installed',$4,$4,$3,$4)`, id.New(), flowID, userID, now)
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"installed": true}, nil
}

func (a *App) CompatUninstallSharedFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to uninstall this flow")
	}
	_, err := a.DB.Exec(ctx, `UPDATE flow_installs SET status = 'revoked', updated_at = $3 WHERE installer_id = $1 AND flow_id = $2 AND COALESCE(status, 'installed') <> 'revoked'`, userID, flowID, compatNow())
	if err != nil {
		return nil, err
	}
	return map[string]any{"installed": false}, nil
}

func (a *App) CompatGetObjectFlows(ctx context.Context, userID string, body map[string]any) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	kind := strings.ToLower(compatTrim(body["kind"], 40))
	objectID := compatTrim(body["id"], 128)
	if kind == "" || objectID == "" {
		return out, nil
	}
	flowIDs, err := a.CompatListInstalledFlowIds(ctx, userID)
	if err != nil || len(flowIDs) == 0 {
		return out, err
	}
	rows, err := a.DB.Query(ctx, `
		SELECT id, name, COALESCE(flow_kind, kind) FROM workflows
		WHERE id = ANY($1) AND is_trashed = FALSE ORDER BY updated_at DESC LIMIT 200`, flowIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	scopeKey := kind + ":" + objectID
	bindings := map[string]bool{}
	bRows, _ := a.DB.Query(ctx, `SELECT flow_id, enabled FROM flow_bindings WHERE user_id = $1 AND scope_type = 'object' AND scope_key = $2`, userID, scopeKey)
	if bRows != nil {
		for bRows.Next() {
			var fid string
			var enabled bool
			if bRows.Scan(&fid, &enabled) == nil {
				bindings[fid] = enabled
			}
		}
		bRows.Close()
	}
	for rows.Next() {
		var fid, name, fkind string
		if err := rows.Scan(&fid, &name, &fkind); err != nil {
			return nil, err
		}
		enabled := true
		if v, ok := bindings[fid]; ok {
			enabled = v
		}
		out = append(out, map[string]any{"id": fid, "name": name, "kind": fkind, "enabled": enabled})
	}
	return out, rows.Err()
}

func (a *App) CompatSetObjectFlowEnabled(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Sign in to change flows")
	}
	kind := strings.ToLower(compatTrim(body["kind"], 40))
	objectID := compatTrim(body["id"], 128)
	flowID := compatTrim(body["flowId"], 128)
	if kind == "" || objectID == "" || flowID == "" {
		return nil, BadRequest("Missing item")
	}
	installed, err := a.CompatListInstalledFlowIds(ctx, userID)
	if err != nil {
		return nil, err
	}
	found := false
	for _, id := range installed {
		if id == flowID {
			found = true
			break
		}
	}
	if !found {
		return nil, BadRequest("Install this flow first")
	}
	enabled := boolValue(body["enabled"])
	scopeKey := kind + ":" + objectID
	now := compatNow()
	_, err = a.DB.Exec(ctx, `
		INSERT INTO flow_bindings (id, user_id, flow_id, scope_type, scope_key, enabled, created_at, updated_at)
		VALUES ($1,$2,$3,'object',$4,$5,$6,$6)
		ON CONFLICT DO NOTHING`, id.New(), userID, flowID, scopeKey, enabled, now)
	if err != nil {
		return nil, err
	}
	_, _ = a.DB.Exec(ctx, `UPDATE flow_bindings SET enabled = $4, updated_at = $5 WHERE user_id = $1 AND flow_id = $2 AND scope_type = 'object' AND scope_key = $3`, userID, flowID, scopeKey, enabled, now)
	return map[string]any{"enabled": enabled}, nil
}

func (a *App) CompatDraftFlowFromPrompt(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	prompt := compatTrim(body["prompt"], 1000)
	name := compatTrim(body["name"], 200)
	if name == "" {
		if len(prompt) > 80 {
			name = prompt[:80]
		} else if prompt != "" {
			name = prompt
		} else {
			name = "Drafted flow"
		}
	}
	created, err := a.CompatCreateFlow(ctx, userID, map[string]any{
		"name": name, "description": prompt, "kind": "automation",
		"steps": []any{map[string]any{"title": name, "detail": prompt}}, "triggers": []any{},
	})
	if err != nil {
		return nil, err
	}
	flowID, _ := created["id"].(string)
	flow, err := a.CompatGetFlow(ctx, userID, flowID)
	if err != nil {
		return nil, err
	}
	return flow, nil
}
