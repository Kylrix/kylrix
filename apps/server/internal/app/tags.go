package app

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

func (a *App) ListTags(ctx context.Context, userID string) ([]map[string]any, error) {
	rows, err := a.DB.Query(ctx, `
		SELECT t.id, t.name, t.color, t.created_at,
			(SELECT count(*) FROM object_tags ot WHERE ot.tag_id = t.id) AS usage_count
		FROM tags t WHERE t.user_id = $1 ORDER BY lower(t.name) ASC LIMIT 500`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var tagID, name string
		var color *string
		var createdAt time.Time
		var usage int
		if err := rows.Scan(&tagID, &name, &color, &createdAt, &usage); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id": tagID, "name": name, "color": color, "usageCount": usage, "createdAt": createdAt,
		})
	}
	return out, rows.Err()
}

func (a *App) CreateTag(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	name := strings.TrimSpace(stringValue(firstPresent(body, "name", "title"), 80))
	if name == "" {
		return nil, BadRequest("Give the tag a name")
	}
	color := optionalString(firstPresent(body, "color"), 40)
	tagID := resolveRecordID(body)
	now := time.Now().UTC()
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO tags (id, user_id, name, color, created_at) VALUES ($1,$2,$3,$4,$5)`,
			tagID, userID, name, color, now); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "tag", EntityID: tagID, Operation: "create",
			TableID: "tags", Payload: map[string]any{"id": tagID, "name": name, "color": color, "createdAt": now},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"id": tagID, "name": name, "color": color, "usageCount": 0, "createdAt": now}, nil
}

func (a *App) DeleteTag(ctx context.Context, userID, tagID string) (map[string]any, error) {
	tag, err := a.DB.Exec(ctx, `DELETE FROM tags WHERE id = $1 AND user_id = $2`, tagID, userID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, NotFound("Tag not found")
	}
	return map[string]any{"id": tagID, "success": true}, nil
}

func (a *App) TagObject(ctx context.Context, userID, tagID, entityKind, entityID string) (map[string]any, error) {
	err := a.withTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO object_tags (id, tag_id, user_id, entity_kind, entity_id)
			VALUES ($1,$2,$3,$4,$5)
			ON CONFLICT (tag_id, entity_kind, entity_id) DO NOTHING`,
			id.New(), tagID, userID, normalizeEntityKind(entityKind), entityID); err != nil {
			return err
		}
		return a.recordChange(ctx, tx, changeEvent{
			UserID: userID, EntityKind: "object_tag", EntityID: entityID, Operation: "create",
			TableID: "object_tags", Payload: map[string]any{"tagId": tagID, "entityKind": entityKind, "entityId": entityID},
		})
	})
	if err != nil {
		return nil, wrapDBError(err)
	}
	return map[string]any{"tagId": tagID, "entityKind": entityKind, "entityId": entityID, "success": true}, nil
}
