package app

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

const httpMethodDelete = "DELETE"

func loopsAPIKey() string {
	if value := strings.TrimSpace(os.Getenv("LOOPS_API")); value != "" {
		return value
	}
	return strings.TrimSpace(os.Getenv("LOOPS_API_KEY"))
}

func (a *App) loopsRequest(ctx context.Context, method, path string, body any) error {
	_, err := a.loopsRequestValue(ctx, method, path, body)
	return err
}

func (a *App) loopsRequestValue(ctx context.Context, method, path string, body any) (any, error) {
	apiKey := loopsAPIKey()
	if apiKey == "" {
		return nil, BadRequest("Loops is not configured on the server (LOOPS_API).")
	}
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(raw)
	}
	client := &http.Client{Timeout: 20 * time.Second}
	req, err := http.NewRequestWithContext(ctx, method, "https://app.loops.so/api"+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, BadRequest("Loops request failed: " + err.Error())
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	var parsed any
	if len(bytes.TrimSpace(raw)) > 0 {
		_ = json.Unmarshal(raw, &parsed)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		message := resp.Status
		if m, ok := parsed.(map[string]any); ok {
			if text := stringValue(m["message"], 0); text != "" {
				message = text
			} else if errObj, ok := m["error"].(map[string]any); ok && stringValue(errObj["message"], 0) != "" {
				message = stringValue(errObj["message"], 0)
			} else if errText, ok := m["error"].(string); ok && errText != "" {
				message = errText
			}
		}
		return nil, BadRequest(fmt.Sprintf("Loops %d: %s", resp.StatusCode, message))
	}
	return parsed, nil
}

func (a *App) loopsList(ctx context.Context, path string) ([]any, error) {
	value, err := a.loopsRequestValue(ctx, http.MethodGet, path, nil)
	if err != nil {
		return nil, err
	}
	if list, ok := value.([]any); ok {
		return list, nil
	}
	if m, ok := value.(map[string]any); ok {
		if list, ok := m["data"].([]any); ok {
			return list, nil
		}
	}
	return []any{}, nil
}

func parseLoopsMailingList(raw any) map[string]any {
	m, ok := raw.(map[string]any)
	if !ok {
		return nil
	}
	listID := strings.TrimSpace(stringValue(m["id"], 0))
	name := strings.TrimSpace(stringValue(m["name"], 0))
	if listID == "" || name == "" {
		return nil
	}
	return map[string]any{
		"id": listID, "name": name, "description": stringValue(m["description"], 0),
		"isPublic": boolValue(m["isPublic"]), "createdAt": nullableNonEmpty(stringValue(m["createdAt"], 0)),
		"updatedAt": nullableNonEmpty(stringValue(m["updatedAt"], 0)),
	}
}

func (a *App) CompatGetAdminEmailLoopsStatus(ctx context.Context, userID string) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-loops-status", 30, time.Minute); err != nil {
		return nil, err
	}
	configured := loopsAPIKey() != ""
	lists := []map[string]any{}
	properties := []map[string]any{}
	errorMessages := []string{}
	if configured {
		if rawLists, err := a.loopsList(ctx, "/v1/mailing-lists?perPage=100"); err == nil {
			for _, entry := range rawLists {
				if item := parseLoopsMailingList(entry); item != nil {
					lists = append(lists, item)
				}
			}
		} else {
			errorMessages = append(errorMessages, err.Error())
		}
		if rawProps, err := a.loopsList(ctx, "/v1/contacts/properties?list=custom"); err == nil {
			for _, entry := range rawProps {
				if m, ok := entry.(map[string]any); ok {
					name := stringValue(m["key"], 0)
					if name == "" {
						name = stringValue(m["name"], 0)
					}
					if name == "" {
						continue
					}
					label := stringValue(m["label"], 0)
					if label == "" {
						label = name
					}
					propType := stringValue(m["type"], 0)
					if propType == "" {
						propType = "string"
					}
					properties = append(properties, map[string]any{"name": name, "label": label, "type": propType})
				}
			}
		} else {
			errorMessages = append(errorMessages, err.Error())
		}
	}
	var errorValue any
	if len(errorMessages) > 0 {
		errorValue = strings.Join(errorMessages, " · ")
	}
	a.adminAudit(ctx, actor, "admin.email.loops.status", "admin_email_loops", "", "success", map[string]any{"configured": configured, "listCount": len(lists), "propertyCount": len(properties)})
	return map[string]any{"configured": configured, "lists": lists, "contactProperties": properties, "error": errorValue}, nil
}

func cleanAdminEmailUsername(raw string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		return ""
	}
	value = strings.TrimLeft(value, "@")
	if idx := strings.Index(value, "@"); idx >= 0 {
		value = value[:idx]
	}
	var b strings.Builder
	lastSpace := false
	for _, r := range strings.ToLower(value) {
		switch {
		case (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '\'' || r == '’':
			b.WriteRune(r)
			lastSpace = false
		case r == ' ' || r == '.' || r == '_' || r == '-':
			if !lastSpace {
				b.WriteRune(' ')
				lastSpace = true
			}
		default:
			if r > 127 {
				b.WriteRune(r)
				lastSpace = false
			} else if !lastSpace {
				b.WriteRune(' ')
				lastSpace = true
			}
		}
	}
	return strings.TrimSpace(strings.Trim(b.String(), "'’- "))
}

func normalizeAdminEmailUsername(username, displayUsername, name, email string) (string, string) {
	candidates := [][2]string{{"username", username}, {"username", displayUsername}, {"name", name}, {"email", email}}
	for _, candidate := range candidates {
		if cleaned := cleanAdminEmailUsername(candidate[1]); cleaned != "" {
			return cleaned, candidate[0]
		}
	}
	return "there", "fallback"
}

type adminEmailRecipient struct {
	ID             string
	Name           string
	Email          string
	Username       string
	UsernameSource string
	EmailVerified  bool
}

func (r adminEmailRecipient) toMap() map[string]any {
	return map[string]any{
		"id": r.ID, "name": r.Name, "email": r.Email, "username": r.Username,
		"usernameSource": r.UsernameSource, "emailVerified": r.EmailVerified,
	}
}

type adminEmailRecipientQuery struct {
	Search       string
	VerifiedOnly bool
	Limit        int
	Offset       int
}

func validateAdminEmailRecipientQuery(body map[string]any) adminEmailRecipientQuery {
	search := truncateRunes(strings.TrimSpace(stringValue(body["search"], 0)), 200)
	verifiedOnly := true
	if raw, ok := body["verifiedOnly"]; ok {
		switch v := raw.(type) {
		case bool:
			verifiedOnly = v
		case float64:
			verifiedOnly = v != 0
		case string:
			lower := strings.ToLower(strings.TrimSpace(v))
			if lower == "false" || lower == "0" {
				verifiedOnly = false
			}
		}
	}
	limit := intValue(body["limit"], 100)
	if limit < 1 {
		limit = 100
	}
	if limit > 200 {
		limit = 200
	}
	offset := intValue(body["offset"], 0)
	if offset < 0 {
		offset = 0
	}
	if offset > 100000 {
		offset = 100000
	}
	return adminEmailRecipientQuery{Search: search, VerifiedOnly: verifiedOnly, Limit: limit, Offset: offset}
}

