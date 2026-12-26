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

type flowRecord struct {
	ID          string
	UserID      string
	Name        string
	Description string
	Kind        string
	Steps       []any
	Triggers    []any
	IsPublished bool
	IsWorkspace bool
	WorkspaceID *string
	Metadata    map[string]any
	IsTrashed   bool
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (f flowRecord) view() map[string]any {
	return map[string]any{
		"id":          f.ID,
		"userId":      f.UserID,
		"name":        f.Name,
		"title":       f.Name,
		"description": f.Description,
		"kind":        f.Kind,
		"steps":       f.Steps,
		"triggers":    f.Triggers,
		"isPublished": f.IsPublished,
		"isWorkspace": f.IsWorkspace,
		"workspaceId": f.WorkspaceID,
		"metadata":    f.Metadata,
		"isTrashed":   f.IsTrashed,
		"createdAt":   f.CreatedAt,
		"updatedAt":   f.UpdatedAt,
	}
}

const flowColumns = `id, user_id, name, description, kind, steps, triggers, is_published,
	is_workspace, workspace_id, metadata, is_trashed, created_at, updated_at`

func scanFlow(scanner rowScanner) (flowRecord, error) {
	var f flowRecord
	var stepsJSON, triggersJSON, metadataJSON []byte
	err := scanner.Scan(&f.ID, &f.UserID, &f.Name, &f.Description, &f.Kind, &stepsJSON, &triggersJSON,
		&f.IsPublished, &f.IsWorkspace, &f.WorkspaceID, &metadataJSON, &f.IsTrashed, &f.CreatedAt, &f.UpdatedAt)
	if err != nil {
		return f, err
	}
	f.Steps = decodeJSONSlice(stepsJSON)
	f.Triggers = decodeJSONSlice(triggersJSON)
	f.Metadata = decodeJSONMap(metadataJSON)
	return f, nil
}

func (a *App) ListFlows(ctx context.Context, userID string, workspaceID *string, limit int) ([]map[string]any, error) {
	limit = limitValue(limit)
	ws := normalizeWorkspaceID(workspaceID)
	var rows pgx.Rows
	var err error
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
		rows, err = a.DB.Query(ctx, `SELECT `+flowColumns+` FROM workflows w
			WHERE w.is_trashed = FALSE AND (
				w.workspace_id = $2 OR EXISTS (
					SELECT 1 FROM workspace_objects wo
					WHERE wo.entity_kind = 'flow' AND wo.entity_id = w.id AND wo.workspace_id = $2
				)
			) ORDER BY w.updated_at DESC LIMIT $1`, limit, *ws)
	} else {
		rows, err = a.DB.Query(ctx, `SELECT `+flowColumns+` FROM workflows
			WHERE user_id = $1 AND workspace_id IS NULL AND is_trashed = FALSE
			ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		rec, err := scanFlow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, rec.view())
	}
	return out, rows.Err()
}

func (a *App) GetFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	rec, err := scanFlow(a.DB.QueryRow(ctx, `SELECT `+flowColumns+` FROM workflows WHERE id = $1 AND is_trashed = FALSE`, flowID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Flow not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	return rec.view(), nil
}

func (a *App) CreateFlow(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	name := strings.TrimSpace(stringValue(firstPresent(body, "name", "title"), 200))
	if name == "" {
		return nil, BadRequest("Give the flow a name")
	}
	wsRaw, _ := pickOptionalString(body, "workspaceId", "workspace_id", "projectId", "project_id")
	workspaceID, err := a.resolveWriteWorkspace(ctx, userID, wsRaw)
	if err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(stringValue(firstPresent(body, "kind"), 40))
	if kind == "" {
		kind = "automation"
	}
	steps := decodeJSONSlice(nil)
	if raw, ok := firstPresent(body, "steps").([]any); ok {
		steps = raw
	}
	triggers := decodeJSONSlice(nil)
	if raw, ok := firstPresent(body, "triggers").([]any); ok {
		triggers = raw
	}
	stepsJSON, _ := json.Marshal(steps)
	triggersJSON, _ := json.Marshal(triggers)
	metadataJSON, _ := mergeMetadata(nil, firstPresent(body, "metadata"))
	description := stringValue(firstPresent(body, "description"), 20000)
	flowID := resolveRecordID(body)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO workflows (id, user_id, name, description, kind, steps, triggers,
				is_published, is_workspace, workspace_id, metadata, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11::jsonb,$12,$12)`,
			flowID, userID, name, description, kind, string(stepsJSON), string(triggersJSON),
			boolValue(firstPresent(body, "isPublished", "is_published")), workspaceID != nil,
			workspaceID, string(metadataJSON), now); err != nil {
			return err
		}
		if err := a.setWorkspaceLinkTx(ctx, tx, userID, "flow", flowID, workspaceID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, WorkspaceID: workspaceID, EntityKind: "flow", EntityID: flowID,
			Operation: "create", TableID: "workflows",
			Payload: map[string]any{
				"id": flowID, "name": name, "title": name, "description": description, "kind": kind,
				"steps": steps, "triggers": triggers, "workspaceId": workspaceID,
				"createdAt": now, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetFlow(ctx, userID, flowID)
}

func (a *App) UpdateFlow(ctx context.Context, userID, flowID string, body map[string]any) (map[string]any, error) {
	rec, err := scanFlow(a.DB.QueryRow(ctx, `SELECT `+flowColumns+` FROM workflows WHERE id = $1 AND is_trashed = FALSE`, flowID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Flow not found")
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
	name := rec.Name
	if value, ok := pickString(body, "name", "title"); ok && strings.TrimSpace(value) != "" {
		name = stringValue(strings.TrimSpace(value), 200)
	}
	description := rec.Description
	if value, ok := pickString(body, "description"); ok {
		description = stringValue(value, 20000)
	}
	kind := rec.Kind
	if value, ok := pickString(body, "kind"); ok && strings.TrimSpace(value) != "" {
		kind = stringValue(strings.TrimSpace(value), 40)
	}
	steps := rec.Steps
	if value, ok := pick(body, "steps"); ok {
		if list, ok := value.([]any); ok {
			steps = list
		} else if value == nil {
			steps = []any{}
		}
	}
	triggers := rec.Triggers
	if value, ok := pick(body, "triggers"); ok {
		if list, ok := value.([]any); ok {
			triggers = list
		} else if value == nil {
			triggers = []any{}
		}
	}
	published := rec.IsPublished
	if value, ok := pickBool(body, "isPublished", "is_published"); ok {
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
	stepsJSON, _ := json.Marshal(steps)
	triggersJSON, _ := json.Marshal(triggers)
	metadataJSON, _ := json.Marshal(metadata)
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE workflows SET name=$2, description=$3, kind=$4, steps=$5::jsonb, triggers=$6::jsonb,
				is_published=$7, is_workspace=$8, workspace_id=$9, metadata=$10::jsonb, updated_at=$11
			WHERE id=$1`,
			flowID, name, description, kind, string(stepsJSON), string(triggersJSON), published,
			newWorkspace != nil, newWorkspace, string(metadataJSON), now); err != nil {
			return err
		}
		if workspaceChanged {
			if err := a.setWorkspaceLinkTx(ctx, tx, rec.UserID, "flow", flowID, newWorkspace); err != nil {
				return err
			}
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: newWorkspace, EntityKind: "flow", EntityID: flowID,
			Operation: "update", TableID: "workflows",
			Payload: map[string]any{
				"id": flowID, "name": name, "title": name, "description": description, "kind": kind,
				"steps": steps, "triggers": triggers, "isPublished": published,
				"workspaceId": newWorkspace, "updatedAt": now,
			},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return a.GetFlow(ctx, userID, flowID)
}

func (a *App) DeleteFlow(ctx context.Context, userID, flowID string) (map[string]any, error) {
	rec, err := scanFlow(a.DB.QueryRow(ctx, `SELECT `+flowColumns+` FROM workflows WHERE id = $1 AND is_trashed = FALSE`, flowID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Flow not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	err = a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE workflows SET is_trashed = TRUE, updated_at = $2 WHERE id = $1`, flowID, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: rec.UserID, WorkspaceID: rec.WorkspaceID, EntityKind: "flow", EntityID: flowID,
			Operation: "delete", TableID: "workflows", Payload: map[string]any{"id": flowID},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": flowID, "success": true}, nil
}

func (a *App) PublishFlow(ctx context.Context, userID, flowID string, body map[string]any) (map[string]any, error) {
	published := true
	if value, ok := pickBool(body, "isPublished", "is_published", "published"); ok {
		published = value
	}
	return a.UpdateFlow(ctx, userID, flowID, map[string]any{"isPublished": published})
}

func (a *App) ListFlowRuns(ctx context.Context, userID, flowID string, limit int) ([]map[string]any, error) {
	rec, err := scanFlow(a.DB.QueryRow(ctx, `SELECT `+flowColumns+` FROM workflows WHERE id = $1`, flowID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Flow not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, false); err != nil {
		return nil, err
	}
	limit = limitValue(limit)
	rows, err := a.DB.Query(ctx, `
		SELECT id, flow_id, user_id, status, input, output, error, started_at, finished_at, created_at
		FROM flow_runs WHERE flow_id = $1 ORDER BY created_at DESC LIMIT $2`, flowID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var runID, flowIDVal, userIDVal, status string
		var inputJSON, outputJSON []byte
		var errText *string
		var startedAt, finishedAt *time.Time
		var createdAt time.Time
		if err := rows.Scan(&runID, &flowIDVal, &userIDVal, &status, &inputJSON, &outputJSON, &errText, &startedAt, &finishedAt, &createdAt); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": runID, "flowId": flowIDVal, "userId": userIDVal, "status": status,
			"input": decodeJSONMap(inputJSON), "output": decodeJSONMap(outputJSON), "error": errText,
			"startedAt": timeString(startedAt), "finishedAt": timeString(finishedAt), "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) RunFlow(ctx context.Context, userID, flowID string, input map[string]any, trigger string) (map[string]any, error) {
	rec, err := scanFlow(a.DB.QueryRow(ctx, `SELECT `+flowColumns+` FROM workflows WHERE id = $1 AND is_trashed = FALSE`, flowID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("Flow not found")
	}
	if err != nil {
		return nil, err
	}
	if err := a.entityWorkspaceAccess(ctx, userID, rec.UserID, rec.WorkspaceID, true); err != nil {
		return nil, err
	}
	if input == nil {
		input = map[string]any{}
	}
	runID := id.New()
	now := time.Now().UTC()
	run := flowRunResult{RunID: runID, FlowID: flowID, UserID: rec.UserID, Trigger: trigger, Steps: []map[string]any{}}
	inputJSON, _ := json.Marshal(input)
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO flow_runs (id, flow_id, user_id, status, input, started_at, created_at)
		VALUES ($1,$2,$3,'running',$4::jsonb,$5,$5)`, runID, flowID, rec.UserID, string(inputJSON), now); err != nil {
		return nil, wrapDBError(err)
	}
	for index, rawStep := range rec.Steps {
		step, ok := rawStep.(map[string]any)
		if !ok {
			continue
		}
		actionID := strings.TrimSpace(stringValue(firstPresent(step, "actionId", "action_id", "action"), 120))
		if actionID == "" {
			run.Steps = append(run.Steps, map[string]any{"index": index, "status": "skipped", "reason": "missing actionId"})
			continue
		}
		params, _ := step["params"].(map[string]any)
		if params == nil {
			params = map[string]any{}
		}
		stepResult, stepErr := a.executeFlowAction(ctx, rec.UserID, rec.WorkspaceID, actionID, params, input)
		entry := map[string]any{"index": index, "actionId": actionID, "params": params}
		if stepErr != nil {
			entry["status"] = "failed"
			entry["error"] = stepErr.Error()
			run.Steps = append(run.Steps, entry)
			if !boolValue(step["continueOnError"]) {
				run.Status = "failed"
				run.Error = stepErr.Error()
				break
			}
			continue
		}
		entry["status"] = "completed"
		entry["result"] = stepResult
		run.Steps = append(run.Steps, entry)
	}
	if run.Status == "" {
		run.Status = "completed"
	}
	finished := time.Now().UTC()
	outputJSON, _ := json.Marshal(map[string]any{"steps": run.Steps})
	if _, err := a.DB.Exec(ctx, `
		UPDATE flow_runs SET status = $2, output = $3::jsonb, error = $4, finished_at = $5
		WHERE id = $1`, runID, run.Status, string(outputJSON), nullableString(run.Error), finished); err != nil {
		a.Logger.Warn("flow run update failed", "runId", runID, "error", err.Error())
	}
	result := map[string]any{"success": run.Status == "completed", "runId": runID, "flowId": flowID, "status": run.Status, "steps": run.Steps}
	if run.Error != "" {
		result["error"] = run.Error
	}
	return result, nil
}

type flowRunResult struct {
	RunID   string
	FlowID  string
	UserID  string
	Trigger string
	Status  string
	Error   string
	Steps   []map[string]any
}

func (a *App) executeFlowAction(ctx context.Context, userID string, workspaceID *string, actionID string, params, input map[string]any) (map[string]any, error) {
	switch actionID {
	case "noop", "core.noop":
		return map[string]any{"ok": true}, nil
	case "notify.user":
		title := strings.TrimSpace(stringValue(firstPresent(params, "title"), 200))
		if title == "" {
			title = "Flow notification"
		}
		body := stringValue(firstPresent(params, "body", "message"), 4000)
		return map[string]any{"notified": true, "title": title, "body": body}, nil
	case "create.idea", "notes.create", "create.note":
		title := strings.TrimSpace(stringValue(firstPresent(params, "title"), 206))
		content := stringValue(firstPresent(params, "content", "body"), 0)
		if title == "" && strings.TrimSpace(content) == "" {
			title = "Flow idea"
		}
		body := map[string]any{"title": title, "content": content, "tags": stringSlice(params["tags"])}
		if workspaceID != nil {
			body["workspaceId"] = *workspaceID
		}
		created, err := a.CreateIdea(ctx, userID, body)
		if err != nil {
			return nil, err
		}
		return map[string]any{"ideaId": created["id"]}, nil
	case "create.goal", "goals.create":
		title := strings.TrimSpace(stringValue(firstPresent(params, "title"), 206))
		if title == "" {
			title = "Flow goal"
		}
		body := map[string]any{"title": title, "description": stringValue(firstPresent(params, "description"), 20000)}
		if status := stringValue(firstPresent(params, "status"), 30); validGoalStatus(status) {
			body["status"] = status
		}
		if workspaceID != nil {
			body["workspaceId"] = *workspaceID
		}
		created, err := a.CreateGoal(ctx, userID, body)
		if err != nil {
			return nil, err
		}
		return map[string]any{"goalId": created["id"]}, nil
	case "webhook", "http.request":
		return map[string]any{"queued": true, "actionId": actionID, "note": "external webhook dispatch handled by self-host worker"}, nil
	default:
		return nil, BadRequest("Unknown flow action: " + actionID)
	}
}

func (a *App) ListFlowTemplates() []map[string]any {
	return []map[string]any{
		{
			"id": "capture-idea", "name": "Capture an idea", "description": "Create an idea from an incoming event.",
			"kind": "template", "steps": []any{map[string]any{"actionId": "create.idea", "params": map[string]any{"title": "{{title}}", "content": "{{content}}"}}},
			"triggers": []any{},
		},
		{
			"id": "goal-followup", "name": "Goal follow-up", "description": "Create a follow-up goal when a flow event fires.",
			"kind": "template", "steps": []any{map[string]any{"actionId": "create.goal", "params": map[string]any{"title": "Follow up", "status": "todo"}}},
			"triggers": []any{},
		},
	}
}

func (a *App) ListFlowPrimitives() []map[string]any {
	return []map[string]any{
		{"actionId": "notify.user", "description": "Queue a user-facing notification.", "params": []string{"title", "body"}},
		{"actionId": "create.idea", "description": "Create an idea in the user's workspace.", "params": []string{"title", "content", "tags"}},
		{"actionId": "create.goal", "description": "Create a goal in the user's workspace.", "params": []string{"title", "description", "status"}},
		{"actionId": "core.noop", "description": "Do nothing.", "params": []string{}},
		{"actionId": "http.request", "description": "Queue an external HTTP request through the worker.", "params": []string{"url", "method", "body"}},
	}
}

func (a *App) DraftFlow(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	prompt := strings.TrimSpace(stringValue(firstPresent(body, "prompt", "description"), 4000))
	name := strings.TrimSpace(stringValue(firstPresent(body, "name"), 200))
	if name == "" {
		name = "Draft flow"
		if prompt != "" {
			line := strings.Split(prompt, "\n")[0]
			name = stringValue(strings.TrimSpace(line), 200)
		}
	}
	createBody := map[string]any{
		"name": name, "description": prompt, "kind": "automation",
		"steps":    []any{map[string]any{"actionId": "notify.user", "params": map[string]any{"title": name, "body": prompt}}},
		"triggers": []any{},
	}
	if workspaceID, ok := pickOptionalString(body, "workspaceId", "workspace_id"); ok {
		createBody["workspaceId"] = workspaceID
	}
	return a.CreateFlow(ctx, userID, createBody)
}
