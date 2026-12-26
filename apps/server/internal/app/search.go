package app

import (
	"context"
	"strings"
)

func searchScopeClause(alias string, workspaceID *string, args *[]any) string {
	if workspaceID != nil {
		*args = append(*args, *workspaceID)
		return " AND " + alias + ".workspace_id = $" + itoa(len(*args))
	}
	return ""
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	buf := make([]byte, 0, 12)
	for n > 0 {
		buf = append([]byte{byte('0' + n%10)}, buf...)
		n /= 10
	}
	if neg {
		buf = append([]byte{'-'}, buf...)
	}
	return string(buf)
}

func (a *App) Search(ctx context.Context, userID, query string, workspaceID *string, limit int) (map[string]any, error) {
	limit = limitValue(limit)
	if limit > 50 {
		limit = 50
	}
	needle := strings.TrimSpace(query)
	if needle == "" {
		return map[string]any{
			"query": "", "ideas": []any{}, "goals": []any{}, "events": []any{},
			"agents": []any{}, "forms": []any{}, "flows": []any{}, "feed": []any{},
		}, nil
	}
	needle = strings.NewReplacer("%", "", "_", "").Replace(needle)
	if strings.TrimSpace(needle) == "" {
		return map[string]any{
			"query": query, "ideas": []any{}, "goals": []any{}, "events": []any{},
			"agents": []any{}, "forms": []any{}, "flows": []any{}, "feed": []any{},
		}, nil
	}
	ws := normalizeWorkspaceID(workspaceID)
	if ws != nil {
		if err := a.requireWorkspaceAccess(ctx, userID, *ws, "read"); err != nil {
			return nil, err
		}
	}
	pattern := "%" + needle + "%"

	ideas := make([]map[string]any, 0)
	{
		args := []any{pattern}
		clause := ""
		if ws != nil {
			args = append(args, *ws)
			clause = " AND workspace_id = $" + itoa(len(args))
		} else {
			args = append(args, userID)
			clause = " AND user_id = $" + itoa(len(args))
		}
		args = append(args, limit)
		rows, err := a.DB.Query(ctx, `
			SELECT id, title, summary, workspace_id, updated_at
			FROM ideas
			WHERE is_trashed = FALSE AND (title ILIKE $1 OR content ILIKE $1 OR summary ILIKE $1)`+clause+`
			ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var ideaID, title string
			var summary *string
			var workspaceIDVal *string
			var updatedAt any
			if err := rows.Scan(&ideaID, &title, &summary, &workspaceIDVal, &updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			ideas = append(ideas, map[string]any{"id": ideaID, "title": title, "summary": summary, "workspaceId": workspaceIDVal, "updatedAt": updatedAt})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	goals := make([]map[string]any, 0)
	{
		args := []any{pattern}
		clause := ""
		if ws != nil {
			args = append(args, *ws)
			clause = " AND workspace_id = $" + itoa(len(args))
		} else {
			args = append(args, userID)
			clause = " AND user_id = $" + itoa(len(args))
		}
		args = append(args, limit)
		rows, err := a.DB.Query(ctx, `
			SELECT id, title, status, workspace_id, updated_at
			FROM goals
			WHERE is_trashed = FALSE AND (title ILIKE $1 OR description ILIKE $1)`+clause+`
			ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var goalID, title, status string
			var workspaceIDVal *string
			var updatedAt any
			if err := rows.Scan(&goalID, &title, &status, &workspaceIDVal, &updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			goals = append(goals, map[string]any{"id": goalID, "title": title, "status": status, "workspaceId": workspaceIDVal, "updatedAt": updatedAt})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	events := make([]map[string]any, 0)
	{
		args := []any{pattern}
		clause := ""
		if ws != nil {
			args = append(args, *ws)
			clause = " AND workspace_id = $" + itoa(len(args))
		} else {
			args = append(args, userID)
			clause = " AND creator_id = $" + itoa(len(args))
		}
		args = append(args, limit)
		rows, err := a.DB.Query(ctx, `
			SELECT id, title, starts_at, workspace_id, updated_at
			FROM events
			WHERE is_trashed = FALSE AND (title ILIKE $1 OR description ILIKE $1 OR location ILIKE $1)`+clause+`
			ORDER BY starts_at ASC LIMIT $`+itoa(len(args)), args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var eventID, title string
			var startsAt *any
			var workspaceIDVal *string
			var updatedAt any
			if err := rows.Scan(&eventID, &title, &startsAt, &workspaceIDVal, &updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			events = append(events, map[string]any{"id": eventID, "title": title, "startTime": startsAt, "workspaceId": workspaceIDVal, "updatedAt": updatedAt})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	agents := make([]map[string]any, 0)
	{
		args := []any{pattern}
		clause := ""
		if ws != nil {
			args = append(args, *ws)
			clause = " AND workspace_id = $" + itoa(len(args))
		} else {
			args = append(args, userID)
			clause = " AND user_id = $" + itoa(len(args))
		}
		args = append(args, limit)
		rows, err := a.DB.Query(ctx, `
			SELECT id, name, repo, workspace_id, updated_at
			FROM agent_sessions
			WHERE (name ILIKE $1 OR title ILIKE $1 OR repo ILIKE $1 OR COALESCE(harness,'') ILIKE $1)`+clause+`
			ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var sessionID, name string
			var repo, workspaceIDVal *string
			var updatedAt any
			if err := rows.Scan(&sessionID, &name, &repo, &workspaceIDVal, &updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			agents = append(agents, map[string]any{"id": sessionID, "kind": "agent", "name": name, "repo": repo, "workspaceId": workspaceIDVal, "updatedAt": updatedAt})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	forms := make([]map[string]any, 0)
	{
		args := []any{pattern}
		clause := ""
		if ws != nil {
			args = append(args, *ws)
			clause = " AND workspace_id = $" + itoa(len(args))
		} else {
			args = append(args, userID)
			clause = " AND user_id = $" + itoa(len(args))
		}
		args = append(args, limit)
		rows, err := a.DB.Query(ctx, `
			SELECT id, title, workspace_id, updated_at
			FROM forms
			WHERE is_trashed = FALSE AND (title ILIKE $1 OR description ILIKE $1)`+clause+`
			ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var formID, title string
			var workspaceIDVal *string
			var updatedAt any
			if err := rows.Scan(&formID, &title, &workspaceIDVal, &updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			forms = append(forms, map[string]any{"id": formID, "title": title, "workspaceId": workspaceIDVal, "updatedAt": updatedAt})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	flows := make([]map[string]any, 0)
	{
		args := []any{pattern}
		clause := ""
		if ws != nil {
			args = append(args, *ws)
			clause = " AND workspace_id = $" + itoa(len(args))
		} else {
			args = append(args, userID)
			clause = " AND user_id = $" + itoa(len(args))
		}
		args = append(args, limit)
		rows, err := a.DB.Query(ctx, `
			SELECT id, name, workspace_id, updated_at
			FROM workflows
			WHERE is_trashed = FALSE AND (name ILIKE $1 OR description ILIKE $1)`+clause+`
			ORDER BY updated_at DESC LIMIT $`+itoa(len(args)), args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var flowID, name string
			var workspaceIDVal *string
			var updatedAt any
			if err := rows.Scan(&flowID, &name, &workspaceIDVal, &updatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			flows = append(flows, map[string]any{"id": flowID, "name": name, "workspaceId": workspaceIDVal, "updatedAt": updatedAt})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	feed := make([]map[string]any, 0)
	{
		rows, err := a.DB.Query(ctx, `
			SELECT id, title, body, category, source_kind, source_id, created_at
			FROM feed_items
			WHERE is_published = TRUE AND (title ILIKE $1 OR body ILIKE $1)
			ORDER BY created_at DESC LIMIT $2`, pattern, limit)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var feedID, title, body, category string
			var sourceKind, sourceID *string
			var createdAt any
			if err := rows.Scan(&feedID, &title, &body, &category, &sourceKind, &sourceID, &createdAt); err != nil {
				rows.Close()
				return nil, err
			}
			feed = append(feed, map[string]any{
				"id": feedID, "title": title, "body": stringValue(body, 280), "category": category,
				"sourceKind": sourceKind, "sourceId": sourceID, "createdAt": createdAt,
			})
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	return map[string]any{
		"query": query, "ideas": ideas, "goals": goals, "events": events,
		"agents": agents, "forms": forms, "flows": flows, "feed": feed,
	}, nil
}