func (a *App) queryAdminEmailRecipients(ctx context.Context, q adminEmailRecipientQuery) ([]adminEmailRecipient, int, int, error) {
	search := strings.ToLower(strings.TrimSpace(q.Search))
	conditions := []string{"TRIM(COALESCE(email, '')) <> ''"}
	args := []any{}
	if search != "" {
		args = append(args, "%"+search+"%")
		p := fmt.Sprintf("$%d", len(args))
		conditions = append(conditions, fmt.Sprintf("(lower(COALESCE(id,'')) LIKE %s OR lower(COALESCE(name,'')) LIKE %s OR lower(COALESCE(email,'')) LIKE %s OR lower(COALESCE(username,'')) LIKE %s OR lower(COALESCE(display_username,'')) LIKE %s)", p, p, p, p, p))
	}
	where := strings.Join(conditions, " AND ")
	rawTotal := a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE `+where, args...)
	verifiedWhere := where + " AND email_verified = TRUE"
	verifiedCount := a.adminCount(ctx, `SELECT COUNT(*) FROM users WHERE `+verifiedWhere, args...)
	if q.VerifiedOnly {
		where = verifiedWhere
	}
	args = append(args, q.Limit, q.Offset)
	rows, err := a.DB.Query(ctx, fmt.Sprintf(`SELECT id, name, email, username, display_username, email_verified FROM users WHERE %s ORDER BY created_at DESC, id DESC LIMIT $%d OFFSET $%d`, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, 0, err
	}
	defer rows.Close()
	out := []adminEmailRecipient{}
	for rows.Next() {
		var rid, name, email string
		var username, displayUsername *string
		var verified bool
		if rows.Scan(&rid, &name, &email, &username, &displayUsername, &verified) != nil {
			continue
		}
		displayName := strings.TrimSpace(name)
		if displayName == "" {
			displayName = "Anonymous"
		}
		uname, source := normalizeAdminEmailUsername(stringPtrValueString(username), stringPtrValueString(displayUsername), displayName, email)
		out = append(out, adminEmailRecipient{ID: rid, Name: displayName, Email: strings.TrimSpace(email), Username: uname, UsernameSource: source, EmailVerified: verified})
	}
	return out, rawTotal, verifiedCount, rows.Err()
}

func (a *App) CompatListAdminEmailRecipients(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-recipients-read", 60, time.Minute); err != nil {
		return nil, err
	}
	q := validateAdminEmailRecipientQuery(body)
	recipients, rawTotal, verifiedCount, err := a.queryAdminEmailRecipients(ctx, q)
	if err != nil {
		return map[string]any{"recipients": []any{}, "total": 0, "rawTotal": 0, "hasMore": false, "verifiedCount": 0, "offset": q.Offset}, nil
	}
	mapped := []map[string]any{}
	for _, r := range recipients {
		mapped = append(mapped, r.toMap())
	}
	a.adminAudit(ctx, actor, "admin.email.recipients.view", "admin_email_recipient", "", "success", map[string]any{"search": nullableNonEmpty(q.Search), "verifiedOnly": q.VerifiedOnly, "limit": q.Limit, "offset": q.Offset, "returned": len(mapped)})
	return map[string]any{
		"recipients": mapped, "total": len(mapped), "rawTotal": rawTotal,
		"hasMore": rawTotal > q.Offset+len(mapped), "verifiedCount": verifiedCount, "offset": q.Offset,
	}, nil
}

func (a *App) CompatCreateAdminEmailList(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-lists-write", 20, time.Minute); err != nil {
		return nil, err
	}
	if loopsAPIKey() == "" {
		return nil, BadRequest("Loops is not configured on the server (LOOPS_API).")
	}
	name := emailText(body, "name", 255)
	if name == "" {
		return nil, BadRequest("Mailing list name is required.")
	}
	input := map[string]any{"name": name}
	if description := emailText(body, "description", 1000); description != "" {
		input["description"] = description
	}
	if raw, ok := body["isPublic"]; ok {
		input["isPublic"] = boolValue(raw)
	}
	value, err := a.loopsRequestValue(ctx, http.MethodPost, "/v1/mailing-lists", input)
	if err != nil {
		return nil, err
	}
	created := parseLoopsMailingList(value)
	if created == nil {
		return nil, BadRequest("Loops returned an invalid mailing list.")
	}
	a.adminAudit(ctx, actor, "admin.email.list.create", "admin_email_list", stringValue(created["id"], 0), "success", map[string]any{"name": name})
	return created, nil
}

type adminContactSelection struct {
	RecipientIDs        []string
	SelectAllMatching   bool
	ExcludedRecipientID []string
	MailingListID       *string
	Query               adminEmailRecipientQuery
}

func validateAdminContactSelection(body map[string]any) adminContactSelection {
	q := validateAdminEmailRecipientQuery(body)
	ids := bodyStringSlice(body, "recipientIds")
	if len(ids) > 1000 {
		ids = ids[:1000]
	}
	excluded := bodyStringSlice(body, "excludedRecipientIds")
	if len(excluded) > 1000 {
		excluded = excluded[:1000]
	}
	selectAll := boolValue(body["selectAllMatching"])
	mailList := strings.TrimSpace(stringValue(body["mailingListId"], 0))
	selection := adminContactSelection{Query: q, SelectAllMatching: selectAll}
	if selectAll {
		selection.ExcludedRecipientID = excluded
	} else {
		selection.RecipientIDs = ids
	}
	if mailList != "" {
		selection.MailingListID = &mailList
	}
	return selection
}

func (a *App) loadAdminRecipientsForSelection(ctx context.Context, sel adminContactSelection) ([]adminEmailRecipient, error) {
	if sel.SelectAllMatching {
		excluded := map[string]bool{}
		for _, rid := range sel.ExcludedRecipientID {
			excluded[rid] = true
		}
		out := []adminEmailRecipient{}
		offset := 0
		for offset < 10000 {
			q := sel.Query
			q.Limit = 200
			q.Offset = offset
			page, rawTotal, _, err := a.queryAdminEmailRecipients(ctx, q)
			if err != nil {
				return nil, err
			}
			if rawTotal > 10000 {
				return nil, BadRequest(fmt.Sprintf("Too many recipients match (%d); narrow the filter to at most 10000.", rawTotal))
			}
			for _, recipient := range page {
				if recipient.Email == "" || excluded[recipient.ID] {
					continue
				}
				out = append(out, recipient)
			}
			offset += len(page)
			if len(page) == 0 || offset >= rawTotal {
				break
			}
		}
		return out, nil
	}
	if len(sel.RecipientIDs) > 0 {
		out := []adminEmailRecipient{}
		for _, rid := range sel.RecipientIDs {
			var name, email string
			var username, displayUsername *string
			var verified bool
			if err := a.DB.QueryRow(ctx, `SELECT COALESCE(name,''), COALESCE(email,''), username, display_username, email_verified FROM users WHERE id = $1 LIMIT 1`, rid).Scan(&name, &email, &username, &displayUsername, &verified); err != nil {
				continue
			}
			if strings.TrimSpace(email) == "" {
				continue
			}
			displayName := strings.TrimSpace(name)
			if displayName == "" {
				displayName = "Anonymous"
			}
			uname, source := normalizeAdminEmailUsername(stringPtrValueString(username), stringPtrValueString(displayUsername), displayName, email)
			out = append(out, adminEmailRecipient{ID: rid, Name: displayName, Email: strings.TrimSpace(email), Username: uname, UsernameSource: source, EmailVerified: verified})
		}
		return out, nil
	}
	q := sel.Query
	q.Offset = 0
	recipients, _, _, err := a.queryAdminEmailRecipients(ctx, q)
	if err != nil {
		return nil, err
	}
	out := []adminEmailRecipient{}
	for _, recipient := range recipients {
		if recipient.Email != "" {
			out = append(out, recipient)
		}
	}
	return out, nil
}

func (a *App) ensureLoopsContactProperty(ctx context.Context, name, propType string) error {
	rawProps, err := a.loopsList(ctx, "/v1/contacts/properties?list=custom")
	if err != nil {
		return err
	}
	for _, entry := range rawProps {
		if m, ok := entry.(map[string]any); ok {
			key := stringValue(m["key"], 0)
			if key == "" {
				key = stringValue(m["name"], 0)
			}
			if strings.EqualFold(key, name) {
				return nil
			}
		}
	}
	err = a.loopsRequest(ctx, http.MethodPost, "/v1/contacts/properties", map[string]any{"name": name, "type": propType})
	if err != nil {
		lower := strings.ToLower(err.Error())
		if strings.Contains(lower, "already exists") || strings.Contains(lower, "duplicate") {
			return nil
		}
		// Re-check in case of a race.
		if after, listErr := a.loopsList(ctx, "/v1/contacts/properties?list=custom"); listErr == nil {
			for _, entry := range after {
				if m, ok := entry.(map[string]any); ok {
					key := stringValue(m["key"], 0)
					if key == "" {
						key = stringValue(m["name"], 0)
					}
					if strings.EqualFold(key, name) {
						return nil
					}
				}
			}
		}
		return err
	}
	return nil
}

func (a *App) syncAdminEmailContacts(ctx context.Context, recipients []adminEmailRecipient, mailingListID *string) []map[string]any {
	results := make([]map[string]any, 0, len(recipients))
	for _, recipient := range recipients {
		payload := map[string]any{
			"email": recipient.Email, "userId": recipient.ID, "username": recipient.Username,
			"firstName": recipient.Username, "source": "kylrix-admin",
		}
		if mailingListID != nil && *mailingListID != "" {
			payload["mailingLists"] = map[string]any{*mailingListID: true}
		}
		entry := map[string]any{
			"id": recipient.ID, "email": recipient.Email, "username": recipient.Username,
			"usernameSource": recipient.UsernameSource, "status": "synced",
		}
		if err := a.loopsRequest(ctx, http.MethodPut, "/v1/contacts/update", payload); err != nil {
			entry["status"] = "failed"
			entry["error"] = err.Error()
		}
		results = append(results, entry)
	}
	return results
}

func (a *App) CompatSyncAdminEmailContacts(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-contacts-sync", 10, time.Minute); err != nil {
		return nil, err
	}
	if loopsAPIKey() == "" {
		return nil, BadRequest("Loops is not configured on the server (LOOPS_API).")
	}
	sel := validateAdminContactSelection(body)
	recipients, err := a.loadAdminRecipientsForSelection(ctx, sel)
	if err != nil {
		return nil, err
	}
	if len(recipients) == 0 {
		return nil, BadRequest("No recipients matched for contact sync.")
	}
	if err := a.ensureLoopsContactProperty(ctx, "username", "string"); err != nil {
		return nil, err
	}
	results := a.syncAdminEmailContacts(ctx, recipients, sel.MailingListID)
	synced := 0
	for _, entry := range results {
		if entry["status"] == "synced" {
			synced++
		}
	}
	failed := len(results) - synced
	status := "success"
	if synced == 0 && failed > 0 {
		status = "error"
	}
	a.adminAudit(ctx, actor, "admin.email.contacts.sync", "admin_email_recipient", "", status, map[string]any{
		"total": len(results), "synced": synced, "failed": failed,
		"mailingListId": stringPtrValue(sel.MailingListID),
	})
	return map[string]any{
		"ok": true, "total": len(results), "synced": synced, "failed": failed,
		"mailingListId": stringPtrValue(sel.MailingListID), "results": results,
	}, nil
}

func buildAdminEmailLmxGo(body string) string {
	lines := strings.Split(strings.ReplaceAll(body, "\r\n", "\n"), "\n")
	var parts []string
	parts = append(parts, `<Style bodyColor="#000000" backgroundColor="#161412" bodyXPadding="24" bodyYPadding="24" bodyFontFamily="DM Sans" textBaseColor="#ffffff" textLinkColor="#818cf8" heading1Color="#ffffff" heading2Color="#ffffff" heading3Color="#ffffff" buttonBodyColor="#6366f1" buttonTextColor="#ffffff" buttonBorderRadius="12" dividerColor="#2c2a28" dividerBorderWidth="1" />`)
	parts = append(parts, `<Paragraph fontSize="12" lineHeight="140" paddingBottom="14"><Strong textColor="#ffffff">KYLRIX</Strong></Paragraph>`)
	parts = append(parts, `<Divider color="#2c2a28" borderWidth="1" paddingBottom="24" />`)
	paragraph := []string{}
	flush := func() {
		if len(paragraph) == 0 {
			return
		}
		text := strings.Join(paragraph, "<br />")
		text = strings.ReplaceAll(text, "{username}", "{contact.username}")
		parts = append(parts, `<Paragraph fontSize="16" lineHeight="165" paddingBottom="16">`+text+`</Paragraph>`)
		paragraph = nil
	}
	for _, rawLine := range lines {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			flush()
			continue
		}
		line = strings.ReplaceAll(line, "&", "&amp;")
		line = strings.ReplaceAll(line, "<", "&lt;")
		line = strings.ReplaceAll(line, ">", "&gt;")
		paragraph = append(paragraph, line)
	}
	flush()
	if !strings.Contains(strings.ToLower(body), "{unsubscribe_link}") {
		parts = append(parts, `<Divider color="#2c2a28" borderWidth="1" paddingTop="8" paddingBottom="20" />`)
		parts = append(parts, `<Paragraph fontSize="12" lineHeight="150" paddingBottom="8"><Link href="{system.unsubscribe_link}">Unsubscribe or manage preferences</Link></Paragraph>`)
	}
	return strings.Join(parts, "\n")
}

func parseLoopsCampaign(raw any) map[string]any {
	m, _ := raw.(map[string]any)
	if m == nil {
		m = map[string]any{}
	}
	campaign := map[string]any{
		"id": stringValue(m["id"], 0), "url": stringValue(m["url"], 0), "name": stringValue(m["name"], 0),
		"status": stringValue(m["status"], 0), "emailMessageId": nullableNonEmpty(stringValue(m["emailMessageId"], 0)),
		"contentRevisionId": nullableNonEmpty(stringValue(m["emailMessageContentRevisionId"], 0)),
		"mailingListId":     nullableNonEmpty(stringValue(m["mailingListId"], 0)),
	}
	if campaign["status"] == "" {
		campaign["status"] = "Draft"
	}
	return campaign
}

func (a *App) syncAdminEmailTemplateCampaign(ctx context.Context, template *compatEmailTemplate, mailingListID *string, campaignName string) (map[string]any, error) {
	lmx := buildAdminEmailLmxGo(template.Body)
	if !strings.Contains(strings.ToLower(lmx), `href="{system.unsubscribe_link}"`) {
		return nil, BadRequest("Generated LMX is missing the required unsubscribe block. Add an unsubscribe link before preparing the campaign.")
	}
	if len(lmx) > 100000 {
		return nil, BadRequest("Generated LMX exceeds the Loops 100KB limit.")
	}
	if err := a.ensureLoopsContactProperty(ctx, "username", "string"); err != nil {
		return nil, err
	}
	fromLocal := "nathfavour"
	if strings.Contains(template.FromEmail, "@") {
		fromLocal = strings.SplitN(template.FromEmail, "@", 2)[0]
	}
	previewText := template.PreviewText
	if previewText == "" {
		previewText = template.Subject
	}
	fromName := template.FromName
	if fromName == "" {
		fromName = "Kylrix"
	}
	replyTo := template.ReplyToEmail
	if replyTo == "" {
		replyTo = template.FromEmail
	}
	messageInput := func(revision string) map[string]any {
		return map[string]any{
			"expectedRevisionId": revision, "subject": template.Subject, "previewText": previewText,
			"fromName": fromName, "fromEmail": fromLocal, "replyToEmail": replyTo, "emailFormat": "styled",
			"lmx": lmx, "contactPropertiesFallbacks": map[string]any{"username": "there", "firstName": "there"},
		}
	}
	var campaignID, emailMessageID, campaignURL, revisionID *string
	campaignStatus := "Draft"
	var currentMailList *string
	campaignID = template.LoopsCampaignID
	if campaignID == nil || *campaignID == "" {
		campaignID = nil
	}
	emailMessageID = template.LoopsEmailMessage
	if emailMessageID == nil || *emailMessageID == "" {
		emailMessageID = nil
	}
	if template.LoopsCampaignURL != nil {
		campaignURL = template.LoopsCampaignURL
	}
	if template.LoopsRevisionID != nil {
		revisionID = template.LoopsRevisionID
	}
	if mailingListID != nil {
		currentMailList = mailingListID
	}
	if campaignID != nil && emailMessageID != nil {
		value, err := a.loopsRequestValue(ctx, http.MethodGet, "/v1/campaigns/"+*campaignID, nil)
		if err == nil {
			current := parseLoopsCampaign(value)
			campaignStatus = stringValue(current["status"], 0)
			if strings.EqualFold(campaignStatus, "draft") {
				patch := map[string]any{}
				if campaignName != "" {
					patch["name"] = campaignName
				}
				if mailingListID != nil {
					patch["mailingListId"] = *mailingListID
				}
				if len(patch) > 0 {
					if updated, err := a.loopsRequestValue(ctx, http.MethodPost, "/v1/campaigns/"+*campaignID, patch); err == nil {
						current = parseLoopsCampaign(updated)
						campaignStatus = stringValue(current["status"], 0)
					}
				}
				if url := stringValue(current["url"], 0); url != "" {
					campaignURL = &url
				}
				if messageID := stringValue(current["emailMessageId"], 0); messageID != "" {
					emailMessageID = &messageID
				}
				if ml := stringValue(current["mailingListId"], 0); ml != "" {
					currentMailList = &ml
				}
			} else {
				if currentMailList == nil {
					if ml := stringValue(current["mailingListId"], 0); ml != "" {
						currentMailList = &ml
					}
				}
				campaignID, emailMessageID, campaignURL, revisionID = nil, nil, nil, nil
				campaignStatus = "Draft"
			}
		} else {
			campaignID, emailMessageID, campaignURL, revisionID = nil, nil, nil, nil
			campaignStatus = "Draft"
		}
	}
	if campaignID != nil && emailMessageID != nil {
		value, err := a.loopsRequestValue(ctx, http.MethodGet, "/v1/email-messages/"+*emailMessageID, nil)
		if err != nil {
			return nil, err
		}
		currentMessage, _ := value.(map[string]any)
		currentRevision := stringValue(currentMessage["contentRevisionId"], 0)
		if currentRevision == "" {
			return nil, BadRequest("Loops did not return a revision id for the draft email.")
		}
		updatedValue, err := a.loopsRequestValue(ctx, http.MethodPost, "/v1/email-messages/"+*emailMessageID, messageInput(currentRevision))
		if err != nil {
			return nil, err
		}
		updated, _ := updatedValue.(map[string]any)
		if revision := stringValue(updated["contentRevisionId"], 0); revision != "" {
			revisionID = &revision
		} else {
			revisionID = &currentRevision
		}
	} else {
		campaignInput := map[string]any{"name": template.Name + " (draft)"}
		if campaignName != "" {
			campaignInput["name"] = campaignName
		}
		if currentMailList != nil && *currentMailList != "" {
			campaignInput["mailingListId"] = *currentMailList
		}
		createdValue, err := a.loopsRequestValue(ctx, http.MethodPost, "/v1/campaigns", campaignInput)
		if err != nil {
			return nil, err
		}
		created := parseLoopsCampaign(createdValue)
		newCampaignID := stringValue(created["id"], 0)
		if newCampaignID == "" {
			return nil, BadRequest("Loops returned an invalid campaign.")
		}
		campaignID = &newCampaignID
		if url := stringValue(created["url"], 0); url != "" {
			campaignURL = &url
		}
		campaignStatus = stringValue(created["status"], 0)
		if campaignStatus == "" {
			campaignStatus = "Draft"
		}
		if ml := stringValue(created["mailingListId"], 0); ml != "" && currentMailList == nil {
			currentMailList = &ml
		}
		messageID := stringValue(created["emailMessageId"], 0)
		if messageID == "" {
			return nil, BadRequest("Loops did not return the draft email message id.")
		}
		emailMessageID = &messageID
		revision := stringValue(created["contentRevisionId"], 0)
		if revision == "" {
			currentValue, err := a.loopsRequestValue(ctx, http.MethodGet, "/v1/email-messages/"+messageID, nil)
			if err != nil {
				return nil, err
			}
			currentMessage, _ := currentValue.(map[string]any)
			revision = stringValue(currentMessage["contentRevisionId"], 0)
		}
		if revision == "" {
			return nil, BadRequest("Loops did not return a revision id for the draft email.")
		}
		updatedValue, err := a.loopsRequestValue(ctx, http.MethodPost, "/v1/email-messages/"+messageID, messageInput(revision))
		if err != nil {
			return nil, err
		}
		updated, _ := updatedValue.(map[string]any)
		if next := stringValue(updated["contentRevisionId"], 0); next != "" {
			revisionID = &next
		} else {
			revisionID = &revision
		}
	}
	if campaignID == nil || emailMessageID == nil {
		return nil, BadRequest("Loops did not return a campaign id or draft message id.")
	}
	syncedAt := isoValue(compatNow())
	_, err := a.DB.Exec(ctx, `UPDATE admin_email_templates SET loops_campaign_id = $2, loops_email_message_id = $3, loops_campaign_url = $4, loops_revision_id = $5, loops_synced_at = $6 WHERE id = $1`,
		template.ID, *campaignID, *emailMessageID, stringPtrValue(campaignURL), stringPtrValue(revisionID), syncedAt)
	if err != nil {
		return nil, err
	}
	updatedRow, err := a.loadEmailTemplate(ctx, template.ID)
	if err != nil || updatedRow == nil {
		return nil, BadRequest("Email template missing after Loops sync.")
	}
	return map[string]any{
		"ok": true, "template": mapAdminEmailTemplateRow(*updatedRow),
		"campaign": map[string]any{
			"id": *campaignID, "url": stringPtrValue(campaignURL), "status": campaignStatus,
			"emailMessageId": *emailMessageID, "contentRevisionId": stringPtrValue(revisionID),
			"mailingListId": stringPtrValue(currentMailList),
		},
		"syncedAt": syncedAt,
	}, nil
}

func (a *App) CompatSyncAdminEmailCampaign(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-campaign-sync", 20, time.Minute); err != nil {
		return nil, err
	}
	if loopsAPIKey() == "" {
		return nil, BadRequest("Loops is not configured on the server (LOOPS_API).")
	}
	templateID := emailText(body, "templateId", 120)
	if templateID == "" {
		templateID = emailText(body, "id", 120)
	}
	if templateID == "" {
		return nil, BadRequest("Template id is required.")
	}
	template, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil {
		return nil, err
	}
	if template == nil {
		return nil, BadRequest("Email template not found.")
	}
	var mailingListID *string
	if raw, present := body["mailingListId"]; present {
		if text := strings.TrimSpace(stringValue(raw, 120)); text != "" {
			mailingListID = &text
		}
	}
	campaignName := emailText(body, "campaignName", 200)
	result, err := a.syncAdminEmailTemplateCampaign(ctx, template, mailingListID, campaignName)
	if err != nil {
		return nil, err
	}
	campaign, _ := result["campaign"].(map[string]any)
	a.adminAudit(ctx, actor, "admin.email.campaign.sync", "admin_email_template", templateID, "success", map[string]any{"campaignId": campaign["id"], "emailMessageId": campaign["emailMessageId"], "status": campaign["status"]})
	return result, nil
}

func (a *App) loadTemplateForLoops(ctx context.Context, actor *adminActor, body map[string]any, bucket string, limit int) (*compatEmailTemplate, error) {
	if err := a.checkRate(actor.ID+":"+bucket, limit, time.Minute); err != nil {
		return nil, err
	}
	if loopsAPIKey() == "" {
		return nil, BadRequest("Loops is not configured on the server (LOOPS_API).")
	}
	templateID := emailText(body, "templateId", 120)
	if templateID == "" {
		templateID = emailText(body, "id", 120)
	}
	if templateID == "" {
		return nil, BadRequest("Template id is required.")
	}
	template, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil {
		return nil, err
	}
	if template == nil {
		return nil, BadRequest("Email template not found.")
	}
	if template.LoopsEmailMessage == nil || *template.LoopsEmailMessage == "" {
		return nil, BadRequest("Sync this template to a Loops draft before previewing it in Loops.")
	}
	return template, nil
}

func (a *App) CompatRenderAdminEmailCampaign(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	template, err := a.loadTemplateForLoops(ctx, actor, body, "email-campaign-render", 30)
	if err != nil {
		return nil, err
	}
	username := emailText(body, "username", 60)
	if username == "" {
		username = "there"
	}
	value, err := a.loopsRequestValue(ctx, http.MethodPost, "/v1/email-messages/"+*template.LoopsEmailMessage+"/render", map[string]any{
		"contactProperties": map[string]any{"username": username, "firstName": username},
	})
	if err != nil {
		return nil, err
	}
	m, _ := value.(map[string]any)
	html := stringValue(m["html"], 0)
	if html == "" {
		return nil, BadRequest("Loops returned an empty rendered email.")
	}
	renderedAt := isoValue(compatNow())
	a.adminAudit(ctx, actor, "admin.email.campaign.render", "admin_email_template", template.ID, "success", map[string]any{"emailMessageId": *template.LoopsEmailMessage, "username": username})
	return map[string]any{
		"ok": true, "templateId": template.ID, "emailMessageId": *template.LoopsEmailMessage,
		"username": username, "html": html, "renderedAt": renderedAt,
	}, nil
}

func validEmailAddress(email string) bool {
	if len(email) > 254 || strings.ContainsAny(email, " \t\r\n") {
		return false
	}
	at := strings.Index(email, "@")
	return at > 0 && at < len(email)-1 && strings.Contains(email[at+1:], ".")
}

func (a *App) CompatPreviewAdminEmailCampaign(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	template, err := a.loadTemplateForLoops(ctx, actor, body, "email-campaign-preview", 5)
	if err != nil {
		return nil, err
	}
	rawEmails := stringSlice(body["emails"])
	if len(rawEmails) == 0 {
		return nil, BadRequest("At least one preview recipient email is required.")
	}
	seen := map[string]bool{}
	emails := []string{}
	for _, raw := range rawEmails {
		email := strings.ToLower(strings.TrimSpace(raw))
		if email == "" || seen[email] {
			continue
		}
		seen[email] = true
		emails = append(emails, email)
	}
	if len(emails) == 0 {
		return nil, BadRequest("At least one preview recipient email is required.")
	}
	if len(emails) > 5 {
		return nil, BadRequest("Send previews to at most 5 addresses at a time.")
	}
	for _, email := range emails {
		if !validEmailAddress(email) {
			return nil, BadRequest("Invalid preview email address: " + email)
		}
	}
	username := emailText(body, "username", 60)
	if username == "" {
		username = "there"
	}
	_, err = a.loopsRequestValue(ctx, http.MethodPost, "/v1/email-messages/"+*template.LoopsEmailMessage+"/preview", map[string]any{
		"emails": emails, "contactProperties": map[string]any{"username": username, "firstName": username},
	})
	if err != nil {
		return nil, err
	}
	sentAt := isoValue(compatNow())
	a.adminAudit(ctx, actor, "admin.email.campaign.preview", "admin_email_template", template.ID, "success", map[string]any{"emailMessageId": *template.LoopsEmailMessage, "username": username, "recipientCount": len(emails)})
	return map[string]any{
		"ok": true, "templateId": template.ID, "emailMessageId": *template.LoopsEmailMessage,
		"emails": emails, "sentAt": sentAt,
	}, nil
}

func (a *App) CompatPrepareAdminEmailCampaign(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":email-campaign-prepare", 10, time.Minute); err != nil {
		return nil, err
	}
	if loopsAPIKey() == "" {
		return nil, BadRequest("Loops is not configured on the server (LOOPS_API).")
	}
	templateID := emailText(body, "templateId", 120)
	if templateID == "" {
		templateID = emailText(body, "id", 120)
	}
	if templateID == "" {
		return nil, BadRequest("Template id is required.")
	}
	sel := validateAdminContactSelection(body)
	if !sel.SelectAllMatching && len(sel.RecipientIDs) == 0 {
		return nil, BadRequest("Select at least one recipient for the campaign.")
	}
	if sel.MailingListID == nil || *sel.MailingListID == "" {
		return nil, BadRequest("Select a Loops mailing list for the campaign audience.")
	}
	template, err := a.loadEmailTemplate(ctx, templateID)
	if err != nil {
		return nil, err
	}
	if template == nil {
		return nil, BadRequest("Email template not found.")
	}
	lmx := buildAdminEmailLmxGo(template.Body)
	if !strings.Contains(strings.ToLower(lmx), `href="{system.unsubscribe_link}"`) {
		return nil, BadRequest("Generated LMX is missing the required unsubscribe block. Add an unsubscribe link before preparing the campaign.")
	}
	recipients, err := a.loadAdminRecipientsForSelection(ctx, sel)
	if err != nil {
		return nil, err
	}
	if len(recipients) == 0 {
		return nil, BadRequest("No recipients matched for the campaign.")
	}
	if err := a.ensureLoopsContactProperty(ctx, "username", "string"); err != nil {
		return nil, err
	}
	contactResults := a.syncAdminEmailContacts(ctx, recipients, sel.MailingListID)
	contactsSynced := 0
	for _, entry := range contactResults {
		if entry["status"] == "synced" {
			contactsSynced++
		}
	}
	contactsFailed := len(contactResults) - contactsSynced
	campaignName := emailText(body, "campaignName", 200)
	campaignResult, err := a.syncAdminEmailTemplateCampaign(ctx, template, sel.MailingListID, campaignName)
	if err != nil {
		return nil, err
	}
	status := "success"
	if contactsFailed > 0 {
		status = "error"
	}
	a.adminAudit(ctx, actor, "admin.email.campaign.prepare", "admin_email_template", templateID, status, map[string]any{
		"total": len(contactResults), "contactsSynced": contactsSynced, "contactsFailed": contactsFailed,
		"mailingListId": *sel.MailingListID,
	})
	templateMap := campaignResult["template"]
	templateName := template.Name
	return map[string]any{
		"ok": true, "template": templateMap, "templateName": templateName,
		"campaign": campaignResult["campaign"], "total": len(contactResults),
		"contactsSynced": contactsSynced, "contactsFailed": contactsFailed,
		"contactResults": contactResults, "preparedAt": campaignResult["syncedAt"],
		"nextStep": "Open the campaign in Loops and send it from the Loops dashboard.",
	}, nil
}

// ---- Seal / billing overview ----

func (a *App) CompatGetSealKeyStatus(ctx context.Context, userID string) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	var version *int
	var status, origin, rotatedAt *string
	_ = a.DB.QueryRow(ctx, `SELECT version, status, origin, rotated_at::text FROM seal_roots WHERE status = 'active' ORDER BY version DESC LIMIT 1`).Scan(&version, &status, &origin, &rotatedAt)
	a.adminAudit(ctx, actor, "admin.seal.view", "seal_keys", "", "success", nil)
	return map[string]any{
		"version": version, "status": originStringPtr(status), "origin": originStringPtr(origin),
		"rotatedAt":       originStringPtr(rotatedAt),
		"supersededRoots": a.adminCount(ctx, `SELECT COUNT(*) FROM seal_roots WHERE status <> 'active'`),
		"managedUsers":    a.adminCount(ctx, `SELECT COUNT(*) FROM managed_key_seals`),
		"sealKeyUsers":    a.adminCount(ctx, `SELECT COUNT(*) FROM user_seal_keys`),
	}, nil
}

func originStringPtr(v *string) any {
	if v == nil {
		return nil
	}
	return *v
}

func (a *App) queryAdminBillingSummary(ctx context.Context) map[string]any {
	completedWhere := `lower(COALESCE(status,'')) IN ('completed','paid','succeeded','success')`
	pendingWhere := `lower(COALESCE(status,'')) IN ('pending','processing')`
	failedWhere := `lower(COALESCE(status,'')) IN ('failed','error','cancelled','canceled','expired')`
	refundedWhere := `lower(COALESCE(status,'')) IN ('refunded','disputed','chargeback')`
	cardWhere := `(lower(COALESCE(provider,'')) LIKE '%bachs%' OR lower(COALESCE(provider,'')) LIKE '%card%')`
	cryptoWhere := `(lower(COALESCE(provider,'')) LIKE '%blockbee%' OR lower(COALESCE(provider,'')) LIKE '%kelviq%' OR lower(COALESCE(provider,'')) = 'crypto')`
	revenue := a.adminSumFloat(ctx, `SELECT COALESCE(SUM(CAST(NULLIF(REPLACE(COALESCE(amount,'0'),'$',''), '') AS DOUBLE PRECISION)),0) FROM billing_transactions WHERE `+completedWhere)
	revenue7 := a.adminSumFloat(ctx, `SELECT COALESCE(SUM(CAST(NULLIF(REPLACE(COALESCE(amount,'0'),'$',''), '') AS DOUBLE PRECISION)),0) FROM billing_transactions WHERE `+completedWhere+` AND created_at >= now() - interval '7 day'`)
	revenue30 := a.adminSumFloat(ctx, `SELECT COALESCE(SUM(CAST(NULLIF(REPLACE(COALESCE(amount,'0'),'$',''), '') AS DOUBLE PRECISION)),0) FROM billing_transactions WHERE `+completedWhere+` AND created_at >= now() - interval '30 day'`)
	return map[string]any{
		"totalTransactions":     a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions`),
		"completedTransactions": a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+completedWhere),
		"pendingTransactions":   a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+pendingWhere),
		"failedTransactions":    a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+failedWhere),
		"refundedTransactions":  a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+refundedWhere),
		"revenueUsd":            roundUSD(revenue), "revenue7dUsd": roundUSD(revenue7), "revenue30dUsd": roundUSD(revenue30),
		"cardTransactions":    a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+cardWhere),
		"cryptoTransactions":  a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions WHERE `+cryptoWhere),
		"activeSubscriptions": a.adminCount(ctx, `SELECT COUNT(*) FROM subscriptions WHERE lower(COALESCE(status,'')) = 'active'`),
		"webhooksTotal":       a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs`),
		"webhooks24h":         a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs WHERE created_at::timestamptz >= now() - interval '1 day'`),
		"webhookFailures24h":  a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs WHERE lower(COALESCE(status,'')) IN ('failed','signature_failed','error') AND created_at::timestamptz >= now() - interval '1 day'`),
		"webhookFailures7d":   a.adminCount(ctx, `SELECT COUNT(*) FROM billing_webhook_logs WHERE lower(COALESCE(status,'')) IN ('failed','signature_failed','error') AND created_at::timestamptz >= now() - interval '7 day'`),
	}
}

