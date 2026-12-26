package auth

import (
	"fmt"
	"sort"
	"strings"
)

var scopeCatalog = []string{
	"profile:read",
	"notes:read",
	"notes:write",
	"goals:read",
	"goals:write",
	"forms:read",
	"forms:write",
	"events:read",
	"events:write",
	"flows:read",
	"flows:write",
	"flows:install",
	"vault:read",
	"vault:write",
	"objects:read",
	"objects:write",
	"tools:execute",
	"pats:read",
	"pats:write",
	"workspaces:read",
	"workspaces:write",
	"collaborators:read",
	"collaborators:write",
	"security:read",
	"security:write",
	"chats:read",
	"chats:write",
	"agents:read",
	"agents:write",
	"agents:harness",
	"agents:provision",
	"feed:read",
	"feed:write",
	"tags:read",
	"tags:write",
	"trash:read",
	"trash:write",
	"billing:read",
	"billing:write",
}

var scopeSet = func() map[string]struct{} {
	set := make(map[string]struct{}, len(scopeCatalog))
	for _, scope := range scopeCatalog {
		set[scope] = struct{}{}
	}
	return set
}()

func AllScopes() []string {
	out := make([]string, len(scopeCatalog))
	copy(out, scopeCatalog)
	return out
}

func NormalizeScopes(input []string) ([]string, error) {
	seen := make(map[string]struct{}, len(input))
	out := make([]string, 0, len(input))
	for _, raw := range input {
		scope := strings.ToLower(strings.TrimSpace(raw))
		if scope == "" {
			continue
		}
		if _, ok := scopeSet[scope]; !ok {
			return nil, fmt.Errorf("unknown scope %q", raw)
		}
		if _, ok := seen[scope]; ok {
			continue
		}
		seen[scope] = struct{}{}
		out = append(out, scope)
	}
	sort.Strings(out)
	return out, nil
}

func HasScope(scopes []string, resource, field string) bool {
	writeScope := resource + ":write"
	readScope := resource + ":read"
	if field == "read" {
		for _, scope := range scopes {
			if scope == readScope || scope == writeScope {
				return true
			}
		}
		return false
	}
	for _, scope := range scopes {
		if scope == writeScope {
			return true
		}
	}
	return false
}

func HasAnyScope(scopes []string, required ...string) bool {
	for _, want := range required {
		for _, scope := range scopes {
			if scope == want {
				return true
			}
		}
	}
	return false
}
