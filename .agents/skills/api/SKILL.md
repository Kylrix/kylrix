---
name: api
description: Kylrix HTTP API (/api/v1), Personal Access Tokens (PATs), rate limiting, developer scopes, and programmatic resource access.
---

# Kylrix HTTP API & Developer Platform (/api/v1)

## 1. Authentication & Scopes
- All programmatic requests authenticate via Personal Access Tokens (PATs) using Bearer auth: \`Authorization: Bearer kyl_pat_...\`.
- Scopes are enforced per endpoint (\`notes:read\`, \`notes:write\`, \`goals:read\`, \`workspaces:read\`, \`vault:read\`, etc.).

## 2. Dogfooding & Local API Base
- When autonomous agents or internal integrations dogfood the platform, they MUST target the local instance at \`http://localhost:3005/api/v1\`.
- Entities created via API inherit the authenticated human user account (\`userId\`).

## 3. Endpoints & Resource Coverage
- Complete REST coverage for notes, goals, workspaces, events, forms, moments, threads, feeds, and tokens.

## 4. Device Pairing (/api/v1/pairing)
- Flow: `POST /pairing/request` → user approves at `/pair?code=...` → client polls `POST /pairing/exchange`.
- Sessions persist in the Better Auth `verification` table (identifiers `pairing:user:<CODE>` / `pairing:device:<deviceCode>`), NOT process memory. Serverless instances do not share memory, so any in-memory-only store breaks verify/approve/exchange across instances.
- Approval resolves the user exclusively from the request (Better Auth cookie or Bearer). Never trust a `userId` in the approve body.
- `exchange` is one-time (consumes the punch token). Integrations that only need identity (e.g. Discord `check_pair`) must use `PairingService.peekPairingStatus(deviceCode)`, which never consumes the grant.