func (a *App) queryAdminBillingOverview(ctx context.Context, body map[string]any) map[string]any {
	limit := intValue(body["limit"], 100)
	if limit < 1 {
		limit = 100
	}
	if limit > 200 {
		limit = 200
	}
	search := strings.ToLower(strings.TrimSpace(stringValue(body["search"], 200)))
	provider := strings.ToLower(strings.TrimSpace(stringValue(body["provider"], 40)))
	status := strings.ToLower(strings.TrimSpace(stringValue(body["status"], 32)))
	conditions := []string{"TRUE"}
	args := []any{}
	if search != "" {
		args = append(args, "%"+search+"%")
		p := fmt.Sprintf("$%d", len(args))
		conditions = append(conditions, fmt.Sprintf("(lower(COALESCE(t.id,'')) LIKE %s OR lower(COALESCE(t.provider_payment_id,'')) LIKE %s OR lower(COALESCE(t.user_id,'')) LIKE %s OR lower(COALESCE(t.plan,'')) LIKE %s OR lower(COALESCE(t.provider,'')) LIKE %s OR lower(COALESCE(u.email,'')) LIKE %s OR lower(COALESCE(u.name,'')) LIKE %s)", p, p, p, p, p, p, p))
	}
	if provider != "" && provider != "all" {
		args = append(args, provider)
		conditions = append(conditions, fmt.Sprintf("lower(COALESCE(t.provider,'')) = $%d", len(args)))
	}
	statusMap := map[string]string{
		"completed": "lower(COALESCE(t.status,'')) IN ('completed','paid','succeeded','success')",
		"pending":   "lower(COALESCE(t.status,'')) IN ('pending','processing')",
		"failed":    "lower(COALESCE(t.status,'')) IN ('failed','error','cancelled','canceled','expired')",
		"refunded":  "lower(COALESCE(t.status,'')) IN ('refunded','disputed','chargeback')",
	}
	if status != "" && status != "all" {
		if clause, ok := statusMap[status]; ok {
			conditions = append(conditions, clause)
		} else {
			args = append(args, status)
			conditions = append(conditions, fmt.Sprintf("lower(COALESCE(t.status,'')) = $%d", len(args)))
		}
	}
	where := strings.Join(conditions, " AND ")
	filteredTotal := a.adminCount(ctx, `SELECT COUNT(*) FROM billing_transactions t LEFT JOIN users u ON u.id = t.user_id WHERE `+where, args...)
	args = append(args, limit+1)
	rows, err := a.DB.Query(ctx, fmt.Sprintf(`SELECT t.id, COALESCE(t.provider_payment_id,''), COALESCE(t.user_id,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(t.plan,''), COALESCE(t.amount,'0'), COALESCE(t.currency,'USD'), COALESCE(t.status,'unknown'), COALESCE(t.provider,''), COALESCE(t.amount,''), COALESCE(t.metadata,''), COALESCE(t.created_at::text,''), COALESCE(t.updated_at::text,'') FROM billing_transactions t LEFT JOIN users u ON u.id = t.user_id WHERE %s ORDER BY t.created_at DESC LIMIT $%d`, where, len(args)), args...)
	txs := []map[string]any{}
	if err == nil {
		for rows.Next() {
			var tid, payment, uid, uname, uemail, plan, amount, currency, statusVal, providerVal, amount2, metadata, createdAt, updatedAt string
			var userName, userEmail *string
			if rows.Scan(&tid, &payment, &uid, &uname, &uemail, &plan, &amount, &currency, &statusVal, &providerVal, &amount2, &metadata, &createdAt, &updatedAt) == nil {
				if uname != "" {
					userName = &uname
				}
				if uemail != "" {
					userEmail = &uemail
				}
				amountValue := parseAmountUSD(amount)
				if amountValue == 0 {
					amountValue = parseAmountUSD(amount2)
				}
				txs = append(txs, map[string]any{
					"id": tid, "paymentId": payment, "userId": uid, "userName": stringPtrValue(userName),
					"userEmail": stringPtrValue(userEmail), "plan": plan, "amountUsd": roundUSD(amountValue),
					"currency": currency, "status": statusVal, "provider": providerVal, "couponId": nil,
					"subscriptionId": nil, "metadata": decodeJSONMap([]byte(metadata)),
					"createdAt": createdAt, "updatedAt": nullableNonEmpty(updatedAt),
				})
			}
		}
		rows.Close()
	}
	hasMore := len(txs) > limit
	if hasMore {
		txs = txs[:limit]
	}
	webhooks := []map[string]any{}
	if hookRows, err := a.DB.Query(ctx, `SELECT id, provider_payment_id, COALESCE(provider,'unknown'), COALESCE(status,'unknown'), COALESCE(error_message,''), COALESCE(metadata,''), COALESCE(payload,''), COALESCE(created_at::text,'') FROM billing_webhook_logs ORDER BY created_at DESC LIMIT 60`); err == nil {
		for hookRows.Next() {
			var hid, payment, providerVal, statusVal, errMsg, metadata, payload, createdAt string
			if hookRows.Scan(&hid, &payment, &providerVal, &statusVal, &errMsg, &metadata, &payload, &createdAt) == nil {
				if len(payload) > 600 {
					payload = payload[:600]
				}
				webhooks = append(webhooks, map[string]any{
					"id": hid, "paymentId": nullableNonEmpty(payment), "provider": providerVal, "status": statusVal,
					"errorMessage": nullableNonEmpty(errMsg), "metadata": decodeJSONMap([]byte(metadata)),
					"payloadPreview": payload, "createdAt": createdAt,
				})
			}
		}
		hookRows.Close()
	}
	return map[string]any{
		"summary": a.queryAdminBillingSummary(ctx), "transactions": txs, "webhooks": webhooks,
		"filteredTotal": filteredTotal, "hasMore": hasMore, "generatedAt": isoValue(compatNow()),
	}
}

