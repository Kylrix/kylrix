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

type outboxJob struct {
	ID       string
	Kind     string
	Payload  map[string]any
	Attempts int
}

func (a *App) claimOutboxJob(ctx context.Context) (*outboxJob, error) {
	var job outboxJob
	var payloadJSON []byte
	err := a.DB.QueryRow(ctx, `
		UPDATE outbox_jobs
		SET status = 'processing', locked_at = now(), attempts = attempts + 1, updated_at = now()
		WHERE id = (
			SELECT id FROM outbox_jobs
			WHERE status = 'queued' AND run_at <= now()
			ORDER BY run_at ASC
			FOR UPDATE SKIP LOCKED
			LIMIT 1
		)
		RETURNING id, kind, payload, attempts`).Scan(&job.ID, &job.Kind, &payloadJSON, &job.Attempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	job.Payload = decodeJSONMap(payloadJSON)
	return &job, nil
}

func (a *App) ProcessNextOutboxJob(ctx context.Context) (bool, error) {
	job, err := a.claimOutboxJob(ctx)
	if err != nil {
		return false, err
	}
	if job == nil {
		return false, nil
	}
	processErr := a.processOutboxJob(ctx, job)
	if processErr != nil {
		if job.Attempts < 5 {
			delay := time.Duration(1<<uint(job.Attempts)) * time.Second
			_, err = a.DB.Exec(ctx, `
				UPDATE outbox_jobs SET status = 'queued', run_at = $2, last_error = $3, updated_at = now()
				WHERE id = $1`, job.ID, time.Now().UTC().Add(delay), truncateError(processErr))
		} else {
			_, err = a.DB.Exec(ctx, `
				UPDATE outbox_jobs SET status = 'failed', last_error = $2, updated_at = now()
				WHERE id = $1`, job.ID, truncateError(processErr))
		}
		if err != nil {
			a.Logger.Warn("outbox job state update failed", "jobId", job.ID, "error", err.Error())
		}
		a.Logger.Warn("outbox job failed", "jobId", job.ID, "kind", job.Kind, "attempt", job.Attempts, "error", processErr.Error())
		return true, nil
	}
	if _, err := a.DB.Exec(ctx, `
		UPDATE outbox_jobs SET status = 'completed', locked_at = NULL, last_error = NULL, updated_at = now()
		WHERE id = $1`, job.ID); err != nil {
		a.Logger.Warn("outbox job completion update failed", "jobId", job.ID, "error", err.Error())
	}
	return true, nil
}

func truncateError(err error) string {
	if err == nil {
		return ""
	}
	text := err.Error()
	if len(text) > 1000 {
		return text[:1000]
	}
	return text
}

func (a *App) processOutboxJob(ctx context.Context, job *outboxJob) error {
	switch job.Kind {
	case "flow.event":
		return a.handleFlowEventJob(ctx, job.Payload)
	case "flow.run":
		flowID := stringValue(firstPresent(job.Payload, "flowId", "flow_id"), 120)
		userID := stringValue(firstPresent(job.Payload, "userId", "user_id"), 120)
		if flowID == "" || userID == "" {
			return BadRequest("flow.run job missing flowId or userId")
		}
		input, _ := firstPresent(job.Payload, "input").(map[string]any)
		_, err := a.RunFlow(ctx, userID, flowID, input, "queued")
		return err
	case "cleanup.realtime":
		_, err := a.CleanupOldRealtimeEvents(ctx, 72*time.Hour)
		return err
	default:
		return BadRequest("Unknown job kind: " + job.Kind)
	}
}

func (a *App) handleFlowEventJob(ctx context.Context, payload map[string]any) error {
	userID := stringValue(firstPresent(payload, "userId", "user_id"), 120)
	if userID == "" {
		return BadRequest("flow.event job missing userId")
	}
	var workspaceID *string
	if value, ok := pickOptionalString(payload, "workspaceId", "workspace_id"); ok {
		workspaceID = normalizeWorkspaceID(value)
	}
	entityKind := normalizeEntityKind(stringValue(firstPresent(payload, "kind", "entityKind"), 60))
	action := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(payload, "action", "operation"), 40)))
	row, _ := firstPresent(payload, "row", "payload").(map[string]any)
	rowID := stringValue(firstPresent(payload, "id"), 120)

	rows, err := a.DB.Query(ctx, `
		SELECT `+flowColumns+` FROM workflows
		WHERE user_id = $1 AND is_published = TRUE AND is_trashed = FALSE
		AND ($2::text IS NULL OR workspace_id = $2)
		ORDER BY updated_at DESC LIMIT 100`, userID, workspaceID)
	if err != nil {
		return err
	}
	flows := make([]flowRecord, 0)
	for rows.Next() {
		rec, err := scanFlow(rows)
		if err != nil {
			rows.Close()
			return err
		}
		flows = append(flows, rec)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, flow := range flows {
		if !flowMatchesEvent(flow.Triggers, entityKind, action) {
			continue
		}
		input := map[string]any{
			"event": map[string]any{"kind": entityKind, "action": action, "id": rowID, "row": row},
			"kind":  entityKind, "action": action, "id": rowID, "row": row,
		}
		if _, err := a.RunFlow(ctx, userID, flow.ID, input, "event"); err != nil {
			a.Logger.Warn("flow trigger run failed", "flowId", flow.ID, "error", err.Error())
		}
	}
	return nil
}

func flowMatchesEvent(triggers []any, entityKind, action string) bool {
	if len(triggers) == 0 {
		return false
	}
	kindAliases := map[string]bool{entityKind: true}
	switch entityKind {
	case "note":
		kindAliases["idea"] = true
		kindAliases["notes"] = true
	case "agent_session":
		kindAliases["agent"] = true
	case "feed":
		kindAliases["feed_item"] = true
	}
	for _, raw := range triggers {
		switch trigger := raw.(type) {
		case string:
			text := strings.ToLower(strings.TrimSpace(trigger))
			if text == "event" || text == "flow.event" || text == "*" {
				return true
			}
			if text == entityKind+"."+action || text == entityKind+":"+action || text == action {
				return true
			}
		case map[string]any:
			triggerType := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(trigger, "type"), 40)))
			if triggerType != "" && triggerType != "event" && triggerType != "flow.event" {
				continue
			}
			triggerKind := normalizeEntityKind(stringValue(firstPresent(trigger, "kind", "entityKind", "entity", "entityKind"), 60))
			triggerAction := strings.ToLower(strings.TrimSpace(stringValue(firstPresent(trigger, "action", "operation"), 40)))
			kindOK := triggerKind == "" || triggerKind == entityKind || kindAliases[triggerKind]
			actionOK := triggerAction == "" || triggerAction == "*" || triggerAction == action
			if kindOK && actionOK {
				return true
			}
		}
	}
	return false
}

func (a *App) EnqueueJob(ctx context.Context, kind string, payload map[string]any) (string, error) {
	jobID := id.New()
	payloadJSON, _ := json.Marshal(jsonMap(payload))
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO outbox_jobs (id, kind, payload) VALUES ($1, $2, $3::jsonb)`,
		jobID, kind, string(payloadJSON)); err != nil {
		return "", err
	}
	return jobID, nil
}
