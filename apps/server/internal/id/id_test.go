package id

import (
	"strings"
	"testing"
)

func TestNewIsUniqueULID(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 100; i++ {
		value := New()
		if len(value) != 26 {
			t.Fatalf("expected 26-char ULID, got %q", value)
		}
		if seen[value] {
			t.Fatalf("duplicate id %q", value)
		}
		seen[value] = true
	}
	prefixed := NewPrefixed("note")
	if !strings.HasPrefix(prefixed, "note_") || len(prefixed) != 31 {
		t.Fatalf("unexpected prefixed id %q", prefixed)
	}
}