func (a *App) CompatGetAdminBillingOverview(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	overview := a.queryAdminBillingOverview(ctx, body)
	txs, _ := overview["transactions"].([]map[string]any)
	a.adminAudit(ctx, actor, "admin.billing.view", "billing", "", "success", map[string]any{"search": nullableNonEmpty(stringValue(body["search"], 0)), "provider": nullableNonEmpty(stringValue(body["provider"], 0)), "status": nullableNonEmpty(stringValue(body["status"], 0)), "returned": len(txs)})
	return overview, nil
}

// ---- Exports ----

func dateStampGo() string {
	return time.Now().UTC().Format("20060102-150405")
}

func csvCellGo(value any) string {
	text := ""
	if value != nil {
		switch v := value.(type) {
		case string:
			text = v
		case map[string]any, []any:
			raw, _ := json.Marshal(v)
			text = string(raw)
		default:
			text = fmt.Sprint(v)
		}
	}
	if strings.HasPrefix(text, "=") || strings.HasPrefix(text, "+") || strings.HasPrefix(text, "-") || strings.HasPrefix(text, "@") || strings.HasPrefix(text, "\t") || strings.HasPrefix(text, "\r") {
		text = "'" + text
	}
	if strings.ContainsAny(text, ",\"\n\r") {
		return `"` + strings.ReplaceAll(text, `"`, `""`) + `"`
	}
	return text
}

