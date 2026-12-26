package auth

import (
	"strings"
	"testing"
)

func TestPasswordHashAndVerify(t *testing.T) {
	hash, err := HashPassword("correct horse battery staple")
	if err != nil {
		t.Fatalf("hash password: %v", err)
	}
	if !strings.HasPrefix(hash, "$argon2id$") {
		t.Fatalf("unexpected hash format: %q", hash)
	}
	if !VerifyPassword("correct horse battery staple", hash) {
		t.Fatal("expected password to verify")
	}
	if VerifyPassword("wrong password", hash) {
		t.Fatal("wrong password verified")
	}
	if VerifyPassword("", "") {
		t.Fatal("empty hash verified")
	}
}

func TestTokenGenerationAndHashing(t *testing.T) {
	pat, err := NewPATToken()
	if err != nil {
		t.Fatalf("new PAT: %v", err)
	}
	if !strings.HasPrefix(pat, "kyl_pat_") || len(pat) < 40 {
		t.Fatalf("unexpected PAT: %q", pat)
	}
	if HashToken(pat) == pat || HashToken("") == "" {
		t.Fatal("token hash must be non-empty and not plaintext")
	}
	if TokenPrefix(pat) == "" {
		t.Fatal("expected non-empty token prefix")
	}
	session, err := NewSessionToken()
	if err != nil || !strings.HasPrefix(session, "kyl_ses_") {
		t.Fatalf("unexpected session token: %q err=%v", session, err)
	}
}

func TestScopesNormalizeAndCheck(t *testing.T) {
	all := AllScopes()
	if len(all) == 0 {
		t.Fatal("expected scope catalog")
	}
	normalized, err := NormalizeScopes([]string{" notes:read ", "notes:read", "vault:write"})
	if err != nil {
		t.Fatalf("normalize scopes: %v", err)
	}
	if len(normalized) != 2 {
		t.Fatalf("expected deduped scopes, got %v", normalized)
	}
	if _, err := NormalizeScopes([]string{"invalid:scope"}); err == nil {
		t.Fatal("expected unknown scope error")
	}
	if !HasScope([]string{"notes:write"}, "notes", "read") {
		t.Fatal("write should imply read")
	}
	if HasScope([]string{"notes:read"}, "notes", "write") {
		t.Fatal("read must not imply write")
	}
	if !HasAnyScope([]string{"feed:read"}, "notes:read", "feed:read") {
		t.Fatal("HasAnyScope should match listed scope")
	}
}
