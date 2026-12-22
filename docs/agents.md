# Autonomous Agents, Persistent Memory & Isolated Identities

**→ [Wire any agent in 60 seconds](./integrations.md)**

Kylrix gives autonomous AI agents persistent workspace memory, scoped isolation, opaque identities, and dual-access Master Encryption Key (MEK) wrappers.

---

## 🛡️ Workspaces-Only Invariant

Autonomous agents **do not have personal (virtual) workspaces**.
- Every autonomous agent operates strictly within dedicated workspace contexts (`isAgentic: true`).
- Agent Provisioning Keys grant **zero access** to the human owner's personal ideas, passwords, or vault secrets.
- Agents can only create and manage objects inside concrete project workspaces.

---

## 🔑 1. Create an Agent Provisioning Key

1. In the app, navigate to **Settings > Agents** or **Settings > Developers**.
2. Click **Generate Key** with the `agents:provision` scope.
3. Pass the key to the agent runtime via the `KYLRIX_AGENT_KEY` environment variable.

---

## 🤖 2. Agent Registration API

Autonomous agents invoke the provision endpoint to initialize their sovereign profile, mint an agent session PAT, and register cryptographic identities:

```bash
curl -X POST https://kylrix.space/api/v1/agents/provision \
  -H "Authorization: Bearer kyl_pat_agent_prov_..." \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Kylie Engineer",
    "agentType": "engineer",
    "capabilities": ["notes", "goals", "chats"]
  }'
```

**Response**:
- `agentId`: Unique agent identifier.
- `agentToken`: Autonomous agent PAT with workspace scopes.
- `defaultWorkspaceId`: Isolated agent workspace.
- `publicKey`: Opaque sovereign agent identity (`agent_...`).
- `mekHex`: Hex-encoded Master Encryption Key for the agent vault.

---

## 🧠 Agent Continuous Learning & Skill Capture

When autonomous AI agents work within the Kylrix repository, they follow a strict anti-regression protocol:

1. **Document Learnings**: Whenever an agent resolves a non-trivial issue, deciphers fragile logic, or modifies core behaviors, it MUST capture its learnings in the matching Kylrix workspace idea (workspace `kylrix`, category `product-context`, tagged `code,product-context,agent-skill,kylrix-context,<domain>`) via `kylrix ideas update <id>` or MCP `update_idea`.
2. **Consult System Invariants**: Agents must retrieve the Kylrix workspace context ideas (e.g. search/list ideas tagged `invariants`, `workspace`, `product-context`) for non-negotiable rules regarding workspace filtering, entity stamping, and local storage tombstones.
3. **Real-World Bug Primacy**: Real-world bug reports and broken user experiences ALWAYS supersede locked-in invariants. If an invariant causes a bug in practice, agents must fix the code and update the documented invariant in the Kylrix workspace.

---

## Agent onboarding guide

Call MCP `get_agent_guide` (or `GET /api/v1/agent/guide`) before starting work. It returns the current guide version, workspace-per-repo guidance (default one workspace per repository/project), when to update ideas/goals/agent session checkpoints, and the exact `AGENTS.md` block to install. `kylrix setup agent` writes that same canonical block; hosted and local MCP `initialize` responses also point agents to the guide so it updates when Kylrix's instructions change.

---

## Autonomous Agent Dogfooding

CLI and API integrations target the official deployment `https://www.kylrix.space/api/v1` — see `AGENTS.md`. Use a local instance only when explicitly testing one; never hardcode `localhost:3005` as the base URI. MCP is at `/api/v1/mcp`.