func buildCSVGo(columns []string, rows []map[string]any) string {
	var b strings.Builder
	for i, col := range columns {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(csvCellGo(col))
	}
	b.WriteString("\r\n")
	for _, row := range rows {
		for i, col := range columns {
			if i > 0 {
				b.WriteByte(',')
			}
			b.WriteString(csvCellGo(row[col]))
		}
		b.WriteString("\r\n")
	}
	return b.String()
}

func htmlEscapeGo(value string) string {
	replacer := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&#39;")
	return replacer.Replace(value)
}

func (a *App) CompatGenerateAdminExport(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":exports", 30, time.Minute); err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(stringValue(body["kind"], 0))
	validKinds := map[string]bool{"platform": true, "users": true, "transactions": true, "webhooks": true, "coupons": true, "audit": true, "subscriptions": true, "sponsorships": true}
	if !validKinds[kind] {
		kind = "platform"
	}
	format := "csv"
	if stringValue(body["format"], 0) == "json" {
		format = "json"
	}
	generatedAt := isoValue(compatNow())
	if kind == "platform" {
		stats, err := a.CompatGetAdminStats(ctx, userID)
		if err != nil {
			return nil, err
		}
		payload := map[string]any{
			"version": 1, "kind": "platform", "generatedAt": generatedAt,
			"generatedBy": map[string]any{"id": actor.ID, "email": actor.Email}, "stats": stats,
		}
		content, _ := json.MarshalIndent(payload, "", "  ")
		filename := "kylrix-platform-" + dateStampGo() + ".json"
		a.adminAudit(ctx, actor, "admin.export", "admin_export", "", "success", map[string]any{"kind": kind, "format": "json", "filename": filename, "recordCount": 1})
		return map[string]any{"ok": true, "kind": kind, "format": "json", "filename": filename, "mimeType": "application/json; charset=utf-8", "content": string(content), "recordCount": 1, "generatedAt": generatedAt}, nil
	}
	rows, columns := a.collectAdminExportRows(ctx, kind)
	filename := "kylrix-" + kind + "-" + dateStampGo() + "." + format
	var content string
	mimeType := "text/csv; charset=utf-8"
	if format == "json" {
		payload := map[string]any{"version": 1, "kind": kind, "generatedAt": generatedAt, "generatedBy": map[string]any{"id": actor.ID, "email": actor.Email}, "recordCount": len(rows), "data": rows}
		raw, _ := json.MarshalIndent(payload, "", "  ")
		content = string(raw)
		mimeType = "application/json; charset=utf-8"
	} else {
		content = buildCSVGo(columns, rows)
	}
	a.adminAudit(ctx, actor, "admin.export", "admin_export", "", "success", map[string]any{"kind": kind, "format": format, "filename": filename, "recordCount": len(rows)})
	return map[string]any{"ok": true, "kind": kind, "format": format, "filename": filename, "mimeType": mimeType, "content": content, "recordCount": len(rows), "generatedAt": generatedAt}, nil
}

