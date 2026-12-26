package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

type mcpTool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	Resource    string
	Field       string
}

func schema(properties map[string]any, required ...string) map[string]any {
	if properties == nil {
		properties = map[string]any{}
	}
	out := map[string]any{"type": "object", "properties": properties}
	if len(required) > 0 {
		out["required"] = required
	}
	return out
}

func prop(kind, description string) map[string]any {
	return map[string]any{"type": kind, "description": description}
}

func (a *App) MCPTools() []mcpTool {
	workspaceProp := prop("string", "Workspace id (omit for personal scope)")
	return []mcpTool{
		{Name: "whoami", Description: "Return the authenticated profile and token info.", InputSchema: schema(nil), Resource: "profile", Field: "read"},
		{Name: "get_my_profile", Description: "Return the authenticated profile.", InputSchema: schema(nil), Resource: "profile", Field: "read"},
		{Name: "list_available_scopes", Description: "List available API scopes.", InputSchema: schema(nil), Resource: "profile", Field: "read"},
		{Name: "list_workspaces", Description: "List workspaces.", InputSchema: schema(nil), Resource: "workspaces", Field: "read"},
		{Name: "get_workspace", Description: "Get a workspace by id.", InputSchema: schema(map[string]any{"workspaceId": prop("string", "Workspace id")}, "workspaceId"), Resource: "workspaces", Field: "read"},
		{Name: "create_workspace", Description: "Create a workspace.", InputSchema: schema(map[string]any{"name": prop("string", "Workspace name"), "description": prop("string", "Description")}, "name"), Resource: "workspaces", Field: "write"},
		{Name: "update_workspace", Description: "Update a workspace.", InputSchema: schema(map[string]any{"workspaceId": prop("string", "Workspace id"), "name": prop("string", "Name"), "description": prop("string", "Description")}, "workspaceId"), Resource: "workspaces", Field: "write"},
		{Name: "delete_workspace", Description: "Delete a workspace (owner only).", InputSchema: schema(map[string]any{"workspaceId": prop("string", "Workspace id")}, "workspaceId"), Resource: "workspaces", Field: "write"},

		{Name: "list_ideas", Description: "List ideas, optionally scoped to a workspace.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "limit": prop("integer", "Max results")}), Resource: "notes", Field: "read"},
		{Name: "get_idea", Description: "Get an idea by id.", InputSchema: schema(map[string]any{"id": prop("string", "Idea id")}, "id"), Resource: "notes", Field: "read"},
		{Name: "create_idea", Description: "Create a new idea.", InputSchema: schema(map[string]any{"title": prop("string", "Idea title"), "content": prop("string", "Idea body"), "tags": prop("array", "Tags"), "workspaceId": workspaceProp}, "title"), Resource: "notes", Field: "write"},
		{Name: "update_idea", Description: "Update an idea (partial patch, metadata merges).", InputSchema: schema(map[string]any{"id": prop("string", "Idea id"), "workspaceId": workspaceProp}, "id"), Resource: "notes", Field: "write"},
		{Name: "delete_idea", Description: "Move an idea to trash.", InputSchema: schema(map[string]any{"id": prop("string", "Idea id")}, "id"), Resource: "notes", Field: "write"},

		{Name: "list_goals", Description: "List goals with optional status and workspace filters.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "status": prop("string", "todo|in_progress|done|blocked"), "limit": prop("integer", "Max results")}), Resource: "goals", Field: "read"},
		{Name: "get_goal", Description: "Get a goal by id.", InputSchema: schema(map[string]any{"id": prop("string", "Goal id")}, "id"), Resource: "goals", Field: "read"},
		{Name: "create_goal", Description: "Create a goal.", InputSchema: schema(map[string]any{"title": prop("string", "Goal title"), "description": prop("string", "Description"), "status": prop("string", "Status"), "priority": prop("string", "Priority"), "workspaceId": workspaceProp}, "title"), Resource: "goals", Field: "write"},
		{Name: "update_goal", Description: "Update a goal.", InputSchema: schema(map[string]any{"id": prop("string", "Goal id"), "workspaceId": workspaceProp}, "id"), Resource: "goals", Field: "write"},
		{Name: "delete_goal", Description: "Move a goal to trash.", InputSchema: schema(map[string]any{"id": prop("string", "Goal id")}, "id"), Resource: "goals", Field: "write"},

		{Name: "list_events", Description: "List events.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "limit": prop("integer", "Max results")}), Resource: "events", Field: "read"},
		{Name: "get_event", Description: "Get an event by id.", InputSchema: schema(map[string]any{"id": prop("string", "Event id")}, "id"), Resource: "events", Field: "read"},
		{Name: "create_event", Description: "Create an event.", InputSchema: schema(map[string]any{"title": prop("string", "Event title"), "startsAt": prop("string", "ISO timestamp"), "endsAt": prop("string", "ISO timestamp"), "workspaceId": workspaceProp}, "title"), Resource: "events", Field: "write"},
		{Name: "update_event", Description: "Update an event.", InputSchema: schema(map[string]any{"id": prop("string", "Event id"), "workspaceId": workspaceProp}, "id"), Resource: "events", Field: "write"},
		{Name: "delete_event", Description: "Move an event to trash.", InputSchema: schema(map[string]any{"id": prop("string", "Event id")}, "id"), Resource: "events", Field: "write"},

		{Name: "list_forms", Description: "List forms.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "limit": prop("integer", "Max results")}), Resource: "forms", Field: "read"},
		{Name: "get_form", Description: "Get a form by id.", InputSchema: schema(map[string]any{"id": prop("string", "Form id")}, "id"), Resource: "forms", Field: "read"},
		{Name: "create_form", Description: "Create a form.", InputSchema: schema(map[string]any{"title": prop("string", "Form title"), "fields": prop("array", "Fields"), "workspaceId": workspaceProp}, "title"), Resource: "forms", Field: "write"},
		{Name: "update_form", Description: "Update a form.", InputSchema: schema(map[string]any{"id": prop("string", "Form id")}, "id"), Resource: "forms", Field: "write"},
		{Name: "delete_form", Description: "Trash a form.", InputSchema: schema(map[string]any{"id": prop("string", "Form id")}, "id"), Resource: "forms", Field: "write"},
		{Name: "list_form_responses", Description: "List responses for a form.", InputSchema: schema(map[string]any{"formId": prop("string", "Form id"), "id": prop("string", "Form id")}), Resource: "forms", Field: "read"},

		{Name: "list_flows", Description: "List flows.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "limit": prop("integer", "Max results")}), Resource: "flows", Field: "read"},
		{Name: "get_flow", Description: "Get a flow.", InputSchema: schema(map[string]any{"id": prop("string", "Flow id")}, "id"), Resource: "flows", Field: "read"},
		{Name: "create_flow", Description: "Create a flow.", InputSchema: schema(map[string]any{"name": prop("string", "Flow name"), "steps": prop("array", "Steps"), "triggers": prop("array", "Triggers"), "workspaceId": workspaceProp}, "name"), Resource: "flows", Field: "write"},
		{Name: "update_flow", Description: "Update a flow.", InputSchema: schema(map[string]any{"id": prop("string", "Flow id")}, "id"), Resource: "flows", Field: "write"},
		{Name: "delete_flow", Description: "Trash a flow.", InputSchema: schema(map[string]any{"id": prop("string", "Flow id")}, "id"), Resource: "flows", Field: "write"},
		{Name: "run_flow", Description: "Run a flow now.", InputSchema: schema(map[string]any{"flowId": prop("string", "Flow id"), "input": prop("object", "Input payload")}, "flowId"), Resource: "flows", Field: "write"},
		{Name: "list_flow_runs", Description: "List runs for a flow.", InputSchema: schema(map[string]any{"flowId": prop("string", "Flow id")}, "flowId"), Resource: "flows", Field: "read"},
		{Name: "list_flow_plugins", Description: "List built-in flow actions and primitives.", InputSchema: schema(nil), Resource: "flows", Field: "read"},

		{Name: "list_tags", Description: "List tags with usage counts.", InputSchema: schema(nil), Resource: "tags", Field: "read"},
		{Name: "create_tag", Description: "Create a tag.", InputSchema: schema(map[string]any{"name": prop("string", "Tag name"), "color": prop("string", "Color")}, "name"), Resource: "tags", Field: "write"},
		{Name: "delete_tag", Description: "Delete a tag.", InputSchema: schema(map[string]any{"id": prop("string", "Tag id")}, "id"), Resource: "tags", Field: "write"},

		{Name: "search", Description: "Search across ideas, goals, events, forms, flows, agents and feed.", InputSchema: schema(map[string]any{"query": prop("string", "Query"), "q": prop("string", "Query"), "workspaceId": workspaceProp}, "query"), Resource: "notes", Field: "read"},

		{Name: "list_trash", Description: "List trashed objects.", InputSchema: schema(map[string]any{"limit": prop("integer", "Max results")}), Resource: "trash", Field: "read"},
		{Name: "restore_trash", Description: "Restore a trashed object.", InputSchema: schema(map[string]any{"entityKind": prop("string", "Entity kind"), "kind": prop("string", "Entity kind"), "id": prop("string", "Object id")}, "id"), Resource: "trash", Field: "write"},
		{Name: "purge_trash", Description: "Permanently delete a trashed object or all trash.", InputSchema: schema(map[string]any{"entityKind": prop("string", "Entity kind"), "kind": prop("string", "Entity kind"), "id": prop("string", "Object id")}), Resource: "trash", Field: "write"},

		{Name: "list_vault_items", Description: "List encrypted vault item metadata.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "limit": prop("integer", "Max results")}), Resource: "vault", Field: "read"},
		{Name: "get_vault_item", Description: "Get an encrypted vault item.", InputSchema: schema(map[string]any{"id": prop("string", "Vault item id")}, "id"), Resource: "vault", Field: "read"},
		{Name: "create_vault_item", Description: "Create an encrypted vault item (client-side ciphertext required).", InputSchema: schema(map[string]any{"name": prop("string", "Name"), "ciphertext": prop("string", "Ciphertext"), "nonce": prop("string", "Nonce"), "itemType": prop("string", "Type"), "workspaceId": workspaceProp}, "name", "ciphertext", "nonce"), Resource: "vault", Field: "write"},
		{Name: "update_vault_item", Description: "Update an encrypted vault item.", InputSchema: schema(map[string]any{"id": prop("string", "Vault item id")}, "id"), Resource: "vault", Field: "write"},
		{Name: "delete_vault_item", Description: "Trash a vault item.", InputSchema: schema(map[string]any{"id": prop("string", "Vault item id")}, "id"), Resource: "vault", Field: "write"},
		{Name: "unlock_vault_mek", Description: "Return managed vault key status for self-hosted nodes.", InputSchema: schema(nil), Resource: "vault", Field: "read"},
		{Name: "list_authenticators", Description: "List encrypted authenticator entries.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp}), Resource: "vault", Field: "read"},
		{Name: "create_authenticator", Description: "Create an encrypted authenticator entry.", InputSchema: schema(map[string]any{"issuer": prop("string", "Issuer"), "accountName": prop("string", "Account"), "secretCiphertext": prop("string", "Ciphertext"), "nonce": prop("string", "Nonce")}, "secretCiphertext", "nonce"), Resource: "vault", Field: "write"},
		{Name: "get_authenticator", Description: "Get an encrypted authenticator entry.", InputSchema: schema(map[string]any{"id": prop("string", "Id")}, "id"), Resource: "vault", Field: "read"},
		{Name: "update_authenticator", Description: "Update an authenticator entry.", InputSchema: schema(map[string]any{"id": prop("string", "Id")}, "id"), Resource: "vault", Field: "write"},
		{Name: "delete_authenticator", Description: "Trash an authenticator entry.", InputSchema: schema(map[string]any{"id": prop("string", "Id")}, "id"), Resource: "vault", Field: "write"},

		{Name: "list_chats", Description: "List chat conversations.", InputSchema: schema(map[string]any{"limit": prop("integer", "Max results")}), Resource: "chats", Field: "read"},
		{Name: "get_chat", Description: "Get a chat conversation.", InputSchema: schema(map[string]any{"conversationId": prop("string", "Conversation id"), "id": prop("string", "Conversation id")}), Resource: "chats", Field: "read"},
		{Name: "create_chat", Description: "Create a chat conversation.", InputSchema: schema(map[string]any{"title": prop("string", "Title"), "kind": prop("string", "Kind")}), Resource: "chats", Field: "write"},
		{Name: "list_chat_messages", Description: "List messages in a chat.", InputSchema: schema(map[string]any{"conversationId": prop("string", "Conversation id"), "channelId": prop("string", "Channel id")}, "conversationId"), Resource: "chats", Field: "read"},
		{Name: "send_chat_message", Description: "Send a message to a chat.", InputSchema: schema(map[string]any{"conversationId": prop("string", "Conversation id"), "content": prop("string", "Message")}, "conversationId", "content"), Resource: "chats", Field: "write"},
		{Name: "list_chat_channels", Description: "List channels in a chat.", InputSchema: schema(map[string]any{"conversationId": prop("string", "Conversation id")}, "conversationId"), Resource: "chats", Field: "read"},
		{Name: "create_chat_channel", Description: "Create a chat channel.", InputSchema: schema(map[string]any{"conversationId": prop("string", "Conversation id"), "name": prop("string", "Name")}, "conversationId", "name"), Resource: "chats", Field: "write"},

		{Name: "list_threads", Description: "List threads for an object.", InputSchema: schema(map[string]any{"targetKind": prop("string", "Target kind"), "targetId": prop("string", "Target id")}), Resource: "chats", Field: "read"},
		{Name: "ensure_thread", Description: "Create or fetch a thread for an object.", InputSchema: schema(map[string]any{"targetKind": prop("string", "Target kind"), "targetId": prop("string", "Target id"), "title": prop("string", "Title")}, "targetId"), Resource: "chats", Field: "write"},
		{Name: "get_thread", Description: "Get a thread.", InputSchema: schema(map[string]any{"id": prop("string", "Thread id")}, "id"), Resource: "chats", Field: "read"},
		{Name: "list_thread_messages", Description: "List messages in a thread.", InputSchema: schema(map[string]any{"id": prop("string", "Thread id")}, "id"), Resource: "chats", Field: "read"},
		{Name: "send_thread_message", Description: "Send a message to a thread.", InputSchema: schema(map[string]any{"id": prop("string", "Thread id"), "content": prop("string", "Message")}, "id", "content"), Resource: "chats", Field: "write"},

		{Name: "list_agent_sessions", Description: "List agent sessions.", InputSchema: schema(map[string]any{"workspaceId": workspaceProp, "harness": prop("string", "Harness")}), Resource: "agents", Field: "read"},
		{Name: "get_agent_session", Description: "Get an agent session.", InputSchema: schema(map[string]any{"id": prop("string", "Session id")}, "id"), Resource: "agents", Field: "read"},
		{Name: "create_agent_session", Description: "Create an agent session.", InputSchema: schema(map[string]any{"name": prop("string", "Name"), "repo": prop("string", "Repo"), "workspaceId": workspaceProp}), Resource: "agents", Field: "write"},
		{Name: "update_agent_session", Description: "Update an agent session.", InputSchema: schema(map[string]any{"id": prop("string", "Session id")}, "id"), Resource: "agents", Field: "write"},
		{Name: "delete_agent_session", Description: "Delete an agent session.", InputSchema: schema(map[string]any{"id": prop("string", "Session id")}, "id"), Resource: "agents", Field: "write"},
		{Name: "list_agent_session_messages", Description: "List agent session messages.", InputSchema: schema(map[string]any{"sessionId": prop("string", "Session id"), "id": prop("string", "Session id")}, "sessionId"), Resource: "agents", Field: "read"},
		{Name: "post_agent_session_message", Description: "Append a message to an agent session.", InputSchema: schema(map[string]any{"sessionId": prop("string", "Session id"), "content": prop("string", "Content"), "role": prop("string", "Role")}, "sessionId", "content"), Resource: "agents", Field: "write"},
		{Name: "list_agent_session_checkpoints", Description: "List checkpoints for an agent session.", InputSchema: schema(map[string]any{"sessionId": prop("string", "Session id"), "sinceSeq": prop("integer", "Since seq")}, "sessionId"), Resource: "agents", Field: "read"},
		{Name: "checkpoint_agent_session", Description: "Create a checkpoint for an agent session.", InputSchema: schema(map[string]any{"sessionId": prop("string", "Session id"), "summary": prop("string", "Summary"), "state": prop("object", "State")}, "sessionId"), Resource: "agents", Field: "write"},
		{Name: "get_agent_session_brief", Description: "Get a brief of an agent session.", InputSchema: schema(map[string]any{"sessionId": prop("string", "Session id"), "id": prop("string", "Session id")}, "sessionId"), Resource: "agents", Field: "read"},
		{Name: "resume_agent_session", Description: "Resume the latest agent session.", InputSchema: schema(map[string]any{"sessionId": prop("string", "Session id"), "repo": prop("string", "Repo"), "workspaceId": workspaceProp}), Resource: "agents", Field: "read"},

		{Name: "list_feed", Description: "List published feed items.", InputSchema: schema(map[string]any{"category": prop("string", "Category"), "sourceKind": prop("string", "Source kind"), "limit": prop("integer", "Max results")}), Resource: "feed", Field: "read"},
		{Name: "get_feed_item", Description: "Get a feed item.", InputSchema: schema(map[string]any{"id": prop("string", "Feed item id")}, "id"), Resource: "feed", Field: "read"},
		{Name: "create_feed_item", Description: "Create a feed item.", InputSchema: schema(map[string]any{"title": prop("string", "Title"), "body": prop("string", "Body"), "category": prop("string", "Category")}, "title"), Resource: "feed", Field: "write"},
		{Name: "update_feed_item", Description: "Update a feed item.", InputSchema: schema(map[string]any{"id": prop("string", "Feed item id")}, "id"), Resource: "feed", Field: "write"},
		{Name: "delete_feed_item", Description: "Delete a feed item.", InputSchema: schema(map[string]any{"id": prop("string", "Feed item id")}, "id"), Resource: "feed", Field: "write"},
		{Name: "list_feed_comments", Description: "List comments on a feed item.", InputSchema: schema(map[string]any{"feedId": prop("string", "Feed item id"), "id": prop("string", "Feed item id")}), Resource: "feed", Field: "read"},
		{Name: "add_feed_comment", Description: "Comment on a feed item.", InputSchema: schema(map[string]any{"feedId": prop("string", "Feed item id"), "body": prop("string", "Comment")}, "feedId", "body"), Resource: "feed", Field: "write"},
		{Name: "toggle_feed_like", Description: "Toggle a like on a feed item.", InputSchema: schema(map[string]any{"feedId": prop("string", "Feed item id")}, "feedId"), Resource: "feed", Field: "write"},
		{Name: "toggle_feed_save", Description: "Toggle a save on a feed item.", InputSchema: schema(map[string]any{"feedId": prop("string", "Feed item id")}, "feedId"), Resource: "feed", Field: "write"},
		{Name: "publish_to_feed", Description: "Publish an object to the feed.", InputSchema: schema(map[string]any{"sourceKind": prop("string", "Source kind"), "sourceId": prop("string", "Source id")}, "sourceKind", "sourceId"), Resource: "feed", Field: "write"},
		{Name: "unpublish_from_feed", Description: "Unpublish an object from the feed.", InputSchema: schema(map[string]any{"sourceKind": prop("string", "Source kind"), "sourceId": prop("string", "Source id")}, "sourceKind", "sourceId"), Resource: "feed", Field: "write"},
	}
}

func (a *App) findMCPTool(name string) (mcpTool, bool) {
	for _, tool := range a.MCPTools() {
		if tool.Name == name {
			return tool, true
		}
	}
	return mcpTool{}, false
}

func mcpTextResult(result any, isError bool) map[string]any {
	raw, err := json.Marshal(result)
	if err != nil {
		raw = []byte(`{"error":"failed to encode result"}`)
		isError = true
	}
	return map[string]any{
		"content":           []map[string]any{{"type": "text", "text": string(raw)}},
		"structuredContent": result,
		"isError":           isError,
	}
}

func (a *App) CallMCPTool(ctx context.Context, userID, tokenID string, scopes []string, name string, args map[string]any) (map[string]any, error) {
	tool, ok := a.findMCPTool(name)
	if !ok {
		return nil, BadRequest("Unknown MCP tool: " + name)
	}
	if tool.Resource != "" && !hasScopeForTool(scopes, tool.Resource, tool.Field) {
		return nil, Forbidden("Missing required scope for " + name)
	}
	if args == nil {
		args = map[string]any{}
	}
	idArg := strings.TrimSpace(stringValue(firstPresent(args, "id", "ideaId", "goalId", "eventId", "formId", "flowId", "vaultId", "totpId", "conversationId", "threadId", "sessionId", "feedId", "commentId", "feed_item_id"), 200))
	workspaceID := workspaceIDFromBody(args)
	limit := intValue(firstPresent(args, "limit"), 0)

	switch name {
	case "whoami", "get_my_profile":
		user, err := a.Auth.GetUser(ctx, userID)
		if err != nil {
			return nil, err
		}
		return map[string]any{"user": user, "userId": userID, "tokenId": tokenID, "scopes": scopes}, nil
	case "list_available_scopes":
		return map[string]any{"scopes": allScopesCopy()}, nil
	case "list_workspaces":
		return mcpList("workspaces", func() ([]map[string]any, error) { return a.ListWorkspaces(ctx, userID) })
	case "get_workspace":
		result, err := a.GetWorkspace(ctx, userID, idArg)
		return result, err
	case "create_workspace":
		return a.CreateWorkspace(ctx, userID, args)
	case "update_workspace":
		return a.UpdateWorkspace(ctx, userID, idArg, args)
	case "delete_workspace":
		if err := a.DeleteWorkspace(ctx, userID, idArg); err != nil {
			return nil, err
		}
		return map[string]any{"id": idArg, "success": true}, nil

	case "list_ideas":
		return mcpList("ideas", func() ([]map[string]any, error) { return a.ListIdeas(ctx, userID, workspaceID, limit) })
	case "get_idea":
		return a.GetIdea(ctx, userID, idArg)
	case "create_idea":
		return a.CreateIdea(ctx, userID, args)
	case "update_idea":
		return a.UpdateIdea(ctx, userID, idArg, args)
	case "delete_idea":
		return a.DeleteIdea(ctx, userID, idArg)

	case "list_goals":
		return mcpList("goals", func() ([]map[string]any, error) {
			return a.ListGoals(ctx, userID, workspaceID, stringValue(firstPresent(args, "status"), 40), limit)
		})
	case "get_goal":
		return a.GetGoal(ctx, userID, idArg)
	case "create_goal":
		return a.CreateGoal(ctx, userID, args)
	case "update_goal":
		return a.UpdateGoal(ctx, userID, idArg, args)
	case "delete_goal":
		return a.DeleteGoal(ctx, userID, idArg)

	case "list_events":
		return mcpList("events", func() ([]map[string]any, error) { return a.ListEvents(ctx, userID, workspaceID, limit) })
	case "get_event":
		return a.GetEvent(ctx, userID, idArg)
	case "create_event":
		return a.CreateEvent(ctx, userID, args)
	case "update_event":
		return a.UpdateEvent(ctx, userID, idArg, args)
	case "delete_event":
		return a.DeleteEvent(ctx, userID, idArg)

	case "list_forms":
		return mcpList("forms", func() ([]map[string]any, error) { return a.ListForms(ctx, userID, workspaceID, limit) })
	case "get_form":
		return a.GetForm(ctx, userID, idArg)
	case "create_form":
		return a.CreateForm(ctx, userID, args)
	case "update_form":
		return a.UpdateForm(ctx, userID, idArg, args)
	case "delete_form":
		return a.DeleteForm(ctx, userID, idArg)
	case "list_form_responses":
		return mcpList("responses", func() ([]map[string]any, error) { return a.ListFormResponses(ctx, userID, idArg) })

	case "list_flows":
		return mcpList("flows", func() ([]map[string]any, error) { return a.ListFlows(ctx, userID, workspaceID, limit) })
	case "get_flow":
		return a.GetFlow(ctx, userID, idArg)
	case "create_flow":
		return a.CreateFlow(ctx, userID, args)
	case "update_flow":
		return a.UpdateFlow(ctx, userID, idArg, args)
	case "delete_flow":
		return a.DeleteFlow(ctx, userID, idArg)
	case "run_flow":
		input, _ := args["input"].(map[string]any)
		return a.RunFlow(ctx, userID, idArg, input, "mcp")
	case "list_flow_runs":
		return mcpList("runs", func() ([]map[string]any, error) { return a.ListFlowRuns(ctx, userID, idArg, limit) })
	case "list_flow_plugins":
		return map[string]any{"actions": a.ListFlowPrimitives(), "templates": a.ListFlowTemplates()}, nil

	case "list_tags":
		return mcpList("tags", func() ([]map[string]any, error) { return a.ListTags(ctx, userID) })
	case "create_tag":
		return a.CreateTag(ctx, userID, args)
	case "delete_tag":
		_, err := a.DeleteTag(ctx, userID, idArg)
		if err != nil {
			return nil, err
		}
		return map[string]any{"id": idArg, "success": true}, nil

	case "search":
		query := stringValue(firstPresent(args, "query", "q"), 200)
		return a.Search(ctx, userID, query, workspaceID, limit)

	case "list_trash":
		return mcpList("items", func() ([]map[string]any, error) { return a.ListTrash(ctx, userID, limit) })
	case "restore_trash":
		kind := stringValue(firstPresent(args, "entityKind", "kind"), 40)
		return a.RestoreTrashItem(ctx, userID, kind, idArg)
	case "purge_trash":
		kind := stringValue(firstPresent(args, "entityKind", "kind"), 40)
		return a.PurgeTrash(ctx, userID, kind, idArg)

	case "list_vault_items":
		return mcpList("items", func() ([]map[string]any, error) { return a.ListVaultItems(ctx, userID, workspaceID, limit) })
	case "get_vault_item":
		return a.GetVaultItem(ctx, userID, idArg)
	case "create_vault_item":
		return a.CreateVaultItem(ctx, userID, args)
	case "update_vault_item":
		return a.UpdateVaultItem(ctx, userID, idArg, args)
	case "delete_vault_item":
		return a.DeleteVaultItem(ctx, userID, idArg)
	case "unlock_vault_mek":
		return a.UnlockVault(ctx, userID)
	case "list_authenticators":
		return mcpList("items", func() ([]map[string]any, error) { return a.ListTotp(ctx, userID, workspaceID, limit) })
	case "create_authenticator":
		return a.CreateTotp(ctx, userID, args)
	case "get_authenticator":
		return a.GetTotp(ctx, userID, idArg)
	case "update_authenticator":
		return a.UpdateTotp(ctx, userID, idArg, args)
	case "delete_authenticator":
		return a.DeleteTotp(ctx, userID, idArg)

	case "list_chats":
		return mcpList("chats", func() ([]map[string]any, error) { return a.ListConversations(ctx, userID, limit) })
	case "get_chat":
		return a.GetConversation(ctx, userID, conversationIDArg(args))
	case "create_chat":
		return a.CreateConversation(ctx, userID, args)
	case "list_chat_messages":
		conversationID := conversationIDArg(args)
		channelID := strings.TrimSpace(stringValue(firstPresent(args, "channelId", "channel_id"), 120))
		return mcpList("messages", func() ([]map[string]any, error) { return a.ListMessages(ctx, userID, conversationID, channelID, limit) })
	case "send_chat_message":
		return a.SendMessage(ctx, userID, conversationIDArg(args), args)
	case "list_chat_channels":
		return mcpList("channels", func() ([]map[string]any, error) { return a.ListChannels(ctx, userID, conversationIDArg(args)) })
	case "create_chat_channel":
		return a.CreateChannel(ctx, userID, conversationIDArg(args), args)

	case "list_threads":
		return mcpList("threads", func() ([]map[string]any, error) {
			return a.ListThreads(ctx, userID, stringValue(firstPresent(args, "targetKind", "target_kind", "parentKind"), 60), stringValue(firstPresent(args, "targetId", "target_id", "parentId"), 160), limit)
		})
	case "ensure_thread":
		return a.EnsureThread(ctx, userID, args)
	case "get_thread":
		threadID := strings.TrimSpace(stringValue(firstPresent(args, "id", "threadId", "thread_id"), 160))
		return a.GetThread(ctx, userID, threadID)
	case "list_thread_messages":
		threadID := strings.TrimSpace(stringValue(firstPresent(args, "id", "threadId", "thread_id"), 160))
		return mcpList("messages", func() ([]map[string]any, error) { return a.ListThreadMessages(ctx, userID, threadID, limit) })
	case "send_thread_message":
		threadID := strings.TrimSpace(stringValue(firstPresent(args, "id", "threadId", "thread_id"), 160))
		return a.SendThreadMessage(ctx, userID, threadID, args)

	case "list_agent_sessions":
		return mcpList("sessions", func() ([]map[string]any, error) {
			return a.ListAgentSessions(ctx, userID, workspaceID, stringValue(firstPresent(args, "harness"), 80), limit)
		})
	case "get_agent_session":
		return a.GetAgentSession(ctx, userID, idArg)
	case "create_agent_session":
		return a.CreateAgentSession(ctx, userID, args)
	case "update_agent_session":
		return a.UpdateAgentSession(ctx, userID, idArg, args)
	case "delete_agent_session":
		return a.DeleteAgentSession(ctx, userID, idArg)
	case "list_agent_session_messages":
		sessionID := strings.TrimSpace(stringValue(firstPresent(args, "sessionId", "session_id", "id"), 120))
		return mcpList("messages", func() ([]map[string]any, error) { return a.ListAgentMessages(ctx, userID, sessionID) })
	case "post_agent_session_message":
		sessionID := strings.TrimSpace(stringValue(firstPresent(args, "sessionId", "session_id", "id"), 120))
		return a.PostAgentMessage(ctx, userID, sessionID, args)
	case "list_agent_session_checkpoints":
		sessionID := strings.TrimSpace(stringValue(firstPresent(args, "sessionId", "session_id", "id"), 120))
		sinceSeq := int64(intValue(firstPresent(args, "sinceSeq", "since_seq"), 0))
		return mcpList("checkpoints", func() ([]map[string]any, error) {
			return a.ListAgentCheckpoints(ctx, userID, sessionID, sinceSeq, limit)
		})
	case "checkpoint_agent_session":
		sessionID := strings.TrimSpace(stringValue(firstPresent(args, "sessionId", "session_id"), 120))
		if sessionID == "" {
			sessionID = idArg
		}
		return a.CreateAgentCheckpoint(ctx, userID, sessionID, args)
	case "get_agent_session_brief":
		sessionID := strings.TrimSpace(stringValue(firstPresent(args, "sessionId", "session_id", "id"), 120))
		return a.GetAgentBrief(ctx, userID, sessionID)
	case "resume_agent_session":
		return a.ResumeAgentSession(ctx, userID, args)

	case "list_feed":
		return mcpList("items", func() ([]map[string]any, error) {
			return a.ListFeed(ctx, userID, stringValue(firstPresent(args, "category"), 80), stringValue(firstPresent(args, "sourceKind", "source_kind"), 60), stringValue(firstPresent(args, "authorHandle", "author_handle"), 120), limit)
		})
	case "get_feed_item":
		return a.GetFeedItem(ctx, userID, idArg)
	case "create_feed_item":
		return a.CreateFeedItem(ctx, userID, args)
	case "update_feed_item":
		return a.UpdateFeedItem(ctx, userID, idArg, args)
	case "delete_feed_item":
		return a.DeleteFeedItem(ctx, userID, idArg)
	case "list_feed_comments":
		feedID := strings.TrimSpace(stringValue(firstPresent(args, "feedId", "feed_id", "id"), 160))
		return mcpList("comments", func() ([]map[string]any, error) { return a.ListFeedComments(ctx, userID, feedID) })
	case "add_feed_comment":
		feedID := strings.TrimSpace(stringValue(firstPresent(args, "feedId", "feed_id", "id"), 160))
		return a.AddFeedComment(ctx, userID, feedID, args)
	case "toggle_feed_like":
		feedID := strings.TrimSpace(stringValue(firstPresent(args, "feedId", "feed_id", "id"), 160))
		return a.ToggleFeedLike(ctx, userID, feedID)
	case "toggle_feed_save":
		feedID := strings.TrimSpace(stringValue(firstPresent(args, "feedId", "feed_id", "id"), 160))
		return a.ToggleFeedSave(ctx, userID, feedID)
	case "publish_to_feed":
		return a.PublishToFeed(ctx, userID, args)
	case "unpublish_from_feed":
		return a.UnpublishFromFeed(ctx, userID, args)
	}
	return nil, BadRequest("Unhandled MCP tool: " + name)
}

func hasScopeForTool(scopes []string, resource, field string) bool {
	for _, scope := range scopes {
		if field == "read" {
			if scope == resource+":read" || scope == resource+":write" {
				return true
			}
		} else if scope == resource+":write" {
			return true
		}
	}
	return false
}

func allScopesCopy() []string {
	return []string{
		"profile:read", "notes:read", "notes:write", "goals:read", "goals:write",
		"forms:read", "forms:write", "events:read", "events:write", "flows:read", "flows:write",
		"flows:install", "vault:read", "vault:write", "objects:read", "objects:write",
		"tools:execute", "pats:read", "pats:write", "workspaces:read", "workspaces:write",
		"collaborators:read", "collaborators:write", "security:read", "security:write",
		"chats:read", "chats:write", "agents:read", "agents:write", "agents:harness",
		"agents:provision", "feed:read", "feed:write", "tags:read", "tags:write",
		"trash:read", "trash:write", "billing:read", "billing:write",
	}
}

func conversationIDArg(args map[string]any) string {
	return strings.TrimSpace(stringValue(firstPresent(args, "conversationId", "conversation_id", "chatId", "chat_id", "id"), 160))
}

func mcpList(key string, fn func() ([]map[string]any, error)) (map[string]any, error) {
	items, err := fn()
	if err != nil {
		return nil, err
	}
	return map[string]any{key: items, "count": len(items)}, nil
}

func MCPErrorResult(err error) map[string]any {
	if err == nil {
		return nil
	}
	return mcpTextResult(map[string]any{"error": err.Error()}, true)
}

func (a *App) HandleMCPRequest(ctx context.Context, userID, tokenID string, scopes []string, body map[string]any) map[string]any {
	jsonrpc := stringValue(firstPresent(body, "jsonrpc"), 10)
	if jsonrpc == "" {
		jsonrpc = "2.0"
	}
	idValue := firstPresent(body, "id")
	method := stringValue(firstPresent(body, "method"), 120)
	params, _ := firstPresent(body, "params").(map[string]any)
	if params == nil {
		params = map[string]any{}
	}
	response := map[string]any{"jsonrpc": jsonrpc, "id": idValue}
	if idValue == nil && strings.HasPrefix(method, "notifications/") {
		return nil
	}
	switch method {
	case "initialize":
		response["result"] = map[string]any{
			"protocolVersion": "2025-03-26",
			"capabilities": map[string]any{
				"tools": map[string]any{"listChanged": false},
			},
			"serverInfo":   map[string]any{"name": "kylrix", "version": a.Version()},
			"instructions": "Kylrix self-hosted Go backend (additive AOT). Production still runs TanStack Start + Turso + Cloudflare.",
		}
	case "notifications/initialized", "notifications/cancelled":
		return nil
	case "ping":
		response["result"] = map[string]any{}
	case "tools/list":
		tools := a.MCPTools()
		out := make([]map[string]any, 0, len(tools))
		for _, tool := range tools {
			out = append(out, map[string]any{"name": tool.Name, "description": tool.Description, "inputSchema": tool.InputSchema})
		}
		response["result"] = map[string]any{"tools": out}
	case "tools/call":
		name := stringValue(firstPresent(params, "name"), 120)
		args, _ := params["arguments"].(map[string]any)
		result, err := a.CallMCPTool(ctx, userID, tokenID, scopes, name, args)
		if err != nil {
			response["result"] = mcpTextResult(map[string]any{"error": err.Error()}, true)
		} else {
			response["result"] = mcpTextResult(result, false)
		}
	case "resources/list":
		response["result"] = map[string]any{"resources": []any{}}
	case "prompts/list":
		response["result"] = map[string]any{"prompts": []any{}}
	default:
		response["error"] = map[string]any{"code": -32601, "message": "Method not found: " + method}
	}
	return response
}

func mcpAuthError(message string) map[string]any {
	return map[string]any{
		"jsonrpc": "2.0", "id": nil,
		"error": map[string]any{"code": -32001, "message": message},
	}
}

func toJSONMapString(value any) string {
	raw, err := json.Marshal(value)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

var _ = errors.New
var _ = time.Now
