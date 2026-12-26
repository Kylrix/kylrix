package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/auth"
)

func (rc *requestContext) routeChats(resource string, rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	principal, err := rc.requireScope("chats", "read")
	if err != nil {
		if rc.r.Method == http.MethodGet || rc.r.Method == http.MethodHead {
			rc.writeError(err)
			return
		}
	}
	if principal == nil {
		principal, err = rc.requireScope("chats", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
	}
	userID := principal.UserID
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		items, err := rc.server.App.ListConversations(rc.r.Context(), userID, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		if resource == "inbox" {
			inboxType := stringFrom(body, "inboxType")
			if inboxType == "workspace" || inboxType == "personal" {
				workspaceID := stringFrom(body, "workspaceId")
				if workspaceID == "" {
					workspaceID = "personal"
				}
				name := stringFrom(body, "name")
				result, err := rc.server.App.EnsureWorkspaceInbox(rc.r.Context(), userID, workspaceID, name)
				if err != nil {
					rc.writeError(err)
					return
				}
				rc.writeJSON(http.StatusCreated, result)
				return
			}
		}
		created, err := rc.server.App.CreateConversation(rc.r.Context(), userID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodGet:
		result, err := rc.server.App.GetConversation(rc.r.Context(), userID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodDelete:
		result, err := rc.server.App.DeleteConversation(rc.r.Context(), userID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 2 && rest[1] == "read" && rc.r.Method == http.MethodPost:
		result, err := rc.server.App.MarkConversationRead(rc.r.Context(), userID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 2 && rest[1] == "messages" && rc.r.Method == http.MethodGet:
		channelID := rc.r.URL.Query().Get("channelId")
		if channelID == "" {
			channelID = rc.r.URL.Query().Get("channel")
		}
		items, err := rc.server.App.ListMessages(rc.r.Context(), userID, id, channelID, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id != "" && len(rest) >= 2 && rest[1] == "messages" && rc.r.Method == http.MethodPost:
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.SendMessage(rc.r.Context(), userID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) >= 2 && rest[1] == "channels" && len(rest) == 2 && rc.r.Method == http.MethodGet:
		items, err := rc.server.App.ListChannels(rc.r.Context(), userID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id != "" && len(rest) >= 2 && rest[1] == "channels" && len(rest) == 2 && rc.r.Method == http.MethodPost:
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateChannel(rc.r.Context(), userID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) >= 3 && rest[1] == "channels" && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.RenameChannel(rc.r.Context(), userID, id, rest[2], body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 3 && rest[1] == "channels" && rc.r.Method == http.MethodDelete:
		result, err := rc.server.App.DeleteChannel(rc.r.Context(), userID, id, rest[2])
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 2 && rest[1] == "threads" && len(rest) == 2 && rc.r.Method == http.MethodGet:
		items, err := rc.server.App.ListThreads(rc.r.Context(), userID, "conversation", id, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id != "" && len(rest) >= 2 && rest[1] == "threads" && len(rest) == 2 && rc.r.Method == http.MethodPost:
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		if stringFrom(body, "targetId") == "" && stringFrom(body, "target_id") == "" {
			body["targetId"] = id
		}
		if stringFrom(body, "targetKind") == "" && stringFrom(body, "target_kind") == "" {
			body["targetKind"] = "conversation"
		}
		result, err := rc.server.App.EnsureThread(rc.r.Context(), userID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, result)
	default:
		rc.writeError(app.NotFound("Chat endpoint not found"))
	}
}

func (rc *requestContext) routeThreads(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		principal, err := rc.requireScope("chats", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		parentKind := rc.r.URL.Query().Get("parentKind")
		if parentKind == "" {
			parentKind = rc.r.URL.Query().Get("targetKind")
		}
		parentID := rc.r.URL.Query().Get("parentId")
		if parentID == "" {
			parentID = rc.r.URL.Query().Get("targetId")
		}
		items, err := rc.server.App.ListThreads(rc.r.Context(), principal.UserID, parentKind, parentID, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("chats", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.EnsureThread(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, result)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("chats", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetThread(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 2 && rest[1] == "messages" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("chats", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListThreadMessages(rc.r.Context(), principal.UserID, id, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id != "" && len(rest) >= 2 && rest[1] == "messages" && rc.r.Method == http.MethodPost:
		principal, err := rc.requireScope("chats", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.SendThreadMessage(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	default:
		rc.writeError(app.NotFound("Thread endpoint not found"))
	}
}

func (rc *requestContext) routeAgents(rest []string) {
	if len(rest) == 0 {
		rc.writeError(app.NotFound("Agent endpoint not found"))
		return
	}
	if rest[0] == "sessions" || rest[0] == "session" {
		rest = rest[1:]
	}
	if len(rest) > 0 && rest[0] == "resume" {
		if rc.r.Method != http.MethodPost {
			rc.writeError(app.NotFound("Agent resume endpoint not found"))
			return
		}
		principal, err := rc.requireScope("agents", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.ResumeAgentSession(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
		return
	}
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	switch {
	case id == "" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("agents", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListAgentSessions(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), rc.r.URL.Query().Get("harness"), rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id == "" && rc.r.Method == http.MethodPost:
		principal, err := rc.requireScope("agents", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateAgentSession(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("agents", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetAgentSession(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) == 1 && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("agents", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateAgentSession(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("agents", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteAgentSession(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 2 && rest[1] == "messages" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("agents", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListAgentMessages(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id != "" && len(rest) >= 2 && rest[1] == "messages" && rc.r.Method == http.MethodPost:
		principal, err := rc.requireScope("agents", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.PostAgentMessage(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) >= 2 && rest[1] == "mirror" && rc.r.Method == http.MethodPost:
		principal, err := rc.requireScope("agents", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.AppendHarnessMirror(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) >= 2 && rest[1] == "checkpoints" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("agents", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		sinceSeq, _ := strconv.ParseInt(rc.r.URL.Query().Get("sinceSeq"), 10, 64)
		items, err := rc.server.App.ListAgentCheckpoints(rc.r.Context(), principal.UserID, id, sinceSeq, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case id != "" && len(rest) >= 2 && rest[1] == "checkpoints" && rc.r.Method == http.MethodPost:
		principal, err := rc.requireScope("agents", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateAgentCheckpoint(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) >= 2 && rest[1] == "brief" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("agents", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.GetAgentBrief(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Agent endpoint not found"))
	}
}

func (rc *requestContext) routeFeed(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	if id == "publish" && len(rest) == 1 && rc.r.Method == http.MethodPost {
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.PublishToFeed(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, result)
		return
	}
	if id == "unpublish" && len(rest) == 1 && rc.r.Method == http.MethodPost {
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UnpublishFromFeed(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
		return
	}
	if id != "" && len(rest) >= 2 {
		switch rest[1] {
		case "like", "save", "repost":
			if rc.r.Method != http.MethodPost {
				rc.writeError(app.NotFound("Feed reaction endpoint not found"))
				return
			}
			principal, err := rc.requireScope("feed", "write")
			if err != nil {
				rc.writeError(err)
				return
			}
			var result map[string]any
			switch rest[1] {
			case "like":
				result, err = rc.server.App.ToggleFeedLike(rc.r.Context(), principal.UserID, id)
			case "save":
				result, err = rc.server.App.ToggleFeedSave(rc.r.Context(), principal.UserID, id)
			case "repost":
				result, err = rc.server.App.ToggleFeedRepost(rc.r.Context(), principal.UserID, id)
			}
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, result)
			return
		case "comments":
			if len(rest) == 2 && rc.r.Method == http.MethodGet {
				principal, err := rc.requireScope("feed", "read")
				if err != nil {
					rc.writeError(err)
					return
				}
				items, err := rc.server.App.ListFeedComments(rc.r.Context(), principal.UserID, id)
				if err != nil {
					rc.writeError(err)
					return
				}
				rc.writeJSON(http.StatusOK, items)
				return
			}
			if len(rest) == 2 && rc.r.Method == http.MethodPost {
				principal, err := rc.requireScope("feed", "write")
				if err != nil {
					rc.writeError(err)
					return
				}
				body, err := rc.readBody()
				if err != nil {
					rc.writeError(err)
					return
				}
				created, err := rc.server.App.AddFeedComment(rc.r.Context(), principal.UserID, id, body)
				if err != nil {
					rc.writeError(err)
					return
				}
				rc.writeJSON(http.StatusCreated, created)
				return
			}
			if len(rest) >= 3 && rc.r.Method == http.MethodDelete {
				principal, err := rc.requireScope("feed", "write")
				if err != nil {
					rc.writeError(err)
					return
				}
				result, err := rc.server.App.DeleteFeedComment(rc.r.Context(), principal.UserID, rest[2])
				if err != nil {
					rc.writeError(err)
					return
				}
				rc.writeJSON(http.StatusOK, result)
				return
			}
		case "objects":
			if rc.r.Method == http.MethodPost {
				principal, err := rc.requireScope("feed", "write")
				if err != nil {
					rc.writeError(err)
					return
				}
				body, err := rc.readBody()
				if err != nil {
					rc.writeError(err)
					return
				}
				result, err := rc.server.App.AttachFeedObject(rc.r.Context(), principal.UserID, id, body)
				if err != nil {
					rc.writeError(err)
					return
				}
				rc.writeJSON(http.StatusCreated, result)
				return
			}
			if rc.r.Method == http.MethodDelete {
				principal, err := rc.requireScope("feed", "write")
				if err != nil {
					rc.writeError(err)
					return
				}
				body, err := rc.readBody()
				if err != nil {
					rc.writeError(err)
					return
				}
				result, err := rc.server.App.DetachFeedObject(rc.r.Context(), principal.UserID, id, body)
				if err != nil {
					rc.writeError(err)
					return
				}
				rc.writeJSON(http.StatusOK, result)
				return
			}
		}
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		viewerID := ""
		if principal, err := rc.authenticated(); err == nil {
			viewerID = principal.UserID
		}
		author := rc.r.URL.Query().Get("author")
		if author == "" {
			author = rc.r.URL.Query().Get("handle")
		}
		items, err := rc.server.App.ListFeed(rc.r.Context(), viewerID, rc.r.URL.Query().Get("category"), rc.r.URL.Query().Get("sourceKind"), author, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateFeedItem(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodGet:
		viewerID := ""
		if principal, err := rc.authenticated(); err == nil {
			viewerID = principal.UserID
		}
		result, err := rc.server.App.GetFeedItem(rc.r.Context(), viewerID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) == 1 && (rc.r.Method == http.MethodPatch || rc.r.Method == http.MethodPut):
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.UpdateFeedItem(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case id != "" && len(rest) == 1 && rc.r.Method == http.MethodDelete:
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.DeleteFeedItem(rc.r.Context(), principal.UserID, id)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	default:
		rc.writeError(app.NotFound("Feed endpoint not found"))
	}
}

func (rc *requestContext) routeArticles(rest []string) {
	id := ""
	if len(rest) > 0 {
		id = rest[0]
	}
	if id != "" && len(rest) >= 2 && rest[1] == "chapters" {
		if len(rest) == 2 && rc.r.Method == http.MethodGet {
			principal, err := rc.requireScope("feed", "read")
			if err != nil {
				rc.writeError(err)
				return
			}
			items, err := rc.server.App.ListArticleChapters(rc.r.Context(), principal.UserID, id)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, items)
			return
		}
		if len(rest) == 2 && rc.r.Method == http.MethodPost {
			principal, err := rc.requireScope("feed", "write")
			if err != nil {
				rc.writeError(err)
				return
			}
			body, err := rc.readBody()
			if err != nil {
				rc.writeError(err)
				return
			}
			result, err := rc.server.App.AddArticleChapter(rc.r.Context(), principal.UserID, id, body)
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusCreated, result)
			return
		}
		if len(rest) >= 3 && rc.r.Method == http.MethodDelete {
			principal, err := rc.requireScope("feed", "write")
			if err != nil {
				rc.writeError(err)
				return
			}
			result, err := rc.server.App.RemoveArticleChapter(rc.r.Context(), principal.UserID, id, rest[2])
			if err != nil {
				rc.writeError(err)
				return
			}
			rc.writeJSON(http.StatusOK, result)
			return
		}
	}
	if id != "" && len(rest) >= 2 && rest[1] == "reorder" && rc.r.Method == http.MethodPost {
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.ReorderArticleChapters(rc.r.Context(), principal.UserID, id, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
		return
	}
	switch {
	case rc.r.Method == http.MethodGet && id == "":
		viewerID := ""
		if principal, err := rc.authenticated(); err == nil {
			viewerID = principal.UserID
		}
		author := rc.r.URL.Query().Get("author")
		if author == "" {
			author = rc.r.URL.Query().Get("handle")
		}
		items, err := rc.server.App.ListFeed(rc.r.Context(), viewerID, "article", "", author, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, items)
	case rc.r.Method == http.MethodPost && id == "":
		principal, err := rc.requireScope("feed", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		created, err := rc.server.App.CreateArticle(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusCreated, created)
	default:
		rc.writeError(app.NotFound("Article endpoint not found"))
	}
}

func (rc *requestContext) routeSync(rest []string) {
	sub := ""
	if len(rest) > 0 {
		sub = rest[0]
	}
	switch {
	case sub == "handshake" || (sub == "" && rc.r.Method == http.MethodGet):
		principal, err := rc.requireScope("profile", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.SyncHandshake(rc.r.Context(), principal.UserID, principal.TokenID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case sub == "account" && rc.r.Method == http.MethodPost:
		principal, err := rc.requireScope("vault", "write")
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.SyncAccount(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case sub == "account" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("vault", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		items, err := rc.server.App.ListAccountKeychain(rc.r.Context(), principal.UserID)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, map[string]any{"keychain": items})
	case (sub == "changes" || sub == "pull") && rc.r.Method == http.MethodGet:
		principal, err := rc.requireAnyScope(
			"objects", "read", "notes", "read", "goals", "read", "events", "read",
			"forms", "read", "flows", "read", "chats", "read", "agents", "read", "feed", "read",
		)
		if err != nil {
			rc.writeError(err)
			return
		}
		since, _ := strconv.ParseInt(rc.r.URL.Query().Get("since"), 10, 64)
		if cursor := rc.r.URL.Query().Get("cursor"); cursor != "" {
			if parsed, err := strconv.ParseInt(cursor, 10, 64); err == nil {
				since = parsed
			}
		}
		result, err := rc.server.App.PullSyncChanges(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), since, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case (sub == "push" || sub == "changes") && rc.r.Method == http.MethodPost:
		principal, err := rc.requireAnyScope(
			"objects", "write", "notes", "write", "goals", "write", "events", "write",
			"forms", "write", "flows", "write", "chats", "write", "agents", "write", "feed", "write",
		)
		if err != nil {
			rc.writeError(err)
			return
		}
		body, err := rc.readBody()
		if err != nil {
			rc.writeError(err)
			return
		}
		if err := requireSyncPayloadScopes(principal, body); err != nil {
			rc.writeError(err)
			return
		}
		result, err := rc.server.App.PushSyncChanges(rc.r.Context(), principal.UserID, body)
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.writeJSON(http.StatusOK, result)
	case sub == "state" && rc.r.Method == http.MethodGet:
		principal, err := rc.requireScope("profile", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
		keychain, _ := rc.server.App.ListAccountKeychain(rc.r.Context(), principal.UserID)
		rc.writeJSON(http.StatusOK, map[string]any{
			"userId": principal.UserID, "deviceId": rc.r.URL.Query().Get("deviceId"),
			"keychainCount": len(keychain), "serverTime": time.Now().UTC(),
		})
	default:
		rc.writeError(app.NotFound("Sync endpoint not found"))
	}
}

func requireSyncPayloadScopes(principal *auth.Principal, body map[string]any) error {
	rawChanges, _ := body["changes"].([]any)
	for _, raw := range rawChanges {
		change, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		kind := strings.ToLower(strings.TrimSpace(stringValueFrom(change, "kind", "entityKind", "entity_kind", "type")))
		resource := "objects"
		switch kind {
		case "idea", "ideas", "note", "notes":
			resource = "notes"
		case "goal", "goals", "event", "events", "form", "forms", "flow", "flows":
			resource = kind
			if strings.HasSuffix(resource, "s") {
				resource = strings.TrimSuffix(resource, "s")
			}
		case "chat", "chats", "conversation", "conversations", "message", "messages", "thread", "threads":
			resource = "chats"
		case "agent", "agents", "agent_session", "agent_sessions":
			resource = "agents"
		case "feed", "feed_item", "feed_items", "article", "articles":
			resource = "feed"
		}
		if !scopeAllowed(principal.Scopes, resource, "write") {
			return app.Forbidden("This token lacks the required scope for synced " + resource + " data")
		}
	}
	return nil
}

func stringValueFrom(body map[string]any, keys ...string) string {
	for _, key := range keys {
		if value, ok := body[key].(string); ok && strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

func (rc *requestContext) routeRealtime(rest []string) {
	principal, err := rc.requireScope("objects", "read")
	if err != nil {
		principal, err = rc.requireScope("notes", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
	}
	sub := ""
	if len(rest) > 0 {
		sub = rest[0]
	}
	if sub == "events" && rc.r.Method == http.MethodGet {
		since, _ := strconv.ParseInt(rc.r.URL.Query().Get("since"), 10, 64)
		if since == 0 {
			if cursor := rc.r.Header.Get("Last-Event-ID"); cursor != "" {
				since, _ = strconv.ParseInt(cursor, 10, 64)
			}
		}
		events, err := rc.server.App.ListRealtimeEvents(rc.r.Context(), principal.UserID, queryWorkspace(rc.r), since, rc.parseLimit())
		if err != nil {
			rc.writeError(err)
			return
		}
		out := make([]map[string]any, 0, len(events))
		latest := since
		for _, ev := range events {
			if ev.Seq > latest {
				latest = ev.Seq
			}
			out = append(out, ev.View())
		}
		rc.writeJSON(http.StatusOK, map[string]any{"events": out, "cursor": latest, "count": len(out), "serverTime": time.Now().UTC()})
		return
	}
	rc.serveRealtimeSSE(principal.UserID)
}

func (rc *requestContext) serveRealtimeSSE(userID string) {
	controller := http.NewResponseController(rc.w)
	rc.w.Header().Set("Content-Type", "text/event-stream")
	rc.w.Header().Set("Cache-Control", "no-cache, no-transform")
	rc.w.Header().Set("Connection", "keep-alive")
	rc.w.Header().Set("X-Accel-Buffering", "no")
	rc.w.WriteHeader(http.StatusOK)
	since, _ := strconv.ParseInt(rc.r.URL.Query().Get("since"), 10, 64)
	if cursor := rc.r.Header.Get("Last-Event-ID"); cursor != "" {
		if parsed, err := strconv.ParseInt(strings.TrimSpace(cursor), 10, 64); err == nil && since == 0 {
			since = parsed
		}
	}
	workspaceID := queryWorkspace(rc.r)
	if since == 0 {
		if latest, err := rc.server.App.LatestRealtimeSeq(rc.r.Context(), userID, workspaceID); err == nil {
			since = latest
		}
	}
	_, _ = fmt.Fprintf(rc.w, ": connected\nretry: 2000\n\n")
	_ = controller.Flush()
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	pollInterval := rc.server.Config.RealtimePollInterval
	if pollInterval <= 0 {
		pollInterval = 500 * time.Millisecond
	}
	ticker := time.NewTicker(pollInterval)
	defer ticker.Stop()
	ctx := rc.r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case <-heartbeat.C:
			_, _ = fmt.Fprintf(rc.w, ": heartbeat %d\n\n", time.Now().Unix())
			_ = controller.Flush()
		case <-ticker.C:
			events, err := rc.server.App.ListRealtimeEvents(ctx, userID, workspaceID, since, 200)
			if err != nil {
				if ctx.Err() != nil {
					return
				}
				continue
			}
			for _, ev := range events {
				since = ev.Seq
				raw, _ := json.Marshal(ev.View())
				_, _ = fmt.Fprintf(rc.w, "id: %d\nevent: change\ndata: %s\n\n", ev.Seq, string(raw))
			}
			if len(events) > 0 {
				_ = controller.Flush()
			}
		}
	}
}

func (rc *requestContext) routeObjects(rest []string) {
	if rc.r.Method != http.MethodGet {
		rc.writeError(app.NotFound("Objects endpoint not found"))
		return
	}
	principal, err := rc.requireScope("objects", "read")
	if err != nil {
		principal, err = rc.requireScope("notes", "read")
		if err != nil {
			rc.writeError(err)
			return
		}
	}
	ctx := rc.r.Context()
	ws := queryWorkspace(rc.r)
	limit := rc.parseLimit()
	items := make([]map[string]any, 0)
	add := func(kind, id, title string, workspaceID *string, updatedAt any) {
		items = append(items, map[string]any{
			"kind": kind, "entityKind": kind, "id": id, "title": title,
			"workspaceId": workspaceID, "updatedAt": updatedAt,
		})
	}
	if rows, err := rc.server.App.ListIdeas(ctx, principal.UserID, ws, limit); err == nil {
		for _, row := range rows {
			add("idea", text(row["id"]), text(row["title"]), workspaceFrom(row), row["updatedAt"])
		}
	}
	if rows, err := rc.server.App.ListGoals(ctx, principal.UserID, ws, "", limit); err == nil {
		for _, row := range rows {
			add("goal", text(row["id"]), text(row["title"]), workspaceFrom(row), row["updatedAt"])
		}
	}
	if rows, err := rc.server.App.ListEvents(ctx, principal.UserID, ws, limit); err == nil {
		for _, row := range rows {
			add("event", text(row["id"]), text(row["title"]), workspaceFrom(row), row["updatedAt"])
		}
	}
	if rows, err := rc.server.App.ListForms(ctx, principal.UserID, ws, limit); err == nil {
		for _, row := range rows {
			add("form", text(row["id"]), text(row["title"]), workspaceFrom(row), row["updatedAt"])
		}
	}
	if rows, err := rc.server.App.ListFlows(ctx, principal.UserID, ws, limit); err == nil {
		for _, row := range rows {
			add("flow", text(row["id"]), text(row["name"]), workspaceFrom(row), row["updatedAt"])
		}
	}
	if rows, err := rc.server.App.ListAgentSessions(ctx, principal.UserID, ws, "", limit); err == nil {
		for _, row := range rows {
			add("agent_session", text(row["id"]), text(row["name"]), workspaceFrom(row), row["updatedAt"])
		}
	}
	rc.writeJSON(http.StatusOK, items)
}

func (rc *requestContext) routeExport() {
	principal, err := rc.requireScope("profile", "read")
	if err != nil {
		rc.writeError(err)
		return
	}
	ctx := rc.r.Context()
	userID := principal.UserID
	export := map[string]any{"userId": userID, "exportedAt": time.Now().UTC(), "node": "go-additive"}
	if items, err := rc.server.App.ListIdeas(ctx, userID, nil, 500); err == nil {
		export["ideas"] = items
	}
	if items, err := rc.server.App.ListGoals(ctx, userID, nil, "", 500); err == nil {
		export["goals"] = items
	}
	if items, err := rc.server.App.ListEvents(ctx, userID, nil, 500); err == nil {
		export["events"] = items
	}
	if items, err := rc.server.App.ListForms(ctx, userID, nil, 500); err == nil {
		export["forms"] = items
	}
	if items, err := rc.server.App.ListFlows(ctx, userID, nil, 500); err == nil {
		export["flows"] = items
	}
	if items, err := rc.server.App.ListWorkspaces(ctx, userID); err == nil {
		export["workspaces"] = items
	}
	if items, err := rc.server.App.ListTags(ctx, userID); err == nil {
		export["tags"] = items
	}
	if items, err := rc.server.App.ListAgentSessions(ctx, userID, nil, "", 500); err == nil {
		export["agentSessions"] = items
	}
	rc.writeJSON(http.StatusOK, export)
}

func text(value any) string {
	s, _ := value.(string)
	return s
}

func workspaceFrom(row map[string]any) *string {
	value := row["workspaceId"]
	if value == nil {
		return nil
	}
	switch v := value.(type) {
	case string:
		return &v
	case *string:
		return v
	}
	return nil
}
