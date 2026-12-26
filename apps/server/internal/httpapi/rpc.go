package httpapi

import (
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/kylrix/kylrix/apps/server/internal/app"
	"github.com/kylrix/kylrix/apps/server/internal/auth"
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
	host := strings.TrimSpace(rc.r.Header.Get("X-Forwarded-Host"))
	if host == "" {
		host = strings.TrimSpace(rc.r.Host)
	}
	meta := app.RequestMeta{
		Method: rc.r.Method, Path: rc.r.URL.Path, IP: clientIP(rc.r),
		UserAgent: rc.r.UserAgent(), Source: "web", Host: host,
	}
	ctx := app.WithRequestMeta(rc.r.Context(), meta)
	if token := rc.sessionTokenFromRequest(); token != "" {
		if sid := currentSessionID(rc, token); sid != "" {
			ctx = app.WithSessionID(ctx, sid)
			meta.SessionID = sid
			ctx = app.WithRequestMeta(ctx, meta)
		}
	}
	application := rc.server.App
	userID := rc.optionalUserID()
	if userID == "" && isLockdownSessionRPC(name) {
		if token := rc.sessionTokenFromRequest(); token != "" {
			if session, user, authErr := application.Auth.GetSession(rc.r.Context(), token); errors.Is(authErr, auth.ErrForbidden) && user.ID != "" {
				userID = user.ID
				if session.ID != "" {
					meta.SessionID = session.ID
					ctx = app.WithSessionID(ctx, session.ID)
					ctx = app.WithRequestMeta(ctx, meta)
				}
			}
		}
	}

	if isAdminRPC(name) {
		if strings.EqualFold(strings.TrimSpace(rc.r.Header.Get("Sec-Fetch-Site")), "cross-site") {
			rc.writeError(app.Forbidden("Forbidden: cross-site admin request"))
			return
		}
		if origin := strings.TrimSpace(rc.r.Header.Get("Origin")); origin != "" {
			parsed, parseErr := url.Parse(origin)
			expectedHost := strings.ToLower(strings.Split(host, ",")[0])
			expectedHost = strings.TrimSpace(expectedHost)
			if parseErr != nil || parsed.Host == "" || (expectedHost != "" && !strings.EqualFold(parsed.Host, expectedHost)) {
				rc.writeError(app.Forbidden("Forbidden: cross-origin admin request"))
				return
			}
		}
	}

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
		run(application.CompatGetMyProfileDetails(ctx, userID))
	case "updateProfileDetails":
		run(application.CompatUpdateProfileDetailsNew(ctx, userID, data))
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

	// ---- Workspace invites / keys / identity ----
	case "getWorkspaceInvite":
		run(application.CompatGetWorkspaceInvite(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "listWorkspaceScopedInvites":
		run(application.CompatListWorkspaceScopedInvites(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "ensureWorkspaceInviteForPermissions":
		run(application.CompatEnsureWorkspaceInviteForPermissions(ctx, userID, data))
	case "updateWorkspaceScopedInvite":
		run(application.CompatUpdateWorkspaceScopedInvite(ctx, userID, data))
	case "updateWorkspaceDefaultInvite":
		run(application.CompatUpdateWorkspaceDefaultInvite(ctx, userID, data))
	case "revokeWorkspaceScopedInvite":
		run(application.CompatRevokeWorkspaceScopedInvite(ctx, userID, data))
	case "getWorkspaceJoinPreview":
		run(application.CompatGetWorkspaceJoinPreview(ctx, userID, stringValueRPC(data["code"])))
	case "joinWorkspaceByCode":
		run(application.CompatJoinWorkspaceByCode(ctx, userID, stringValueRPC(data["code"])))
	case "getMyIdentityKey":
		run(application.CompatGetMyIdentityKey(ctx, userID))
	case "registerIdentityKey":
		run(application.CompatRegisterIdentityKey(ctx, userID, data))
	case "getWorkspaceKeyState":
		run(application.CompatGetWorkspaceKeyState(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "bootstrapWorkspaceKey":
		run(application.CompatBootstrapWorkspaceKey(ctx, userID, data))
	case "getWorkspaceKeyFanout":
		run(application.CompatGetWorkspaceKeyFanout(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "putWorkspaceKeyEnvelope":
		run(application.CompatPutWorkspaceKeyEnvelope(ctx, userID, data))
	case "requestWorkspaceKeyGrant":
		run(application.CompatRequestWorkspaceKeyGrant(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "listWorkspaceObjectRewrapCandidates":
		run(application.CompatListWorkspaceObjectRewrapCandidates(ctx, userID, stringValueRPC(data["workspaceId"])))
	case "rewrapWorkspaceObjectDek":
		run(application.CompatRewrapWorkspaceObjectDek(ctx, userID, data))

	// ---- Flows ----
	case "listFlows":
		run(application.CompatListFlows(ctx, userID))
	case "getFlow":
		run(application.CompatGetFlow(ctx, userID, stringValueRPC(data["id"])))
	case "getPublicFlow":
		run(application.CompatGetPublicFlow(ctx, userID, stringValueRPC(data["id"])))
	case "createFlow":
		run(application.CompatCreateFlow(ctx, userID, data))
	case "updateFlow":
		run(application.CompatUpdateFlow(ctx, userID, data))
	case "deleteFlow":
		run(application.CompatDeleteFlow(ctx, userID, data))
	case "setFlowPublic":
		run(application.CompatSetFlowPublic(ctx, userID, data))
	case "listInstalledFlowIds":
		run(application.CompatListInstalledFlowIds(ctx, userID))
	case "getFlowActivation":
		run(application.CompatGetFlowActivation(ctx, userID, stringValueRPC(data["flowId"])))
	case "installFlow":
		run(application.CompatInstallFlow(ctx, userID, data))
	case "uninstallFlow":
		run(application.CompatUninstallFlow(ctx, userID, stringValueRPC(data["flowId"])))
	case "updateFlowActivation":
		run(application.CompatUpdateFlowActivation(ctx, userID, data))
	case "runFlowNow":
		run(application.CompatRunFlowNow(ctx, userID, stringValueRPC(data["flowId"])))
	case "listFlowRuns":
		run(application.CompatListFlowRuns(ctx, userID, stringValueRPC(data["flowId"])))
	case "listSharedFlows":
		run(application.CompatListSharedFlows(ctx, userID))
	case "installSharedFlow":
		run(application.CompatInstallSharedFlow(ctx, userID, stringValueRPC(data["flowId"])))
	case "uninstallSharedFlow":
		run(application.CompatUninstallSharedFlow(ctx, userID, stringValueRPC(data["flowId"])))
	case "getObjectFlows":
		run(application.CompatGetObjectFlows(ctx, userID, data))
	case "setObjectFlowEnabled":
		run(application.CompatSetObjectFlowEnabled(ctx, userID, data))
	case "draftFlowFromPrompt":
		run(application.CompatDraftFlowFromPrompt(ctx, userID, data))

	// ---- Vault / TOTP ----
	case "getVaultKeychain":
		run(application.CompatGetVaultKeychain(ctx, userID))
	case "getVaultSecrets":
		run(application.CompatGetVaultSecrets(ctx, userID))
	case "createVaultSecret":
		run(application.CompatCreateVaultSecret(ctx, userID, data))
	case "updateVaultSecret":
		run(application.CompatUpdateVaultSecret(ctx, userID, data))
	case "deleteVaultSecret":
		run(application.CompatDeleteVaultSecret(ctx, userID, data))
	case "setVaultSecretPublic":
		run(application.CompatSetVaultSecretPublic(ctx, userID, data))
	case "getPublicVaultSecret":
		run(application.CompatGetPublicVaultSecret(ctx, stringValueRPC(data["id"])))
	case "getPublicVaultShareView":
		run(application.CompatGetPublicVaultShareView(ctx, stringValueRPC(data["id"])))
	case "getTotpSecrets":
		run(application.CompatGetTotpSecrets(ctx, userID))
	case "createTotpSecret":
		run(application.CompatCreateTotpSecret(ctx, userID, data))
	case "updateTotpSecret":
		run(application.CompatUpdateTotpSecret(ctx, userID, data))
	case "deleteTotpSecret":
		run(application.CompatDeleteTotpSecret(ctx, userID, data))
	case "setTotpSecretPublic":
		run(application.CompatSetTotpSecretPublic(ctx, userID, data))
	case "getPublicTotpSecret":
		run(application.CompatGetPublicTotpSecret(ctx, stringValueRPC(data["id"])))
	case "createVaultKeychain":
		run(application.CompatCreateVaultKeychain(ctx, userID, data))
	case "saveVaultKeychain":
		run(application.CompatSaveVaultKeychain(ctx, userID, data))
	case "createTotpTempShare":
		run(application.CompatCreateTotpTempShare(ctx, userID, data))
	case "consumeTotpTempShare":
		run(application.CompatConsumeTotpTempShare(ctx, data))
	case "prepareVaultShareDek":
		run(application.CompatPrepareVaultShareDek(ctx, userID, data))
	case "prepareTotpShareDek":
		run(application.CompatPrepareTotpShareDek(ctx, userID, data))
	case "getVaultSecurityStatus":
		run(application.CompatGetVaultSecurityStatus(ctx, userID))
	case "ensureVaultProvisioned":
		run(application.CompatEnsureVaultProvisioned(ctx, userID, data))
	case "resolveConvenienceMek":
		run(application.CompatResolveConvenienceMek(ctx, userID))
	case "ensureManagedConvenience":
		run(application.CompatEnsureManagedConvenience(ctx, userID, data))
	case "enableManagedConvenience":
		run(application.CompatEnableManagedConvenience(ctx, userID, data))
	case "disableManagedConvenience":
		run(application.CompatDisableManagedConvenience(ctx, userID))

	// ---- Feed / publishing / comments / articles ----
	case "readFeed":
		run(application.CompatReadFeed(ctx, userID, data))
	case "getFeedItem":
		itemID := stringValueRPC(data["id"])
		if itemID == "" {
			itemID = stringValueRPC(data["feedItemId"])
		}
		run(application.CompatGetFeedItem(ctx, userID, itemID))
	case "createFeedItem":
		run(application.CompatCreateFeedItem(ctx, userID, data))
	case "updateFeedItem":
		run(application.CompatUpdateFeedItem(ctx, userID, data))
	case "deleteFeedItem":
		run(application.CompatDeleteFeedItem(ctx, userID, data))
	case "toggleFeedLike":
		run(application.CompatToggleFeedLike(ctx, userID, data))
	case "toggleFeedSave":
		run(application.CompatToggleFeedSave(ctx, userID, data))
	case "toggleFeedRepost":
		run(application.CompatToggleFeedRepost(ctx, userID, data))
	case "listFeedComments":
		run(application.CompatListFeedComments(ctx, userID, data))
	case "addFeedComment":
		run(application.CompatAddFeedComment(ctx, userID, data))
	case "deleteFeedComment":
		run(application.CompatDeleteFeedComment(ctx, userID, data))
	case "listPublishableObjects":
		run(application.CompatListPublishableObjects(ctx, userID))
	case "publishObject":
		run(application.CompatPublishObject(ctx, userID, data))
	case "unpublishObject":
		run(application.CompatUnpublishObject(ctx, userID, data))
	case "listArticleChapters":
		run(application.CompatListArticleChapters(ctx, userID, data))
	case "addArticleChapter":
		run(application.CompatAddArticleChapter(ctx, userID, data))
	case "removeArticleChapter":
		run(application.CompatRemoveArticleChapter(ctx, userID, data))
	case "reorderArticleChapters":
		run(application.CompatReorderArticleChapters(ctx, userID, data))
	case "listNoteComments":
		run(application.CompatListNoteComments(ctx, userID, data))
	case "addNoteComment":
		run(application.CompatAddNoteComment(ctx, userID, data))
	case "listObjectComments":
		run(application.CompatListObjectComments(ctx, userID, data))
	case "addObjectComment":
		run(application.CompatAddObjectComment(ctx, userID, data))

	// ---- Agent sessions / identities / pairing ----
	case "listAgentSessions":
		run(application.CompatListAgentSessions(ctx, userID))
	case "getAgentSession":
		sessionID := stringValueRPC(data["id"])
		if sessionID == "" {
			sessionID = stringValueRPC(data["sessionId"])
		}
		run(application.CompatGetAgentSession(ctx, userID, sessionID))
	case "createAgentSession":
		run(application.CompatCreateAgentSession(ctx, userID, data))
	case "updateAgentSession":
		run(application.CompatUpdateAgentSession(ctx, userID, data))
	case "setAgentSessionPublic":
		run(application.CompatSetAgentSessionPublic(ctx, userID, data))
	case "listAgentMessages":
		run(application.CompatListAgentMessages(ctx, userID, data))
	case "postAgentMessage":
		run(application.CompatPostAgentMessage(ctx, userID, data))
	case "runAgentTurn":
		run(application.CompatRunAgentTurn(ctx, userID, data))
	case "deleteAgentSession":
		run(application.CompatDeleteAgentSession(ctx, userID, data))
	case "getPublicAgentSession":
		run(application.CompatGetPublicAgentSession(ctx, stringValueRPC(data["id"])))
	case "setAgentMessagePublic":
		run(application.CompatSetAgentMessagePublic(ctx, userID, data))
	case "getPublicAgentMessage":
		composite := stringValueRPC(data["id"])
		if composite == "" {
			composite = stringValueRPC(data["messageId"])
		}
		run(application.CompatGetPublicAgentMessage(ctx, composite))
	case "addAgentCheckpoint":
		run(application.CompatAddAgentCheckpoint(ctx, userID, data))
	case "getAgentSessionHandoff":
		sessionID := stringValueRPC(data["id"])
		if sessionID == "" {
			sessionID = stringValueRPC(data["sessionId"])
		}
		run(application.CompatGetAgentSessionHandoff(ctx, userID, sessionID))
	case "listAgentIdentitiesFn":
		run(application.CompatListAgentIdentities(ctx, userID, data))
	case "getAgentIdentityFn":
		run(application.CompatGetAgentIdentity(ctx, userID, data))
	case "mintAgentIdentityFn":
		run(application.CompatMintAgentIdentity(ctx, userID, data))
	case "updateAgentIdentityFn":
		run(application.CompatUpdateAgentIdentity(ctx, userID, data))
	case "deleteAgentIdentityFn":
		run(application.CompatDeleteAgentIdentity(ctx, userID, data))
	case "listAgentMemoriesFn":
		run(application.CompatListAgentMemories(ctx, userID, data))
	case "setAgentMemoryFn":
		run(application.CompatSetAgentMemory(ctx, userID, data))
	case "deleteAgentMemoryFn":
		run(application.CompatDeleteAgentMemory(ctx, userID, data))
	case "listAgentContextsFn":
		run(application.CompatListAgentContexts(ctx, userID, data))
	case "setAgentContextFn":
		run(application.CompatSetAgentContext(ctx, userID, data))
	case "deleteAgentContextFn":
		run(application.CompatDeleteAgentContext(ctx, userID, data))
	case "listAgentPermissionsFn":
		run(application.CompatListAgentPermissions(ctx, userID, data))
	case "grantAgentPermissionFn":
		run(application.CompatGrantAgentPermission(ctx, userID, data))
	case "revokeAgentPermissionFn":
		run(application.CompatRevokeAgentPermission(ctx, userID, data))
	case "listAgentOwnershipEventsFn":
		run(application.CompatListAgentOwnershipEvents(ctx, userID, data))
	case "changeAgentOwnershipFn":
		run(application.CompatChangeAgentOwnership(ctx, userID, data))
	case "unlockAgentKeychainFn":
		run(application.CompatUnlockAgentKeychain(ctx, userID, data))
	case "rotateAgentKeychainFn":
		run(application.CompatRotateAgentKeychain(ctx, userID, data))
	case "upgradeAgentToStandaloneFn":
		run(application.CompatUpgradeAgentToStandalone(ctx, userID, data))
	case "verifyPairing":
		code := stringValueRPC(data["userCode"])
		if code == "" {
			code = stringValueRPC(data["code"])
		}
		run(application.CompatVerifyPairing(ctx, code))
	case "approvePairing":
		run(application.CompatApprovePairing(ctx, userID, data))

	// ---- Chats / inbox ----
	case "listConversations":
		run(application.CompatListConversations(ctx, userID, data))
	case "getChatInfo":
		run(application.CompatGetChatInfo(ctx, userID, data))
	case "listChatChannels":
		run(application.CompatListChatChannels(ctx, userID, data))
	case "createChatChannel":
		run(application.CompatCreateChatChannel(ctx, userID, data))
	case "deleteChatChannel":
		run(application.CompatDeleteChatChannel(ctx, userID, data))
	case "listChatMessages":
		run(application.CompatListChatMessages(ctx, userID, data))
	case "createConversation":
		run(application.CompatCreateConversation(ctx, userID, data))
	case "sendChatMessage":
		run(application.CompatSendChatMessage(ctx, userID, data))
	case "ensureWorkspaceInboxFn":
		run(application.CompatEnsureWorkspaceInbox(ctx, userID, data))
	case "listInboxConversationsFn":
		run(application.CompatListInboxConversations(ctx, userID, data))
	case "lookupInboxParticipantFn":
		run(application.CompatLookupInboxParticipant(ctx, userID, data))
	case "getInboxConversationFn":
		run(application.CompatGetInboxConversation(ctx, userID, data))
	case "getInboxConversationDetailsFn":
		run(application.CompatGetInboxConversationDetails(ctx, userID, data))
	case "syncInboxConversationFn":
		run(application.CompatSyncInboxConversation(ctx, userID, data))
	case "createInboxConversationFn":
		run(application.CompatCreateInboxConversation(ctx, userID, data))
	case "deleteInboxConversationFn":
		run(application.CompatDeleteInboxConversation(ctx, userID, data))
	case "markInboxReadFn":
		run(application.CompatMarkInboxRead(ctx, userID, data))
	case "listInboxChannelsFn":
		run(application.CompatListInboxChannels(ctx, userID, data))
	case "createInboxChannelFn":
		run(application.CompatCreateInboxChannel(ctx, userID, data))
	case "renameInboxChannelFn":
		run(application.CompatRenameInboxChannel(ctx, userID, data))
	case "deleteInboxChannelFn":
		run(application.CompatDeleteInboxChannel(ctx, userID, data))
	case "listInboxMessagesFn":
		run(application.CompatListInboxMessages(ctx, userID, data))
	case "upsertInboxMessageFn":
		run(application.CompatUpsertInboxMessage(ctx, userID, data))
	case "deleteInboxMessageFn":
		run(application.CompatDeleteInboxMessage(ctx, userID, data))
	case "listInboxThreadsFn":
		run(application.CompatListInboxThreads(ctx, userID, data))
	case "createInboxThreadFn":
		run(application.CompatCreateInboxThread(ctx, userID, data))
	case "listInboxThreadMessagesFn":
		run(application.CompatListInboxThreadMessages(ctx, userID, data))
	case "upsertInboxThreadMessageFn":
		run(application.CompatUpsertInboxThreadMessage(ctx, userID, data))

	// ---- Account / tokens / security / integrations / admin parity ----
	case "activateAccountLockdown":
		run(application.CompatActivateAccountLockdown(ctx, userID))
	case "cancelMyScheduledJob":
		run(application.CompatCancelMyScheduledJob(ctx, userID, stringValueRPC(data["id"])))
	case "changeAccountPassword":
		run(application.CompatChangeAccountPasswordWithToken(ctx, userID, data, rc.sessionTokenFromRequest()))
	case "createAdminCoupon":
		run(application.CompatCreateAdminCoupon(ctx, userID, data))
	case "createAdminEmailList":
		run(application.CompatCreateAdminEmailList(ctx, userID, data))
	case "createAdminEmailTemplate":
		run(application.CompatCreateAdminEmailTemplate(ctx, userID, data))
	case "createCollaboratorToken":
		run(application.CompatCreateCollaboratorToken(ctx, userID, data))
	case "createOAuthClient":
		run(application.CompatCreateOAuthClient(ctx, userID, data))
	case "createSponsorshipCheckout":
		run(application.CompatCreateSponsorshipCheckout(ctx, userID, data))
	case "createToken":
		run(application.CompatCreateToken(ctx, userID, data))
	case "deleteAdminCoupon":
		run(application.CompatDeleteAdminCoupon(ctx, userID, data))
	case "deleteAdminEmailTemplate":
		run(application.CompatDeleteAdminEmailTemplate(ctx, userID, data))
	case "deleteOAuthClient":
		run(application.CompatDeleteOAuthClient(ctx, userID, data))
	case "deletePasskey":
		run(application.CompatDeletePasskey(ctx, userID, data))
	case "disconnectDiscordConnection":
		run(application.CompatDisconnectDiscordConnection(ctx, userID, data))
	case "disconnectTelegram":
		run(application.CompatDisconnectTelegram(ctx, userID))
	case "exportAccountData":
		run(application.CompatExportAccountData(ctx, userID))
	case "generateAdminDocument":
		run(application.CompatGenerateAdminDocument(ctx, userID, data))
	case "generateAdminExport":
		run(application.CompatGenerateAdminExport(ctx, userID, data))
	case "getAccountLockdownStatus":
		run(application.CompatGetAccountLockdownStatus(ctx, userID))
	case "getAccountPasswordSyncStatus":
		run(application.CompatGetAccountPasswordSyncStatus(ctx, userID))
	case "getAdminAuditLogs":
		run(application.CompatGetAdminAuditLogs(ctx, userID, data))
	case "getAdminBillingOverview":
		run(application.CompatGetAdminBillingOverview(ctx, userID, data))
	case "getAdminEmailLoopsStatus":
		run(application.CompatGetAdminEmailLoopsStatus(ctx, userID))
	case "getAdminGate":
		run(application.CompatGetAdminGate(ctx, userID))
	case "getAdminStats":
		run(application.CompatGetAdminStats(ctx, userID))
	case "getAuthorizeGatePasskeyOptions":
		run(application.CompatGetAuthorizeGatePasskeyOptions(ctx, userID))
	case "getAuthorizeGateStatus":
		run(application.CompatGetAuthorizeGateStatus(ctx, userID))
	case "getBillingStatus":
		run(application.CompatGetBillingStatus(ctx, userID))
	case "getContributorOverviewForUsername":
		run(application.CompatContributorOverviewForUsername(ctx, stringValueRPC(data["username"])))
	case "getDiscordConfig":
		run(application.CompatGetDiscordConfig(), nil)
	case "getDiscordStatus":
		run(application.CompatGetDiscordStatus(ctx, userID))
	case "getLockdownPasskeyOptions":
		run(application.CompatGetLockdownPasskeyOptions(ctx, userID))
	case "getMyAuditLogs":
		run(application.CompatGetMyAuditLogs(ctx, userID, data))
	case "getMyContributorOverview":
		run(application.CompatContributorOverview(ctx, userID))
	case "getPasskeyLoginOptions":
		run(application.CompatGetPasskeyLoginOptions(ctx, clientIP(rc.r)))
	case "getPasskeyLoginStrategy":
		run(application.CompatGetPasskeyLoginStrategy(ctx))
	case "getPublicProfileForUsername":
		run(application.CompatGetPublicProfilePage(ctx, userID, stringValueRPC(data["username"])))
	case "getSealKeyStatus":
		run(application.CompatGetSealKeyStatus(ctx, userID))
	case "getSecurityManager":
		run(application.CompatGetSecurityManager(ctx, userID))
	case "getSponsorPageData":
		run(application.CompatGetSponsorPageData(ctx, userID))
	case "getTelegramNotificationPreferences":
		run(application.CompatGetTelegramNotificationPreferences(ctx, userID))
	case "getTelegramStatus":
		run(application.CompatGetTelegramStatus(ctx, userID))
	case "importAccountData":
		run(application.CompatImportAccountData(ctx, userID, data))
	case "initializeTelegramConnection":
		run(application.CompatInitializeTelegramConnection(ctx, userID, data))
	case "listActiveSessions":
		run(application.CompatListActiveSessions(ctx, userID))
	case "listAdminCoupons":
		run(application.CompatListAdminCoupons(ctx, userID))
	case "listAdminEmailRecipients":
		run(application.CompatListAdminEmailRecipients(ctx, userID, data))
	case "listAdminEmailTemplates":
		run(application.CompatListAdminEmailTemplates(ctx, userID))
	case "listAdminUsers":
		run(application.CompatListAdminUsers(ctx, userID, data))
	case "listCollaboratorObjects":
		run(application.CompatListCollaboratorObjects(ctx, userID))
	case "listCollaboratorTokens":
		run(application.CompatListCollaboratorTokens(ctx, userID, "", ""))
	case "listCollaboratorTokensForObject":
		run(application.CompatListCollaboratorTokens(ctx, userID, stringValueRPC(data["resourceType"]), stringValueRPC(data["resourceId"])))
	case "listFirstPartyClients":
		run(application.CompatListFirstPartyClients(ctx, userID))
	case "listIdentities":
		run(application.CompatListIdentities(ctx, userID))
	case "listMcpClients":
		run(application.CompatListMcpClients(ctx, userID))
	case "listMyScheduledJobs":
		run(application.CompatListMyScheduledJobs(ctx, userID))
	case "listOAuthClients":
		run(application.CompatListOAuthClients(ctx, userID))
	case "listPasskeys":
		run(application.CompatListPasskeys(ctx, userID))
	case "listTokens":
		run(application.CompatListTokens(ctx, userID))
	case "migrateLegacyWorkspaceObject":
		run(application.CompatMigrateLegacyWorkspaceObject(ctx, userID, data))
	case "prepareAdminEmailCampaign":
		run(application.CompatPrepareAdminEmailCampaign(ctx, userID, data))
	case "previewAdminEmailCampaign":
		run(application.CompatPreviewAdminEmailCampaign(ctx, userID, data))
	case "recordVaultPruneAudit":
		run(application.CompatRecordVaultPruneAudit(ctx, userID, data))
	case "registerPasskey":
		run(application.CompatRegisterPasskey(ctx, userID, data, host))
	case "renderAdminEmailCampaign":
		run(application.CompatRenderAdminEmailCampaign(ctx, userID, data))
	case "reportTokenLeak":
		run(application.CompatReportTokenLeak(ctx, userID, stringValueRPC(data["id"]), data))
	case "requestAuthorizeGateCode":
		run(application.CompatRequestAuthorizeGateCode(ctx, userID, data))
	case "requestLockdownEmailCode":
		run(application.CompatRequestLockdownEmailCode(ctx, userID, data))
	case "resolveGiftRecipient":
		run(application.CompatResolveGiftRecipient(ctx, userID, data))
	case "restrictTokenScopes":
		run(application.CompatRestrictTokenScopes(ctx, userID, stringValueRPC(data["id"]), data))
	case "revokeActiveSession":
		sessionID := stringValueRPC(data["sessionId"])
		if sessionID == "" {
			sessionID = stringValueRPC(data["id"])
		}
		run(application.CompatRevokeActiveSession(ctx, userID, sessionID))
	case "revokeAdminCoupon":
		run(application.CompatRevokeAdminCoupon(ctx, userID, data))
	case "revokeAllAuthorizedApps":
		run(application.CompatRevokeAllAuthorizedApps(ctx, userID))
	case "revokeAuthorizedApp":
		run(application.CompatRevokeAuthorizedApp(ctx, userID, stringValueRPC(data["consentId"])))
	case "revokeCollaboratorToken":
		run(application.CompatRevokeCollaboratorToken(ctx, userID, stringValueRPC(data["id"])))
	case "revokeMcpClient":
		run(application.CompatRevokeMcpClient(ctx, userID, data))
	case "revokeOtherSessions":
		run(application.CompatRevokeOtherSessions(ctx, userID))
	case "revokeToken":
		run(application.CompatRevokeToken(ctx, userID, stringValueRPC(data["id"])))
	case "revokeTokenRemotely":
		run(application.CompatRevokeTokenRemotely(ctx, userID, stringValueRPC(data["id"]), data))
	case "rotateOAuthClientSecret":
		run(application.CompatRotateOAuthClientSecret(ctx, userID, data))
	case "runAdminAiAnalysis":
		run(application.CompatRunAdminAiAnalysis(ctx, userID, data))
	case "scanTokenActivity":
		run(application.CompatScanTokenActivity(ctx, userID))
	case "sendAdminEmails":
		run(application.CompatSendAdminEmails(ctx, userID, data))
	case "syncAdminEmailCampaign":
		run(application.CompatSyncAdminEmailCampaign(ctx, userID, data))
	case "syncAdminEmailContacts":
		run(application.CompatSyncAdminEmailContacts(ctx, userID, data))
	case "syncTelegramBotCommands":
		run(application.CompatSyncTelegramBotCommands(ctx, userID))
	case "unlinkIdentity":
		run(application.CompatUnlinkIdentity(ctx, userID, stringValueRPC(data["id"])))
	case "updateAdminEmailTemplate":
		run(application.CompatUpdateAdminEmailTemplate(ctx, userID, data))
	case "updateCollaboratorToken":
		run(application.CompatUpdateCollaboratorToken(ctx, userID, stringValueRPC(data["id"]), data))
	case "updateOAuthClient":
		run(application.CompatUpdateOAuthClient(ctx, userID, data))
	case "updatePasskey":
		run(application.CompatUpdatePasskey(ctx, userID, data))
	case "updateTelegramNotificationPreferences":
		run(application.CompatUpdateTelegramNotificationPreferences(ctx, userID, data))
	case "verifyAuthorizeGateCode":
		run(application.CompatVerifyAuthorizeGateCode(ctx, userID, data))
	case "verifyAuthorizeGateMasterpass":
		run(application.CompatVerifyAuthorizeGateMasterpass(ctx, userID, data))
	case "verifyAuthorizeGatePasskey":
		run(application.CompatVerifyAuthorizeGatePasskey(ctx, userID, data))
	case "verifyAuthorizeGateTwoFactor":
		run(application.CompatVerifyAuthorizeGateTwoFactor(ctx, userID, data))
	case "verifyLockdownEmailCode":
		run(application.CompatVerifyLockdownEmailCode(ctx, userID, data))
	case "verifyLockdownMasterpass":
		run(application.CompatVerifyLockdownMasterpass(ctx, userID, data))
	case "verifyLockdownPasskey":
		run(application.CompatVerifyLockdownPasskey(ctx, userID, data))
	case "verifyLockdownTwoFactor":
		run(application.CompatVerifyLockdownTwoFactor(ctx, userID, data))
	case "verifyPasskeyLogin":
		result, rawToken, verifyErr := application.CompatVerifyPasskeyLogin(ctx, data)
		if rawToken != "" {
			rc.setSessionCookie(rawToken)
		}
		run(result, verifyErr)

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

func isAdminRPC(name string) bool {
	switch name {
	case "getAdminGate", "getAdminStats", "listAdminUsers", "listAdminCoupons",
		"createAdminCoupon", "revokeAdminCoupon", "deleteAdminCoupon", "getAdminAuditLogs",
		"sendAdminEmails", "listAdminEmailTemplates", "createAdminEmailTemplate",
		"updateAdminEmailTemplate", "deleteAdminEmailTemplate", "listAdminEmailRecipients",
		"getAdminEmailLoopsStatus", "createAdminEmailList", "syncAdminEmailContacts",
		"prepareAdminEmailCampaign", "syncAdminEmailCampaign", "renderAdminEmailCampaign",
		"previewAdminEmailCampaign", "getSealKeyStatus", "getAdminBillingOverview",
		"generateAdminExport", "generateAdminDocument", "runAdminAiAnalysis":
		return true
	}
	return false
}

func isLockdownSessionRPC(name string) bool {
	switch name {
	case "getAccountLockdownStatus", "getLockdownPasskeyOptions", "requestLockdownEmailCode",
		"verifyLockdownEmailCode", "verifyLockdownMasterpass", "verifyLockdownPasskey",
		"verifyLockdownTwoFactor":
		return true
	}
	return false
}