func (a *App) collectAdminExportRows(ctx context.Context, kind string) ([]map[string]any, []string) {
	rows := []map[string]any{}
	var columns []string
	switch kind {
	case "users":
		columns = []string{"id", "name", "email", "username", "emailVerified", "twoFactorEnabled", "isContributor", "isAdmin", "createdAt", "updatedAt"}
		if q, err := a.DB.Query(ctx, `SELECT id, COALESCE(name,''), COALESCE(email,''), COALESCE(username,''), email_verified, two_factor_enabled, is_contributor, created_at, updated_at FROM users ORDER BY created_at DESC LIMIT 5000`); err == nil {
			for q.Next() {
				var uid, name, email, username string
				var verified, twoFactor, contributor bool
				var created, updated time.Time
				if q.Scan(&uid, &name, &email, &username, &verified, &twoFactor, &contributor, &created, &updated) == nil {
					rows = append(rows, map[string]any{"id": uid, "name": name, "email": email, "username": nullableNonEmpty(username), "emailVerified": verified, "twoFactorEnabled": twoFactor, "isContributor": contributor, "isAdmin": isUserIDInAdmins(uid) || (verified && isEmailInAdmins(email)), "createdAt": isoValue(created), "updatedAt": isoValue(updated)})
				}
			}
			q.Close()
		}
	case "transactions":
		columns = []string{"id", "paymentId", "userId", "userName", "userEmail", "plan", "amountUsd", "currency", "status", "provider", "couponId", "subscriptionId", "createdAt", "updatedAt", "metadata"}
		if q, err := a.DB.Query(ctx, `SELECT t.id, COALESCE(t.provider_payment_id,''), COALESCE(t.user_id,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(t.plan,''), COALESCE(t.amount,'0'), COALESCE(t.currency,'USD'), COALESCE(t.status,''), COALESCE(t.provider,''), COALESCE(t.metadata,''), COALESCE(t.created_at::text,''), COALESCE(t.updated_at::text,'') FROM billing_transactions t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 5000`); err == nil {
			for q.Next() {
				var tid, payment, uid, uname, uemail, plan, amount, currency, statusVal, providerVal, metadata, createdAt, updatedAt string
				if q.Scan(&tid, &payment, &uid, &uname, &uemail, &plan, &amount, &currency, &statusVal, &providerVal, &metadata, &createdAt, &updatedAt) == nil {
					rows = append(rows, map[string]any{"id": tid, "paymentId": payment, "userId": uid, "userName": nullableNonEmpty(uname), "userEmail": nullableNonEmpty(uemail), "plan": plan, "amountUsd": parseAmountUSD(amount), "currency": currency, "status": statusVal, "provider": providerVal, "couponId": nil, "subscriptionId": nil, "createdAt": createdAt, "updatedAt": nullableNonEmpty(updatedAt), "metadata": decodeJSONMap([]byte(metadata))})
				}
			}
			q.Close()
		}
	case "webhooks":
		columns = []string{"id", "paymentId", "provider", "status", "errorMessage", "createdAt", "metadata", "payload"}
		if q, err := a.DB.Query(ctx, `SELECT id, COALESCE(provider_payment_id,''), COALESCE(provider,''), COALESCE(status,''), COALESCE(error_message,''), COALESCE(metadata,''), COALESCE(payload,''), COALESCE(created_at::text,'') FROM billing_webhook_logs ORDER BY created_at DESC LIMIT 2000`); err == nil {
			for q.Next() {
				var hid, payment, providerVal, statusVal, errMsg, metadata, payload, createdAt string
				if q.Scan(&hid, &payment, &providerVal, &statusVal, &errMsg, &metadata, &payload, &createdAt) == nil {
					rows = append(rows, map[string]any{"id": hid, "paymentId": nullableNonEmpty(payment), "provider": providerVal, "status": statusVal, "errorMessage": nullableNonEmpty(errMsg), "createdAt": createdAt, "metadata": decodeJSONMap([]byte(metadata)), "payload": payload})
				}
			}
			q.Close()
		}
	case "coupons":
		columns = []string{"id", "code", "title", "note", "status", "discountPercent", "redemptionLimit", "redemptionCount", "targetUserId", "scope", "expiresAt", "createdBy", "createdAt", "metadata"}
		if q, err := a.DB.Query(ctx, `SELECT id, COALESCE(code,id), COALESCE(title,''), COALESCE(note,''), COALESCE(status,'active'), COALESCE(discount_percent,discount_percentage,0), COALESCE(redemption_limit,1), COALESCE(redemption_count,used_count,0), COALESCE(target_user_id,''), COALESCE(expires_at,''), COALESCE(created_by,''), COALESCE(metadata,''), COALESCE(created_at,'') FROM coupons ORDER BY created_at DESC LIMIT 5000`); err == nil {
			for q.Next() {
				var cid, code, title, note, statusVal, target, expires, createdBy, metadata, createdAt string
				var discount, redemptionLimit, redemptionCount int
				if q.Scan(&cid, &code, &title, &note, &statusVal, &discount, &redemptionLimit, &redemptionCount, &target, &expires, &createdBy, &metadata, &createdAt) == nil {
					scope := stringValue(decodeJSONMap([]byte(metadata))["scope"], 0)
					if scope == "" {
						scope = "open"
					}
					rows = append(rows, map[string]any{"id": cid, "code": code, "title": nullableNonEmpty(title), "note": nullableNonEmpty(note), "status": statusVal, "discountPercent": discount, "redemptionLimit": redemptionLimit, "redemptionCount": redemptionCount, "targetUserId": nullableNonEmpty(target), "scope": scope, "expiresAt": nullableNonEmpty(expires), "createdBy": createdBy, "createdAt": createdAt, "metadata": decodeJSONMap([]byte(metadata))})
				}
			}
			q.Close()
		}
	case "audit":
		columns = []string{"id", "createdAt", "action", "status", "source", "method", "path", "ip", "userAgent", "userId", "actorEmail", "actorUserId", "actorType", "actorId", "onBehalfOfUserId", "workspaceId", "resourceType", "resourceId", "metadata"}
		if q, err := a.DB.Query(ctx, `SELECT id, COALESCE(action,''), COALESCE(status,''), COALESCE(source,''), COALESCE(method,''), COALESCE(path,''), COALESCE(ip,''), COALESCE(user_agent,''), COALESCE(user_id,''), COALESCE(actor_email,''), COALESCE(actor_user_id,''), COALESCE(actor_type,''), COALESCE(actor_id,''), COALESCE(on_behalf_of_user_id,''), COALESCE(workspace_id::text,''), COALESCE(resource_type,''), COALESCE(resource_id,''), COALESCE(metadata::text,''), created_at FROM team_audit_logs ORDER BY created_at DESC LIMIT 5000`); err == nil {
			for q.Next() {
				var aid, action, statusVal, source, method, path, ip, ua, uid, actorEmail, actorUser, actorType, actorID, onBehalf, workspaceID, resType, resID, metadata string
				var createdAt time.Time
				if q.Scan(&aid, &action, &statusVal, &source, &method, &path, &ip, &ua, &uid, &actorEmail, &actorUser, &actorType, &actorID, &onBehalf, &workspaceID, &resType, &resID, &metadata, &createdAt) == nil {
					rows = append(rows, map[string]any{"id": aid, "createdAt": isoValue(createdAt), "action": action, "status": statusVal, "source": nullableNonEmpty(source), "method": nullableNonEmpty(method), "path": nullableNonEmpty(path), "ip": nullableNonEmpty(ip), "userAgent": nullableNonEmpty(ua), "userId": uid, "actorEmail": nullableNonEmpty(actorEmail), "actorUserId": nullableNonEmpty(actorUser), "actorType": nullableNonEmpty(actorType), "actorId": nullableNonEmpty(actorID), "onBehalfOfUserId": nullableNonEmpty(onBehalf), "workspaceId": nullableNonEmpty(workspaceID), "resourceType": nullableNonEmpty(resType), "resourceId": nullableNonEmpty(resID), "metadata": decodeJSONMap([]byte(metadata))})
				}
			}
			q.Close()
		}
	case "subscriptions":
		columns = []string{"id", "userId", "userName", "userEmail", "tier", "plan", "status", "seats", "currentPeriodStart", "currentPeriodEnd", "createdAt", "updatedAt", "metadata"}
		if q, err := a.DB.Query(ctx, `SELECT s.id, s.user_id, COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(s.tier,''), COALESCE(s.plan,''), COALESCE(s.status,''), COALESCE(s.seats,1), COALESCE(s.current_period_start,''), COALESCE(s.current_period_end,''), COALESCE(s.created_at,''), COALESCE(s.updated_at,''), COALESCE(s.metadata,'') FROM subscriptions s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 5000`); err == nil {
			for q.Next() {
				var sid, uid, uname, uemail, tier, plan, statusVal, start, end, created, updated, metadata string
				var seats int
				if q.Scan(&sid, &uid, &uname, &uemail, &tier, &plan, &statusVal, &seats, &start, &end, &created, &updated, &metadata) == nil {
					rows = append(rows, map[string]any{"id": sid, "userId": uid, "userName": nullableNonEmpty(uname), "userEmail": nullableNonEmpty(uemail), "tier": tier, "plan": nullableNonEmpty(plan), "status": statusVal, "seats": seats, "currentPeriodStart": nullableNonEmpty(start), "currentPeriodEnd": nullableNonEmpty(end), "createdAt": created, "updatedAt": nullableNonEmpty(updated), "metadata": decodeJSONMap([]byte(metadata))})
				}
			}
			q.Close()
		}
	default:
		kind = "sponsorships"
		columns = []string{"id", "userId", "sponsorName", "sponsorEmail", "amount", "currency", "provider", "tier", "status", "txHash", "createdAt", "metadata"}
		if q, err := a.DB.Query(ctx, `SELECT id, COALESCE(user_id,''), COALESCE(sponsor_name,''), COALESCE(sponsor_email,''), COALESCE(amount,'0'), COALESCE(currency,'USD'), COALESCE(provider,''), COALESCE(tier,''), COALESCE(status,''), COALESCE(tx_hash,''), COALESCE(created_at,''), COALESCE(metadata,'') FROM sponsorships ORDER BY created_at DESC LIMIT 5000`); err == nil {
			for q.Next() {
				var sid, uid, name, email, amount, currency, providerVal, tier, statusVal, txHash, createdAt, metadata string
				if q.Scan(&sid, &uid, &name, &email, &amount, &currency, &providerVal, &tier, &statusVal, &txHash, &createdAt, &metadata) == nil {
					rows = append(rows, map[string]any{"id": sid, "userId": nullableNonEmpty(uid), "sponsorName": nullableNonEmpty(name), "sponsorEmail": nullableNonEmpty(email), "amount": parseAmountUSD(amount), "currency": currency, "provider": providerVal, "tier": tier, "status": statusVal, "txHash": nullableNonEmpty(txHash), "createdAt": createdAt, "metadata": decodeJSONMap([]byte(metadata))})
				}
			}
			q.Close()
		}
	}
	return rows, columns
}

