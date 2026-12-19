# Kylrix Agent Skills Catalog

Installable product skills for agents that operate or integrate with Kylrix.

| Skill | Description |
|---|---|
| `kylrix-mcp` | Operate the human's Kylrix workspace through MCP (ideas, goals, events, forms, flows, chats, workspaces, tags, vault). |
| `api` | Kylrix HTTP API (`/api/v1`), Personal Access Tokens (PATs), rate limits, scopes, and programmatic CRUD. |
| `cli` | `@kylrix/cli` command surface, local-first cache, env/vault wrapper, and self-hosting. |
| `oauth2` | Sign in with Kylrix OAuth 2.1 / OIDC (authorization code + PKCE, consent, token exchange). |
| `selfhost` | Single-container self-hosting on local SQLite/libSQL via `kylrix selfhost`. |

## Install

```bash
npx skills add kylrix/kylrix --skill kylrix-mcp
npx skills add kylrix/kylrix --skill api
npx skills add kylrix/kylrix --skill cli
npx skills add kylrix/kylrix --skill oauth2
npx skills add kylrix/kylrix --skill selfhost
```
