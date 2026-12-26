package httpapi

import (
	"net/http"
	"strings"

	"github.com/kylrix/kylrix/apps/server/internal/app"
)

func (rc *requestContext) rpcResult(result any) {
	rc.writeJSON(http.StatusOK, map[string]any{"result": result})
}

func rpcCursor(body map[string]any) *int64 {
	raw, ok := body["cursor"]
	if !ok || raw == nil {
		return nil
	}
	var value int64
	switch v := raw.(type) {
	case float64:
		value = int64(v)
	case int64:
		value = v
	case int:
		value = int64(v)
	case string:
		var parsed int64
		if !parseInt64String(v, &parsed) {
			return nil
		}
		value = parsed
	default:
		return nil
	}
	return &value
}

func parseInt64String(text string, out *int64) bool {
	text = strings.TrimSpace(text)
	if text == "" {
		return false
	}
	var value int64
	negative := false
	for i, r := range text {
		if i == 0 && r == '-' {
			negative = true
			continue
		}
		if r < '0' || r > '9' {
			return false
		}
		value = value*10 + int64(r-'0')
	}
	if negative {
		value = -value
	}
	*out = value
	return true
}

func (rc *requestContext) handleRPC(name string) {
	envelope, err := rc.readBody()
	if err != nil {
		rc.writeError(err)
		return
	}
	data := envelope
	if inner, ok := envelope["data"].(map[string]any); ok {
		data = inner
	} else if _, hasData := envelope["data"]; hasData {
		data = map[string]any{}
	}
	rc.body = data
	ctx := rc.r.Context()
	application := rc.server.App
	userID := rc.optionalUserID()

	run := func(result any, err error) {
		if err != nil {
			rc.writeError(err)
			return
		}
		rc.rpcResult(result)
	}

	switch name {
	// ---- Auth / session ----
	case "getCurrentSession":
		run(application.CompatGetCurrentSession(ctx, userID))
	case "getAuthMethods":
		run(application.CompatGetAuthMethods(), nil)
	case "checkEmailAuthStatus":
		run(application.CompatCheckEmailAuthStatus(ctx, stringValueRPC(data["email"]), clientIP(rc.r)))
	case "getMyPreferences":
		run(application.CompatGetMyPreferences(ctx, userID))
	case "updateMyPreferences":
		run(application.CompatUpdateMyPreferences(ctx, userID, data))
	case "getMyProfileDetails":
		run(application.CompatGetCurrentSession(ctx, userID))
	case "updateProfileDetails":
		if userID == "" {
			rc.writeError(app.Unauthorized("Sign in to update your profile"))
			return
		}
		run(application.CompatUpdateProfileDetails(ctx, userID, data))
	case "listNotifications":
		run(application.CompatListNotifications(ctx, userID))
	case "countUnreadNotifications":
		run(application.CompatCountUnreadNotifications(ctx, userID))
	case "markNotificationRead":
		run(application.CompatMarkNotificationRead(ctx, userID, stringValueRPC(data["id"])))
	case "markAllNotificationsRead":
		run(application.CompatMarkAllNotificationsRead(ctx, userID))

	// ---- Realtime ----
	case "getRealtimeAuth":
		if userID == "" {
			run(nil, nil)
		} else {
			run(application.CompatRealtimeAuth(userID), nil)
		}
	case "pollRealtimeEvents":
		run(application.CompatPollRealtimeEvents(ctx, userID, rpcCursor(data)))

	// ---- Tags / trash ----
	case "listTags":
		run(application.CompatListTags(ctx, userID))
	case "listTrash":
		run(application.CompatListTrash(ctx, userID))
	case "restoreTrashItem":
		run(application.CompatRestoreTrashItem(ctx, userID, data))
	case "purgeTrashItem":
		run(application.CompatPurgeTrashItem(ctx, userID, data))

	// ---- Ideas ----
	case "listIdeas":
		run(application.CompatListIdeas(ctx, userID))
	case "getIdea":
		run(application.CompatGetIdea(ctx, userID, stringValueRPC(data["id"])))
	case "createIdea":
		run(application.CompatCreateIdea(ctx, userID, data))
	case "updateIdea":
		run(application.CompatUpdateIdea(ctx, userID, data))
	case "deleteIdea":
		run(application.CompatDeleteIdea(ctx, userID, data))
	case "getPublicIdea":
		run(application.CompatGetPublicIdea(ctx, stringValueRPC(data["id"])))
	case "getPublicArticle":
		run(application.CompatGetPublicIdea(ctx, stringValueRPC(data["id"])))

	// ---- Goals ----
	case "listGoals":
		run(application.CompatListGoals(ctx, userID))
	case "getGoal":
		run(application.CompatGetGoal(ctx, userID, stringValueRPC(data["id"])))
	case "createGoal":
		run(application.CompatCreateGoal(ctx, userID, data))
	case "updateGoal":
		run(application.CompatUpdateGoal(ctx, userID, data))
	case "updateGoalStatus":
		run(application.CompatUpdateGoalStatus(ctx, userID, data))
	case "deleteGoal":
		run(application.CompatDeleteGoal(ctx, userID, data))
	case "setGoalPublic":
		run(application.CompatSetGoalPublic(ctx, userID, data))
	case "setGoalReminderEnabled":
		run(application.CompatSetGoalReminderEnabled(ctx, userID, data))
	case "getPublicGoal":
		run(application.CompatGetPublicGoal(ctx, stringValueRPC(data["id"])))

	// ---- Events ----
	case "listEvents":
		run(application.CompatListEvents(ctx, userID))
	case "getEvent":
		run(application.CompatGetEvent(ctx, userID, stringValueRPC(data["id"])))
	case "createEvent":
		run(application.CompatCreateEvent(ctx, userID, data))
	case "updateEvent":
		run(application.CompatUpdateEvent(ctx, userID, data))
	case "deleteEvent":
		run(application.CompatDeleteEvent(ctx, userID, data))
	case "setEventPublic":
		run(application.CompatSetEventPublic(ctx, userID, data))
	case "setEventReminderEnabled":
		run(application.CompatSetEventReminderEnabled(ctx, userID, data))
	case "getPublicEvent":
		run(application.CompatGetPublicEvent(ctx, stringValueRPC(data["id"])))

	// ---- Forms ----
	case "listForms":
		run(application.CompatListForms(ctx, userID))
	case "getFormDetail":
		run(application.CompatGetFormDetail(ctx, userID, stringValueRPC(data["id"])))
	case "createForm":
		run(application.CompatCreateForm(ctx, userID, data))
	case "updateForm":
		run(application.CompatUpdateForm(ctx, userID, data))
	case "deleteForm":
		run(application.CompatDeleteForm(ctx, userID, data))
	case "setFormPublished":
		run(application.CompatSetFormPublished(ctx, userID, data))
	case "setFormClosed":
		run(application.CompatSetFormClosed(ctx, userID, data))
	case "listFormResponses":
		run(application.CompatListFormResponses(ctx, userID, stringValueRPC(data["formId"])))
	case "getPublicForm":
		run(application.CompatGetPublicForm(ctx, stringValueRPC(data["id"])))
	case "submitFormResponse":
		formID := stringValueRPC(data["formId"])
		if formID == "" {
			formID = stringValueRPC(data["id"])
		}
		run(application.CompatSubmitFormResponse(ctx, userID, formID, clientIP(rc.r), data["answers"]))

	// ---- Workspaces ----
	case "listWorkspaces":
		run(application.CompatListWorkspaces(ctx, userID))
	case "getWorkspace":
		run(application.CompatGetWorkspace(ctx, userID, stringValueRPC(data["id"])))
	case "createWorkspace":
		run(application.CompatCreateWorkspace(ctx, userID, data))
	case "updateWorkspace":
		run(application.CompatUpdateWorkspace(ctx, userID, data))
	case "deleteWorkspace":
		run(application.CompatDeleteWorkspace(ctx, userID, data))
	case "leaveWorkspace":
		run(application.CompatLeaveWorkspace(ctx, userID, data))
	case "listWorkspaceMembers":
		run(application.CompatListWorkspaceMembers(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "addWorkspaceMember":
		run(application.CompatAddWorkspaceMember(ctx, userID, data))
	case "updateWorkspaceMember":
		run(application.CompatUpdateWorkspaceMember(ctx, userID, data))
	case "removeWorkspaceMember":
		run(application.CompatRemoveWorkspaceMember(ctx, userID, data))

	// ---- Search / move ----
	case "searchAll":
		run(application.CompatSearchAll(ctx, userID, data))
	case "listSearchUsers", "searchUsers":
		run(application.CompatListSearchUsers(ctx, userID))
	case "moveObjectToWorkspace":
		run(application.CompatMoveObjectToWorkspace(ctx, userID, data))

	default:
		rc.writeError(app.Err(http.StatusNotImplemented, "not_implemented", "GO_ARCH backend does not implement RPC: "+name))
	}
}

func stringValueRPC(value any) string {
	if value == nil {
		return ""
	}
	if text, ok := value.(string); ok {
		return strings.TrimSpace(text)
	}
	return ""
}