func (a *App) CompatGenerateAdminDocument(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":documents", 30, time.Minute); err != nil {
		return nil, err
	}
	generatedAt := isoValue(compatNow())
	kind := "transaction"
	if stringValue(body["kind"], 0) == "platform" {
		kind = "platform"
	}
	var title, subtitle, sections string
	var filename string
	if kind == "platform" {
		stats, err := a.CompatGetAdminStats(ctx, userID)
		if err != nil {
			return nil, err
		}
		title = "Platform Compliance & Fulfillment Readiness Report"
		subtitle = "Deployment-wide snapshot of access controls, payment verification, fulfillment linkage, and audit evidence"
		sections = fmt.Sprintf(`<section><h2>Platform snapshot</h2><dl><dt>Users</dt><dd>%v</dd><dt>Paid users</dt><dd>%v</dd><dt>Workspaces</dt><dd>%v</dd><dt>Completed transactions</dt><dd>%v</dd><dt>Revenue recognized</dt><dd>$%.2f</dd><dt>Active subscriptions</dt><dd>%v</dd><dt>Webhook failures (24h)</dt><dd>%v</dd><dt>Pending transactions</dt><dd>%v</dd><dt>Audit events (24h)</dt><dd>%v</dd></dl></section>`,
			stats["totalUsers"], stats["paidUsers"], stats["workspaces"], stats["transactionsCompleted"], stats["revenueUsd"], stats["activeSubscriptions"], stats["webhookFailures24h"], stats["transactionsPending"], stats["auditEvents24h"])
		filename = "kylrix-compliance-report-" + dateStampGo() + ".html"
	} else {
		txID := strings.TrimSpace(stringValue(body["transactionId"], 0))
		if txID == "" {
			return nil, BadRequest("Transaction ID or payment ID is required")
		}
		var tid, payment, uid, plan, amount, currency, statusVal, providerVal, metadata, createdAt, updatedAt string
		var uname, uemail *string
		err := a.DB.QueryRow(ctx, `
			SELECT t.id, COALESCE(t.provider_payment_id,''), COALESCE(t.user_id,''), u.name, u.email,
			       COALESCE(t.plan,''), COALESCE(t.amount,'0'), COALESCE(t.currency,'USD'), COALESCE(t.status,'unknown'),
			       COALESCE(t.provider,''), COALESCE(t.metadata,''), COALESCE(t.created_at::text,''), COALESCE(t.updated_at::text,'')
			FROM billing_transactions t LEFT JOIN users u ON u.id = t.user_id
			WHERE t.id = $1 OR t.provider_payment_id = $1 LIMIT 1`, txID).
			Scan(&tid, &payment, &uid, &uname, &uemail, &plan, &amount, &currency, &statusVal, &providerVal, &metadata, &createdAt, &updatedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, BadRequest("Transaction not found")
		}
		if err != nil {
			return nil, err
		}
		title = "Payment Fulfillment & Chargeback Evidence Dossier"
		subtitle = fmt.Sprintf("Transaction %s · Payment %s", tid, payment)
		sections = fmt.Sprintf(`<section><h2>Payment &amp; order record</h2><dl><dt>Transaction ID</dt><dd>%s</dd><dt>Payment / order ID</dt><dd>%s</dd><dt>Provider</dt><dd>%s</dd><dt>Status</dt><dd>%s</dd><dt>Plan</dt><dd>%s</dd><dt>Amount</dt><dd>%s %.2f</dd><dt>Payer account</dt><dd>%s · %s</dd><dt>Payer user ID</dt><dd>%s</dd><dt>Created</dt><dd>%s</dd></dl><h3>Provider metadata</h3><pre>%s</pre></section>`,
			htmlEscapeGo(tid), htmlEscapeGo(payment), htmlEscapeGo(providerVal), htmlEscapeGo(statusVal), htmlEscapeGo(plan),
			htmlEscapeGo(currency), parseAmountUSD(amount), htmlEscapeGo(stringPtrValueString(uname)), htmlEscapeGo(stringPtrValueString(uemail)),
			htmlEscapeGo(uid), htmlEscapeGo(createdAt), htmlEscapeGo(metadata))
		filename = "kylrix-fulfillment-" + strings.Trim(strings.NewReplacer("/", "_", " ", "_").Replace(payment), "._") + ".html"
	}
	content := `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>` + htmlEscapeGo(title) + `</title></head><body><header><h1>` + htmlEscapeGo(title) + `</h1><p>` + htmlEscapeGo(subtitle) + `</p><p>Generated: ` + htmlEscapeGo(generatedAt) + ` · Generated by: ` + htmlEscapeGo(actor.Email) + `</p></header>` + sections + `</body></html>`
	a.adminAudit(ctx, actor, "admin.compliance.document", "compliance_document", stringValue(body["transactionId"], 0), "success", map[string]any{"kind": kind, "filename": filename})
	return map[string]any{"ok": true, "kind": kind, "filename": filename, "mimeType": "text/html; charset=utf-8", "content": content, "generatedAt": generatedAt}, nil
}

