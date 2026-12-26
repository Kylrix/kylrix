package app

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

func stringValue(value any, max int) string {
	if value == nil {
		return ""
	}
	text, ok := value.(string)
	if !ok {
		return ""
	}
	if max > 0 && len(text) > max {
		return text[:max]
	}
	return text
}

func optionalString(value any, max int) *string {
	text := strings.TrimSpace(stringValue(value, max))
	if text == "" {
		return nil
	}
	return &text
}

func boolValue(value any) bool {
	switch v := value.(type) {
	case bool:
		return v
	case string:
		switch strings.ToLower(strings.TrimSpace(v)) {
		case "1", "true", "yes", "on":
			return true
		}
	case float64:
		return v != 0
	case int:
		return v != 0
	}
	return false
}

func intValue(value any, fallback int) int {
	switch v := value.(type) {
	case float64:
		return int(v)
	case int:
		return v
	case int64:
		return int(v)
	case json.Number:
		if parsed, err := v.Int64(); err == nil {
			return int(parsed)
		}
	case string:
		var parsed int
		if _, err := fmt.Sscanf(strings.TrimSpace(v), "%d", &parsed); err == nil {
			return parsed
		}
	}
	return fallback
}

func stringSlice(value any) []string {
	switch v := value.(type) {
	case []any:
		out := make([]string, 0, len(v))
		for _, entry := range v {
			if text, ok := entry.(string); ok {
				text = strings.TrimSpace(text)
				if text != "" {
					out = append(out, text)
				}
			}
		}
		return out
	case []string:
		out := make([]string, 0, len(v))
		for _, text := range v {
			text = strings.TrimSpace(text)
			if text != "" {
				out = append(out, text)
			}
		}
		return out
	case string:
		parts := strings.Split(v, ",")
		out := make([]string, 0, len(parts))
		for _, part := range parts {
			if text := strings.TrimSpace(part); text != "" {
				out = append(out, text)
			}
		}
		return out
	}
	return []string{}
}

func pick(body map[string]any, keys ...string) (any, bool) {
	for _, key := range keys {
		if value, ok := body[key]; ok {
			return value, true
		}
	}
	return nil, false
}

func pickString(body map[string]any, keys ...string) (string, bool) {
	value, ok := pick(body, keys...)
	if !ok {
		return "", false
	}
	return stringValue(value, 0), true
}

func pickOptionalString(body map[string]any, keys ...string) (*string, bool) {
	value, ok := pick(body, keys...)
	if !ok {
		return nil, false
	}
	return optionalString(value, 0), true
}

func pickBool(body map[string]any, keys ...string) (bool, bool) {
	value, ok := pick(body, keys...)
	if !ok {
		return false, false
	}
	return boolValue(value), true
}

func pickStringSlice(body map[string]any, keys ...string) ([]string, bool) {
	value, ok := pick(body, keys...)
	if !ok {
		return nil, false
	}
	return stringSlice(value), true
}

func jsonMap(value map[string]any) map[string]any {
	if value == nil {
		return map[string]any{}
	}
	return value
}

func mergeMetadata(existing []byte, patch any) ([]byte, error) {
	base := map[string]any{}
	if len(existing) > 0 {
		if err := json.Unmarshal(existing, &base); err != nil {
			base = map[string]any{}
		}
	}
	patchMap, ok := patch.(map[string]any)
	if !ok {
		return json.Marshal(base)
	}
	for key, value := range patchMap {
		base[key] = value
	}
	return json.Marshal(base)
}

func decodeJSONMap(raw []byte) map[string]any {
	if len(raw) == 0 {
		return map[string]any{}
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil || out == nil {
		return map[string]any{}
	}
	return out
}

func decodeJSONSlice(raw []byte) []any {
	if len(raw) == 0 {
		return []any{}
	}
	var out []any
	if err := json.Unmarshal(raw, &out); err != nil || out == nil {
		return []any{}
	}
	return out
}

func parseTimeValue(value any) (*time.Time, error) {
	if value == nil {
		return nil, nil
	}
	text := strings.TrimSpace(stringValue(value, 80))
	if text == "" {
		return nil, nil
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02T15:04:05", "2006-01-02"} {
		if parsed, err := time.Parse(layout, text); err == nil {
			return &parsed, nil
		}
	}
	return nil, fmt.Errorf("invalid timestamp %q", text)
}

func timeString(value *time.Time) any {
	if value == nil {
		return nil
	}
	return value.UTC().Format(time.RFC3339Nano)
}

func normalizeEntityKind(kind string) string {
	kind = strings.ToLower(strings.TrimSpace(kind))
	switch kind {
	case "ideas", "idea":
		return "note"
	case "notes", "note":
		return "note"
	case "goals", "goal":
		return "goal"
	case "events", "event":
		return "event"
	case "forms", "form":
		return "form"
	case "flows", "flow", "workflow", "workflows":
		return "flow"
	case "agents", "agent", "agent_session", "agent_sessions":
		return "agent_session"
	case "vault_items", "vault_item":
		return "vault"
	case "totp_secrets", "totp_secret":
		return "totp"
	case "feed_items", "feed_item":
		return "feed"
	case "workspaces", "workspace":
		return "workspace"
	default:
		return kind
	}
}

func scopeError(resource string) *Error {
	return Forbidden(fmt.Sprintf("This token lacks the %s permission", resource))
}
