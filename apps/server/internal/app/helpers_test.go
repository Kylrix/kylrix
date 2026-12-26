package app

import (
	"encoding/json"
	"testing"
)

func TestMergeMetadataMergesObjects(t *testing.T) {
	existing := []byte(`{"a":1,"nested":{"x":true}}`)
	merged, err := mergeMetadata(existing, map[string]any{"b": "two"})
	if err != nil {
		t.Fatalf("merge metadata: %v", err)
	}
	var out map[string]any
	if err := json.Unmarshal(merged, &out); err != nil {
		t.Fatalf("decode merged metadata: %v", err)
	}
	if out["a"] != float64(1) || out["b"] != "two" {
		t.Fatalf("metadata merge did not preserve keys: %v", out)
	}
	if _, ok := out["nested"]; !ok {
		t.Fatalf("nested metadata lost: %v", out)
	}
}

func TestNormalizeEntityKindAliases(t *testing.T) {
	cases := map[string]string{
		"note": "note", "notes": "note", "ideas": "note", "idea": "note",
		"goals": "goal", "goal": "goal", "vault_item": "vault",
		"totp": "totp", "events": "event", "forms": "form", "flows": "flow",
		"agent_session": "agent_session", "feed_item": "feed",
	}
	for input, want := range cases {
		if got := normalizeEntityKind(input); got != want {
			t.Errorf("normalizeEntityKind(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestHelpers(t *testing.T) {
	if got := stringValue("  hi  ", 10); got != "  hi  " {
		t.Fatalf("stringValue trim = %q", got)
	}
	body := map[string]any{"workspace_id": "ws1", "flag": true, "n": float64(7)}
	if got, ok := pickString(body, "workspaceId", "workspace_id"); !ok || got != "ws1" {
		t.Fatalf("pickString = %q %v", got, ok)
	}
	if got := boolValue(body["flag"]); !got {
		t.Fatal("boolValue true failed")
	}
	if got := intValue(body["n"], 0); got != 7 {
		t.Fatalf("intValue = %d", got)
	}
}