func (a *App) CompatRunAdminAiAnalysis(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	actor, err := a.requireAdmin(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := a.checkRate(actor.ID+":ai", 5, time.Minute); err != nil {
		return nil, err
	}
	stats, err := a.CompatGetAdminStats(ctx, userID)
	if err != nil {
		return nil, err
	}
	question := truncateRunes(strings.TrimSpace(stringValue(body["question"], 0)), 1500)
	analysis := fmt.Sprintf("Computed operations briefing (no external AI provider configured):\n- Users: %v total, %v new in 7 days, %v new in 30 days; %v active sessions.\n- Revenue: $%.2f recognized across %v completed transactions; $%.2f in the last 30 days.\n- Fulfillment health: %v active subscriptions; %v pending transaction(s); %v webhook failure(s) in 24h.\n- Content footprint: %v ideas, %v goals, %v events, %v forms, %v vault items, %v workspaces.",
		stats["totalUsers"], stats["newUsers7d"], stats["newUsers30d"], stats["activeSessions"],
		stats["revenueUsd"], stats["transactionsCompleted"], stats["revenue30dUsd"], stats["activeSubscriptions"],
		stats["transactionsPending"], stats["webhookFailures24h"], stats["ideas"], stats["goals"], stats["events"],
		stats["forms"], stats["vaultItems"], stats["workspaces"])
	if intValue(stats["transactionsPending"], 0) > 0 {
		analysis += "\n- Action: reconcile pending transactions against webhook logs and subscription rows."
	}
	if intValue(stats["webhookFailures24h"], 0) > 0 {
		analysis += "\n- Action: review failed or signature-rejected webhooks in Billing & Compliance."
	}
	if question != "" {
		analysis += "\n- Question received: \"" + truncateRunes(question, 200) + "\". Configure an AI provider on the server for narrative analysis."
	}
	generatedAt := isoValue(compatNow())
	result := map[string]any{
		"ok": true, "provider": "rules", "configured": false, "analysis": analysis, "generatedAt": generatedAt,
		"note": "No server AI provider is configured, so a deterministic briefing was computed from aggregate metrics. Configure CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_API_TOKEN, GOOGLE_API_KEY, or OPENAI_API_KEY/OPENROUTER_API_KEY to enable narrative analysis.",
	}
	resultJSON, _ := json.Marshal(result)
	_, _ = a.DB.Exec(ctx, `INSERT INTO admin_ai_runs (id, user_id, prompt, result, created_at) VALUES ($1,$2,$3,$4::jsonb,$5)`, id.New(), actor.ID, question, string(resultJSON), compatNow())
	a.adminAudit(ctx, actor, "admin.ai.analyze", "admin_ai", "", "success", map[string]any{"provider": "rules", "configured": false, "questionLength": len(question)})
	return result, nil
}
